import { useState } from 'react';
import { Pencil, Trash2 } from 'lucide-react';
import { KINDS, balanceAt, format } from '../lib/money.js';
import WalletLogo from './WalletLogo.jsx';
import Moves from './Moves.jsx';
import Blur from './Blur.jsx';
import { useHidden } from '../lib/hidden.js';
import { DeleteWallet, WalletForm } from './forms.jsx';

/** Paramétrage des comptes : c'est ici, et seulement ici, qu'on les modifie ou les supprime. */
export default function ManageWallets({ ctx }) {
  const { wallets, operations } = ctx.data;
  const [editing, setEditing] = useState(null);
  const { isHidden } = useHidden(ctx.user.id);
  const roots = wallets.filter((w) => !w.parent_id);
  const childrenOf = (r) => wallets.filter((w) => w.parent_id === r.id);
  const ordered = roots.flatMap((r) => [r, ...childrenOf(r)]);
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
              <small>{KINDS[w.kind]} · <span className="num"><Blur on={isHidden(w.id)}>{format(Math.abs(balanceAt(w, operations)), w.currency)}</Blur></span>{w.tontine && (balanceAt(w, operations) < 0 ? ' à verser' : ' versé')}{!w.tontine && balanceAt(w, operations) < 0 && ' (négatif)'}</small>
            </span>
            <Moves wallet={w} group={w.parent_id ? childrenOf(roots.find((r) => r.id === w.parent_id)) : roots} ctx={ctx} />
            <button type="button" className="icon-btn" onClick={() => setEditing(w)} aria-label={`Modifier ${w.name}`} title="Modifier"><Pencil size={17} /></button>
            <DeleteWallet wallet={w} ctx={ctx} className="icon-btn danger" aria-label={`Supprimer ${w.name}`} title="Supprimer"><Trash2 size={17} /></DeleteWallet>
          </li>
        ))}
      </ul>
      {editing && <WalletForm wallet={editing} ctx={ctx} onClose={() => setEditing(null)} />}
    </section>
  );
}
