export const KINDS = { current: 'Courant', savings: 'Épargne', cash: 'Espèces', mobile: 'Mobile money', tontine: 'Tontine' };
export const INCOME_CATEGORIES = ['Salaire', 'Prime', 'Remboursement', 'Vente', 'Aide reçue', 'Emprunt', 'Autre'];
export const EXPENSE_CATEGORIES = ['Loyer', 'Courses', 'Transport', 'Factures', 'Abonnements', 'Famille', 'Santé', 'Loisirs', 'Achats', 'Frais bancaires', 'Prêt', 'Autre'];

// Ordre d'affichage des devises : euro, franc CFA, dollar.
export const CURRENCIES = [['EUR', 'Euro (€)'], ['XOF', 'Franc CFA'], ['USD', 'Dollar américain ($)']];
export const unit = (currency) => ({ XOF: 'FCFA', USD: '$' })[currency] || '€';

export function format(amount, currency = 'EUR', { sign = false } = {}) {
  return new Intl.NumberFormat('fr-FR', {
    style: 'currency',
    currency,
    currencyDisplay: currency === 'USD' ? 'narrowSymbol' : 'symbol',
    maximumFractionDigits: currency === 'XOF' ? 0 : 2,
    signDisplay: sign ? 'exceptZero' : 'auto',
  }).format(amount || 0);
}

/** Conversion en passant par l'euro, aux taux des réglages. */
export function convert(amount, from, to, settings) {
  if (from === to) return amount;
  const perEuro = { EUR: 1, XOF: settings.xof_per_eur, USD: settings.usd_per_eur };
  return (amount / perEuro[from]) * perEuro[to];
}

/** « 1 234,56 » → 1234.56 ; NaN si illisible. */
/** Ne garde d'une saisie que des chiffres, une virgule et, si permis, un signe moins. */
export function cleanAmount(text, { signed = false, decimals = 2 } = {}) {
  let s = String(text).replace(/[^\d.,-]/g, '');
  const sign = signed && s.includes('-') ? '-' : '';
  s = s.replace(/-/g, '');
  const marks = s.match(/[.,]/g) || [];
  if (!marks.length) return sign + s;
  // « 1.234,56 » collé : le dernier signe est la virgule. Deux fois le même signe : on garde le premier.
  const at = new Set(marks).size > 1 ? Math.max(s.lastIndexOf(','), s.lastIndexOf('.')) : s.search(/[.,]/);
  const whole = s.slice(0, at).replace(/[.,]/g, '') || '0';
  return sign + whole + s[at] + s.slice(at + 1).replace(/[.,]/g, '').slice(0, decimals);
}

export function parseAmount(text) {
  const clean = String(text).replace(/\s/g, '').replace(',', '.');
  return /^-?\d+(\.\d*)?$/.test(clean) ? Math.round(Number(clean) * 100) / 100 : NaN;
}

export const today = () => new Date().toLocaleDateString('sv-SE');
export const addDays = (iso, n) => {
  const d = new Date(`${iso}T12:00:00`);
  d.setDate(d.getDate() + n);
  return d.toLocaleDateString('sv-SE');
};
export const addMonths = (iso, n) => {
  const [y, m, d] = iso.split('-').map(Number);
  const last = new Date(y, m + n, 0).getDate();
  return new Date(y, m - 1 + n, Math.min(d, last), 12).toLocaleDateString('sv-SE');
};
export const monthOption = (month) => [month, formatDay(`${month}-01`, { month: 'long', year: 'numeric' })];
export const formatDay = (iso, options = { day: 'numeric', month: 'short', year: 'numeric' }) =>
  new Intl.DateTimeFormat('fr-FR', options).format(new Date(`${iso}T12:00:00`));

/** Effet d'une opération sur un compte donné. */
export function effect(op, walletId) {
  if (op.to_wallet_id === walletId) return op.to_amount;
  if (op.wallet_id !== walletId) return 0;
  return op.kind === 'income' || op.kind === 'adjustment' ? op.amount : -op.amount;
}

export function balanceAt(wallet, operations, date = today()) {
  let total = wallet.initial_balance;
  for (const op of operations) if (op.occurred_on <= date) total += effect(op, wallet.id);
  return Math.round(total * 100) / 100;
}

/** Dates des 11 derniers vendredis + aujourd'hui, à partir du début de l'historique. */
export function weeklyDates(wallets, operations) {
  const now = today();
  const starts = [
    ...wallets.map((w) => new Date(w.created_at).toLocaleDateString('sv-SE')),
    ...operations.map((o) => o.occurred_on),
  ].sort();
  const start = starts[0] || now;
  const back = (new Date(`${now}T12:00:00`).getDay() + 2) % 7 || 7;
  const dates = [now];
  for (let d = addDays(now, -back); dates.length < 12 && d >= start; d = addDays(d, -7)) dates.unshift(d);
  return dates;
}

export function download(name, content, type) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([content], { type }));
  a.download = name;
  a.click();
  URL.revokeObjectURL(a.href);
}

export const WEEKDAYS = ['Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi', 'Dimanche'];

/** Dernière et prochaine date prévues pour le pointage (null si aucun rappel). */
export function checkSchedule({ check_frequency: frequency, check_day: day }, now = today()) {
  if (frequency === 'off') return null;
  if (frequency === 'weekly') {
    const weekday = new Date(`${now}T12:00:00`).getDay() || 7;
    const last = addDays(now, -((weekday - day + 7) % 7));
    return { last, next: addDays(last, 7) };
  }
  // Mensuel : le 31 devient le dernier jour des mois plus courts.
  const inMonth = (offset) => {
    const [y, m] = now.split('-').map(Number);
    const length = new Date(y, m + offset, 0).getDate();
    return new Date(y, m - 1 + offset, Math.min(day, length), 12).toLocaleDateString('sv-SE');
  };
  const offset = inMonth(0) <= now ? 0 : -1;
  return { last: inMonth(offset), next: inMonth(offset + 1) };
}

/** À faire : une échéance de pointage est passée sans qu'aucun solde n'ait été saisi. */
export function checkDue(settings, wallets, checks, now = today()) {
  const schedule = checkSchedule(settings, now);
  if (!schedule) return false;
  // Pas de rappel pour une date antérieure au premier compte.
  const tracked = wallets.some((w) => !w.archived && new Date(w.created_at).toLocaleDateString('sv-SE') <= schedule.last);
  // Un pointage fait jusqu'à deux jours en avance compte.
  return tracked && !checks.some((c) => c.checked_on >= addDays(schedule.last, -2));
}

/** Prochaine date (aujourd'hui compris) tombant ce jour du mois. */
export function nextMonthly(day, now = today()) {
  const [y, m] = now.split('-').map(Number);
  const at = (offset) => new Date(y, m - 1 + offset, Math.min(day, new Date(y, m + offset, 0).getDate()), 12).toLocaleDateString('sv-SE');
  return at(0) >= now ? at(0) : at(1);
}

/** Dépensé ce mois-ci face à chaque plafond, dans la devise du budget. */
export function budgetStatus({ budgets, operations, wallets, settings }, month = today().slice(0, 7)) {
  const currencyOf = Object.fromEntries(wallets.map((w) => [w.id, w.currency]));
  return budgets.map((b) => {
    const spent = operations
      .filter((o) => o.kind === 'expense' && o.category === b.category && o.occurred_on.startsWith(month))
      .reduce((s, o) => s + convert(o.amount, currencyOf[o.wallet_id], b.currency, settings), 0);
    const ratio = spent / b.amount;
    // Alerte avant le dépassement : à partir de 80 %.
    return { ...b, spent, ratio, level: ratio > 1 ? 'over' : ratio >= 0.8 ? 'near' : 'ok' };
  });
}

/** Échéances non payées en retard ou qui arrivent dans le délai de rappel. */
export function urgentInstallments({ installments, settings }, now = today()) {
  return installments.filter((i) => !i.operation_id && i.due_date <= addDays(now, settings.remind_days));
}

/**
 * Argent réellement à vous sur un compte. Après réception d'une tontine, la somme est sur le compte
 * où vous l'avez déposée ; ce qui reste à verser est une dette, pas un solde négatif.
 */
export function heldBalance(wallet, operations, date) {
  const balance = balanceAt(wallet, operations, date);
  return wallet.tontine ? Math.max(0, balance) : balance;
}
export const tontineOwed = (wallet, operations) => (wallet.tontine ? Math.max(0, -balanceAt(wallet, operations)) : 0);

/** Date de la cotisation n° index (à partir de 0) d'une tontine. */
export function tontineDate(t, index) {
  if (t.freq === 'week' || t.freq === 'day') return addDays(t.start, index * (t.freq === 'week' ? 7 : 1));
  // Au mois : le jour 29 à 31 retombe sur la fin du mois quand le mois est plus court.
  const month = addMonths(`${t.start}-01`, index);
  const [y, mo] = month.split('-').map(Number);
  return `${month.slice(0, 8)}${String(Math.min(t.day, new Date(y, mo, 0).getDate())).padStart(2, '0')}`;
}

/** Où en est une tontine : cotisations payées, prochaine échéance et tour de réception. */
export function tontineStatus(wallet, operations, now = today()) {
  const t = wallet.tontine;
  const incoming = operations.reduce((s, o) => s + Math.max(0, effect(o, wallet.id)), 0);
  const paid = Math.round((t.before * t.amount + incoming) * 100) / 100;
  const count = Math.min(t.months, Math.floor((paid + 0.001) / t.amount));
  const total = t.amount * t.months;
  const received = t.received || operations.some((o) => o.wallet_id === wallet.id && o.kind === 'transfer');
  const takeDate = tontineDate(t, t.take - 1);
  const monthly = !t.freq || t.freq === 'month';
  return {
    count,
    paid,
    total,
    left: Math.max(0, Math.round((total - paid) * 100) / 100),
    nextDue: count < t.months ? tontineDate(t, count) : null,
    nextAmount: Math.round(((count + 1) * t.amount - paid) * 100) / 100,
    takeDate,
    takeLabel: monthly ? `en ${formatDay(takeDate, { month: 'long', year: 'numeric' })}` : `le ${formatDay(takeDate)}`,
    received,
    toReceive: !received && now >= (monthly ? `${takeDate.slice(0, 7)}-01` : takeDate),
  };
}

/** Ce qu'il faut mettre de côté chaque mois pour atteindre un objectif daté. */
export function goalPlan(wallet, balance, now = today()) {
  if (!wallet.goal || !wallet.goal_date || balance >= wallet.goal) return null;
  const [y1, m1] = now.split('-').map(Number);
  const [y2, m2] = wallet.goal_date.split('-').map(Number);
  const months = Math.max(1, (y2 - y1) * 12 + (m2 - m1));
  return { perMonth: Math.ceil((wallet.goal - balance) / months), months, late: wallet.goal_date < now };
}

// À partir de cette somme (en euros), on fait confirmer : une devise oubliée change tout.
const LARGE = 5000;
export const isLarge = (amount, currency, settings) => convert(amount, currency, 'EUR', settings) >= LARGE;
/** « ≈ 32 798 F CFA » : la somme saisie, relue dans l'autre monnaie. */
export function equivalent(amount, currency, settings) {
  if (!(amount > 0)) return null;
  const other = currency === 'EUR' ? 'XOF' : 'EUR';
  return `${format(amount, currency)} ≈ ${format(convert(amount, currency, other, settings), other)}`;
}
/** Question posée avant d'enregistrer une grosse somme ; faux si la personne renonce. */
export const sureAmount = (amount, currency, settings) =>
  !isLarge(amount, currency, settings) || window.confirm(`${equivalent(amount, currency, settings)}\n\nC’est un gros montant. La devise est-elle la bonne ?`);

/** Nombre de passages d'une opération prévue jusqu'à la date « end ». */
export function occurrences(r, end) {
  if (r.next_due > end) return 0;
  if (r.freq !== 'week') return 1;
  return 1 + Math.floor((new Date(`${end}T12:00:00`) - new Date(`${r.next_due}T12:00:00`)) / (7 * 86400000));
}
/** Déjà réglé pour la période : la semaine qui vient, sinon le mois en cours. */
export const plannedDone = (r, now = today()) =>
  r.freq === 'week' ? r.next_due > addDays(now, 6) : r.next_due.slice(0, 7) > now.slice(0, 7);
// Part mensuelle d'un montant selon son rythme.
const PER_MONTH = { week: 52 / 12, month: 1, year: 1 / 12 };

/** Ce qui revient chaque mois, dans la devise d'affichage : sorties (détaillées), entrées, mises de côté. */
export function monthlyPlan({ recurring, wallets, settings }, month = today().slice(0, 7)) {
  const main = settings.display_currency;
  const byId = Object.fromEntries(wallets.map((w) => [w.id, w]));
  const plan = { expenses: 0, income: 0, saved: 0, pending: 0 };
  const byCategory = {};
  for (const r of recurring) {
    const from = byId[r.wallet_id];
    const once = convert(r.origin_amount ?? r.amount, r.origin_currency ?? from.currency, main, settings);
    const value = once * PER_MONTH[r.freq || 'month'];
    if (r.kind === 'income') plan.income += value;
    else if (r.kind === 'expense') {
      plan.expenses += value;
      byCategory[r.category] = (byCategory[r.category] || 0) + value;
      // Pas encore validé pour ce mois-ci (ou en retard).
      plan.pending += once * occurrences(r, addDays(addMonths(`${month}-01`, 1), -1));
    } else if (byId[r.to_wallet_id]?.kind === 'savings' && from.kind !== 'savings') plan.saved += value;
  }
  plan.left = plan.income - plan.expenses - plan.saved;
  plan.categories = Object.entries(byCategory).map(([label, value]) => ({ label, value })).sort((a, b) => b.value - a.value);
  return plan;
}

/** Argent disponible attendu à la fin du mois : soldes courants, plus ce qui est prévu, moins ce qui est dû. */
export function monthForecast(data, now = today()) {
  const { wallets, operations, debts, installments, recurring, settings } = data;
  const main = settings.display_currency;
  const inMain = (n, currency) => convert(n, currency, main, settings);
  const end = addDays(addMonths(`${now.slice(0, 7)}-01`, 1), -1);
  const byId = Object.fromEntries(wallets.map((w) => [w.id, w]));
  const spendable = (w) => w && !w.archived && !['savings', 'tontine'].includes(w.kind);
  const lines = { available: 0, income: 0, expenses: 0, debts: 0, owed: 0, tontines: 0 };

  for (const w of wallets.filter(spendable)) lines.available += inMain(balanceAt(w, operations, now), w.currency);
  for (const r of recurring.filter((x) => x.next_due <= end)) {
    const from = byId[r.wallet_id];
    const to = byId[r.to_wallet_id];
    // Prévu dans une autre devise : on convertit la somme d'origine au taux du jour.
    const times = occurrences(r, end);
    const planned = () => times * inMain(r.origin_amount ?? r.amount, r.origin_currency ?? from.currency);
    if (r.kind === 'income' && spendable(from)) lines.income += planned();
    if (r.kind === 'expense' && spendable(from)) lines.expenses += planned();
    // Mettre de côté retire de l'argent disponible ; les tontines sont comptées à part.
    if (r.kind === 'transfer' && spendable(from) && to?.kind === 'savings') lines.expenses += times * inMain(r.amount, from.currency);
    if (r.kind === 'transfer' && !spendable(from) && from?.kind === 'savings' && spendable(to)) lines.income += times * inMain(r.to_amount, to.currency);
  }
  const debtOf = Object.fromEntries(debts.map((d) => [d.id, d]));
  for (const i of installments.filter((x) => !x.operation_id && x.due_date <= end)) {
    const d = debtOf[i.debt_id];
    lines[d.direction === 'owed' ? 'owed' : 'debts'] += inMain(i.amount, d.currency);
  }
  for (const w of wallets.filter((x) => x.tontine && !x.archived)) {
    const t = tontineStatus(w, operations, now);
    for (let n = t.count; n < w.tontine.months && tontineDate(w.tontine, n) <= end; n += 1)
      lines.tontines += inMain(n === t.count ? t.nextAmount : w.tontine.amount, w.currency);
    if (!t.received && t.takeDate <= end) lines.tontines -= inMain(t.total, w.currency);
  }
  lines.end = lines.available + lines.income - lines.expenses - lines.debts + lines.owed - lines.tontines;
  return lines;
}
