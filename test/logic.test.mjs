import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as L from '../public/logic.js';
import { handleState } from '../server/state.js';
import { generateKeyPairSync, createSign } from 'node:crypto';

const T = '2026-12-13';

test('月単位の予定は月初が動く日、月末までが期間', () => {
  const e = { start: '2027-02', end: '2027-03' };
  assert.equal(L.ymd(L.actionDate(e)), '2027-02-01');
  const s = L.span(e);
  assert.equal(L.ymd(s.from), '2027-02-01');
  assert.equal(L.ymd(s.to), '2027-03-31');
});

test('締切があれば締切が動く日', () => {
  const e = { start: '2027-01-17', deadline: '2027-01-15' };
  assert.equal(L.ymd(L.actionDate(e)), '2027-01-15');
  assert.deepEqual(L.timing(e, T), { phase: 'later', left: 33 });
  assert.equal(L.timing(e, '2027-01-10').phase, 'urgent');
});

test('開催中の月単位の予定は open、残り日数は月末まで', () => {
  const x = L.timing({ start: '2026-12', end: '2027-01' }, T);
  assert.equal(x.phase, 'open');
  assert.equal(x.left, 49);
});

test('actionable は 30日以内と開催中だけ、応募済は除く', () => {
  const ev = [
    { id: 'a', start: '2026-12', end: '2027-01' },
    { id: 'b', start: '2027-01-17', deadline: '2027-01-15' },
    { id: 'c', start: '2027-06' },
    { id: 'd', start: '2026-11' }
  ];
  assert.deepEqual(L.actionable(ev, T).map(x => x.e.id), ['a']);
  assert.deepEqual(L.actionable(ev, T, {}, 40).map(x => x.e.id), ['a', 'b']);
  assert.deepEqual(L.actionable(ev, T, { a: 'applied' }, 40).map(x => x.e.id), ['b']);
});

test('スキルは最初に必要な予定から準備期間を逆算する', () => {
  const skills = [{ id: 'case', prepWeeks: 12 }, { id: 'x', prepWeeks: 2 }, { id: 'y', prepWeeks: 4 }];
  const ev = [
    { id: 'p', start: '2027-02', end: '2027-03', skills: ['case'] },
    { id: 'q', start: '2027-06', skills: ['case', 'y'] }
  ];
  const plan = L.skillPlan(skills, ev, T);
  const c = plan.find(p => p.skill.id === 'case');
  assert.equal(c.next.id, 'p');
  assert.equal(L.ymd(c.startBy), '2026-11-09');
  assert.equal(c.state, 'late');
  assert.equal(plan.find(p => p.skill.id === 'x').state, 'none');
  assert.equal(plan.find(p => p.skill.id === 'y').state, 'later');
  assert.equal(plan[0].skill.id, 'case');
});

test('学年は4月で上がる', () => {
  assert.equal(L.gradeAt(2, '2027-03', T), 2);
  assert.equal(L.gradeAt(2, '2027-04', T), 3);
  assert.equal(L.gradeAt(2, '2026-12', '2027-01-01'), 2);
});

test('奨学金の判定：学年・GPA・地域', () => {
  const s = { grades: [2, 3, 4], gradeAt: '2027-04', gpaMin: 3.0, region: null, type: '給付' };
  assert.equal(L.eligibility(s, { grade: '2', gpa: '3.2' }, T).state, 'ok');
  assert.equal(L.eligibility(s, { grade: '2', gpa: '' }, T).state, 'check');
  assert.equal(L.eligibility(s, { grade: '2', gpa: '2.5' }, T).state, 'no');
  assert.equal(L.eligibility(s, { grade: '4', gpa: '3.5' }, T).state, 'no');
  assert.equal(L.eligibility({ ...s, gpaMin: null, region: '東京都' }, { grade: '2', pref: '大阪府' }, T).state, 'no');
});

test('ウォッチリストは別名でも一致する', () => {
  const c = L.coverage([{ industry: 'consulting', companies: [{ name: 'ボストン コンサルティング グループ', aliases: ['BCG'] }] }], [{ id: 'e', org: 'BCG' }]);
  assert.equal(c[0].companies[0].hits.length, 1);
});

test('カレンダー：月曜始まり6週、日付確定のものだけ日に載る', () => {
  const g = L.monthGrid(2027, 1);
  assert.equal(g.length, 42);
  assert.equal(L.ymd(g[0]), '2026-12-28');
  const ev = [{ id: 'a', start: '2027-01-17', deadline: '2027-01-15' }, { id: 'b', start: '2027-01' }];
  assert.deepEqual(L.onDay(ev, L.first('2027-01-15')).map(e => e.id), ['a']);
  assert.deepEqual(L.onDay(ev, L.first('2027-01-16')).map(e => e.id), []);
  assert.equal(L.inMonth(ev, 2027, 1).length, 2);
});

test('ics は締切と開始を別の予定にし、特殊文字を逃がす', () => {
  const s = L.toICS([{ id: 'a', title: 'A, B; C', start: '2027-01-17', deadline: '2027-01-15', status: 'confirmed', url: 'https://x.example/' }], new Date('2026-12-13T00:00:00Z'));
  assert.match(s, /DTSTART;VALUE=DATE:20270117/);
  assert.match(s, /SUMMARY:締切: A\\, B\\; C/);
  assert.match(s, /DTEND;VALUE=DATE:20270116/);
  assert.equal(s.split('BEGIN:VEVENT').length - 1, 2);
});

test('fmt', () => {
  assert.equal(L.fmt('2027-01-17'), '2027年1月17日(日)');
  assert.equal(L.fmt('2027-02'), '2027年2月');
  assert.equal(L.fmtRange({ start: '2027-02', end: '2027-03' }), '2027年2月 〜 3月');
});

// Worker の同期 API（KV はメモリ、Access の JWT はテスト用の鍵で作る）
const kv = () => { const m = new Map(); return { get: async k => m.get(k) ?? null, put: async (k, v) => void m.set(k, v) }; };
const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const jwk = { ...publicKey.export({ format: 'jwk' }), kid: 'k1', alg: 'RS256' };
const fetcher = async () => new Response(JSON.stringify({ keys: [jwk] }));
const b64u = o => Buffer.from(typeof o === 'string' ? o : JSON.stringify(o)).toString('base64url');
const jwt = (claims, key = privateKey) => {
  const h = b64u({ alg: 'RS256', kid: 'k1' }), p = b64u(claims);
  return `${h}.${p}.${createSign('RSA-SHA256').update(`${h}.${p}`).sign(key).toString('base64url')}`;
};
const ENV = () => ({ STATE: kv(), ACCESS_TEAM: 'team', ACCESS_AUD: 'aud1', OWNER_EMAIL: 'me@example.com' });
const good = { email: 'ME@example.com', aud: ['aud1'], iss: 'https://team.cloudflareaccess.com', exp: Date.now() / 1000 + 600 };
const req = (method, body, token) => new Request('https://x/api/state', { method, headers: { 'content-type': 'application/json', ...(token ? { 'Cf-Access-Jwt-Assertion': token } : {}) }, body: body && JSON.stringify(body) });

test('同期API：本人のログインなら保存でき、版が古いと409', async () => {
  const env = ENV(), t = jwt(good);
  let r = await handleState(req('GET', null, t), env, fetcher);
  assert.deepEqual(await r.json(), { rev: 0, data: {} });
  r = await handleState(req('PUT', { rev: 0, data: { status: { a: 'applied' } } }, t), env, fetcher);
  assert.equal((await r.json()).rev, 1);
  r = await handleState(req('PUT', { rev: 0, data: {} }, t), env, fetcher);
  assert.equal(r.status, 409);
  assert.deepEqual((await r.json()).data, { status: { a: 'applied' } });
});

test('同期API：ログインなし・他人・期限切れ・偽の署名・別アプリは403', async () => {
  const env = ENV();
  const other = generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey;
  for (const t of [null, jwt({ ...good, email: 'x@example.com' }), jwt({ ...good, exp: 1 }), jwt(good, other), jwt({ ...good, aud: ['zzz'] }), jwt({ ...good, iss: 'https://evil.cloudflareaccess.com' }), 'a.b.c']) {
    assert.equal((await handleState(req('GET', null, t), env, fetcher)).status, 403);
  }
});

test('同期API：Access 未設定なら503、KVなしは501', async () => {
  assert.equal((await handleState(req('GET', null, jwt(good)), { STATE: kv() }, fetcher)).status, 503);
  assert.equal((await handleState(req('GET'), {}, fetcher)).status, 501);
});
