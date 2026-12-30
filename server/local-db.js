// Base Postgres embarquée, pour développer sans rien installer (jamais utilisée en ligne).
// Les données sont conservées dans le dossier .data/ du projet.
import net from 'node:net';
import { mkdir, readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';
import { PGLiteSocketServer } from '@electric-sql/pglite-socket';

const PORT = Number(process.env.LOCAL_DB_PORT || 54329);

const portBusy = () =>
  new Promise((resolve) => {
    const socket = net.connect(PORT, '127.0.0.1');
    socket.once('connect', () => { socket.destroy(); resolve(true); });
    socket.once('error', () => resolve(false));
  });

async function start() {
  // Deux processus sur le même dossier l'abîmeraient : on refuse de démarrer.
  if (await portBusy()) throw new Error(`Le port ${PORT} est occupé : l'application tourne sans doute déjà.`);
  const dir = process.env.LOCAL_DB_DIR || '.data/db';
  await mkdir(dir, { recursive: true });
  const db = await PGlite.create(dir);
  await db.exec(await readFile(new URL('../database/tables.sql', import.meta.url), 'utf8'));
  await new PGLiteSocketServer({ db, port: PORT, host: '127.0.0.1', maxConnections: 10 }).start();
  return `postgres://postgres:postgres@127.0.0.1:${PORT}/postgres`;
}

/** Démarre la base une seule fois, même si Vite recharge sa configuration. */
export const startLocalDb = () => (globalThis.__localDb ??= start());
