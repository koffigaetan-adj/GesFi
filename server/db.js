import pg from 'pg';

// Les colonnes "date" restent des chaînes AAAA-MM-JJ (pas de décalage de fuseau).
pg.types.setTypeParser(1082, (v) => v);
// Les montants numeric sont renvoyés en nombres.
pg.types.setTypeParser(1700, (v) => Number(v));

if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL manquant (voir .env.example)');

export const pool = new pg.Pool({
  connectionString: process.env.DATABASE_URL,
  max: Number(process.env.DATABASE_POOL_MAX || 5),
});

// Neon ferme les connexions inactives : sans cet écouteur, Node s'arrêterait sur l'erreur.
pool.on('error', (err) => console.error('Connexion à la base perdue :', err.message));

export const query = async (text, params) => (await pool.query(text, params)).rows;

/** Exécute fn dans une transaction SQL : tout réussit ou rien n'est écrit. */
export async function transaction(fn) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await fn(async (text, params) => (await client.query(text, params)).rows);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}
