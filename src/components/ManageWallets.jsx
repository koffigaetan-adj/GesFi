import { useState } from 'react';
import { ArrowDown, ArrowUp, Pencil, Trash2 } from 'lucide-react';
import { api } from '../lib/api.js';
import { KINDS, balanceAt, format } from '../lib/money.js';
import WalletLogo from './WalletLogo.jsx';
import { DeleteWallet, WalletForm } from './forms.jsx';

/** Paramétrage des comptes : c'est ici, et seulement ici, qu'on les modifie ou les supprime. */
export default function ManageWallets({ ctx }) {
  const { wallets, operations } = ctx.data;
  const [editing, setEditing] = useState(null);
  const roots = wallets.filter((w) => !w.parent_id);
  const childrenOf = (r) => wallets.filter((w) => w.parent_id === r.id);
  const ordered = roots.flatMap((r) => [r, ...childrenOf(r)]);
  // Un compte se déplace parmi ses voisins : un sous-compte reste sous son compte.
  const siblings = (w) => (w.parent_id ? wallets.filter((x) => x.parent_id === w.parent_id) : roots);
  const move = (w, step) => {
    const group = [...siblings(w)];
    const at = group.findIndex((x) => x.id === w.id);
    [group[at], group[at + step]] = [group[at + step], group[at]];
    const next = w.parent_id
      ? roots.flatMap((r) => [r, ...(r.id === w.parent_id ? group : childrenOf(r))])
      : group.flatMap((r) => [r, ...childrenOf(r)]);
    ctx.act(() => api('PUT', '/wallets/order', { ids: next.map((x) => x.id) })).catch(ctx.fail);
  };

  return (
    <section className="card">
      <h2>Mes comptes et tontines</h2>
      <p className="hint">Rangez-les avec les flèches, modifiez, archivez ou supprimez-les ici.</p>
      {!ordered.length && <p className="hint">Aucun compte pour l’instant.</p>}
      <ul className="list">
        {ordered.map((w) => (
          <li key={w.id} className={w.parent_id ? 'manage child' : 'manage'}>
            <WalletLogo small wallet={w.bank ? w : { ...w, bank: wallets.find((p) => p.id === w.parent_id)?.bank }} />
            <span className="grow">
              <strong>{w.name}{w.archived && ' (archivé)'}</strong>
              <small>{KINDS[w.kind]} · <span className="num">{format(Math.abs(balanceAt(w, operations)), w.currency)}</span>{w.tontine && (balanceAt(w, operations) < 0 ? ' à verser' : ' versé')}{!w.tontine && balanceAt(w, operations) < 0 && ' (négatif)'}</small>
            </span>
            <span className="moves">
              <button type="button" onClick={() => move(w, -1)} disabled={siblings(w)[0].id === w.id} aria-label={`Monter ${w.name}`} title="Monter"><ArrowUp size={15} /></button>
              <button type="button" onClick={() => move(w, 1)} disabled={siblings(w).at(-1).id === w.id} aria-label={`Descendre ${w.name}`} title="Descendre"><ArrowDown size={15} /></button>
            </span>
            <button type="button" className="icon-btn" onClick={() => setEditing(w)} aria-label={`Modifier ${w.name}`} title="Modifier"><Pencil size={17} /></button>
            <DeleteWallet wallet={w} ctx={ctx} className="icon-btn danger" aria-label={`Supprimer ${w.name}`} title="Supprimer"><Trash2 size={17} /></DeleteWallet>
          </li>
        ))}
      </ul>
      {editing && <WalletForm wallet={editing} ctx={ctx} onClose={() => setEditing(null)} />}
    </section>
  );
}
