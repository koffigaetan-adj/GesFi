import { useState } from 'react';
import { Check, Pencil, Plus, Undo2 } from 'lucide-react';
import { api } from '../lib/api.js';
import { convert, format, formatDay, today, tontineOwed } from '../lib/money.js';
import { ConfirmButton, Empty, Segmented } from '../components/ui.jsx';
import { DebtForm, InstallmentForm, PayForm } from '../components/forms.jsx';

export default function Debts({ ctx }) {
  const { debts, installments, operations, wallets, settings } = ctx.data;
  const [view, setView] = useState('open');
  const [direction, setDirection] = useState('owe');
  const owed = direction === 'owed';
  const [dialog, setDialog] = useState(null);
  const close = () => setDialog(null);

  // Tontines déjà reçues : ce qu'il reste à verser est aussi une dette.
  const tontines = owed || view !== 'open' ? [] : ctx.data.wallets.filter((w) => !w.archived && tontineOwed(w, ctx.data.operations) > 0);
  const rows = debts.filter((d) => d.direction === direction).map((debt) => {
    const list = installments.filter((i) => i.debt_id === debt.id);
    const sum = (l) => l.reduce((s, i) => s + i.amount, 0);
    const total = sum(list);
    const paid = sum(list.filter((i) => i.operation_id));
    const next = list.find((i) => !i.operation_id);
    return { debt, list, total, paid, next, done: !next && list.length > 0 };
  });
  const shown = rows
    .filter((r) => (view === 'done' ? r.done : !r.done))
    .sort((a, b) => (a.next?.due_date || '9').localeCompare(b.next?.due_date || '9'));
  const main = settings.display_currency;
  const remaining = rows.reduce((s, r) => s + convert(r.total - r.paid, r.debt.currency, main, settings), 0)
    + (owed ? 0 : wallets.reduce((s, w) => s + (w.archived ? 0 : convert(tontineOwed(w, operations), w.currency, main, settings)), 0));
  const paidFrom = (inst) => {
    const op = operations.find((o) => o.id === inst.operation_id);
    return op && `${owed ? 'Reçu' : 'Payé'} le ${formatDay(op.occurred_on)} · ${wallets.find((w) => w.id === op.wallet_id)?.name}`;
  };

  return (
    <>
      <Segmented label="Sens" value={direction} onChange={setDirection} options={[['owe', 'Je dois'], ['owed', 'On me doit']]} />
      {tontines.length > 0 && <div style={{ height: 14 }} />}
      {tontines.map((w) => (
        <section className="card" key={w.id}>
          <div className="card-head">
            <div><h2>{w.name}</h2><p className="hint">Tontine reçue : reste à verser</p></div>
            <strong className="num due">{format(tontineOwed(w, ctx.data.operations), w.currency)}</strong>
          </div>
          <button type="button" className="btn btn-quiet" onClick={() => ctx.go('/comptes')}>Payer depuis Comptes</button>
        </section>
      ))}
      <div className="toolbar">
        <button className="btn btn-primary" onClick={() => setDialog({ type: 'debt' })}><Plus size={18} />{owed ? 'Ajouter ce qu’on me doit' : 'Ajouter une dette'}</button>
        <Segmented label="Filtre" value={view} onChange={setView} options={[['open', 'En cours'], ['done', 'Soldées']]} />
      </div>
      <p className="hint">{owed ? 'Reste à recevoir' : 'Reste à payer'} : <strong className="num due total-due">{format(remaining, main)}</strong></p>

      {!shown.length && !tontines.length && (
        <Empty title={view === 'done' ? 'Rien de soldé' : owed ? 'Personne ne vous doit rien' : 'Aucune dette en cours'}>
          {owed ? 'Notez qui vous doit de l’argent et pour quand : chaque remboursement s’ajoute au compte choisi.' : 'Ajoutez une dette avec ses échéances. Chaque paiement est déduit du compte que vous choisissez.'}
        </Empty>
      )}

      {shown.map(({ debt, list, total, paid }) => (
        <section className="card" key={debt.id}>
          <div className="card-head">
            <div className="grow">
              <h2>{debt.label}</h2>
              <p className="hint">{[debt.creditor, debt.note].filter(Boolean).join(' · ')}</p>
              <p className={`debt-amount num ${total - paid > 0.001 ? 'due' : ''}`}>{format(total - paid > 0.001 ? total - paid : total, debt.currency)}</p>
              {debt.currency !== main && <p className="hint num">≈ {format(convert(total - paid > 0.001 ? total - paid : total, debt.currency, main, settings), main)}</p>}
            </div>
            <button className="icon-btn" aria-label={`Modifier ${debt.label}`} onClick={() => setDialog({ type: 'debt', debt })}><Pencil size={17} /></button>
          </div>
          <progress max={total || 1} value={paid} />
          <p className="hint num">
            {format(paid, debt.currency)} réglés sur {format(total, debt.currency)}
          </p>
          {list.length > 1 && total - paid > 0.001 && <p className="hint">Touchez une échéance pour la modifier.</p>}
          <ul className="list">
            {list.map((i) => {
              const late = !i.operation_id && i.due_date < today();
              return (
                <li key={i.id} className="inst">
                  <button type="button" className="grow inst-edit" disabled={!!i.operation_id} onClick={() => setDialog({ type: 'inst', debt, installment: i })}>
                    <strong className={`num ${i.operation_id ? '' : 'due'}`}>{format(i.amount, debt.currency)}</strong>
                    {debt.currency !== main && <small className="num">≈ {format(convert(i.amount, debt.currency, main, settings), main)}</small>}
                    <small className={late ? 'late' : ''}>
                      {i.operation_id ? paidFrom(i) : `${late ? 'En retard · ' : ''}${formatDay(i.due_date)}`}
                    </small>
                  </button>
                  {i.operation_id ? (
                    <ConfirmButton className="btn btn-quiet" title="Annuler ce paiement ?" message="L’échéance redeviendra à régler et la somme reviendra sur le compte." action="Annuler le paiement" onConfirm={() => ctx.act(() => api('POST', `/installments/${i.id}/unpay`)).catch(ctx.fail)}>
                      <Undo2 size={16} />Annuler
                    </ConfirmButton>
                  ) : (
                    <button className="btn btn-primary" onClick={() => setDialog({ type: 'pay', debt, installment: i })}><Check size={16} />{owed ? 'Reçu' : 'Régler'}</button>
                  )}
                </li>
              );
            })}
          </ul>
          <div className="danger-row">
            <button className="btn btn-quiet" onClick={() => setDialog({ type: 'inst', debt })}><Plus size={16} />Échéance</button>
            <ConfirmButton title="Supprimer cette dette ?" message="La dette et ses échéances seront supprimées. Les paiements déjà faits restent dans les opérations." onConfirm={() => ctx.act(() => api('DELETE', `/debts/${debt.id}`)).catch(ctx.fail)}>Supprimer la dette</ConfirmButton>
          </div>
        </section>
      ))}

      {dialog?.type === 'debt' && <DebtForm debt={dialog.debt} direction={direction} ctx={ctx} onClose={close} />}
      {dialog?.type === 'inst' && <InstallmentForm {...dialog} ctx={ctx} onClose={close} />}
      {dialog?.type === 'pay' && <PayForm {...dialog} ctx={ctx} onClose={close} />}
    </>
  );
}
