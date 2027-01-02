// Une note reste du texte simple : le style de chaque ligne tient dans son début.
const PREFIX = { title: '# ', strong: '## ', todo: '[ ] ', done: '[x] ', bullet: '- ', number: '1. ' };
const PATTERNS = [['strong', /^## /], ['title', /^# /], ['todo', /^(\[ \] ?|☐ )/], ['done', /^(\[x\] ?|☑ )/i], ['bullet', /^[-•] /], ['number', /^\d{1,3}\. /]];

export function parseLine(raw) {
  for (const [type, pattern] of PATTERNS) {
    const found = raw.match(pattern);
    if (found) return { type, text: raw.slice(found[0].length) };
  }
  return { type: 'text', text: raw };
}
export const parseNote = (body) => body.split('\n').map(parseLine);
export const writeNote = (lines) => lines.map((l) => (PREFIX[l.type] || '') + l.text).join('\n').replace(/\s+$/, '');

/** La note telle qu'on la colle ailleurs : sans les codes de style. */
export function asText(lines) {
  const order = numbers(lines);
  const sign = { todo: '☐ ', done: '☑ ', bullet: '• ' };
  return lines.map((l, i) => (l.type === 'number' ? `${order[i]}. ` : sign[l.type] || '') + l.text.replace(/[\uE000-\uE003]/g, '')).join('\n').replace(/\s+$/, '');
}

/** Numéro de chaque ligne numérotée : la suite repart après une ligne d'un autre style. */
export function numbers(lines) {
  let n = 0;
  return lines.map((l) => (n = l.type === 'number' ? n + 1 : 0));
}
