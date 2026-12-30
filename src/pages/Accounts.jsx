import { useState } from 'react';
import { Plus } from 'lucide-react';
import { KINDS, balanceAt, convert, effect, format, formatDay, goalPlan, heldBalance, tontineOwed, tontineStatus, weeklyDates } from '../lib/money.js';
import { Empty, Sheet } from '../components/ui.jsx';
import { Chart } from '../components/Chart.jsx';
import { OperationList } from '../components/lists.jsx';
import Tontine, { TontineMoney } from '../components/Tontine.jsx';
import { OperationForm, WalletForm } from '../components/forms.jsx';
import WalletLogo from '../components/WalletLogo.jsx';

export default function Accounts({ ctx }) {
  const { wallets, operations, checks, settings } = ctx.data;
  const [openId, setOpen] = useState(null);
  const [form, setForm] = useState(null); // { wallet?, parent? }
  const [editing, setEditing] = useState(null);
  const [money, setMoney] = useState(null); // cotisation ou réception d’une tontine
  const [showArchived, setShowArchived] = useState(false);
  const selected = wallets.find((w) => w.id === openId);
  const main = settings.display_currency;
  const visible = wallets.filter((w) => showArchived || !w.archived);
  const roots = visible.filter((w) => !w.parent_id || !visible.some((p) => p.id === w.parent_id));

  const row = (w, child) => {
    const balance = balanceAt(w, operations);
    return (
      <li key={w.id} className={child ? 'child' : ''}>
        <button onClick={() => setOpen(w.id)}>
          <WalletLogo small={child} wallet={w.bank ? w : { ...w, bank: wallets.find((p) => p.id === w.parent_id)?.bank }} />
          <span className="grow">
            <strong>{w.name}{w.archived && ' (archivé)'}</strong>
            <small>{KINDS[w.kind]}{w.goal ? ` · objectif ${format(w.goal, w.currency)}` : ''}{w.tontine ? ` · ${tontineStatus(w, operations).count} / ${w.tontine.months} cotisations` : ''}</small>
            {goalPlan(w, balance) && <small>{goalPlan(w, balance).late ? 'Date dépassée' : `${format(goalPlan(w, balance).perMonth, w.currency)} par mois jusqu’au ${formatDay(w.goal_date)}`}</small>}
            {w.tontine && <progress max={w.tontine.months} value={tontineStatus(w, operations).count} />}
            {w.goal > 0 && <progress max={w.goal} value={Math.max(0, balance)} />}
          </span>
          <span className="amounts">
            {w.tontine ? (
              <><span className="num">{format(Math.abs(balance), w.currency)}</span><small>{balance < 0 ? 'à verser' : 'versé'}</small></>
            ) : (
              <span className={`num ${balance < 0 ? 'neg' : ''}`}>{format(balance, w.currency)}</span>
            )}
            {w.currency !== main && <small className="num">≈ {format(convert(Math.abs(balance), w.currency, main, settings.xof_per_eur) * (w.tontine ? 1 : Math.sign(balance) || 1), main)}</small>}
          </span>
        </button>
      </li>
    );
  };

  return (
    <>
      <div className="toolbar">
        <button className="btn btn-primary" onClick={() => setForm({})}><Plus size={18} />Ajouter un compte</button>
        <button className="btn btn-quiet" onClick={() => setForm({ kind: 'tontine' })}><Plus size={18} />Ajouter une tontine</button>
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

      <div className="accounts">
        {roots.map((root) => {
          const subs = visible.filter((s) => s.parent_id === root.id);
          const total = [root, ...subs]
            .filter((w) => !w.archived)
            .reduce((s, w) => s + convert(heldBalance(w, operations), w.currency, main, settings.xof_per_eur), 0);
          return (
            <section className="card" key={root.id}>
              <ul className="list">{[row(root, false), ...subs.map((s) => row(s, true))]}</ul>
              {subs.length > 0 && <p className="card-total"><span>Total avec sous-comptes</span><strong className="num">{format(total, main)}</strong></p>}
            </section>
          );
        })}
      </div>

      {selected && !form && !editing && !money && (
        <Sheet title={selected.name} onClose={() => setOpen(null)}>
          {!selected.tontine && <p className="big num">{format(balanceAt(selected, operations), selected.currency)}</p>}
          {selected.tontine && (
            <>
              <p className="hint">{tontineOwed(selected, operations) > 0 ? 'Il vous reste à verser' : 'Déjà versé'}</p>
              <p className="big num">{format(Math.abs(balanceAt(selected, operations)), selected.currency)}</p>
            </>
          )}
          {!selected.tontine && selected.currency !== main && (
            <p className="hint">≈ {format(convert(balanceAt(selected, operations), selected.currency, main, settings.xof_per_eur), main)}</p>
          )}
          {selected.tontine && <Tontine wallet={selected} ctx={ctx} onPay={() => setMoney({ wallet: selected, mode: 'pay' })} onReceive={() => setMoney({ wallet: selected, mode: 'receive' })} />}
          {!selected.tontine && <div className="toolbar">
            <button className="btn btn-primary" onClick={() => { setOpen(null); ctx.addOperation({ wallet_id: selected.id, kind: 'income' }); }}>Entrée</button>
            <button className="btn btn-quiet" onClick={() => { setOpen(null); ctx.addOperation({ wallet_id: selected.id }); }}>Sortie</button>
            <button className="btn btn-quiet" onClick={() => { setOpen(null); ctx.addOperation({ wallet_id: selected.id, kind: 'transfer' }); }}>Virement</button>
            {!selected.parent_id && <button className="btn btn-quiet" onClick={() => setForm({ parent: selected })}>+ Sous-compte</button>}
          </div>}
          {!selected.tontine && <Chart
            currency={selected.currency}
            label={`Évolution du solde de ${selected.name}`}
            points={weeklyDates([selected], operations.filter((o) => effect(o, selected.id))).map((date) => ({ date, value: balanceAt(selected, operations, date) }))}
          />}
          {checks.some((c) => c.wallet_id === selected.id) && (
            <>
              <h3>Pointages</h3>
              <table>
                <thead><tr><th>Date</th><th>Solde constaté</th><th>Écart</th></tr></thead>
                <tbody>
                  {checks.filter((c) => c.wallet_id === selected.id).slice(0, 8).map((c) => (
                    <tr key={c.id}><td>{formatDay(c.checked_on)}</td><td className="num">{format(c.balance, selected.currency)}</td><td className="num">{format(c.gap, selected.currency, { sign: true })}</td></tr>
                  ))}
                </tbody>
              </table>
            </>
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
