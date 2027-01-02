import { useState } from 'react';
import { ArrowUpDown, Check, Eye, EyeOff, Plus } from 'lucide-react';
import { KINDS, balanceAt, convert, effect, format, formatDay, goalPlan, heldBalance, tontineOwed, tontineStatus, weeklyDates } from '../lib/money.js';
import { Empty, Sheet } from '../components/ui.jsx';
import { Chart } from '../components/Chart.jsx';
import { OperationList } from '../components/lists.jsx';
import Tontine, { TontineMoney } from '../components/Tontine.jsx';
import { OperationForm, WalletForm } from '../components/forms.jsx';
import WalletLogo from '../components/WalletLogo.jsx';
import Moves from '../components/Moves.jsx';
import Blur from '../components/Blur.jsx';
import { useHidden } from '../lib/hidden.js';

const SECTIONS = [
  ['Courant et espèces', ['current', 'cash', 'mobile']],
  ['Épargne', ['savings']],
  ['Tontines', ['tontine']],
];

export default function Accounts({ ctx }) {
  const { wallets, operations, checks, settings } = ctx.data;
  const [openId, setOpen] = useState(null);
  const [form, setForm] = useState(null); // { wallet?, parent? }
  const [editing, setEditing] = useState(null);
  const [money, setMoney] = useState(null); // cotisation ou réception d’une tontine
  const [showArchived, setShowArchived] = useState(false);
  const [ranking, setRanking] = useState(false); // flèches pour changer l’ordre
  const selected = wallets.find((w) => w.id === openId);
  const main = settings.display_currency;
  const visible = wallets.filter((w) => showArchived || !w.archived);
  const { isHidden, toggle, setMany } = useHidden(ctx.user.id);
  // Un total n'est flouté que si tous ses comptes le sont.
  const allHidden = (list) => list.every((w) => isHidden(w.id));
  const sumOf = (list) => (
    <Blur on={allHidden(list)}>
      {format(list.filter((w) => !w.archived).reduce((s, w) => s + convert(heldBalance(w, operations), w.currency, main, settings), 0), main)}
    </Blur>
  );

  const row = (w, child, group) => {
    const balance = balanceAt(w, operations);
    const hidden = isHidden(w.id);
    const parent = wallets.find((p) => p.id === w.parent_id);
    return (
      <li key={w.id} className={`account ${child ? 'child' : ''} ${ranking ? 'ranking' : ''}`}>
        <button onClick={() => setOpen(w.id)}>
          <WalletLogo small={child} wallet={w.bank ? w : { ...w, bank: wallets.find((p) => p.id === w.parent_id)?.bank }} />
          <span className="grow">
            <strong>{w.name}{w.archived && ' (archivé)'}</strong>
            <small>{KINDS[w.kind]}{parent && !child ? ` · dans ${parent.name}` : ''}{w.goal && !hidden ? ` · objectif ${format(w.goal, w.currency)}` : ''}{w.tontine ? ` · ${tontineStatus(w, operations).count} / ${w.tontine.months} cotisations` : ''}</small>
            {!hidden && goalPlan(w, balance) && <small>{goalPlan(w, balance).late ? 'Date dépassée' : `${format(goalPlan(w, balance).perMonth, w.currency)} par mois jusqu’au ${formatDay(w.goal_date)}`}</small>}
            {w.tontine && <progress max={w.tontine.months} value={tontineStatus(w, operations).count} />}
            {!hidden && w.goal > 0 && <progress max={w.goal} value={Math.max(0, balance)} />}
          </span>
          <span className="amounts">
            <Blur on={hidden}>
            {w.tontine ? (
              <><span className="num">{format(Math.abs(balance), w.currency)}</span><small>{balance < 0 ? 'à verser' : 'versé'}</small></>
            ) : (
              <span className={`num ${balance < 0 ? 'neg' : ''}`}>{format(balance, w.currency)}</span>
            )}
            {w.currency !== main && <small className="num">≈ {format(convert(Math.abs(balance), w.currency, main, settings) * (w.tontine ? 1 : Math.sign(balance) || 1), main)}</small>}
            </Blur>
          </span>
        </button>
        {ranking ? (
          <Moves wallet={w} group={group} ctx={ctx} />
        ) : (
          <button type="button" className="icon-btn eye" onClick={() => toggle(w.id)} aria-label={`${hidden ? 'Afficher' : 'Masquer'} les sommes de ${w.name}`} title={hidden ? 'Afficher' : 'Masquer'}>
            {hidden ? <EyeOff size={18} /> : <Eye size={18} />}
          </button>
        )}
      </li>
    );
  };

  return (
    <>
      <div className="toolbar">
        <button className="btn btn-primary" onClick={() => setForm({})}><Plus size={18} />Ajouter un compte</button>
        <button className="btn btn-quiet" onClick={() => setForm({ kind: 'tontine' })}><Plus size={18} />Ajouter une tontine</button>
        {wallets.length > 1 && (
          <button className="btn btn-quiet" aria-pressed={ranking} onClick={() => setRanking(!ranking)}>
            {ranking ? <><Check size={18} />Terminé</> : <><ArrowUpDown size={18} />Ranger</>}
          </button>
        )}
        {wallets.some((w) => w.archived) && (
          <label className="check"><input type="checkbox" checked={showArchived} onChange={(e) => setShowArchived(e.target.checked)} />Voir les archivés</label>
        )}
      </div>

      {!wallets.length && (
        <Empty title="Aucun compte pour l’instant">
          Banque, livret, mobile money ou espèces : créez chaque compte, puis ouvrez-le pour lui ajouter des sous-comptes.
        </Empty>
      )}

      {wallets.length > 0 && (
        <p className="hint">Pour modifier ou supprimer un compte : <button type="button" className="link" onClick={() => ctx.go('/reglages')}>Réglages</button></p>
      )}

      {SECTIONS.map(([title, kinds]) => {
        const inside = visible.filter((w) => kinds.includes(w.kind));
        if (!inside.length) return null;
        // Un sous-compte d'une autre rubrique (une épargne sous un compte courant) a sa propre carte.
        const heads = inside.filter((w) => !inside.some((p) => p.id === w.parent_id));
        return (
          <section className="account-group" key={title}>
            <div className="group-head">
              <h2>{title}</h2>
              <span className="group-total">
                <strong className="num">{sumOf(inside)}</strong>
                <button type="button" className="icon-btn" onClick={() => setMany(inside.map((w) => w.id), !allHidden(inside))} aria-label={`${allHidden(inside) ? 'Afficher' : 'Masquer'} la rubrique ${title}`} title={allHidden(inside) ? 'Tout afficher' : 'Tout masquer'}>
                  {allHidden(inside) ? <EyeOff size={18} /> : <Eye size={18} />}
                </button>
              </span>
            </div>
            <div className="accounts">
              {heads.map((head) => {
                const subs = inside.filter((w) => w.parent_id === head.id);
                const peers = heads.filter((w) => w.parent_id === head.parent_id);
                return (
                  <div className="card" key={head.id}>
                    <ul className="list">{[row(head, false, peers), ...subs.map((w) => row(w, true, subs))]}</ul>
                    {subs.length > 0 && <p className="card-total"><span>Total avec sous-comptes</span><strong className="num">{sumOf([head, ...subs])}</strong></p>}
                  </div>
                );
              })}
            </div>
          </section>
        );
      })}

      {selected && !form && !editing && !money && (
        <Sheet title={selected.name} onClose={() => setOpen(null)}>
          <Blur on={isHidden(selected.id)}>
          {!selected.tontine && <p className="big num">{format(balanceAt(selected, operations), selected.currency)}</p>}
          {selected.tontine && (
            <>
              <p className="hint">{tontineOwed(selected, operations) > 0 ? 'Il vous reste à verser' : 'Déjà versé'}</p>
              <p className="big num">{format(Math.abs(balanceAt(selected, operations)), selected.currency)}</p>
            </>
          )}
          {!selected.tontine && selected.currency !== main && (
            <p className="hint">≈ {format(convert(balanceAt(selected, operations), selected.currency, main, settings), main)}</p>
          )}
          </Blur>
          {selected.tontine && <Tontine wallet={selected} ctx={ctx} onPay={() => setMoney({ wallet: selected, mode: 'pay' })} onReceive={() => setMoney({ wallet: selected, mode: 'receive' })} />}
          {!selected.tontine && <div className="toolbar">
            <button className="btn btn-primary" onClick={() => { setOpen(null); ctx.addOperation({ wallet_id: selected.id, kind: 'income' }); }}>Entrée</button>
            <button className="btn btn-quiet" onClick={() => { setOpen(null); ctx.addOperation({ wallet_id: selected.id }); }}>Sortie</button>
            <button className="btn btn-quiet" onClick={() => { setOpen(null); ctx.addOperation({ wallet_id: selected.id, kind: 'transfer' }); }}>Virement</button>
            {!selected.parent_id && <button className="btn btn-quiet" onClick={() => setForm({ parent: selected })}>+ Sous-compte</button>}
          </div>}
          {!selected.tontine && <Blur on={isHidden(selected.id)}><Chart
            currency={selected.currency}
            label={`Évolution du solde de ${selected.name}`}
            points={weeklyDates([selected], operations.filter((o) => effect(o, selected.id))).map((date) => ({ date, value: balanceAt(selected, operations, date) }))}
          /></Blur>}
          {checks.some((c) => c.wallet_id === selected.id) && (
            <Blur on={isHidden(selected.id)}>
              <h3>Pointages</h3>
              <table>
                <thead><tr><th>Date</th><th>Solde constaté</th><th>Écart</th></tr></thead>
                <tbody>
                  {checks.filter((c) => c.wallet_id === selected.id).slice(0, 8).map((c) => (
                    <tr key={c.id}><td>{formatDay(c.checked_on)}</td><td className="num">{format(c.balance, selected.currency)}</td><td className="num">{format(c.gap, selected.currency, { sign: true })}</td></tr>
                  ))}
                </tbody>
              </table>
            </Blur>
          )}
          <h3>Opérations</h3>
          <OperationList
            operations={operations.filter((o) => effect(o, selected.id)).slice(0, 30)}
            wallets={wallets}
            walletId={selected.id}
            onSelect={(op) => setEditing(op)}
          />
        </Sheet>
      )}
      {money && <TontineMoney {...money} ctx={ctx} onClose={() => setMoney(null)} />}
      {form && <WalletForm {...form} ctx={ctx} onClose={() => setForm(null)} />}
      {editing && <OperationForm operation={editing} ctx={ctx} onClose={() => setEditing(null)} />}
    </>
  );
}
