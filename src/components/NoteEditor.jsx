import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Bold, Heading1, Heading2, Italic, List, ListOrdered, ListTodo, Strikethrough, Type, Underline } from 'lucide-react';
import { asText, numbers, parseLine } from '../lib/noteLines.js';
import { STYLES, fill, join, placeCaret, plain, read, splitAt } from '../lib/richText.js';

const BLOCKS = [
  ['todo', 'Cases à cocher', ListTodo],
  ['title', 'Titre', Heading1],
  ['strong', 'Sous-titre', Heading2],
  ['bullet', 'Liste à puces', List],
  ['number', 'Liste numérotée', ListOrdered],
];
const INLINE = [['bold', 'Gras', Bold], ['italic', 'Italique', Italic], ['underline', 'Souligné', Underline], ['strikeThrough', 'Barré', Strikethrough]];
const CHECK = ['todo', 'done'];
const LISTS = ['todo', 'done', 'bullet', 'number'];
const TICK = 34; // largeur de la zone du rond à cocher, en pixels

const length = (line) => plain(line.text).length;

/*
 * Toute la note est un seul champ modifiable : la sélection passe librement d'une ligne à l'autre.
 * Chaque ligne est un bloc ; ronds, puces et numéros sont dessinés par la feuille de style.
 */
const drawn = (root) => [...root.childNodes].map((n) => ({ type: n.dataset?.type || 'text', text: read(n) }));
const same = (a, b) => a.length === b.length && a.every((l, i) => l.type === b[i].type && l.text === b[i].text);

function render(root, lines) {
  root.replaceChildren(...lines.map((line) => {
    const block = document.createElement('div');
    block.className = 'line';
    block.dataset.type = line.type;
    fill(block, line.text);
    if (!block.textContent) block.append(document.createElement('br'));
    return block;
  }));
}

/** Numéros des listes et texte d'invite, que le navigateur ne tient pas à jour seul. */
function decorate(root, lines) {
  const order = numbers(lines);
  [...root.children].forEach((block, i) => {
    if (order[i]) block.dataset.n = `${order[i]}.`;
    else delete block.dataset.n;
  });
  root.dataset.empty = lines.length === 1 && !lines[0].text && lines[0].type === 'text';
}

/** Un point de la sélection → numéro de ligne et nombre de caractères avant lui. */
function locate(root, node, offset) {
  const blocks = root.childNodes;
  if (node === root) {
    if (offset < blocks.length) return { i: offset, at: 0 };
    return { i: blocks.length - 1, at: blocks[blocks.length - 1]?.textContent.length || 0 };
  }
  let block = node;
  while (block.parentNode !== root) block = block.parentNode;
  const before = document.createRange();
  before.selectNodeContents(block);
  before.setEnd(node, offset);
  return { i: [...blocks].indexOf(block), at: before.toString().length };
}

function selected(root) {
  const selection = getSelection();
  if (!root || !selection.rangeCount || !root.contains(selection.anchorNode) || !root.contains(selection.focusNode)) return null;
  const range = selection.getRangeAt(0);
  return { from: locate(root, range.startContainer, range.startOffset), to: locate(root, range.endContainer, range.endOffset), collapsed: range.collapsed };
}

export default function NoteEditor({ lines, onChange, autoFocus }) {
  const root = useRef(null);
  const caret = useRef(null); // curseur à replacer après un changement de structure
  const history = useRef({ past: [], future: [], at: 0 });
  const [current, setCurrent] = useState(lines[0]?.type); // style de la ligne du curseur
  const [marks, setMarks] = useState([]); // gras, italique… sous le curseur
  const [open, setOpen] = useState(false); // panneau de mise en forme

  // La page ne suit l'état que si elle diffère : réécrire pendant la frappe déplacerait le curseur.
  useLayoutEffect(() => {
    const node = root.current;
    if (node.querySelector(':scope > :not(div)') || !same(drawn(node), lines)) render(node, lines);
    decorate(node, lines);
    if (caret.current) {
      const { i, at } = caret.current;
      caret.current = null;
      node.focus();
      placeCaret(node.children[i], at);
      setCurrent(lines[i].type);
    }
  }, [lines]);

  // Nouvelle note : le curseur attend que la page soit affichée.
  useEffect(() => {
    if (!autoFocus) return undefined;
    const timer = setTimeout(() => {
      root.current.focus();
      placeCaret(root.current.children[0], 0);
    }, 50);
    return () => clearTimeout(timer);
  }, []);

  const showMarks = () => setMarks(STYLES.filter((style) => document.queryCommandState(style)));
  useEffect(() => {
    const follow = () => {
      const found = selected(root.current);
      if (!found) return;
      setCurrent(root.current.children[found.from.i]?.dataset.type);
      showMarks();
    };
    document.addEventListener('selectionchange', follow);
    return () => document.removeEventListener('selectionchange', follow);
  }, []);

  // ── Changements et annulation ──
  const commit = (next, at, typing = false) => {
    const h = history.current;
    // Une suite de frappes s'annule d'un coup.
    if (!typing || Date.now() - h.at > 1000) h.past = [...h.past.slice(-99), lines];
    h.at = typing ? Date.now() : 0;
    h.future = [];
    caret.current = at || null;
    onChange(next);
  };
  const travel = (back) => {
    const h = history.current;
    const next = (back ? h.past : h.future).pop();
    if (!next) return;
    (back ? h.future : h.past).push(lines);
    h.at = 0;
    const last = next.length - 1;
    caret.current = { i: last, at: length(next[last]) };
    onChange(next);
  };

  /** Remplace la sélection par les lignes données (une seule vide : simple effacement). */
  const replace = ({ from, to }, added = [{ type: 'text', text: '' }]) => {
    const first = lines[from.i];
    const head = splitAt(first.text, from.at)[0];
    const tail = splitAt(lines[to.i].text, to.at)[1];
    // Tout est sélectionné : la note repart vierge, sans garder le style de la première ligne.
    const everything = from.i === 0 && from.at === 0 && to.i === lines.length - 1 && to.at === length(lines[to.i]) && to.i > 0;
    const made = added.map((l) => ({ ...l }));
    const end = made.length - 1;
    made[0] = { type: everything ? made[0].type : first.type, text: join(head, made[0].text) };
    const at = length(made[end]);
    made[end] = { ...made[end], text: join(made[end].text, tail) };
    commit([...lines.slice(0, from.i), ...made, ...lines.slice(to.i + 1)], { i: from.i + end, at });
  };
  const restyle = (first, last, type, at) => commit(lines.map((l, i) => (i >= first && i <= last ? { ...l, type } : l)), at);

  const breakLine = (range) => {
    const line = lines[range.from.i];
    // Entrée sur une puce vide : on sort de la liste.
    if (range.collapsed && !length(line) && LISTS.includes(line.type)) return restyle(range.from.i, range.from.i, 'text', { i: range.from.i, at: 0 });
    const next = line.type === 'done' ? 'todo' : LISTS.includes(line.type) ? line.type : 'text';
    replace(range, [{ type: line.type, text: '' }, { type: next, text: '' }]);
  };

  /** Effacer ce qui chevauche deux lignes, ou le style d'une ligne en effaçant depuis son début. */
  const erase = (range, forward) => {
    const { from, to, collapsed } = range;
    if (!collapsed) {
      if (from.i === to.i) return false;
      replace(range);
    } else if (forward) {
      if (from.at < length(lines[from.i]) || from.i === lines.length - 1) return false;
      replace({ from, to: { i: from.i + 1, at: 0 } });
    } else {
      if (from.at > 0) return false;
      if (lines[from.i].type !== 'text') restyle(from.i, from.i, 'text', { i: from.i, at: 0 });
      else if (from.i > 0) replace({ from: { i: from.i - 1, at: length(lines[from.i - 1]) }, to: from });
    }
    return true;
  };

  const latest = useRef(null);
  latest.current = (e) => {
    const type = e.inputType;
    if (type === 'historyUndo' || type === 'historyRedo') {
      e.preventDefault();
      return travel(type === 'historyUndo');
    }
    const range = selected(root.current);
    if (!range) return;
    if (type === 'insertParagraph' || type === 'insertLineBreak') {
      e.preventDefault();
      breakLine(range);
    } else if (type.startsWith('delete')) {
      if (erase(range, type.includes('Forward'))) e.preventDefault();
    } else if (type === 'insertText' && range.from.i !== range.to.i) {
      e.preventDefault();
      replace(range, [{ type: 'text', text: e.data || '' }]);
    }
  };
  // Écouté directement : c'est le seul signal fiable sur les claviers de téléphone.
  useEffect(() => {
    const node = root.current;
    const listen = (e) => latest.current(e);
    node.addEventListener('beforeinput', listen);
    return () => node.removeEventListener('beforeinput', listen);
  }, []);

  const keyDown = (e) => {
    const key = e.key.toLowerCase();
    const command = e.ctrlKey || e.metaKey;
    if (command && (key === 'z' || key === 'y')) {
      e.preventDefault();
      return travel(key === 'z' && !e.shiftKey);
    }
    const range = selected(root.current);
    if (!range) return;
    if (command && key === 'enter') {
      e.preventDefault();
      const line = lines[range.from.i];
      if (CHECK.includes(line.type)) restyle(range.from.i, range.from.i, line.type === 'done' ? 'todo' : 'done', range.from);
    } else if (key === 'backspace' && range.collapsed && range.from.at === 0) {
      // Au tout début de la note, le navigateur n'annonce rien : on s'en charge ici.
      e.preventDefault();
      erase(range, false);
    }
  };

  const copy = (e) => {
    const range = selected(root.current);
    if (!range || range.collapsed) return null;
    e.preventDefault();
    const { from, to } = range;
    const picked = lines.slice(from.i, to.i + 1).map((l) => ({ ...l }));
    const last = picked.length - 1;
    picked[last].text = splitAt(picked[last].text, to.at)[0];
    picked[0].text = splitAt(picked[0].text, from.at)[1];
    // Quelques mots d'une ligne : sans le signe de la liste.
    e.clipboardData.setData('text/plain', last ? asText(picked) : plain(picked[0].text));
    return range;
  };
  const cut = (e) => {
    const range = copy(e);
    if (range) replace(range);
  };
  const paste = (e) => {
    e.preventDefault();
    const range = selected(root.current);
    if (!range) return;
    const pasted = plain(e.clipboardData.getData('text/plain')).replace(/\r/g, '').split('\n');
    replace(range, pasted.map((raw, n) => (n ? parseLine(raw) : lines[range.from.i].type === 'text' ? parseLine(raw) : { type: 'text', text: raw })));
  };

  // Toucher le rond coche la ligne, sans ouvrir le clavier.
  const press = (e) => {
    const block = e.target.closest?.('.line');
    if (!block || !CHECK.includes(block.dataset.type) || e.clientX - block.getBoundingClientRect().left > TICK) return;
    e.preventDefault();
    const i = [...root.current.children].indexOf(block);
    commit(lines.map((l, n) => (n === i ? { ...l, type: l.type === 'done' ? 'todo' : 'done' } : l)));
  };

  // Toucher le vide sous le texte place le curseur à la fin, comme sur une feuille.
  const below = (ev) => {
    const last = root.current.lastElementChild;
    if (ev.target === root.current && getSelection().isCollapsed && ev.clientY > last.getBoundingClientRect().bottom) placeCaret(last, last.textContent.length);
  };

  const apply = (type) => {
    const found = selected(root.current);
    const { from, to } = found || { from: { i: 0, at: length(lines[0]) }, to: { i: 0 } };
    const picked = lines.slice(from.i, to.i + 1);
    const already = picked.every((l) => l.type === type || (type === 'todo' && l.type === 'done'));
    restyle(from.i, to.i, already ? 'text' : type, from);
  };

  // Gras et compagnie s'appliquent à la sélection, ou à ce qu'on va taper.
  const format = (style) => {
    if (!selected(root.current)) root.current.focus();
    document.execCommand('styleWithCSS', false, false);
    document.execCommand(style);
    showMarks();
  };

  const tool = (key, label, Icon, pressed, run) => (
    <button key={key} type="button" onClick={run} aria-label={label} title={label} aria-pressed={pressed}><Icon size={19} /></button>
  );

  return (
    <div className="editor">
      {/* preventDefault : toucher un outil ne doit ni perdre la sélection ni refermer le clavier. */}
      <div className="editor-tools" onMouseDown={(e) => e.preventDefault()}>
        <button type="button" className="format-toggle" onClick={() => setOpen(!open)} aria-expanded={open}><Type size={18} />Mise en forme</button>
        {open && (
          <div className="format-panel" role="toolbar" aria-label="Mise en forme">
            <div>{INLINE.map(([style, label, Icon]) => tool(style, label, Icon, marks.includes(style), () => format(style)))}</div>
            <div>{BLOCKS.map(([type, label, Icon]) => tool(type, label, Icon, current === type || (type === 'todo' && current === 'done'), () => apply(type)))}</div>
          </div>
        )}
      </div>
      <div
        className="editor-lines"
        ref={root}
        contentEditable
        suppressContentEditableWarning
        role="textbox"
        aria-multiline="true"
        aria-label="Texte de la note"
        onInput={() => commit(drawn(root.current), null, true)}
        onKeyDown={keyDown}
        onPointerDown={press}
        onClick={below}
        onCopy={copy}
        onCut={cut}
        onPaste={paste}
        onDrop={(e) => e.preventDefault()}
      />
    </div>
  );
}
