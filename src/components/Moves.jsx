import { ArrowDown, ArrowUp } from 'lucide-react';
import { api } from '../lib/api.js';

/** Échange deux comptes voisins : un sous-compte reste toujours sous son compte. */
function swapped(wallets, a, b) {
  const swap = (group) => group.map((x) => (x.id === a.id ? b : x.id === b.id ? a : x));
  const roots = wallets.filter((w) => !w.parent_id);
  const childrenOf = (r) => wallets.filter((w) => w.parent_id === r.id);
  return (a.parent_id ? roots : swap(roots)).flatMap((r) => [r, ...(r.id === a.parent_id ? swap(childrenOf(r)) : childrenOf(r))]);
}

/** Flèches « monter » et « descendre » ; « group » est la liste des voisins affichés. */
export default function Moves({ wallet, group, ctx }) {
  const at = group.findIndex((w) => w.id === wallet.id);
  const move = (step) =>
    ctx
      .act(() => api('PUT', '/wallets/order', { ids: swapped(ctx.data.wallets, wallet, group[at + step]).map((w) => w.id) }))
      .catch(ctx.fail);
  return (
    <span className="moves">
      <button type="button" onClick={() => move(-1)} disabled={at === 0} aria-label={`Monter ${wallet.name}`} title="Monter"><ArrowUp size={15} /></button>
      <button type="button" onClick={() => move(1)} disabled={at === group.length - 1} aria-label={`Descendre ${wallet.name}`} title="Descendre"><ArrowDown size={15} /></button>
    </span>
  );
}
