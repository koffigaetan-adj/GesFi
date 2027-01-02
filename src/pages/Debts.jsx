import { useState } from 'react';
import { Check, ChevronDown, Pencil, Plus, Undo2 } from 'lucide-react';
import { api } from '../lib/api.js';
import { addDays, addMonths, convert, format, formatDay, today, tontineOwed } from '../lib/money.js';
import { ConfirmButton, Empty, Segmented } from '../components/ui.jsx';
import { DebtForm, InstallmentForm, PayForm } from '../components/forms.jsx';

const short = (iso) => formatDay(iso, { day: 'numeric', month: 'short', ...(iso.slice(0, 4) === today().slice(0, 4) ? {} : { year: 'numeric' }) });

/** Une ligne par dette : ce qui reste et pour quand. Le détail ne s'ouvre qu'à la demande. */
export default function Debts({ ctx }) {
  const { debts, installments, operations, wallets, settings } = ctx.data;
  const [direction, setDirection] = useState('owe');
  const [showDone, setShowDone] = useState(false);
  const [openId, setOpenId] = useState(null);
  const [dialog, setDialog] = useState(null);
  const close = () => setDialog(null);
  const owed = direction === 'owed';
  const main = settings.display_currency;
  const now = today();
  const monthEnd = addDays(addMonths(`${now.slice(0, 7)}-01`, 1), -1);

  const rows = debts.filter((d) => d.direction === direction).map((debt) => {
    const list = installments.filter((i) => i.debt_id === debt.id);
    const unpaid = list.filter((i) => !i.operation_id);
    const sum = (l) => l.reduce((s, i) => s + i.amount, 0);
    return { debt, list, unpaid, left: sum(unpaid), paid: sum(list) - sum(unpaid), total: sum(list), next: unpaid[0] };
  });
  const done = rows.filter((r) => r.list.length > 0 && !r.next);
  // Les retards d'abord : c'est simplement l'ordre des dates.
  const pending = rows
    .filter((r) => !done.includes(r))
    .sort((a, b) => (a.next?.due_date || '9').localeCompare(b.next?.due_date || '9'));
  // Tontines déjà reçues : ce qu'il reste à verser est aussi une dette.
  const tontines = owed ? [] : wallets.filter((w) => !w.archived && tontineOwed(w, operations) > 0);

  const inMain = (amount, currency) => convert(amount, currency, main, settings);
  const remaining = pending.reduce((s, r) => s + inMain(r.left, r.debt.currency), 0)
    + tontines.reduce((s, w) => s + inMain(tontineOwed(w, operations), w.currency), 0);
  const thisMonth = pending.reduce((s, r) => s + inMain(r.unpaid.filter((i) => i.due_date <= monthEnd).reduce((t, i) => t + i.amount, 0), r.debt.currency), 0);
  const paidOn = (inst) => {
    const op = operations.find((o) => o.id === inst.operation_id);
    return op ? `${owed ? 'Reçu' : 'Payé'} le ${short(op.occurred_on)}` : short(inst.due_date);
  };

  const row = ({ debt, list, unpaid, left, paid, total, next }) => {
    const open = openId === debt.id;
    const late = next && next.due_date < now;
    const pay = (installment) => setDialog({ type: 'pay', debt, installment });
    return (
      <li key={debt.id} className="debt">
        <div className="debt-line">
          <button type="button" className="debt-head" aria-expanded={open} onClick={() => setOpenId(open ? null : debt.id)}>
            <ChevronDown size={18} aria-hidden="true" />
            <span className="grow">
              <strong>{debt.label}</strong>
              <small className={late ? 'late' : ''}>
                {next ? `${late ? 'En retard · ' : ''}${short(next.due_date)}` : list.length ? 'Soldée' : 'Sans échéance'}
                {debt.creditor && ` · ${debt.creditor}`}
              </small>
              {paid > 0 && next && <progress max={total} value={paid} />}
            </span>
            <strong className={`num debt-left ${next ? 'due' : ''}`}>{format(next ? left : total, debt.currency)}</strong>
          </button>
          {next && next.due_date <= monthEnd && !open && (
            <button type="button" className="btn btn-quiet" onClick={() => pay(next)}>{owed ? 'Reçu' : 'Régler'}</button>
          )}
        </div>
        {open && (
          <div className="debt-detail">
            {debt.note && <p className="hint">{debt.note}</p>}
            <ul className="list">
              {list.map((i) => (
                <li key={i.id} className="inst">
                  <button type="button" className="grow inst-edit" disabled={!!i.operation_id} onClick={() => setDialog({ type: 'inst', debt, installment: i })}>
                    {/* Avec une seule échéance, la somme est déjà écrite au-dessus. */}
                    {list.length > 1 && <strong className="num">{format(i.amount, debt.currency)}</strong>}
                    <small className={!i.operation_id && i.due_date < now ? 'late' : ''}>{paidOn(i)}</small>
                  </button>
                  {i.operation_id ? (
                    <ConfirmButton className="icon-btn" aria-label="Annuler ce paiement" title="Annuler ce paiement ?" message="L’échéance redeviendra à régler et la somme reviendra sur le compte." action="Annuler le paiement" onConfirm={() => ctx.act(() => api('POST', `/installments/${i.id}/unpay`)).catch(ctx.fail)}>
                      <Undo2 size={16} />
                    </ConfirmButton>
                  ) : (
                    <button type="button" className="btn btn-quiet" onClick={() => pay(i)}><Check size={16} />{owed ? 'Reçu' : 'Régler'}</button>
                  )}
                </li>
              ))}
            </ul>
            {unpaid.length > 1 && <p className="hint">Touchez une échéance pour la modifier.</p>}
            <div className="debt-actions">
              <button type="button" className="link" onClick={() => setDialog({ type: 'debt', debt })}><Pencil size={15} />Modifier</button>
              <button type="button" className="link" onClick={() => setDialog({ type: 'inst', debt })}><Plus size={15} />Échéance</button>
              <ConfirmButton className="link danger" title="Supprimer cette dette ?" message="La dette et ses échéances seront supprimées. Les paiements déjà faits restent dans les opérations." onConfirm={() => ctx.act(() => api('DELETE', `/debts/${debt.id}`)).catch(ctx.fail)}>Supprimer</ConfirmButton>
            </div>
          </div>
        )}
      </li>
    );
  };

  return (
    <>
      <Segmented label="Sens" value={direction} onChange={(v) => { setDirection(v); setOpenId(null); }} options={[['owe', 'Je dois'], ['owed', 'On me doit']]} />

      <section className="card debt-total">
        <p className="hint">{owed ? 'On me doit encore' : 'Il me reste à payer'}</p>
        <p className="num">{format(remaining, main)}</p>
        {thisMonth > 0 && <p className="hint">dont <strong className="num due">{format(thisMonth, main)}</strong> d’ici la fin du mois</p>}
      </section>

      <button className="btn btn-primary wide-action" onClick={() => setDialog({ type: 'debt' })}><Plus size={18} />{owed ? 'Ajouter ce qu’on me doit' : 'Ajouter une dette'}</button>

      {!pending.length && !tontines.length ? (
        <Empty title={owed ? 'Personne ne vous doit rien' : 'Aucune dette en cours'}>
          {owed ? 'Notez qui vous doit de l’argent et pour quand.' : 'Ajoutez une dette : vous la réglerez d’un clic.'}
        </Empty>
      ) : (
        <section className="card">
          <ul className="debts">
            {pending.map(row)}
            {tontines.map((w) => (
              <li key={w.id} className="debt">
                <div className="debt-line">
                  <button type="button" className="debt-head" onClick={() => ctx.go('/comptes')}>
                    <ChevronDown size={18} aria-hidden="true" className="goes" />
                    <span className="grow"><strong>{w.name}</strong><small>Tontine reçue · à verser</small></span>
                    <strong className="num debt-left due">{format(tontineOwed(w, operations), w.currency)}</strong>
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      {done.length > 0 && (
        <>
          <button type="button" className="link" onClick={() => setShowDone(!showDone)}>{showDone ? 'Masquer' : 'Voir'} les dettes soldées ({done.length})</button>
          {showDone && <section className="card"><ul className="debts">{done.map(row)}</ul></section>}
        </>
      )}

      {dialog?.type === 'debt' && <DebtForm debt={dialog.debt} direction={direction} ctx={ctx} onClose={close} />}
      {dialog?.type === 'inst' && <InstallmentForm {...dialog} ctx={ctx} onClose={close} />}
      {dialog?.type === 'pay' && <PayForm {...dialog} ctx={ctx} onClose={close} />}
    </>
  );
}
