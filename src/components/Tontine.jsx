import { useState } from 'react';
import { api } from '../lib/api.js';
import { convert, format, formatDay, parseAmount, today, tontineStatus } from '../lib/money.js';
import { Amount, Field, Form, Input, Select, Sheet } from './ui.jsx';
import { walletOptions } from './forms.jsx';

const str = (n) => String(n).replace('.', ',');

/** Résumé d'une tontine dans la fiche du compte, avec ses deux actions. */
export default function Tontine({ wallet, ctx, onPay, onReceive }) {
  const t = tontineStatus(wallet, ctx.data.operations);
  const usable = ctx.data.wallets.some((w) => !w.archived && !w.tontine);
  return (
    <div className="tontine">
      <dl className="pairs">
        <div><dt>Payé</dt><dd className="num">{format(t.paid, wallet.currency)} ({t.count} / {wallet.tontine.months})</dd></div>
        <div><dt>Reste à payer</dt><dd className="num">{format(t.left, wallet.currency)}</dd></div>
        <div><dt>{t.received ? 'Somme reçue' : 'Je reçois'}</dt><dd className="num">{format(t.total, wallet.currency)}{t.received ? '' : ` ${t.takeLabel}`}</dd></div>
        {t.nextDue && <div><dt>Prochaine cotisation</dt><dd>{formatDay(t.nextDue)}</dd></div>}
      </dl>
      {t.received && !ctx.data.operations.some((o) => o.wallet_id === wallet.id && o.kind === 'transfer') && (
        <p className="hint">
          Vous avez indiqué avoir déjà ramassé votre part, sans dire sur quel compte.{' '}
          <button type="button" className="link" onClick={() => ctx.go('/reglages')}>La verser sur un compte (Réglages, crayon)</button>
        </p>
      )}
      {usable ? (
        <div className="row">
          {t.nextDue && <button type="button" className="btn btn-primary" onClick={onPay}>Payer la cotisation</button>}
          {!t.received && <button type="button" className="btn btn-quiet" onClick={onReceive}>J’ai reçu ma part</button>}
        </div>
      ) : (
        <p className="hint">Ajoutez d’abord un compte d’où partent les cotisations.</p>
      )}
    </div>
  );
}

/** Saisie d'une cotisation ou de la somme reçue : montant, compte et date. */
export function TontineMoney({ wallet, mode, ctx, onClose }) {
  const receive = mode === 'receive';
  const t = tontineStatus(wallet, ctx.data.operations);
  const usable = ctx.data.wallets.filter((w) => !w.tontine);
  const [amount, setAmount] = useState(str(receive ? t.total : t.nextAmount));
  const [accountId, setAccountId] = useState('');
  const [converted, setConverted] = useState('');
  const [date, setDate] = useState(today());
  const account = usable.find((w) => w.id === accountId);
  const foreign = account && account.currency !== wallet.currency;
  const unit = (currency) => (currency === 'XOF' ? 'FCFA' : '€');

  // Montant dans la devise du compte, proposé au taux des réglages et modifiable.
  const propose = (value, id) => {
    const target = usable.find((w) => w.id === id);
    const n = parseAmount(value);
    if (!target || target.currency === wallet.currency || Number.isNaN(n)) return setConverted('');
    setConverted(str(Math.round(convert(n, wallet.currency, target.currency, ctx.data.settings.xof_per_eur) * 100) / 100));
  };

  const save = () =>
    ctx.act(async () => {
      const value = parseAmount(amount);
      const other = foreign ? parseAmount(converted) : value;
      if (!(value > 0) || !(other > 0)) throw new Error('Montant invalide.');
      await api('POST', '/operations', {
        kind: 'transfer',
        wallet_id: receive ? wallet.id : accountId,
        to_wallet_id: receive ? accountId : wallet.id,
        amount: receive ? value : other,
        to_amount: receive ? other : value,
        category: '',
        label: `${receive ? 'Tontine reçue :' : 'Cotisation'} ${wallet.name}`.slice(0, 120),
        occurred_on: date,
      });
    }, onClose);

  return (
    <Sheet title={receive ? 'J’ai reçu ma tontine' : 'Payer la cotisation'} onClose={onClose}>
      <Form onSubmit={save} submit="Enregistrer">
        <Field label={`${receive ? 'Ma part reçue' : 'Montant payé'} (${unit(wallet.currency)})`}>
          <Amount value={amount} onChange={(v) => { setAmount(v); propose(v, accountId); }} required />
        </Field>
        <Field label={receive ? 'Où avez-vous versé l’argent ?' : 'Payé depuis le compte'}>
          <Select value={accountId} onChange={(v) => { setAccountId(v); propose(amount, v); }} required options={[['', 'Choisir un compte…'], ...walletOptions(usable)]} />
        </Field>
        {foreign && (
          <Field label={`${receive ? 'Montant arrivé sur ce compte' : 'Montant débité de ce compte'} (${unit(account.currency)})`}>
            <Amount value={converted} onChange={setConverted} required />
          </Field>
        )}
        {receive && (
          <p className="hint">
            La somme s’ajoute à ce compte.{t.left > 0 ? ` Il vous restera ${format(t.left, wallet.currency)} à verser à la tontine.` : ''}
          </p>
        )}
        <Field label="Date"><Input type="date" value={date} onChange={setDate} max={today()} required /></Field>
      </Form>
    </Sheet>
  );
}
