import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { auth } from './auth.js';
import { data } from './routes.js';

const app = new Hono().basePath('/api');

app.use('*', bodyLimit({ maxSize: 64 * 1024 }));
app.use('*', async (c, next) => {
  await next();
  c.header('Cache-Control', 'no-store');
});

app.on(['GET', 'POST'], '/auth/*', (c) => auth.handler(c.req.raw));
app.route('/', data);

app.notFound((c) => c.json({ error: 'Introuvable' }, 404));

export default app;
