import app from '../server/app.js';

export default {
  fetch(request) {
    // vercel.json réécrit /api/x vers /api?__path=x : on restitue le chemin d'origine.
    const url = new URL(request.url);
    const path = url.searchParams.get('__path');
    if (path === null) return app.fetch(request);
    url.searchParams.delete('__path');
    url.pathname = `/api/${path}`;
    return app.fetch(new Request(url, request));
  },
};
