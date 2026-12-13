import { handleState } from './state.js';

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === '/api/state') return handleState(request, env);
    const res = await env.ASSETS.fetch(request);
    // 検索エンジンに載せない（自分専用）
    const out = new Response(res.body, res);
    out.headers.set('X-Robots-Tag', 'noindex, nofollow');
    if (url.pathname.startsWith('/data/')) out.headers.set('cache-control', 'no-cache');
    return out;
  }
};
