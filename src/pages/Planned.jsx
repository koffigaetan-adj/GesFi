import { useState } from 'react';
import { Check, Pencil, Plus } from 'lucide-react';
import { api } from '../lib/api.js';
import { EXPENSE_CATEGORIES, INCOME_CATEGORIES, budgetStatus, format, formatDay, nextMonthly, parseAmount, today, convert, CURRENCIES, monthlyPlan, plannedDone, equivalent, sureAmount, addDays, WEEKDAYS } from '../lib/money.js';
import { Amount, ConfirmButton, Empty, Field, Form, Input, Segmented, Select, Sheet } from '../components/ui.jsx';
import { walletOptions } from '../components/forms.jsx';
import { HBars } from '../components/Bars.jsx';

const str = (n) => (n === null || n === undefined ? '' : String(n).replace('.', ','));
const need = (text) => {
  const n = parseAmount(text);
  if (!(n > 0)) throw new Error('Montant invalide.');
  return n;
};

const RHYTHM = { week: 'chaque semaine', month: 'chaque mois', year: 'chaque année' };
const weekdayOf = (iso) => new Date(`${iso}T12:00:00`).getDay() || 7;
/** Prochaine date (aujourd'hui compris) tombant ce jour de la semaine (1 = lundi). */
const nextWeekly = (weekday) => addDays(today(), (weekday - weekdayOf(today()) + 7) % 7);

export default function Planned({ ctx }) {
  const { recurring, wallets, settings } = ctx.data;
  const [dialog, setDialog] = useState(null);
  const byId = Object.fromEntries(wallets.map((w) => [w.id, w]));
  const budgets = budgetStatus(ctx.data);
  const plan = monthlyPlan(ctx.data);
  const main = settings.display_currency;

  const validate = (r) =>
    api('POST', `/recurring/${r.id}/confirm`, { due: r.next_due, skip: false, paid_on: r.next_due < today() ? r.next_due : today() });
  const confirm = (r) => ctx.act(() => validate(r)).catch(ctx.fail);
  const waiting = recurring.filter((r) => !plannedDone(r));
  // Une par une : si l'une est refusée, les précédentes restent validées et l'écran se remet à jour.
  const confirmAll = () =>
    ctx
      .act(async () => {
        for (const r of waiting) await validate(r);
        return `${waiting.length} opérations validées`;
      })
      .catch((err) => {
        ctx.fail(err);
        ctx.reload();
      });

  return (
    <>
      {recurring.length > 0 && (
        <section className="card forecast month-total">
          <h2>Dépenses d’office chaque mois</h2>
          <p className="big num">{format(plan.expenses, main)}</p>
          {plan.categories.length > 1 && <HBars rows={plan.categories} currency={main} />}
          {recurring.some((r) => r.freq === 'week' || r.freq === 'year') && (
            <p className="hint">Les montants annuels comptent ici pour un douzième, ceux de chaque semaine pour un mois moyen.</p>
          )}
          <dl className="pairs">
            {[
              ['Encore à valider ce mois-ci', plan.pending, true],
              ['Entrées prévues', plan.income, plan.income > 0],
              ['Mis de côté', plan.saved, plan.saved > 0],
              ['Reste après tout cela', plan.left, plan.income > 0],
            ].filter(([, , shown]) => shown).map(([label, value]) => (
              <div key={label}><dt>{label}</dt><dd className={`num ${value < 0 ? 'neg' : ''}`}>{format(value, main)}</dd></div>
            ))}
          </dl>
        </section>
      )}
      <div className="card-head">
        <h2>Ce qui revient</h2>
        <div className="head-actions">
          {waiting.length > 1 && (
            <ConfirmButton
              className="btn btn-quiet"
              title={`Valider ${waiting.length} opérations ?`}
              message={`${waiting.map((r) => r.label || r.category || 'Virement').join(', ')}. Elles seront ajoutées à vos comptes.`}
              action="Tout valider"
              onConfirm={confirmAll}
            >
              <Check size={16} />Tout valider ({waiting.length})
            </ConfirmButton>
          )}
          <button className="btn btn-primary" onClick={() => setDialog({ type: 'recurring' })}><Plus size={18} />Ajouter</button>
        </div>
      </div>
      {!recurring.length ? (
        <Empty title="Rien de répété pour l’instant">Salaire, loyer, abonnements, mise de côté : définissez-les une fois, validez-les d’un clic chaque mois.</Empty>
      ) : (
        <section className="card">
          <ul className="list">
            {recurring.map((r) => {
              const done = plannedDone(r);
              const late = r.next_due < today();
              return (
                <li key={r.id} className="planned">
                  <span className="grow">
                    <strong>{r.label || (r.kind === 'transfer' ? 'Virement' : r.category)}</strong>
                    <small>{byId[r.wallet_id]?.name} · {RHYTHM[r.freq || 'month']}</small>
                    <small className={late ? 'late' : ''}>{done ? 'Prochain : ' : late ? 'En retard · prévu le ' : 'Prévu le '}{formatDay(r.next_due, { day: 'numeric', month: 'long', ...(r.freq === 'year' ? { year: 'numeric' } : {}) })}</small>
                  </span>
                  <strong className={`num amount ${r.kind === 'income' ? 'pos' : r.kind === 'expense' ? 'neg' : ''}`}>{format(r.origin_amount ?? r.amount, r.origin_currency ?? byId[r.wallet_id]?.currency)}</strong>
                  <button className="icon-btn" aria-label="Modifier" onClick={() => setDialog({ type: 'recurring', item: r })}><Pencil size={16} /></button>
                  {!done && <button className="btn btn-quiet" onClick={() => confirm(r)}><Check size={16} />Valider</button>}
                </li>
              );
            })}
          </ul>
        </section>
      )}

      <div className="card-head section-gap">
        <h2>Budgets du mois</h2>
        <button className="btn btn-primary" onClick={() => setDialog({ type: 'budget' })}><Plus size={18} />Ajouter</button>
      </div>
      {!budgets.length ? (
        <Empty title="Aucun budget">Fixez un plafond par catégorie, par exemple pour les courses. Vous serez prévenu dès 80 %.</Empty>
      ) : (
        <section className="card">
          <ul className="list">
            {budgets.map((b) => (
              <li key={b.category}>
                <button onClick={() => setDialog({ type: 'budget', item: b })}>
                  <span className="grow">
                    <strong>{b.category}</strong>
                    <progress className={b.level} max={b.amount} value={Math.min(b.spent, b.amount)} />
                    <small className={b.level === 'over' ? 'late' : ''}>
                      {b.level === 'over' ? `Dépassé de ${format(b.spent - b.amount, b.currency)}` : `Il reste ${format(b.amount - b.spent, b.currency)}${b.level === 'near' ? (b.spent >= b.amount ? ' · plafond atteint' : ' · bientôt atteint') : ''}`}
                    </small>
                  </span>
                  <span className="num">{format(b.spent, b.currency)} / {format(b.amount, b.currency)}</span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {dialog?.type === 'recurring' && <RecurringForm item={dialog.item} ctx={ctx} onClose={() => setDialog(null)} />}
      {dialog?.type === 'budget' && <BudgetForm item={dialog.item} ctx={ctx} currency={settings.display_currency} onClose={() => setDialog(null)} />}
    </>
  );
}

function RecurringForm({ item, ctx, onClose }) {
  const { wallets, settings } = ctx.data;
  const options = walletOptions(wallets, [item?.wallet_id, item?.to_wallet_id]);
  const [f, set] = useState({
    kind: item?.kind || 'expense',
    wallet_id: item?.wallet_id || options[0]?.[0] || '',
    to_wallet_id: item?.to_wallet_id || '',
    amount: str(item?.origin_amount ?? item?.amount),
    money: item?.origin_currency || '', // vide : la devise du compte
    to_amount: str(item?.to_amount),
    category: item?.category || '',
    label: item?.label || '',
    day: String(item?.day_of_month || 1),
    freq: item?.freq || 'month',
    weekday: String(item ? weekdayOf(item.next_due) : weekdayOf(today())),
    date: item?.next_due || today(),
  });
  const up = (key) => (value) => set((s) => ({ ...s, [key]: value, ...(key === 'kind' ? { category: '' } : {}) }));
  const from = wallets.find((w) => w.id === f.wallet_id);
  const to = wallets.find((w) => w.id === f.to_wallet_id);
  const transfer = f.kind === 'transfer';
  const cross = transfer && from && to && from.currency !== to.currency;
  const categories = f.kind === 'income' ? INCOME_CATEGORIES : EXPENSE_CATEGORIES;
  const typed = parseAmount(f.amount);
  const money = (!transfer && f.money) || from?.currency;
  const foreign = !transfer && !!from && money !== from.currency;
  const onAccount = (n) => Math.round(convert(n, money, from.currency, settings) * 100) / 100;
  const suggestion = cross && typed > 0
    ? Math.round(convert(typed, from.currency, to.currency, settings) * 100) / 100
    : '';

  // Tant que le rythme et le jour ne changent pas, on garde la date déjà prévue.
  const nextDue = () => {
    const same = item && (item.freq || 'month') === f.freq;
    if (f.freq === 'year') return f.date;
    if (f.freq === 'week') return same && weekdayOf(item.next_due) === Number(f.weekday) ? item.next_due : nextWeekly(Number(f.weekday));
    return same && Number(f.day) === item.day_of_month ? item.next_due : nextMonthly(Number(f.day));
  };

  const save = () => {
    const entered = parseAmount(f.amount);
    const unchanged = item && entered === (item.origin_amount ?? item.amount) && money === (item.origin_currency ?? from?.currency);
    if (entered > 0 && !unchanged && !sureAmount(entered, money, settings)) return undefined;
    return ctx.act(() => {
      const entered = need(f.amount);
      const amount = foreign ? onAccount(entered) : entered;
      const payload = {
        kind: f.kind,
        wallet_id: f.wallet_id,
        to_wallet_id: transfer ? f.to_wallet_id : null,
        amount,
        origin_amount: foreign ? entered : null,
        origin_currency: foreign ? money : null,
        to_amount: transfer ? (cross ? need(f.to_amount || str(suggestion)) : amount) : null,
        category: transfer ? '' : f.category || categories[0],
        label: f.label,
        freq: f.freq,
        next_due: nextDue(),
        day_of_month: f.freq === 'month' ? Number(f.day) : f.freq === 'year' && item && f.date === item.next_due ? item.day_of_month : undefined,
      };
      return api(item ? 'PUT' : 'POST', item ? `/recurring/${item.id}` : '/recurring', payload);
    }, onClose);
  };

  return (
    <Sheet title={item ? 'Modifier' : 'Ça revient'} onClose={onClose}>
      {!options.length ? (
        <p>Créez d’abord un compte.</p>
      ) : (
        <Form onSubmit={save} submit="Enregistrer">
          <Segmented label="Type" value={f.kind} onChange={up('kind')} options={[['expense', 'Sortie'], ['income', 'Entrée'], ['transfer', 'Virement']]} />
          <Field label="Libellé"><Input value={f.label} onChange={up('label')} maxLength={120} placeholder="Loyer, salaire…" required /></Field>
          <div className="row">
            <Field label="Montant"><Amount value={f.amount} onChange={up('amount')} required /></Field>
            {!transfer && <Field label="Devise"><Select value={money} onChange={up('money')} options={CURRENCIES} /></Field>}
          </div>
          {typed > 0 && from && <p className="hint num">{equivalent(typed, money, settings)}</p>}
          {foreign && typed > 0 && (
            <p className="hint">Environ {format(onAccount(typed), from.currency)} sur ce compte. La conversion est refaite au taux des réglages quand vous validez.</p>
          )}
          <Field label="Rythme"><Select value={f.freq} onChange={up('freq')} options={[['week', 'Chaque semaine'], ['month', 'Chaque mois'], ['year', 'Chaque année']]} /></Field>
          {f.freq === 'month' && <Field label="Jour du mois"><Select value={f.day} onChange={up('day')} options={Array.from({ length: 31 }, (_, i) => [String(i + 1), `Le ${i === 0 ? '1er' : i + 1}`])} /></Field>}
          {f.freq === 'week' && <Field label="Jour de la semaine"><Select value={f.weekday} onChange={up('weekday')} options={WEEKDAYS.map((label, i) => [String(i + 1), label])} /></Field>}
          {f.freq === 'year' && <Field label="Prochaine échéance"><Input type="date" value={f.date} onChange={up('date')} required /></Field>}
          <Field label={transfer ? 'Depuis' : 'Compte'}><Select value={f.wallet_id} onChange={up('wallet_id')} options={options} /></Field>
          {transfer && <Field label="Vers"><Select value={f.to_wallet_id} onChange={up('to_wallet_id')} required options={[['', 'Choisir…'], ...options.filter(([v]) => v !== f.wallet_id)]} /></Field>}
          {cross && <Field label="Montant reçu"><Amount value={f.to_amount} onChange={up('to_amount')} placeholder={str(suggestion)} /></Field>}
          {!transfer && <Field label="Catégorie"><Select value={f.category || categories[0]} onChange={up('category')} options={categories.map((c) => [c, c])} /></Field>}
        </Form>
      )}
      {item && (
        <div className="danger-row">
          {!plannedDone(item) && (
            <button type="button" className="btn btn-quiet" onClick={() => ctx.act(() => api('POST', `/recurring/${item.id}/confirm`, { due: item.next_due, skip: true, paid_on: today() }), onClose).catch(ctx.fail)}>Passer cette fois</button>
          )}
          <ConfirmButton onConfirm={() => ctx.act(() => api('DELETE', `/recurring/${item.id}`), onClose).catch(ctx.fail)}>Supprimer</ConfirmButton>
        </div>
      )}
    </Sheet>
  );
}

function BudgetForm({ item, currency, ctx, onClose }) {
  const [category, setCategory] = useState(item?.category || EXPENSE_CATEGORIES[1]);
  const [amount, setAmount] = useState(str(item?.amount));
  const [unit, setUnit] = useState(item?.currency || currency);
  const save = () => ctx.act(() => api('PUT', '/budgets', { category, amount: need(amount), currency: unit }), onClose);
  return (
    <Sheet title={item ? `Budget ${item.category}` : 'Nouveau budget'} onClose={onClose}>
      <Form onSubmit={save} submit="Enregistrer">
        {!item && <Field label="Catégorie"><Select value={category} onChange={setCategory} options={EXPENSE_CATEGORIES.map((c) => [c, c])} /></Field>}
        <div className="row">
          <Field label="Plafond par mois"><Amount value={amount} onChange={setAmount} required /></Field>
          <Field label="Devise"><Select value={unit} onChange={setUnit} options={CURRENCIES} /></Field>
        </div>
      </Form>
      {item && (
        <div className="danger-row">
          <ConfirmButton onConfirm={() => ctx.act(() => api('POST', '/budgets/delete', { category: item.category }), onClose).catch(ctx.fail)}>Supprimer ce budget</ConfirmButton>
        </div>
      )}
    </Sheet>
  );
}
