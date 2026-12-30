import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import { getRequestListener } from '@hono/node-server';

/** En local, sert l'API (server/app.js) dans le même serveur que l'interface. */
function devApi() {
  return {
    name: 'dev-api',
    configureServer(server) {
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
  Object.assign(process.env, loadEnv(mode, process.cwd(), ''));
  return { plugins: [react(), devApi()], server: { host: true, port: 5173 } };
});
