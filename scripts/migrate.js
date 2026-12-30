import { readFile } from 'node:fs/promises';
import pg from 'pg';

if (!process.env.DATABASE_URL) {
  console.error('DATABASE_URL manquant : créez un fichier .env (voir .env.example).');
  process.exit(1);
}
const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
await client.connect();
try {
  await client.query(await readFile(new URL('../database/tables.sql', import.meta.url), 'utf8'));
  console.log('Base prête.');
} finally {
  await client.end();
}
