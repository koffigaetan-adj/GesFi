import { useState } from 'react';
import { Pin, Plus } from 'lucide-react';
import { api } from '../lib/api.js';
import { ConfirmButton, Empty, Field, Form, Input, Sheet } from '../components/ui.jsx';

const written = (stamp) => new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(stamp));

export default function Notes({ ctx }) {
  const { notes } = ctx.data;
  const [dialog, setDialog] = useState(null);
  const [search, setSearch] = useState('');
  const wanted = search.trim().toLocaleLowerCase('fr');
  const shown = notes.filter((n) => `${n.title} ${n.body}`.toLocaleLowerCase('fr').includes(wanted));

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
                {n.body && <span>{n.body}</span>}
                <small>{written(n.updated_at)}</small>
              </button>
            </li>
          ))}
        </ul>
      )}
      {dialog && <NoteForm note={dialog.note} ctx={ctx} onClose={() => setDialog(null)} />}
    </>
  );
}

function NoteForm({ note, ctx, onClose }) {
  const [title, setTitle] = useState(note?.title || '');
  const [text, setText] = useState(note?.body || '');
  const [pinned, setPinned] = useState(note?.pinned || false);

  const save = () =>
    ctx.act(() => {
      if (!title.trim() && !text.trim()) throw new Error('La note est vide.');
      const payload = { title, body: text, pinned };
      return note ? api('PUT', `/notes/${note.id}`, payload) : api('POST', '/notes', payload);
    }, onClose);

  // Fermer par mégarde ne doit pas faire perdre ce qui vient d'être écrit.
  const changed = title !== (note?.title || '') || text !== (note?.body || '') || pinned !== (note?.pinned || false);
  const close = () => (!changed || window.confirm('Fermer sans enregistrer ?')) && onClose();

  return (
    <Sheet title={note ? 'Ma note' : 'Nouvelle note'} onClose={close}>
      <Form onSubmit={save} submit="Enregistrer">
        <Field label="Titre (facultatif)"><Input value={title} onChange={setTitle} maxLength={120} /></Field>
        <Field label="Note"><textarea value={text} onChange={(e) => setText(e.target.value)} maxLength={10000} rows={10} autoFocus={!note} /></Field>
        <label className="check"><input type="checkbox" checked={pinned} onChange={(e) => setPinned(e.target.checked)} />Garder en haut de la liste</label>
      </Form>
      {note && (
        <div className="danger-row">
          <ConfirmButton onConfirm={() => ctx.act(() => api('DELETE', `/notes/${note.id}`), onClose).catch(ctx.fail)}>Supprimer la note</ConfirmButton>
        </div>
      )}
    </Sheet>
  );
}
