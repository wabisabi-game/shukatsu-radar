// データの形を確かめる。定期収集エージェントは push 前に必ず実行する。
// 使い方: node scripts/validate.mjs   （問題があれば一覧を出して終了コード1）
import { readFileSync } from 'node:fs';
import { INDUSTRIES, KINDS, STATUS, TAGS, parts } from '../public/logic.js';

const dir = new URL('../public/data/', import.meta.url);
const errors = [];
const load = f => {
  try { return JSON.parse(readFileSync(new URL(f, dir), 'utf8')); }
  catch (e) { errors.push(`${f}: JSONとして読めない (${e.message})`); return null; }
};
const err = (f, id, msg) => errors.push(`${f} [${id ?? '?'}]: ${msg}`);
const date = v => v === undefined || v === null || v === '' || !!parts(v);
const url = v => !v || /^https:\/\/[^\s"<>]+$/.test(v);
const ymd = v => /^\d{4}-\d{2}-\d{2}$/.test(v || '');

const events = load('events.json'), skills = load('skills.json'), comms = load('communities.json');
const schols = load('scholarships.json'), watch = load('watchlist.json'), profile = load('profile.json');
const changelog = load('changelog.json'), meta = load('meta.json'), cands = load('candidates.json');

const skillIds = new Set((skills || []).map(s => s.id));
const uniq = (f, list) => {
  const seen = new Set();
  for (const x of list || []) {
    if (!x.id || !/^[a-z0-9-]+$/.test(x.id)) err(f, x.id, 'id は英小文字・数字・ハイフンのみ');
    if (seen.has(x.id)) err(f, x.id, 'id が重複');
    seen.add(x.id);
  }
};

if (!Array.isArray(events)) errors.push('events.json: 配列であること');
uniq('events.json', events);
for (const e of events || []) {
  if (!e.title) err('events.json', e.id, 'title がない');
  if (!KINDS[e.kind]) err('events.json', e.id, `kind が不正: ${e.kind}`);
  if (!STATUS[e.status]) err('events.json', e.id, `status が不正: ${e.status}`);
  for (const k of ['start', 'end', 'deadline']) if (!date(e[k])) err('events.json', e.id, `${k} は YYYY-MM か YYYY-MM-DD`);
  if (!e.start && !e.deadline && !e.end) err('events.json', e.id, 'start / deadline / end のどれかが必要');
  if (e.start && e.end && parts(e.end) && parts(e.start) && e.end < e.start) err('events.json', e.id, 'end が start より前');
  for (const i of e.industries || []) if (!INDUSTRIES[i]) err('events.json', e.id, `industry が不正: ${i}`);
  for (const s of e.skills || []) if (!skillIds.has(s)) err('events.json', e.id, `skills.json にないスキル: ${s}`);
  if (!url(e.url)) err('events.json', e.id, 'url は https:// で始まること');
  if (e.status === 'confirmed' && !e.url) err('events.json', e.id, 'confirmed には出典URLが必要');
  if (!ymd(e.verifiedAt)) err('events.json', e.id, 'verifiedAt は YYYY-MM-DD');
}

uniq('skills.json', skills);
for (const s of skills || []) {
  if (!s.name) err('skills.json', s.id, 'name がない');
  if (!(s.prepWeeks > 0)) err('skills.json', s.id, 'prepWeeks は正の数');
  for (const r of s.resources || []) if (!url(r.url)) err('skills.json', s.id, 'resources の url は https://');
}

uniq('communities.json', comms);
for (const c of comms || []) {
  if (!c.name) err('communities.json', c.id, 'name がない');
  if (!STATUS[c.status]) err('communities.json', c.id, `status が不正: ${c.status}`);
  for (const i of c.industries || []) if (!INDUSTRIES[i]) err('communities.json', c.id, `industry が不正: ${i}`);
  if (!url(c.url)) err('communities.json', c.id, 'url は https://');
}

for (const c of comms || []) if (c.watch !== undefined && typeof c.watch !== 'boolean') err('communities.json', c.id, 'watch は true か false');
for (const c of cands?.companies || []) {
  if (!c.name || !INDUSTRIES[c.industry]) err('candidates.json', c.name, 'name と正しい industry が必要');
  for (const t of c.tags || []) if (!TAGS[t]) err('candidates.json', c.name, `tag が不正: ${t}`);
}

uniq('scholarships.json', schols);
for (const s of schols || []) {
  if (!s.name || !s.provider) err('scholarships.json', s.id, 'name と provider が必要');
  if (!['給付', '貸与'].includes(s.type)) err('scholarships.json', s.id, 'type は 給付 か 貸与');
  if (!STATUS[s.status]) err('scholarships.json', s.id, `status が不正: ${s.status}`);
  for (const k of ['applyStart', 'applyEnd', 'gradeAt']) if (!date(s[k])) err('scholarships.json', s.id, `${k} は YYYY-MM か YYYY-MM-DD`);
  if (!s.applyStart && !s.applyEnd) err('scholarships.json', s.id, 'applyStart か applyEnd が必要');
  if (s.gpaMin != null && typeof s.gpaMin !== 'number') err('scholarships.json', s.id, 'gpaMin は数値か null');
  if (!url(s.url)) err('scholarships.json', s.id, 'url は https://');
}

for (const g of watch || []) {
  if (!INDUSTRIES[g.industry]) err('watchlist.json', g.industry, 'industry が不正');
  for (const c of g.companies || []) {
    if (!c.name) err('watchlist.json', g.industry, '企業名がない');
    if (c.lastChecked != null && !ymd(c.lastChecked)) err('watchlist.json', c.name, 'lastChecked は YYYY-MM-DD か null');
  }
}

if (profile && !Number.isInteger(profile.gradYear)) err('profile.json', '-', 'gradYear は整数');
for (const c of changelog || []) if (!ymd(c.date) || !c.summary) err('changelog.json', c.date, 'date と summary が必要');
if (meta && !ymd(meta.lastRun)) err('meta.json', '-', 'lastRun は YYYY-MM-DD');

// 公開リポジトリに個人を特定できる語が混ざっていないか（語のリストは非公開の定期タスク側から環境変数で渡す）
if (process.env.PRIVATE_TERMS) {
  const re = new RegExp(process.env.PRIVATE_TERMS, 'i');
  for (const f of ['events.json', 'skills.json', 'communities.json', 'scholarships.json', 'watchlist.json', 'profile.json', 'changelog.json', 'meta.json', 'candidates.json']) {
    const m = readFileSync(new URL(f, dir), 'utf8').match(re);
    if (m) errors.push(`${f}: 公開してはいけない語が入っている（${m[0].length}文字の語）。一般的な表現に書き換えること`);
  }
}

if (errors.length) {
  console.error(`NG: ${errors.length}件\n` + errors.map(e => ' - ' + e).join('\n'));
  process.exit(1);
}
console.log(`OK: events ${events.length} / skills ${skills.length} / communities ${comms.length} / scholarships ${schols.length} / watch ${watch.reduce((n, g) => n + g.companies.length, 0)}社`);
