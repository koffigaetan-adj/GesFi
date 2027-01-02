import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Bold, Circle, CircleCheck, Heading1, Heading2, Italic, List, ListOrdered, ListTodo, Strikethrough, Type, Underline } from 'lucide-react';
import { asText, numbers, parseLine } from '../lib/noteLines.js';
import { STYLES, fill, join, placeCaret, plain, read, selectionIn, splitAt } from '../lib/richText.js';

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

let serial = 0;
export const withKeys = (lines) => lines.map((l) => ({ ...l, key: ++serial }));

/** Éditeur ligne par ligne : Entrée continue la liste, Effacer en début de ligne retire le style. */
export default function NoteEditor({ lines, onChange, autoFocus }) {
  const fields = useRef(new Map());
  const box = useRef(null);
  const [active, setActive] = useState(lines[0]?.key);
  const [caret, setCaret] = useState(null);
  const [marks, setMarks] = useState([]); // styles actifs sous le curseur
  const [open, setOpen] = useState(false); // panneau de mise en forme
  const order = numbers(lines);
  // Chaque ligne est un champ à part : « tout sélectionner » est donc géré ici.
  const [all, setAll] = useState(false);

  /** Remplace toute la note par un texte (vide pour tout effacer). */
  const replaceAll = (text) => {
    const made = withKeys(text.split('\n').map(parseLine));
    setAll(false);
    onChange(made);
    setCaret({ key: made.at(-1).key, at: plain(made.at(-1).text).length });
  };
  const copy = (e) => {
    if (!all) return false;
    e.preventDefault();
    e.clipboardData.setData('text/plain', asText(lines));
    return true;
  };

  // La page ne suit l'état que si elle diffère : réécrire pendant la frappe déplacerait le curseur.
  useLayoutEffect(() => {
    for (const line of lines) {
      const field = fields.current.get(line.key);
      if (field && read(field) !== line.text) fill(field, line.text);
    }
  }, [lines]);

  // Nouvelle note : le curseur attend que le panneau soit ouvert.
  useEffect(() => {
    if (!autoFocus) return undefined;
    const timer = setTimeout(() => fields.current.get(lines[0]?.key)?.focus(), 50);
    return () => clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (!caret) return;
    const field = fields.current.get(caret.key);
    if (field) placeCaret(field, caret.at);
    setCaret(null);
  }, [caret]);

  const showMarks = () => setMarks(STYLES.filter((style) => document.queryCommandState(style)));
  useEffect(() => {
    const follow = () => box.current?.contains(getSelection().anchorNode) && showMarks();
    document.addEventListener('selectionchange', follow);
    return () => document.removeEventListener('selectionchange', follow);
  }, []);

  const replace = (index, count, ...added) => onChange([...lines.slice(0, index), ...added, ...lines.slice(index + count)]);
  const restyle = (index, type) => replace(index, 1, { ...lines[index], type });

  // Entrée (un morceau vide en plus) ou collage de plusieurs lignes : la ligne se découpe.
  const breakLine = (index, pasted = ['', '']) => {
    const line = lines[index];
    const field = fields.current.get(line.key);
    const [from, to] = selectionIn(field);
    const text = read(field);
    const head = splitAt(text, from)[0];
    const tail = splitAt(text, to)[1];
    if (pasted.length === 1) {
      const joined = join(join(head, pasted[0]), tail);
      fill(field, joined);
      placeCaret(field, from + pasted[0].length);
      return replace(index, 1, { ...line, text: joined });
    }
    // Entrée sur une puce vide : on sort de la liste.
    if (!plain(text) && pasted.join('') === '' && LISTS.includes(line.type)) return restyle(index, 'text');
    const next = line.type === 'done' ? 'todo' : LISTS.includes(line.type) ? line.type : 'text';
    const [first, ...others] = pasted;
    const added = others.map((raw) => {
      const parsed = parseLine(raw);
      return parsed.type === 'text' ? { type: next, text: raw } : parsed;
    });
    const last = added.at(-1);
    const at = plain(last.text).length;
    last.text = join(last.text, tail);
    const made = withKeys(added);
    replace(index, 1, { ...line, text: join(head, first) }, ...made);
    setCaret({ key: made.at(-1).key, at });
  };

  // Le clavier d'un téléphone n'annonce pas toujours la touche Entrée, mais toujours le retour à la ligne voulu.
  const latest = useRef(null);
  latest.current = (e) => {
    if (!['insertParagraph', 'insertLineBreak'].includes(e.inputType)) return;
    e.preventDefault();
    const index = lines.findIndex((l) => fields.current.get(l.key) === e.target);
    if (index >= 0) breakLine(index);
  };
  useEffect(() => {
    const node = box.current;
    const listen = (e) => latest.current(e);
    node.addEventListener('beforeinput', listen);
    return () => node.removeEventListener('beforeinput', listen);
  }, []);

  const paste = (index, e) => {
    e.preventDefault();
    const text = plain(e.clipboardData.getData('text/plain')).replace(/\r/g, '');
    if (all) return replaceAll(text);
    breakLine(index, text.split('\n'));
  };

  const keyDown = (index, e) => {
    const command = e.ctrlKey || e.metaKey;
    if (command && e.key.toLowerCase() === 'a') {
      e.preventDefault();
      getSelection().selectAllChildren(e.currentTarget);
      return setAll(true);
    }
    if (all) {
      // Copier, couper, coller : les événements du presse-papiers s'en chargent.
      if (command || ['Control', 'Meta', 'Shift', 'Alt'].includes(e.key)) return;
      if (['Backspace', 'Delete', 'Enter'].includes(e.key) || e.key.length === 1) {
        e.preventDefault();
        return replaceAll(e.key.length === 1 ? e.key : '');
      }
      return setAll(false);
    }
    if (e.key !== 'Backspace') return;
    const [from, to] = selectionIn(e.currentTarget);
    if (from !== 0 || to !== 0) return;
    const line = lines[index];
    if (line.type !== 'text') {
      e.preventDefault();
      restyle(index, 'text');
    } else if (index > 0) {
      e.preventDefault();
      const before = lines[index - 1];
      replace(index - 1, 2, { ...before, text: join(before.text, line.text) });
      setCaret({ key: before.key, at: plain(before.text).length });
    }
  };

  const apply = (type) => {
    const index = Math.max(0, lines.findIndex((l) => l.key === active));
    const line = lines[index];
    const same = line.type === type || (type === 'todo' && line.type === 'done');
    restyle(index, same ? 'text' : type);
    setCaret({ key: line.key, at: plain(line.text).length });
  };

  // Gras et compagnie s'appliquent à la sélection, ou à ce qu'on va taper.
  const format = (style) => {
    if (!box.current.contains(getSelection().anchorNode)) fields.current.get(active)?.focus();
    document.execCommand('styleWithCSS', false, false);
    document.execCommand(style);
    showMarks();
  };

  const current = lines.find((l) => l.key === active)?.type;
  const tool = (key, label, Icon, pressed, run) => (
    <button key={key} type="button" onClick={run} aria-label={label} title={label} aria-pressed={pressed}><Icon size={19} /></button>
  );

  return (
    <div className="editor">
      {/* preventDefault : toucher un outil ne doit ni perdre la sélection ni refermer le clavier. */}
      <div className="editor-tools" onMouseDown={(ev) => ev.preventDefault()}>
        <button type="button" className="format-toggle" onClick={() => setOpen(!open)} aria-expanded={open}><Type size={18} />Mise en forme</button>
        {open && (
          <div className="format-panel" role="toolbar" aria-label="Mise en forme">
            <div>{INLINE.map(([style, label, Icon]) => tool(style, label, Icon, marks.includes(style), () => format(style)))}</div>
            <div>{BLOCKS.map(([type, label, Icon]) => tool(type, label, Icon, current === type || (type === 'todo' && current === 'done'), () => apply(type)))}</div>
          </div>
        )}
      </div>
      <div
        className={`editor-lines ${all ? 'all' : ''}`}
        ref={box}
        onPointerDown={() => setAll(false)}
        onCopy={copy}
        onCut={(e) => copy(e) && replaceAll('')}
      >
        {lines.map((line, index) => (
          <div className={`editor-line ${line.type}`} key={line.key}>
            {CHECK.includes(line.type) && (
              <button type="button" className="tick" role="checkbox" aria-checked={line.type === 'done'} aria-label={plain(line.text) || 'Case'} onClick={() => restyle(index, line.type === 'done' ? 'todo' : 'done')}>
                {line.type === 'done' ? <CircleCheck size={22} /> : <Circle size={22} />}
              </button>
            )}
            {line.type === 'bullet' && <span className="mark" aria-hidden="true">•</span>}
            {line.type === 'number' && <span className="mark num" aria-hidden="true">{order[index]}.</span>}
            <div
              className="line"
              contentEditable
              suppressContentEditableWarning
              role="textbox"
              aria-label={`Ligne ${index + 1}`}
              data-placeholder={lines.length === 1 && !line.text ? 'Écrivez ici…' : ''}
              ref={(el) => {
                if (!el) return void fields.current.delete(line.key);
                fields.current.set(line.key, el);
              }}
              onInput={(e) => replace(index, 1, { ...line, text: read(e.currentTarget) })}
              onKeyDown={(e) => keyDown(index, e)}
              onPaste={(e) => paste(index, e)}
              onDrop={(e) => e.preventDefault()}
              onFocus={() => setActive(line.key)}
            />
          </div>
        ))}
      </div>
    </div>
  );
}
