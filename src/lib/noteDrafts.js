// Note quittée sans avoir pu être envoyée : gardée sur l'appareil jusqu'au retour du réseau.
import { api } from './api.js';

const key = (userId) => `gesfi-notes-${userId}`;

export const drafts = (userId) => {
  try {
    return JSON.parse(localStorage.getItem(key(userId))) || [];
  } catch {
    return [];
  }
};
const store = (userId, list) => localStorage.setItem(key(userId), JSON.stringify(list));
export const dropDraft = (userId, id) => store(userId, drafts(userId).filter((d) => d.id !== id));
export const keepDraft = (userId, draft) => store(userId, [...drafts(userId).filter((d) => d.id !== draft.id), draft]);

/** L'identifiant d'une nouvelle note est fixé ici : un second envoi la met à jour sans la doubler. */
export const sendNote = ({ id, isNew, payload }) => (isNew ? api('POST', '/notes', { id, ...payload }) : api('PUT', `/notes/${id}`, payload));

let running = null;

/** Envoie les notes en attente ; renvoie le nombre de notes parties. */
export function flushNotes(userId) {
  running ??= (async () => {
    let sent = 0;
    for (const draft of drafts(userId)) {
      try {
        await sendNote(draft);
        sent += 1;
      } catch (err) {
        // Seul un refus définitif abandonne la note ; sinon on réessaiera.
        if (err.status !== 400 && err.status !== 404) break;
      }
      // Réécrite entre-temps : on garde la version la plus récente.
      store(userId, drafts(userId).filter((d) => d.id !== draft.id || JSON.stringify(d) !== JSON.stringify(draft)));
    }
    return sent;
  })().finally(() => { running = null; });
  return running;
}
