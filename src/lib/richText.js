// Gras, italique, souligné et barré sont notés par des caractères invisibles de la zone privée d'Unicode :
// impossibles à taper, donc jamais confondus avec le texte. Aucun HTML n'est enregistré.
export const STYLES = ['bold', 'italic', 'underline', 'strikeThrough'];
const MARKS = ['\uE000', '\uE001', '\uE002', '\uE003'];
const TAGS = { B: 0, STRONG: 0, I: 1, EM: 1, U: 2, S: 3, STRIKE: 3, DEL: 3 };
const ELEMENTS = ['b', 'i', 'u', 's'];

export const plain = (text) => text.replace(/[\uE000-\uE003]/g, '');

/** « texte à marques » → morceaux { text, on: [gras, italique, souligné, barré] }. */
export function toRuns(text) {
  const runs = [];
  let on = [false, false, false, false];
  for (const part of text.split(/([\uE000-\uE003])/)) {
    const mark = MARKS.indexOf(part);
    if (mark >= 0) on = on.map((v, i) => (i === mark ? !v : v));
    else if (part) runs.push({ text: part, on });
  }
  return runs;
}

export function fromRuns(runs) {
  let out = '';
  let on = [false, false, false, false];
  for (const run of runs) {
    if (!run.text) continue;
    out += MARKS.filter((_, i) => run.on[i] !== on[i]).join('') + run.text;
    on = run.on;
  }
  return out + MARKS.filter((_, i) => on[i]).join('');
}

/** Coupe en deux à la position « at », comptée en caractères visibles. */
export function splitAt(text, at) {
  const before = [];
  const after = [];
  let seen = 0;
  for (const run of toRuns(text)) {
    const take = Math.max(0, Math.min(run.text.length, at - seen));
    seen += run.text.length;
    before.push({ ...run, text: run.text.slice(0, take) });
    after.push({ ...run, text: run.text.slice(take) });
  }
  return [fromRuns(before), fromRuns(after)];
}
export const join = (a, b) => fromRuns([...toRuns(a), ...toRuns(b)]);

/** Écrit la ligne dans la page avec de vraies balises, sans jamais interpréter le texte. */
export function fill(element, text) {
  element.replaceChildren(...toRuns(text).map((run) =>
    ELEMENTS.reduceRight((node, tag, i) => {
      if (!run.on[i]) return node;
      const wrap = document.createElement(tag);
      wrap.append(node);
      return wrap;
    }, document.createTextNode(run.text))));
}

/** Relit la ligne affichée, quelles que soient les balises posées par le navigateur. */
export function read(element) {
  const runs = [];
  const walk = (node, on) => {
    if (node.nodeType === Node.TEXT_NODE) {
      runs.push({ text: node.data.replace(/\u00a0/g, ' ').replace(/[\n\uE000-\uE003]/g, ''), on });
      return;
    }
    const next = [...on];
    if (node !== element) {
      if (node.nodeName in TAGS) next[TAGS[node.nodeName]] = true;
      const { fontWeight, fontStyle, textDecorationLine, textDecoration } = node.style || {};
      if (fontWeight) next[0] = fontWeight === 'bold' || Number(fontWeight) >= 600;
      if (fontStyle) next[1] = fontStyle === 'italic';
      const line = textDecorationLine || textDecoration || '';
      if (line.includes('underline')) next[2] = true;
      if (line.includes('line-through')) next[3] = true;
    }
    node.childNodes.forEach((child) => walk(child, next));
  };
  walk(element, [false, false, false, false]);
  return fromRuns(runs);
}

/** Début et fin de la sélection dans la ligne, en caractères visibles. */
export function selectionIn(element) {
  const selection = getSelection();
  if (!selection.rangeCount || !element.contains(selection.anchorNode)) return [0, 0];
  const range = selection.getRangeAt(0);
  const offset = (node, at) => {
    const before = document.createRange();
    before.selectNodeContents(element);
    before.setEnd(node, at);
    return before.toString().length;
  };
  return [offset(range.startContainer, range.startOffset), offset(range.endContainer, range.endOffset)];
}

export function placeCaret(element, at) {
  element.focus();
  const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
  let node = walker.nextNode();
  let left = at;
  while (node && left > node.data.length) {
    left -= node.data.length;
    node = walker.nextNode();
  }
  getSelection().collapse(node || element, node ? left : 0);
}
