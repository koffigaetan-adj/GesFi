import { useState } from 'react';
import { Pencil, Trash2 } from 'lucide-react';
import { KINDS, balanceAt, format } from '../lib/money.js';
import WalletLogo from './WalletLogo.jsx';
import { DeleteWallet, WalletForm } from './forms.jsx';

/** Paramétrage des comptes : c'est ici, et seulement ici, qu'on les modifie ou les supprime. */
export default function ManageWallets({ ctx }) {
  const { wallets, operations } = ctx.data;
  const [editing, setEditing] = useState(null);
  const roots = wallets.filter((w) => !w.parent_id);
  const ordered = roots.flatMap((r) => [r, ...wallets.filter((w) => w.parent_id === r.id)]);

  return (
    <section className="card">
      <h2>Mes comptes et tontines</h2>
      <p className="hint">Modifiez, archivez ou supprimez vos comptes ici.</p>
      {!ordered.length && <p className="hint">Aucun compte pour l’instant.</p>}
      <ul className="list">
        {ordered.map((w) => (
          <li key={w.id} className={w.parent_id ? 'manage child' : 'manage'}>
            <WalletLogo small wallet={w.bank ? w : { ...w, bank: wallets.find((p) => p.id === w.parent_id)?.bank }} />
            <span className="grow">
              <strong>{w.name}{w.archived && ' (archivé)'}</strong>
              <small>{KINDS[w.kind]} · <span className="num">{format(Math.abs(balanceAt(w, operations)), w.currency)}</span>{w.tontine && (balanceAt(w, operations) < 0 ? ' à verser' : ' versé')}{!w.tontine && balanceAt(w, operations) < 0 && ' (négatif)'}</small>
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
