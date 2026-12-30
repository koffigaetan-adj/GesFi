import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { auth } from './auth.js';
import { data } from './routes.js';
import { sendReminders } from './reminders.js';

const app = new Hono().basePath('/api');

// Petit par défaut ; plus large seulement pour les envois qui en ont besoin.
const limit = (kb) => bodyLimit({ maxSize: kb * 1024 });
const small = limit(64);
const large = { restore: limit(4096), import: limit(256), receipt: limit(640) };
app.use('*', (c, next) => {
  const path = c.req.path;
  if (path === '/api/restore') return large.restore(c, next);
  if (path === '/api/operations/import') return large.import(c, next);
  if (path.endsWith('/receipt')) return large.receipt(c, next);
  return small(c, next);
});
app.use('*', async (c, next) => {
  await next();
  c.header('Cache-Control', 'no-store');
});

app.on(['GET', 'POST'], '/auth/*', (c) => auth.handler(c.req.raw));
// Appelé une fois par jour par Vercel, avec le secret CRON_SECRET.
app.get('/cron/reminders', async (c) => {
  const secret = process.env.CRON_SECRET;
  if (!secret || c.req.header('authorization') !== `Bearer ${secret}`) return c.json({ error: 'Non autorisé' }, 401);
  return c.json(await sendReminders());
});
app.route('/', data);

app.notFound((c) => c.json({ error: 'Introuvable' }, 404));

export default app;
