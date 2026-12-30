import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import { getRequestListener } from '@hono/node-server';

/** En local, sert l'API (server/app.js) dans le même serveur que l'interface. */
function devApi() {
  return {
    name: 'dev-api',
    async configureServer(server) {
      if (!process.env.DATABASE_URL) {
        const { startLocalDb } = await import('./server/local-db.js');
        process.env.DATABASE_URL = await startLocalDb();
        process.env.DATABASE_POOL_MAX = '1'; // la base embarquée traite une requête à la fois
        server.config.logger.info('  Base de données locale prête (dossier .data/)');
      }
      server.middlewares.use((req, res, next) => {
        if (!req.url.startsWith('/api/')) return next();
        getRequestListener(async (request) => (await server.ssrLoadModule('/server/app.js')).default.fetch(request))(
          req,
          res,
        );
      });
    },
  };
}

export default defineConfig(({ mode }) => {
  // Une variable déjà posée (base locale, rechargement) n'est pas écrasée par une valeur vide de .env.
  for (const [key, value] of Object.entries(loadEnv(mode, process.cwd(), ''))) if (value) process.env[key] = value;
  return { plugins: [react(), devApi()], // La base locale et les secrets ne sont jamais servis comme des fichiers.
    server: { port: 5173, fs: { deny: ['.env', '.env.*', '*.{crt,pem}', '**/.git/**', '**/.data/**'] } } };
});
