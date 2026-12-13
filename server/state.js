// 自分の進捗・メモ・奨学金用プロフィールを KV（STATE）に保存して PC とスマホで同期する API。
// Cloudflare Access のログイン（JWT）を検証し、OWNER_EMAIL 本人のときだけ読み書きを許す。
// Access の設定（ACCESS_TEAM / ACCESS_AUD / OWNER_EMAIL）が揃うまでは常に拒否する。
const json = (body, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });

const b64u = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4)), c => c.charCodeAt(0));
const dec = s => JSON.parse(new TextDecoder().decode(b64u(s)));
let certCache = { at: 0, keys: [] };

async function accessKeys(env, fetcher) {
  if (Date.now() - certCache.at < 3600e3 && certCache.keys.length) return certCache.keys;
  const r = await fetcher(`https://${env.ACCESS_TEAM}.cloudflareaccess.com/cdn-cgi/access/certs`);
  const j = await r.json();
  certCache = { at: Date.now(), keys: j.keys || [] };
  return certCache.keys;
}

// 検証できたらログインしたメールアドレス、できなければ null
export async function accessEmail(request, env, fetcher = fetch) {
  const cookie = (request.headers.get('cookie') || '').match(/(?:^|;\s*)CF_Authorization=([^;]+)/);
  const jwt = request.headers.get('Cf-Access-Jwt-Assertion') || cookie?.[1];
  if (!jwt) return null;
  const [h, p, s] = jwt.split('.');
  if (!h || !p || !s) return null;
  try {
    const head = dec(h), body = dec(p);
    if (head.alg !== 'RS256') return null;
    const jwk = (await accessKeys(env, fetcher)).find(k => k.kid === head.kid);
    if (!jwk) return null;
    const key = await crypto.subtle.importKey('jwk', jwk, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
    const ok = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, b64u(s), new TextEncoder().encode(`${h}.${p}`));
    const aud = [].concat(body.aud || []);
    if (!ok || !aud.includes(env.ACCESS_AUD) || !(body.exp * 1000 > Date.now())) return null;
    if (body.iss !== `https://${env.ACCESS_TEAM}.cloudflareaccess.com`) return null;
    return body.email || null;
  } catch { return null; }
}

export async function handleState(request, env, fetcher = fetch) {
  if (!env.STATE) return json({ error: 'KV binding STATE is not configured' }, 501);
  if (!env.ACCESS_TEAM || !env.ACCESS_AUD || !env.OWNER_EMAIL) return json({ error: 'Cloudflare Access is not configured' }, 503);
  const who = await accessEmail(request, env, fetcher);
  if (!who || who.toLowerCase() !== env.OWNER_EMAIL.toLowerCase()) return json({ error: 'forbidden' }, 403);

  const raw = await env.STATE.get('state');
  const cur = raw ? JSON.parse(raw) : { rev: 0, data: {} };
  if (request.method === 'GET') return json(cur);
  if (request.method === 'PUT') {
    let body;
    try { body = await request.json(); } catch { return json({ error: 'bad json' }, 400); }
    if (!body || typeof body.data !== 'object' || body.data === null) return json({ error: 'data required' }, 400);
    if (JSON.stringify(body.data).length > 1_000_000) return json({ error: 'too large' }, 413);
    if (body.rev !== cur.rev) return json(cur, 409);
    const next = { rev: cur.rev + 1, data: body.data, savedAt: new Date().toISOString() };
    await env.STATE.put('state', JSON.stringify(next));
    return json({ rev: next.rev, savedAt: next.savedAt });
  }
  return json({ error: 'method not allowed' }, 405);
}
