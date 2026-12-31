import { ArrowDownLeft, ArrowLeftRight, ArrowUpRight, Scale } from 'lucide-react';
import { effect, format, formatDay } from '../lib/money.js';

const ICONS = { income: ArrowDownLeft, expense: ArrowUpRight, transfer: ArrowLeftRight, adjustment: Scale };

/** Liste d'opérations. Avec walletId, les montants sont vus depuis ce compte. */
export function OperationList({ operations, wallets, walletId, onSelect }) {
  const byId = Object.fromEntries(wallets.map((w) => [w.id, w]));
  return (
    <ul className="list">
      {operations.map((op) => {
        const from = byId[op.wallet_id];
        const to = byId[op.to_wallet_id];
        // La somme d'une tontine que l'on reçoit est un ajout ; une cotisation n'est pas une perte.
        const received = op.kind === 'transfer' && !!from?.tontine;
        const contribution = op.kind === 'transfer' && !!to?.tontine;
        const Icon = received ? ArrowDownLeft : ICONS[op.kind];
        let signed = walletId ? effect(op, walletId) : op.kind === 'expense' ? -op.amount : op.amount;
        let currency = (walletId ? byId[walletId] : from)?.currency;
        if (received && (!walletId || walletId === op.wallet_id)) {
          signed = walletId ? op.amount : op.to_amount;
          currency = walletId ? from.currency : to?.currency;
        }
        const neutral = (!walletId && op.kind === 'transfer' && !received) || (contribution && walletId === op.to_wallet_id);
        return (
          <li key={op.id}>
            <button onClick={() => onSelect?.(op)}>
              <span className={`badge ${received ? 'income' : op.kind}`}><Icon size={17} /></span>
              <span className="grow">
                <strong>{op.label || (op.kind === 'transfer' ? 'Virement' : op.category)}</strong>
                <small>{formatDay(op.occurred_on)} · {received ? `Déposé sur ${to?.name}` : `${from?.name}${to ? ` → ${to.name}` : ''}`}{op.origin_currency ? ` · ${format(op.origin_amount, op.origin_currency)}` : ''}</small>
              </span>
              <span className={`num ${neutral ? '' : signed > 0 ? 'pos' : 'neg'}`}>
                {format(neutral ? Math.abs(signed) : signed, currency, { sign: !neutral })}
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}
