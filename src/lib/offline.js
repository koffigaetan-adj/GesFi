// Opérations saisies sans réseau : gardées sur l'appareil, envoyées au retour de la connexion.
import { api } from './api.js';

const key = (userId) => `gesfi-attente-${userId}`;

export const queued = (userId) => {
  try {
    return JSON.parse(localStorage.getItem(key(userId))) || [];
  } catch {
    return [];
  }
};
const save = (userId, list) => {
  localStorage.setItem(key(userId), JSON.stringify(list));
  dispatchEvent(new Event('gesfi-queue'));
};

/** Une erreur sans code HTTP vient du réseau, pas du serveur. */
export const isOffline = (err) => !err.status;

export const enqueue = (userId, operation) => save(userId, [...queued(userId), operation]);

let running = null;

export function flush(userId) {
  running ??= (async () => {
    let sent = 0;
    let refused = 0;
    for (const operation of queued(userId)) {
      try {
        // L'identifiant est fixé à la saisie : un second envoi ne crée pas de doublon.
        await api('POST', '/operations', operation);
        sent += 1;
      } catch (err) {
        // Seul un refus définitif retire l'opération ; sinon on réessaiera plus tard.
        if (err.status !== 400 && err.status !== 404) break;
        refused += 1;
      }
      save(userId, queued(userId).filter((o) => o.id !== operation.id));
    }
    return { sent, refused };
  })().finally(() => { running = null; });
  return running;
}
