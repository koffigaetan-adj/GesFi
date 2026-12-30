export const KINDS = { current: 'Courant', savings: 'Épargne', cash: 'Espèces', mobile: 'Mobile money', tontine: 'Tontine' };
export const INCOME_CATEGORIES = ['Salaire', 'Prime', 'Remboursement', 'Vente', 'Aide reçue', 'Autre'];
export const EXPENSE_CATEGORIES = ['Loyer', 'Courses', 'Transport', 'Factures', 'Abonnements', 'Famille', 'Santé', 'Loisirs', 'Achats', 'Frais bancaires', 'Autre'];

export function format(amount, currency = 'EUR', { sign = false } = {}) {
  return new Intl.NumberFormat('fr-FR', {
    style: 'currency',
    currency,
    maximumFractionDigits: currency === 'XOF' ? 0 : 2,
    signDisplay: sign ? 'exceptZero' : 'auto',
  }).format(amount || 0);
}

export function convert(amount, from, to, rate) {
  if (from === to) return amount;
  return from === 'EUR' ? amount * rate : amount / rate;
}

/** « 1 234,56 » → 1234.56 ; NaN si illisible. */
export function parseAmount(text) {
  const clean = String(text).replace(/\s/g, '').replace(',', '.');
  return /^-?\d+(\.\d+)?$/.test(clean) ? Math.round(Number(clean) * 100) / 100 : NaN;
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
      .reduce((s, o) => s + convert(o.amount, currencyOf[o.wallet_id], b.currency, settings.xof_per_eur), 0);
    const ratio = spent / b.amount;
    // Alerte avant le dépassement : à partir de 80 %.
    return { ...b, spent, ratio, level: ratio > 1 ? 'over' : ratio >= 0.8 ? 'near' : 'ok' };
  });
}

/** Échéances non payées en retard ou qui arrivent dans le délai de rappel. */
export function urgentInstallments({ installments, settings }, now = today()) {
  return installments.filter((i) => !i.operation_id && i.due_date <= addDays(now, settings.remind_days));
}

/** Où en est une tontine : mois payés, prochaine cotisation et mois de réception. */
export function tontineStatus(wallet, operations, now = today()) {
  const t = wallet.tontine;
  const incoming = operations.reduce((s, o) => s + Math.max(0, effect(o, wallet.id)), 0);
  const paid = Math.round((t.before * t.amount + incoming) * 100) / 100;
  const count = Math.min(t.months, Math.floor((paid + 0.001) / t.amount));
  const total = t.amount * t.months;
  const dayIn = (index) => addMonths(`${t.start}-01`, index).slice(0, 8) + String(t.day).padStart(2, '0');
  // Le jour 29 à 31 retombe sur la fin du mois quand le mois est plus court.
  const clamp = (iso) => (Number.isNaN(Date.parse(iso)) || !new Date(`${iso}T12:00:00Z`).toISOString().startsWith(iso) ? addDays(`${addMonths(`${iso.slice(0, 7)}-01`, 1)}`, -1) : iso);
  const received = t.received || operations.some((o) => o.wallet_id === wallet.id && o.kind === 'transfer');
  const takeMonth = addMonths(`${t.start}-01`, t.take - 1);
  return {
    count,
    paid,
    total,
    left: Math.max(0, Math.round((total - paid) * 100) / 100),
    nextDue: count < t.months ? clamp(dayIn(count)) : null,
    nextAmount: Math.round(((count + 1) * t.amount - paid) * 100) / 100,
    takeMonth,
    received,
    toReceive: !received && now >= takeMonth,
  };
}
