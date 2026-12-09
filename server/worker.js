import { handleAppRequest } from './app.js';
import { createD1Store } from './d1-store.js';

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (
      url.pathname.startsWith('/api/')
      || url.pathname === '/mcp'
      || url.pathname.startsWith('/.well-known/')
      || url.pathname.startsWith('/oauth/')
    ) {
      if (!env.DB) {
        return Response.json({ error: 'Cloudflare D1 database binding "DB" is not configured.' }, { status: 500 });
      }
      const response = await handleAppRequest(request, {
        store: createD1Store(env.DB),
        env,
        url,
        runtime: 'cloudflare-workers'
      });
      if (response) return response;
    }
    return env.ASSETS.fetch(request);
  }
};
