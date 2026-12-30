import { useState } from 'react';
import { Plus } from 'lucide-react';
import { COUNTRIES, KINDS, balanceAt, convert, effect, format, formatDay, weeklyDates } from '../lib/money.js';
import { Empty, Sheet } from '../components/ui.jsx';
import { Chart } from '../components/Chart.jsx';
import { OperationList } from '../components/lists.jsx';
import { OperationForm, WalletForm } from '../components/forms.jsx';

export default function Accounts({ ctx }) {
  const { wallets, operations, checks, settings } = ctx.data;
  const [openId, setOpen] = useState(null);
  const [form, setForm] = useState(null); // { wallet?, parent? }
  const [editing, setEditing] = useState(null);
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
          <span className="grow">
            <strong>{w.name}{w.archived && ' (archivé)'}</strong>
            <small>{KINDS[w.kind]}{w.goal ? ` · objectif ${format(w.goal, w.currency)}` : ''}</small>
            {w.goal > 0 && <progress max={w.goal} value={Math.max(0, balance)} />}
          </span>
          <span className={`num ${balance < 0 ? 'neg' : ''}`}>{format(balance, w.currency)}</span>
        </button>
      </li>
    );
  };

  return (
    <>
      <div className="toolbar">
        <button className="btn btn-primary" onClick={() => setForm({})}><Plus size={18} />Ajouter un compte</button>
        {wallets.some((w) => w.archived) && (
          <label className="check"><input type="checkbox" checked={showArchived} onChange={(e) => setShowArchived(e.target.checked)} />Voir les archivés</label>
        )}
      </div>

      {!wallets.length && (
        <Empty title="Aucun compte pour l’instant">
          Banque, livret, mobile money ou espèces : créez chaque compte, puis ouvrez-le pour lui ajouter des sous-comptes.
        </Empty>
      )}

      {Object.entries(COUNTRIES).map(([code, name]) => {
        const group = roots.filter((w) => w.country === code);
        if (!group.length) return null;
        const total = visible
          .filter((w) => w.country === code && !w.archived)
          .reduce((s, w) => s + convert(balanceAt(w, operations), w.currency, main, settings.xof_per_eur), 0);
        return (
          <section className="card" key={code}>
            <div className="card-head"><h2>{name}</h2><span className="num">{format(total, main)}</span></div>
            <ul className="list">
              {group.flatMap((w) => [row(w, false), ...visible.filter((s) => s.parent_id === w.id).map((s) => row(s, true))])}
            </ul>
          </section>
        );
      })}

      {selected && !form && !editing && (
        <Sheet title={selected.name} onClose={() => setOpen(null)}>
          <p className="big num">{format(balanceAt(selected, operations), selected.currency)}</p>
          <div className="toolbar">
            <button className="btn btn-primary" onClick={() => { setOpen(null); ctx.addOperation({ wallet_id: selected.id, kind: 'income' }); }}>Entrée</button>
            <button className="btn btn-quiet" onClick={() => { setOpen(null); ctx.addOperation({ wallet_id: selected.id }); }}>Sortie</button>
            <button className="btn btn-quiet" onClick={() => { setOpen(null); ctx.addOperation({ wallet_id: selected.id, kind: 'transfer' }); }}>Virement</button>
            <button className="btn btn-quiet" onClick={() => setForm({ wallet: selected })}>Modifier</button>
            {!selected.parent_id && <button className="btn btn-quiet" onClick={() => setForm({ parent: selected })}>+ Sous-compte</button>}
          </div>
          <Chart
            currency={selected.currency}
            label={`Évolution du solde de ${selected.name}`}
            points={weeklyDates([selected], operations.filter((o) => effect(o, selected.id))).map((date) => ({ date, value: balanceAt(selected, operations, date) }))}
          />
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
      {form && <WalletForm {...form} ctx={ctx} onClose={() => setForm(null)} />}
      {editing && <OperationForm operation={editing} ctx={ctx} onClose={() => setEditing(null)} />}
    </>
  );
}
