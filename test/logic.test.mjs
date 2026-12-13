import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as L from '../public/logic.js';
import { onRequest } from '../functions/api/state.js';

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

// Cloudflare Pages Function（KV をメモリで代用）
const kv = () => { const m = new Map(); return { get: async k => m.get(k) ?? null, put: async (k, v) => void m.set(k, v) }; };
const req = (method, body, headers = {}) => new Request('https://x/api/state', { method, headers: { 'content-type': 'application/json', ...headers }, body: body && JSON.stringify(body) });

test('state API：保存と版の衝突', async () => {
  const env = { STATE: kv() };
  let r = await onRequest({ request: req('GET'), env });
  assert.deepEqual(await r.json(), { rev: 0, data: {} });
  r = await onRequest({ request: req('PUT', { rev: 0, data: { status: { a: 'applied' } } }), env });
  assert.equal(r.status, 200);
  assert.equal((await r.json()).rev, 1);
  r = await onRequest({ request: req('PUT', { rev: 0, data: {} }), env });
  assert.equal(r.status, 409);
  assert.deepEqual((await r.json()).data, { status: { a: 'applied' } });
});

test('state API：OWNER_EMAIL と違う人は拒否、KVなしは501', async () => {
  const env = { STATE: kv(), OWNER_EMAIL: 'me@example.com' };
  assert.equal((await onRequest({ request: req('GET'), env })).status, 403);
  assert.equal((await onRequest({ request: req('GET', null, { 'Cf-Access-Authenticated-User-Email': 'ME@example.com' }), env })).status, 200);
  assert.equal((await onRequest({ request: req('GET'), env: {} })).status, 501);
});
