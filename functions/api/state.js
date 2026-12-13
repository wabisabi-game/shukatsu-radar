// Cloudflare Pages Function: 自分の進捗・メモ・プロフィールを KV に保存して PC とスマホで同期する。
// 必要な設定: KV バインディング STATE。任意: OWNER_EMAIL（Cloudflare Access のログインメールと照合）。
const json = (body, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });

export async function onRequest({ request, env }) {
  if (!env.STATE) return json({ error: 'KV binding STATE is not configured' }, 501);
  if (env.OWNER_EMAIL) {
    const who = request.headers.get('Cf-Access-Authenticated-User-Email') || '';
    if (who.toLowerCase() !== env.OWNER_EMAIL.toLowerCase()) return json({ error: 'forbidden' }, 403);
  }
  const raw = await env.STATE.get('state');
  const cur = raw ? JSON.parse(raw) : { rev: 0, data: {} };

  if (request.method === 'GET') return json(cur);

  if (request.method === 'PUT') {
    let body;
    try { body = await request.json(); } catch { return json({ error: 'bad json' }, 400); }
    if (!body || typeof body.data !== 'object' || body.data === null) return json({ error: 'data required' }, 400);
    const text = JSON.stringify(body.data);
    if (text.length > 1_000_000) return json({ error: 'too large' }, 413);
    if (body.rev !== cur.rev) return json(cur, 409);
    const next = { rev: cur.rev + 1, data: body.data, savedAt: new Date().toISOString() };
    await env.STATE.put('state', JSON.stringify(next));
    return json({ rev: next.rev, savedAt: next.savedAt });
  }
  return json({ error: 'method not allowed' }, 405);
}
