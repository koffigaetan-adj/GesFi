export const COUNTRIES = { FR: 'France', TG: 'Togo', OTHER: 'Ailleurs' };
export const KINDS = { current: 'Courant', savings: 'Épargne', cash: 'Espèces', mobile: 'Mobile money' };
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
