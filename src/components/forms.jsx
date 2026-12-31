import { useState } from 'react';
import { api } from '../lib/api.js';
import { KINDS, INCOME_CATEGORIES, EXPENSE_CATEGORIES, parseAmount, today, addMonths, format, formatDay, budgetStatus, convert, tontineDate, CURRENCIES, unit, equivalent, sureAmount } from '../lib/money.js';
import { Alert, Amount, ConfirmButton, Field, Form, Input, Segmented, Select, Sheet } from './ui.jsx';
import WalletLogo from './WalletLogo.jsx';
import MonthPicker from './MonthPicker.jsx';
import { BANKS, BANK_GROUPS } from '../data/banks.js';
import { enqueue, isOffline } from '../lib/offline.js';
import ReceiptField, { sendReceipt } from './ReceiptField.jsx';

const str = (n) => (n === null || n === undefined ? '' : String(n).replace('.', ','));
const need = (text, message = 'Montant invalide.') => {
  const n = parseAmount(text);
  if (Number.isNaN(n)) throw new Error(message);
  return n;
};

/** Options de compte, sous-comptes indentés sous leur parent. */
export function walletOptions(wallets, keep = []) {
  const visible = wallets.filter((w) => keep.includes(w.id) || (!w.archived && !w.tontine));
  const roots = visible.filter((w) => !w.parent_id || !visible.some((p) => p.id === w.parent_id));
  return roots.flatMap((r) => [
    [r.id, `${r.name} · ${unit(r.currency)}`],
    ...visible.filter((w) => w.parent_id === r.id).map((w) => [w.id, `   ↳ ${w.name} (${r.name})`]),
  ]);
}

export function WalletForm({ wallet, parent, kind, onClose, ctx }) {
  const [f, set] = useState(() => ({
    name: wallet?.name || '',
    bank: wallet?.bank || parent?.bank || '',
    currency: wallet?.currency || parent?.currency || ctx.data.settings.display_currency,
    kind: wallet?.kind || kind || (parent ? 'savings' : 'current'),
    initial_balance: str(wallet?.initial_balance ?? 0),
    goal: str(wallet?.goal),
    amount: str(wallet?.tontine?.amount),
    months: String(wallet?.tontine?.months ?? 10),
    goal_date: wallet?.goal_date || '',
    freq: wallet?.tontine?.freq || 'month',
    start: wallet?.tontine?.freq && wallet.tontine.freq !== 'month' ? today().slice(0, 7) : wallet?.tontine?.start || today().slice(0, 7),
    startDay: wallet?.tontine?.freq && wallet.tontine.freq !== 'month' ? wallet.tontine.start : today(),
    take: String(wallet?.tontine?.take ?? 1),
    day: String(wallet?.tontine?.day ?? 5),
    before: String(wallet?.tontine?.before ?? 0),
    got: wallet?.tontine?.received ? 'old' : 'no', // part ramassée : non, à verser, déjà comptée
    depositId: '',
    depositAmount: '',
    depositDate: today(),
  }));
  const isTontine = f.kind === 'tontine';
  const months = Math.min(400, Math.max(1, Number(f.months) || 1));
  const monthly = f.freq === 'month';
  const plan = { freq: f.freq, start: monthly ? f.start || today().slice(0, 7) : f.startDay || today(), day: Number(f.day) || 1 };
  const takeOptions = Array.from({ length: months }, (_, i) => [
    String(i + 1),
    formatDay(tontineDate(plan, i), monthly ? { month: 'long', year: 'numeric' } : { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }),
  ]);
  const past = Array.from({ length: months }, (_, i) => tontineDate(plan, i)).filter((d) => d < today()).length;
  // Une réception déjà enregistrée ne se redemande pas.
  const deposited = !!wallet && ctx.data.operations.some((o) => o.wallet_id === wallet.id && o.kind === 'transfer');
  const accounts = ctx.data.wallets.filter((w) => !w.tontine && !w.archived);
  const target = accounts.find((w) => w.id === f.depositId);
  const share = (parseAmount(f.amount) || 0) * months;
  const proposed = target && target.currency !== f.currency ? str(Math.round(convert(share, f.currency, target.currency, ctx.data.settings) * 100) / 100) : '';
  // Avec un historique, la devise est figée.
  const locked = !!wallet && (
    ctx.data.operations.some((o) => o.wallet_id === wallet.id || o.to_wallet_id === wallet.id) ||
    ctx.data.checks.some((c) => c.wallet_id === wallet.id)
  );
  const up = (key) => (value) => set((s) => ({ ...s, [key]: value }));
  // Choisir la banque remplit le nom, la devise et le type ; tout reste modifiable.
  const chooseBank = (id) =>
    set((s) => {
      const bank = BANKS[id];
      const untouched = !s.name || s.name === BANKS[s.bank]?.name;
      return {
        ...s,
        bank: id,
        name: untouched && bank && id !== 'autre' ? bank.name : s.name,
        currency: !locked && bank?.currency ? bank.currency : s.currency,
        kind: bank?.kind || (['cash', 'mobile'].includes(s.kind) && id !== 'autre' ? 'current' : s.kind),
      };
    });

  const tontine = () => ({
    amount: need(f.amount, 'Cotisation invalide.'),
    freq: f.freq,
    months,
    start: plan.start,
    take: Math.min(Number(f.take), months),
    day: Math.min(31, Math.max(1, Number(f.day) || 1)),
    before: Math.min(months, Math.max(0, Number(f.before) || 0)),
    received: f.got === 'old',
  });

  const save = (archived = wallet?.archived ?? false) =>
    ctx.act(async () => {
      const payload = {
        name: f.name,
        bank: isTontine ? '' : f.bank,
        kind: f.kind,
        initial_balance: isTontine ? 0 : need(f.initial_balance || '0'),
        tontine: isTontine ? tontine() : null,
        goal: f.kind === 'savings' && f.goal ? need(f.goal, 'Objectif invalide.') : null,
        goal_date: f.kind === 'savings' && f.goal ? f.goal_date || null : null,
        deposit: isTontine && f.got === 'now' && !deposited
          ? { wallet_id: f.depositId, to_amount: proposed ? need(f.depositAmount || proposed) : null, date: f.depositDate }
          : null,
      };
      if (wallet) await api('PUT', `/wallets/${wallet.id}`, { ...payload, currency: f.currency, archived });
      else await api('POST', '/wallets', { ...payload, currency: f.currency, parent_id: parent?.id ?? null });
    }, onClose);

  return (
    <Sheet title={wallet ? 'Modifier le compte' : parent ? `Sous-compte de ${parent.name}` : 'Nouveau compte'} onClose={onClose}>
      <Form onSubmit={() => save()} submit="Enregistrer">
        {!parent && !wallet?.parent_id && !isTontine && (
          <div className="bank-field">
            <WalletLogo wallet={{ name: f.name || BANKS[f.bank]?.name || '?', bank: f.bank }} />
            <Field label="Banque">
              <select value={f.bank} onChange={(e) => chooseBank(e.target.value)} required autoFocus>
                <option value="">Choisir…</option>
                {BANK_GROUPS.map((group) => (
                  <optgroup key={group.label} label={group.label}>
                    {group.banks.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
                  </optgroup>
                ))}
              </select>
            </Field>
          </div>
        )}
        <Field label="Nom du compte"><Input value={f.name} onChange={up('name')} required maxLength={60} /></Field>
        <div className="row">
          <Field label="Type"><Select value={f.kind} onChange={up('kind')} options={Object.entries(KINDS)} /></Field>
          <Field label="Devise" hint={locked ? 'Figée : le compte a un historique' : null}>
            <Select value={f.currency} onChange={up('currency')} disabled={locked} options={CURRENCIES} />
          </Field>
        </div>
        {!isTontine && (
          <Field label="Solde de départ" hint="Ce qu’il y a sur le compte avant vos premières opérations.">
            <Amount value={f.initial_balance} onChange={up('initial_balance')} signed />
          </Field>
        )}
        {isTontine && (
          <>
            <Field label="Rythme"><Select value={f.freq} onChange={up('freq')} options={[['month', 'Chaque mois'], ['week', 'Chaque semaine'], ['day', 'Chaque jour']]} /></Field>
            <div className="row">
              <Field label="Montant d’une cotisation"><Amount value={f.amount} onChange={up('amount')} required /></Field>
              <Field label="Nombre de cotisations"><Input type="number" min="1" max="400" value={f.months} onChange={up('months')} required /></Field>
            </div>
            {monthly ? (
              <div className="row">
                <div className="field">
                  <span>Premier mois</span>
                  <MonthPicker label="Premier mois" value={plan.start} onChange={up('start')} />
                </div>
                <Field label="Jour de paiement"><Input type="number" min="1" max="31" value={f.day} onChange={up('day')} required /></Field>
              </div>
            ) : (
              <Field label="Date de la première cotisation"><Input type="date" value={f.startDay} onChange={up('startDay')} required /></Field>
            )}
            {monthly ? (
              <div className="field">
                <span>Mois où je prends la somme</span>
                <MonthPicker
                  label="Mois où je prends la somme"
                  value={tontineDate(plan, Math.min(months, Number(f.take) || 1) - 1).slice(0, 7)}
                  min={plan.start}
                  max={tontineDate(plan, months - 1).slice(0, 7)}
                  onChange={(month) => {
                    const [y1, m1] = plan.start.split('-').map(Number);
                    const [y2, m2] = month.split('-').map(Number);
                    up('take')(String((y2 - y1) * 12 + (m2 - m1) + 1));
                  }}
                />
              </div>
            ) : (
              <Field label="Tour où je prends la somme"><Select value={f.take} onChange={up('take')} options={takeOptions} /></Field>
            )}
            <Field label="Cotisations déjà payées avant aujourd’hui" hint={past ? `D’après vos dates, ${past} cotisation(s) étaient prévues avant aujourd’hui.` : 'Laissez 0 si la tontine commence.'}>
              <Input type="number" min="0" max={months} value={f.before} onChange={up('before')} />
            </Field>
            {!deposited && (
              <Field label="Avez-vous déjà ramassé votre part ?">
                <Select
                  value={f.got}
                  onChange={up('got')}
                  options={[['no', 'Pas encore'], ['now', 'Oui, je la verse sur un compte'], ['old', 'Oui, et elle est déjà dans mes soldes']]}
                />
              </Field>
            )}
            {!deposited && f.got === 'now' && (
              <>
                <Field label="Sur quel compte avez-vous versé l’argent ?" hint={share ? `${format(share, f.currency)} seront ajoutés à ce compte.` : null}>
                  <Select value={f.depositId} onChange={up('depositId')} required options={[['', 'Choisir un compte…'], ...walletOptions(accounts)]} />
                </Field>
                {proposed && (
                  <Field label={`Montant arrivé sur ce compte (${unit(target.currency)})`}>
                    <Amount value={f.depositAmount} onChange={up('depositAmount')} placeholder={proposed} />
                  </Field>
                )}
                <Field label="Date de réception"><Input type="date" value={f.depositDate} onChange={up('depositDate')} max={today()} required /></Field>
              </>
            )}
          </>
        )}
        {f.kind === 'savings' && (
          <div className="row">
            <Field label="Objectif (facultatif)"><Amount value={f.goal} onChange={up('goal')} /></Field>
            <Field label="Pour quand ?"><Input type="date" value={f.goal_date} onChange={up('goal_date')} min={today()} /></Field>
          </div>
        )}
      </Form>
      {wallet && (
        <div className="danger-row">
          <button type="button" className="btn btn-quiet" onClick={() => save(!wallet.archived).catch(ctx.fail)}>
            {wallet.archived ? 'Réactiver' : 'Archiver'}
          </button>
          <DeleteWallet wallet={wallet} ctx={ctx} onDone={onClose} className="btn btn-quiet-danger">Supprimer</DeleteWallet>
        </div>
      )}
    </Sheet>
  );
}

/** Supprime un compte et son historique, après une alerte qui dit exactement ce qui part. */
export function DeleteWallet({ wallet, ctx, onDone, children, ...props }) {
  const [open, setOpen] = useState(false);
  const { wallets, operations, installments } = ctx.data;
  const own = operations.filter((o) => o.wallet_id === wallet.id || o.to_wallet_id === wallet.id);
  const transfers = own.filter((o) => o.kind === 'transfer').length;
  const paid = installments.filter((i) => own.some((o) => o.id === i.operation_id && o.wallet_id === wallet.id)).length;
  const blocked = wallets.some((w) => w.parent_id === wallet.id);
  const remove = () => ctx.act(() => api('DELETE', `/wallets/${wallet.id}?history=1`), onDone).catch(ctx.fail);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} {...props}>{children}</button>
      {open && (
        <Alert title={blocked ? 'Suppression impossible' : `Supprimer « ${wallet.name} » ?`} action={blocked ? null : 'Supprimer'} onConfirm={remove} onClose={() => setOpen(false)}>
          {blocked ? (
            <p>Ce compte a des sous-comptes (y compris archivés) : supprimez-les d’abord.</p>
          ) : (
            <>
              <p>{own.length ? `Le compte et ses ${own.length} opération(s) seront supprimés définitivement.` : 'Le compte sera supprimé définitivement.'}</p>
              {transfers > 0 && <p>Les virements avec vos autres comptes y restent, comme entrées ou sorties : leurs soldes ne changent pas.</p>}
              {paid > 0 && <p>{paid} échéance(s) payée(s) depuis ce compte redeviendront à régler.</p>}
              {own.length > 0 && <p>Pour garder l’historique, videz le compte puis archivez-le.</p>}
            </>
          )}
        </Alert>
      )}
    </>
  );
}

export function OperationForm({ operation, preset, onClose, ctx }) {
  const { wallets } = ctx.data;
  const first = walletOptions(wallets)[0]?.[0] || '';
  const [f, set] = useState(() => ({
    kind: operation?.kind || preset?.kind || 'expense',
    wallet_id: operation?.wallet_id || preset?.wallet_id || first,
    to_wallet_id: operation?.to_wallet_id || preset?.to_wallet_id || '',
    // « amount » = ce qui est saisi ; « debited » = ce qui passe sur le compte, si la devise diffère.
    amount: str(operation?.origin_amount ?? operation?.amount ?? preset?.amount),
    money: operation?.origin_currency || '', // vide : la devise du compte
    debited: operation?.origin_currency ? str(operation.amount) : '',
    to_amount: str(operation?.to_amount ?? preset?.to_amount),
    category: operation?.category || '',
    label: operation?.label || preset?.label || '',
    occurred_on: operation?.occurred_on || today(),
    fee: '',
  }));
  const up = (key) => (value) => set((s) => ({
    ...s,
    [key]: value,
    ...(key === 'kind' ? { category: '' } : {}),
    // Le montant débité saisi ne vaut plus si la somme, la devise ou le compte change.
    ...(['amount', 'money', 'wallet_id'].includes(key) ? { debited: '' } : {}),
  }));
  const from = wallets.find((w) => w.id === f.wallet_id);
  const to = wallets.find((w) => w.id === f.to_wallet_id);
  const transfer = f.kind === 'transfer';
  const [receipt, setReceipt] = useState(null); // photo choisie, envoyée après l'opération
  const cross = transfer && to && from && to.currency !== from.currency;
  const categories = f.kind === 'income' ? INCOME_CATEGORIES : EXPENSE_CATEGORIES;
  const money = (!transfer && f.money) || from?.currency;
  const foreign = !transfer && !!from && money !== from.currency;
  const converted = () => {
    const amount = parseAmount(f.amount);
    return foreign && !Number.isNaN(amount) ? Math.round(convert(amount, money, from.currency, ctx.data.settings) * 100) / 100 : '';
  };
  /** La somme qui entre ou sort réellement du compte. */
  const onAccount = () => (foreign ? parseAmount(f.debited || str(converted())) : parseAmount(f.amount));
  const keep = [operation?.wallet_id, operation?.to_wallet_id];

  const budgetHint = () => {
    const amount = onAccount();
    if (f.kind !== 'expense' || !from || !(amount > 0)) return null;
    const others = { ...ctx.data, operations: ctx.data.operations.filter((o) => o.id !== operation?.id) };
    const budget = budgetStatus(others, f.occurred_on.slice(0, 7)).find((b) => b.category === (f.category || categories[0]));
    if (!budget) return null;
    const after = budget.spent + convert(amount, from.currency, budget.currency, ctx.data.settings);
    if (after > budget.amount) return <p className="error" role="status">Avec cette dépense, le budget {budget.category} est dépassé de {format(after - budget.amount, budget.currency)}.</p>;
    return <p className="hint">Budget {budget.category} : il restera {format(budget.amount - after, budget.currency)}.</p>;
  };

  if (!first)
    return (
      <Sheet title="Nouvelle opération" onClose={onClose}>
        <p>Créez d’abord un compte : chaque entrée ou sortie est rattachée à un compte.</p>
        <button className="btn btn-primary" onClick={() => { onClose(); ctx.go('/comptes'); }}>Aller aux comptes</button>
      </Sheet>
    );

  // Grosse somme : faire confirmer la devise, sauf si elle n'a pas changé.
  const save = () => {
    const entered = parseAmount(f.amount);
    const unchanged = operation && entered === (operation.origin_amount ?? operation.amount) && money === (operation.origin_currency ?? from?.currency);
    if (entered > 0 && !unchanged && !sureAmount(entered, money, ctx.data.settings)) return undefined;
    return record();
  };

  const record = () =>
    ctx.act(async () => {
      const typed = need(f.amount);
      const amount = foreign ? need(f.debited || str(converted()), 'Montant débité invalide.') : typed;
      // Montant reçu : converti au taux des réglages tant qu'il n'est pas saisi à la main.
      const to_amount = !transfer ? null : cross ? need(f.to_amount || str(suggest()), 'Montant reçu invalide.') : amount;
      const payload = {
        ...f,
        fee: !operation && transfer && f.fee ? need(f.fee, 'Frais invalides.') : null,
        amount,
        to_amount,
        origin_amount: foreign ? typed : null,
        origin_currency: foreign ? money : null,
        to_wallet_id: transfer ? f.to_wallet_id || null : null,
        category: transfer ? '' : f.category || categories[0],
      };
      if (operation) await api('PUT', `/operations/${operation.id}`, payload);
      else {
        payload.id = crypto.randomUUID();
        try {
          await api('POST', '/operations', payload);
        } catch (err) {
          if (!isOffline(err)) throw err;
          enqueue(ctx.user.id, payload);
          return `Gardé sur cet appareil : envoi au retour du réseau${receipt ? ' (sans la photo)' : ''}`;
        }
      }
      if (receipt && f.kind === 'expense') {
        try {
          await sendReceipt(operation?.id ?? payload.id, receipt);
        } catch {
          return 'Enregistré, mais la photo n’a pas été envoyée';
        }
      }
    }, onClose);

  function suggest() {
    const amount = parseAmount(f.amount);
    if (!cross || Number.isNaN(amount)) return '';
    return Math.round(convert(amount, from.currency, to.currency, ctx.data.settings) * 100) / 100;
  }

  return (
    <Sheet title={operation ? 'Modifier l’opération' : 'Nouvelle opération'} onClose={onClose}>
      <Form onSubmit={save} submit="Enregistrer">
        <Segmented label="Type" value={f.kind} onChange={up('kind')} options={[['expense', 'Sortie'], ['income', 'Entrée'], ['transfer', 'Virement']]} />
        {transfer ? (
          <Field label={`Montant (${unit(from?.currency)})`}><Amount value={f.amount} onChange={up('amount')} required autoFocus /></Field>
        ) : (
          <div className="row">
            <Field label="Montant"><Amount value={f.amount} onChange={up('amount')} required autoFocus /></Field>
            <Field label="Devise"><Select value={money} onChange={up('money')} options={CURRENCIES} /></Field>
          </div>
        )}
        <Field label={transfer ? 'Depuis' : f.kind === 'income' ? 'Reçu sur' : 'Payé avec'}>
          <Select value={f.wallet_id} onChange={up('wallet_id')} options={walletOptions(wallets, keep)} />
        </Field>
        {from && parseAmount(f.amount) > 0 && <p className="hint num">{equivalent(parseAmount(f.amount), money, ctx.data.settings)}</p>}
        {foreign && (
          <Field
            label={`Montant ${f.kind === 'income' ? 'reçu' : 'débité'} sur ce compte (${unit(from.currency)})`}
            hint="Vide : conversion au taux des réglages. Saisissez le montant exact de votre banque si vous l’avez."
          >
            <Amount value={f.debited} onChange={up('debited')} placeholder={str(converted()) || '0,00'} />
          </Field>
        )}
        {transfer && (
          <Field label="Vers" hint="Un virement vers un compte épargne compte comme une mise de côté.">
            <Select value={f.to_wallet_id} onChange={up('to_wallet_id')} required options={[['', 'Choisir…'], ...walletOptions(wallets, keep).filter(([v]) => v !== f.wallet_id)]} />
          </Field>
        )}
        {cross && (
          <Field label={`Montant reçu (${unit(to.currency)})`} hint="Frais et taux réel compris. Vide : conversion au taux des réglages.">
            <Amount value={f.to_amount} onChange={up('to_amount')} placeholder={str(suggest()) || '0,00'} />
          </Field>
        )}
        {transfer && !operation && (
          <Field label={`Frais d’envoi ou de retrait (${unit(from?.currency)}, facultatif)`} hint="Retirés en plus du compte de départ.">
            <Amount value={f.fee} onChange={up('fee')} />
          </Field>
        )}
        {!transfer && (
          <Field label="Catégorie"><Select value={f.category || categories[0]} onChange={up('category')} options={categories.map((c) => [c, c])} /></Field>
        )}
        {budgetHint()}
        {f.kind === 'expense' && <ReceiptField operation={operation} value={receipt} onChange={setReceipt} ctx={ctx} />}
        <div className="row">
          <Field label="Libellé (facultatif)"><Input value={f.label} onChange={up('label')} maxLength={120} /></Field>
          <Field label="Date"><Input type="date" value={f.occurred_on} onChange={up('occurred_on')} max={today()} required /></Field>
        </div>
      </Form>
      {operation && (
        <div className="danger-row">
          <ConfirmButton onConfirm={() => ctx.act(() => api('DELETE', `/operations/${operation.id}`), onClose).catch(ctx.fail)}>Supprimer l’opération</ConfirmButton>
        </div>
      )}
    </Sheet>
  );
}

export function DebtForm({ debt, direction = 'owe', onClose, ctx }) {
  const owed = (debt?.direction || direction) === 'owed';
  const lines = debt ? ctx.data.installments.filter((i) => i.debt_id === debt.id) : [];
  const only = lines.length === 1 && !lines[0].operation_id ? lines[0] : null;
  const [f, set] = useState({
    label: debt?.label || '', creditor: debt?.creditor || '', note: debt?.note || '', currency: debt?.currency || 'EUR',
    amount: str(only?.amount), mode: 'total', count: '1', first: only?.due_date || today(),
    age: '', walletId: '', moved: '', date: today(),
  });
  const accounts = ctx.data.wallets.filter((w) => !w.tontine && !w.archived);
  // Une dette ancienne est déjà dans les soldes : aucun compte à toucher.
  const account = f.age === 'new' ? accounts.find((w) => w.id === f.walletId) : undefined;
  const up = (key) => (value) => set((s) => ({ ...s, [key]: value }));
  const count = Math.max(1, Math.min(120, Number.parseInt(f.count, 10) || 1));

  const schedule = () => {
    const amount = parseAmount(f.amount);
    if (Number.isNaN(amount) || amount <= 0 || !f.first) return [];
    const cents = Math.round(amount * 100);
    const unit = f.currency === 'XOF' ? 100 : 1; // pas de centimes en FCFA
    const each = f.mode === 'total' ? Math.floor(cents / count / unit) * unit : cents;
    return Array.from({ length: count }, (_, i) => ({
      due_date: addMonths(f.first, i),
      // la dernière échéance absorbe l'arrondi
      amount: (f.mode === 'total' && i === count - 1 ? cents - each * (count - 1) : each) / 100,
    }));
  };
  const plan = debt ? [] : schedule();
  // Somme passée par le compte, convertie s'il est dans l'autre devise.
  const total = plan.reduce((s, p) => s + p.amount, 0);
  const foreign = account && account.currency !== f.currency;
  const proposed = foreign && total ? str(Math.round(convert(total, f.currency, account.currency, ctx.data.settings) * 100) / 100) : '';

  const save = () => {
    if (!debt && total > 0 && !sureAmount(total, f.currency, ctx.data.settings)) return undefined;
    return record();
  };

  const record = () =>
    ctx.act(async () => {
      const base = { label: f.label, creditor: f.creditor, note: f.note };
      if (debt) {
        if (only) await api('PUT', `/installments/${only.id}`, { due_date: f.first, amount: need(f.amount) });
        return api('PUT', `/debts/${debt.id}`, base);
      }
      if (!plan.length || plan.some((p) => p.amount <= 0)) throw new Error('Montant invalide.');
      const loan = account
        ? { wallet_id: account.id, amount: foreign ? need(f.moved || proposed) : Math.round(total * 100) / 100, date: f.date }
        : null;
      return api('POST', '/debts', { ...base, direction, currency: f.currency, installments: plan, loan });
    }, onClose);

  return (
    <Sheet title={debt ? 'Modifier' : owed ? 'On me doit' : 'Nouvelle dette'} onClose={onClose}>
      <Form onSubmit={save} submit="Enregistrer">
        <Field label="Intitulé"><Input value={f.label} onChange={up('label')} required maxLength={120} autoFocus /></Field>
        <Field label={owed ? 'Qui vous doit ? (facultatif)' : 'À qui ? (facultatif)'}><Input value={f.creditor} onChange={up('creditor')} maxLength={60} /></Field>
        {only && (
          <div className="row">
            <Field label="Montant"><Amount value={f.amount} onChange={up('amount')} required /></Field>
            <Field label="Échéance"><Input type="date" value={f.first} onChange={up('first')} required /></Field>
          </div>
        )}
        {!debt && (
          <>
            <Segmented label="Saisie du montant" value={f.mode} onChange={up('mode')} options={[['total', 'Montant total'], ['each', 'Par échéance']]} />
            <div className="row">
              <Field label="Montant"><Amount value={f.amount} onChange={up('amount')} required /></Field>
              <Field label="Devise"><Select value={f.currency} onChange={up('currency')} options={CURRENCIES} /></Field>
            </div>
            {total > 0 && <p className="hint num">{equivalent(total, f.currency, ctx.data.settings)}</p>}
            <div className="row">
              <Field label="Nombre d’échéances"><Input type="number" min="1" max="120" value={f.count} onChange={up('count')} required /></Field>
              <Field label="Première échéance"><Input type="date" value={f.first} onChange={up('first')} required /></Field>
            </div>
            {plan.length > 0 && (
              <p className="hint">
                {plan.length} × {format(plan[0].amount, f.currency)}
                {plan.length > 1 && `, une par mois jusqu’au ${formatDay(plan.at(-1).due_date)}`}
              </p>
            )}
          </>
        )}
        {!debt && accounts.length > 0 && (
          <>
            <Field
              label={owed ? 'Est-ce un ancien prêt ?' : 'Est-ce une ancienne dette ?'}
              hint={f.age === 'old' ? 'Vos soldes ne changent pas.' : null}
            >
              <Select
                value={f.age}
                onChange={up('age')}
                required
                options={[['', 'Choisir…'], ['old', owed ? 'Oui, j’avais prêté avant' : 'Oui, elle date d’avant'], ['new', owed ? 'Non, je viens de prêter' : 'Non, elle est nouvelle']]}
              />
            </Field>
            {f.age === 'new' && (
              <Field label={owed ? 'D’où est sorti l’argent prêté ?' : 'Sur quel compte est arrivé l’argent ?'}>
                <Select
                  value={f.walletId}
                  onChange={up('walletId')}
                  required
                  options={[['', 'Choisir…'], ...walletOptions(accounts), ['none', owed ? 'Aucun compte (pas d’argent sorti)' : 'Aucun compte (achat à crédit)']]}
                />
              </Field>
            )}
            {account && (
              <div className="row">
                {foreign && (
                  <Field label={`Montant sur ce compte (${unit(account.currency)})`}>
                    <Amount value={f.moved} onChange={up('moved')} placeholder={proposed} />
                  </Field>
                )}
                <Field label="Date"><Input type="date" value={f.date} onChange={up('date')} max={today()} required /></Field>
              </div>
            )}
          </>
        )}
        <Field label="Note (facultatif)"><textarea value={f.note} onChange={(e) => up('note')(e.target.value)} maxLength={500} rows={2} /></Field>
      </Form>
    </Sheet>
  );
}

export function InstallmentForm({ installment, debt, onClose, ctx }) {
  const [amount, setAmount] = useState(str(installment?.amount));
  const [due, setDue] = useState(installment?.due_date || today());
  const save = () =>
    ctx.act(() => {
      const payload = { due_date: due, amount: need(amount) };
      return installment
        ? api('PUT', `/installments/${installment.id}`, payload)
        : api('POST', `/debts/${debt.id}/installments`, payload);
    }, onClose);
  return (
    <Sheet title={installment ? 'Modifier l’échéance' : 'Ajouter une échéance'} onClose={onClose}>
      <Form onSubmit={save} submit="Enregistrer">
        <div className="row">
          <Field label="Montant"><Amount value={amount} onChange={setAmount} required autoFocus /></Field>
          <Field label="Date"><Input type="date" value={due} onChange={setDue} required /></Field>
        </div>
      </Form>
      {installment && (
        <div className="danger-row">
          <ConfirmButton onConfirm={() => ctx.act(() => api('DELETE', `/installments/${installment.id}`), onClose).catch(ctx.fail)}>Supprimer l’échéance</ConfirmButton>
        </div>
      )}
    </Sheet>
  );
}

export function PayForm({ installment, debt, onClose, ctx }) {
  const { wallets, settings } = ctx.data;
  const options = walletOptions(wallets);
  const preferred = wallets.find((w) => !w.archived && !w.tontine && w.currency === debt.currency)?.id;
  const [walletId, setWallet] = useState(preferred || options[0]?.[0] || '');
  const [settled, setSettled] = useState(str(installment.amount));
  const [debited, setDebited] = useState('');
  const [paidOn, setPaidOn] = useState(today());
  const wallet = wallets.find((w) => w.id === walletId);
  const cross = wallet && wallet.currency !== debt.currency;
  const n = parseAmount(settled);
  const suggestion = cross && !Number.isNaN(n)
    ? Math.round(convert(n, debt.currency, wallet.currency, settings) * 100) / 100
    : '';

  const pay = () =>
    ctx.act(
      () =>
        api('POST', `/installments/${installment.id}/pay`, {
          wallet_id: walletId,
          paid_on: paidOn,
          settled: need(settled),
          debited: cross ? need(debited || str(suggestion)) : null,
        }),
      onClose,
    );

  return (
    <Sheet title={`${debt.direction === 'owed' ? 'Encaisser' : 'Régler'} : ${debt.label}`} onClose={onClose}>
      {!options.length ? (
        <p>Créez d’abord un compte pour ce paiement.</p>
      ) : (
        <Form onSubmit={pay} submit={debt.direction === 'owed' ? 'Confirmer la réception' : 'Confirmer le paiement'}>
          <Field label={debt.direction === 'owed' ? 'Reçu sur quel compte ?' : 'Depuis quel compte ?'}><Select value={walletId} onChange={setWallet} options={options} /></Field>
          <Field label={`Montant réglé (${unit(debt.currency)})`} hint="Moins que l’échéance : le reste reste à payer.">
            <Amount value={settled} onChange={setSettled} required />
          </Field>
          {cross && (
            <Field label={`Montant sur ce compte (${unit(wallet.currency)})`}>
              <Amount value={debited} onChange={setDebited} placeholder={str(suggestion)} />
            </Field>
          )}
          <Field label="Date du paiement"><Input type="date" value={paidOn} onChange={setPaidOn} max={today()} required /></Field>
        </Form>
      )}
    </Sheet>
  );
}
