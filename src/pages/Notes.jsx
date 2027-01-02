import { Fragment, useEffect, useRef, useState } from 'react';
import { ChevronLeft, Circle, CircleCheck, Copy, Pin, PinOff, Plus, Trash2 } from 'lucide-react';
import { api } from '../lib/api.js';
import { ConfirmButton, Empty } from '../components/ui.jsx';
import NoteEditor from '../components/NoteEditor.jsx';
import { drafts, dropDraft, flushNotes, keepDraft, sendNote } from '../lib/noteDrafts.js';
import { asText, numbers, parseNote, writeNote } from '../lib/noteLines.js';
import { plain, toRuns } from '../lib/richText.js';

const written = (stamp) => new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(stamp));

export default function Notes({ ctx }) {
  // Les notes pas encore envoyées remplacent ou complètent celles du serveur.
  const waiting = drafts(ctx.user.id).map((d) => ({ ...d.payload, id: d.id, isNew: d.isNew, waiting: true, updated_at: d.updated_at }));
  const notes = [...waiting, ...ctx.data.notes.filter((n) => !waiting.some((w) => w.id === n.id))];
  const [dialog, setDialog] = useState(null);
  const [search, setSearch] = useState('');
  const wanted = search.trim().toLocaleLowerCase('fr');
  const shown = notes.filter((n) => `${n.title} ${plain(n.body)}`.toLocaleLowerCase('fr').includes(wanted));

  if (dialog) return <NotePage note={dialog.note} ctx={ctx} onClose={() => setDialog(null)} />;

  return (
    <>
      <div className="card-head">
        <h2>Mes notes</h2>
        <button className="btn btn-primary" onClick={() => setDialog({})}><Plus size={18} />Écrire</button>
      </div>
      {notes.length > 3 && (
        <p><input type="search" aria-label="Chercher dans les notes" placeholder="Chercher…" value={search} onChange={(e) => setSearch(e.target.value)} /></p>
      )}
      {!notes.length ? (
        <Empty title="Aucune note pour l’instant">Une liste de courses, un numéro à retenir, une idée : écrivez-la ici.</Empty>
      ) : !shown.length ? (
        <p className="hint">Aucune note ne contient « {search.trim()} ».</p>
      ) : (
        <ul className="notes">
          {shown.map((n) => (
            <li key={n.id}>
              <button type="button" className="card note" onClick={() => setDialog({ note: n })}>
                {(n.title || n.pinned) && <strong>{n.pinned && <Pin size={15} aria-label="Épinglée" />}{n.title}</strong>}
                {n.body && <Preview body={n.body} />}
                <small>{written(n.updated_at)}{n.waiting && ' · en attente d’envoi'}</small>
              </button>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

const Rich = ({ text }) => toRuns(text).map((run, i) => ['b', 'i', 'u', 's'].reduceRight((inside, Tag, n) => (run.on[n] ? <Tag>{inside}</Tag> : inside), <span key={i}>{run.text}</span>)).map((node, i) => <Fragment key={i}>{node}</Fragment>);

/** Aperçu d'une note sur sa carte : les premières lignes, avec leur style. */
function Preview({ body }) {
  const lines = parseNote(body);
  const order = numbers(lines);
  return (
    <span className="preview">
      {lines.slice(0, 6).map((l, i) => (
        <span key={i} className={`preview-line ${l.type}`}>
          {l.type === 'todo' && <Circle size={15} aria-label="À faire" />}
          {l.type === 'done' && <CircleCheck size={15} aria-label="Fait" />}
          {l.type === 'bullet' && '• '}
          {l.type === 'number' && `${order[i]}. `}
          <span><Rich text={l.text} /></span>
        </span>
      ))}
      {lines.length > 6 && <span className="preview-line">…</span>}
    </span>
  );
}

function NotePage({ note, ctx, onClose }) {
  const [title, setTitle] = useState(note?.title || '');
  const [lines, setLines] = useState(() => parseNote(note?.body || ''));
  const [pinned, setPinned] = useState(note?.pinned || false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const text = writeNote(lines);
  const changed = title !== (note?.title || '') || text !== (note?.body || '').replace(/\s+$/, '') || pinned !== (note?.pinned || false);
  const empty = !title.trim() && !parseNote(text).some((l) => plain(l.text).trim());
  const [id] = useState(() => note?.id ?? crypto.randomUUID());
  const isNew = !note || !!note.isNew;
  const draft = () => ({ id, isNew, payload: { title, body: text, pinned }, updated_at: new Date().toISOString() });
  const send = async () => {
    await sendNote(draft());
    dropDraft(ctx.user.id, id);
  };

  // Quitter la note l'enregistre, que ce soit par « Notes » ou par le menu de l'application.
  const done = useRef(false);
  const leave = useRef(null);
  leave.current = () => {
    if (done.current || !changed || empty || text.length > 10000) return;
    // Gardée d'abord, envoyée ensuite : sans réseau, rien n'est perdu.
    keepDraft(ctx.user.id, draft());
    flushNotes(ctx.user.id).then((sent) => (sent ? ctx.reload() : ctx.notify('Note gardée sur cet appareil : envoi au retour du réseau')));
  };
  useEffect(() => () => leave.current(), []);
  // Fermer l'onglet ou recharger : le navigateur demande confirmation.
  useEffect(() => {
    if (!changed) return undefined;
    const warn = (e) => e.preventDefault();
    addEventListener('beforeunload', warn);
    return () => removeEventListener('beforeunload', warn);
  }, [changed]);

  const copyAll = () =>
    navigator.clipboard
      .writeText([title, asText(lines)].filter(Boolean).join('\n'))
      .then(() => ctx.notify('Note copiée'), () => ctx.notify('Copie impossible sur cet appareil'));

  const quit = () => {
    done.current = true;
    onClose();
  };
  const back = async () => {
    if (busy) return;
    if (!changed || (empty && !note)) return quit();
    if (empty) return setError('La note est vide : écrivez quelque chose ou supprimez-la.');
    if (text.length > 10000) return setError('La note est trop longue.');
    setBusy(true);
    setError('');
    try {
      await ctx.act(send, quit);
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  };

  return (
    <div className="note-page">
      <div className="note-bar">
        <button type="button" className="btn btn-quiet" onClick={back} disabled={busy} aria-label="Retour aux notes"><ChevronLeft size={18} />Notes</button>
        <span className="grow" />
        <button type="button" className="icon-btn" onClick={copyAll} aria-label="Copier toute la note" title="Copier toute la note"><Copy size={19} /></button>
        <button type="button" className="icon-btn" onClick={() => setPinned(!pinned)} aria-pressed={pinned} aria-label="Garder en haut de la liste" title={pinned ? 'Ne plus épingler' : 'Épingler en haut'}>
          {pinned ? <PinOff size={19} /> : <Pin size={19} />}
        </button>
        {note && (
          <ConfirmButton className="icon-btn danger" aria-label="Supprimer la note" title="Supprimer" onConfirm={() => {
            done.current = true;
            ctx.act(async () => {
              if (!note.isNew) await api('DELETE', `/notes/${id}`);
              dropDraft(ctx.user.id, id);
            }, onClose).catch(ctx.fail);
          }}>
            <Trash2 size={19} />
          </ConfirmButton>
        )}
        <button type="button" className="btn btn-primary" onClick={back} disabled={busy}>{busy ? 'Patientez…' : 'Terminé'}</button>
      </div>
      {error && <p className="error" role="alert">{error}</p>}
      <input
        className="note-title" aria-label="Titre de la note" placeholder="Titre" value={title} maxLength={120}
        onChange={(e) => setTitle(e.target.value)}
        // Entrée dans le titre passe au texte.
        onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); document.querySelector('.editor-lines').focus(); } }}
      />
      <NoteEditor lines={lines} onChange={setLines} autoFocus={!note} />
    </div>
  );
}
