// Lecture des relevés bancaires au format CSV (séparateur, encodage et formats varient d'une banque à l'autre).

export async function readText(file) {
  const bytes = await file.arrayBuffer();
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder('windows-1252').decode(bytes);
  }
}

export function parseCsv(text) {
  const head = text.split('\n').slice(0, 20).join('\n');
  const separator = [';', '\t', ','].sort((a, b) => head.split(b).length - head.split(a).length)[0];
  const rows = [];
  let row = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < text.length; i += 1) {
    const c = text[i];
    if (quoted) {
      if (c !== '"') cell += c;
      else if (text[i + 1] === '"') { cell += '"'; i += 1; }
      else quoted = false;
    } else if (c === '"') quoted = true;
    else if (c === separator) { row.push(cell.trim()); cell = ''; }
    else if (c === '\n') { row.push(cell.trim()); rows.push(row); row = []; cell = ''; }
    else if (c !== '\r') cell += c;
  }
  row.push(cell.trim());
  rows.push(row);
  return rows.filter((r) => r.some(Boolean));
}

/** « 31/12/2026 », « 31-12-26 » ou « 2026-12-31 » → AAAA-MM-JJ, sinon null. */
export function parseDate(value = '') {
  let m = value.match(/^(\d{4})-(\d{2})-(\d{2})/);
  let parts = m && [m[1], m[2], m[3]];
  if (!parts) {
    m = value.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4}|\d{2})$/);
    parts = m && [m[3].length === 2 ? `20${m[3]}` : m[3], m[2], m[1]];
  }
  if (!parts) return null;
  const iso = `${parts[0]}-${parts[1].padStart(2, '0')}-${parts[2].padStart(2, '0')}`;
  const date = new Date(`${iso}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(iso) ? iso : null;
}

/** « -1 234,56 € », « 1,234.56 » ou « (12,00) » → nombre, sinon NaN. */
export function parseNumber(value = '') {
  let s = value.replace(/[^\d,.()+-]/g, '');
  if (!/\d/.test(s)) return NaN;
  const negative = s.includes('-') || s.startsWith('(');
  s = s.replace(/[()+-]/g, '');
  // Le dernier signe suivi d'un ou deux chiffres est la virgule ; les autres séparent les milliers.
  const decimals = s.match(/[.,](\d{1,2})$/);
  const whole = (decimals ? s.slice(0, decimals.index) : s).replace(/[.,]/g, '');
  const n = Number(`${whole}.${decimals?.[1] || 0}`);
  return negative ? -n : n;
}

/** Repère la ligne d'en-tête et propose les colonnes. */
export function guessColumns(rows) {
  const plain = (s) => s.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '');
  const at = rows.findIndex((r) => r.some((c) => plain(c).includes('date')));
  const header = rows[Math.max(at, 0)].map(plain);
  const find = (...words) => header.findIndex((h) => words.some((w) => h.includes(w)));
  return {
    start: at + 1,
    date: find('date'),
    label: find('libelle', 'label', 'description', 'intitule', 'detail'),
    amount: find('montant', 'amount'),
    debit: find('debit'),
    credit: find('credit'),
  };
}
