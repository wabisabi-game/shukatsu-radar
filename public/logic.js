// 画面に依存しない計算。app.js とテスト（node --test）の両方から使う。
// 日付は 'YYYY-MM-DD'（日まで確定）か 'YYYY-MM'（月単位の目安）の文字列。

export const INDUSTRIES = {
  heavy: '重工・航空宇宙', consulting: '外資コンサル', finance: '外資金融', tech: 'IT・テック', shosha: '総合商社',
  developer: 'デベロッパー', airline: 'エアライン', shipping: '海運', jp: '日系大手', gov: '官公庁・研究機関'
};
export const TAGS = { alumni: '工学系院卒の就職先', popular: '理系院生の関心が高い', space: '航空宇宙・宇宙' };
export const KINDS = {
  intern: 'インターン', selection: '本選考', community: '選抜コミュニティ',
  event: 'イベント', rule: 'ルール', milestone: '自分の目標'
};
export const STATUS = { confirmed: '公式', reported: '報道・記事', estimated: '推定', plan: '目標', mine: '自分で追加' };
export const MINE = { todo: '未対応', doing: '準備中', applied: '応募済', passed: '通過', failed: '不通過', skip: '対象外' };

const pad = n => String(n).padStart(2, '0');
export const ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const todayStr = () => ymd(new Date());

export function parts(s) {
  const m = /^(\d{4})-(\d{2})(?:-(\d{2}))?$/.exec(s || '');
  return m ? { y: +m[1], m: +m[2], d: m[3] ? +m[3] : null } : null;
}
export const isDay = s => !!parts(s)?.d;
export function first(s) { const p = parts(s); return p ? new Date(p.y, p.m - 1, p.d || 1) : null; }
export function last(s) { const p = parts(s); return p ? (p.d ? new Date(p.y, p.m - 1, p.d) : new Date(p.y, p.m, 0)) : null; }
export function addDays(d, n) { const r = new Date(d); r.setDate(r.getDate() + n); return r; }
export function days(a, b) {
  return Math.round((Date.UTC(b.getFullYear(), b.getMonth(), b.getDate()) - Date.UTC(a.getFullYear(), a.getMonth(), a.getDate())) / 864e5);
}
const asDate = t => (t instanceof Date ? t : first(t));

// 予定が占める期間 [from, to]
export function span(e) {
  const f = [e.start, e.deadline, e.end].filter(parts).map(first);
  const l = [e.start, e.deadline, e.end].filter(parts).map(last);
  if (!f.length) return null;
  return { from: new Date(Math.min(...f)), to: new Date(Math.max(...l)) };
}
// 動くべき日：締切があれば締切、なければ開始（月単位なら月初＝早めに構える）
export function actionDate(e) {
  if (parts(e.deadline)) return last(e.deadline);
  return first(e.start || e.end);
}
export function timing(e, t) {
  t = asDate(t);
  const s = span(e);
  if (!s) return { phase: 'none', left: null };
  const a = actionDate(e);
  const left = days(t, a);
  if (s.to < t) return { phase: 'past', left };
  if (s.from <= t) return { phase: 'open', left: days(t, parts(e.deadline) ? a : s.to) };
  return { phase: left <= 7 ? 'urgent' : left <= 30 ? 'soon' : 'later', left };
}
export const byAction = (a, b) => actionDate(a) - actionDate(b);

// 自分の状況で「終わった／関係ない」もの
export const settled = st => ['applied', 'passed', 'failed', 'skip'].includes(st);

// 今動くべき予定：開催中か、horizon 日以内に動く日が来る
export function actionable(events, t, mine = {}, horizon = 30) {
  return events
    .map(e => ({ e, ...timing(e, t) }))
    .filter(x => x.phase !== 'past' && x.phase !== 'none' && !settled(mine[x.e.id]) && (x.phase === 'open' || x.left <= horizon))
    .sort((a, b) => byAction(a.e, b.e));
}

// スキルごとに「いつまでに」「いつから始めるか」を出す（自分の目標＝milestone は『必要になる予定』に数えない）
export function skillPlan(skills, events, t) {
  t = asDate(t);
  const order = { late: 0, now: 1, later: 2, none: 3 };
  return skills.map(s => {
    const linked = events.filter(e => e.kind !== 'milestone' && (e.skills || []).includes(s.id) && span(e) && span(e).to >= t).sort(byAction);
    const next = linked.find(e => actionDate(e) >= t) || linked[0];
    const need = next ? actionDate(next) : null;
    const startBy = need ? addDays(need, -7 * (s.prepWeeks || 4)) : null;
    const lead = startBy ? days(t, startBy) : null;
    const state = !need ? 'none' : lead < 0 ? 'late' : lead <= 14 ? 'now' : 'later';
    return { skill: s, linked, next, need, startBy, lead, state };
  }).sort((a, b) => order[a.state] - order[b.state] || (a.need && b.need ? a.need - b.need : 0));
}

// 企業ウォッチリストの網羅状況
export function coverage(watch, events) {
  return watch.map(g => ({
    ...g,
    companies: g.companies.map(c => {
      const names = [c.name, ...(c.aliases || [])];
      const hits = events.filter(e => e.org && names.includes(e.org));
      return { ...c, hits };
    })
  }));
}

// 学年は 1〜4 が学部、5・6 が修士1・2年
export const gradeLabel = g => (g <= 4 ? `学部${g}年` : `修士${g - 4}年`);

// 年度（4月始まり）
const fy = d => (d.getMonth() >= 3 ? d.getFullYear() : d.getFullYear() - 1);
export function gradeAt(gradeNow, when, t) {
  return gradeNow + fy(asDate(when)) - fy(asDate(t));
}

// 奨学金の対象判定。prof = { grade, gpa, pref }
export function eligibility(s, prof, t) {
  const why = [];
  let no = false, check = false;
  if (s.grades?.length && prof.grade) {
    const g = gradeAt(+prof.grade, s.gradeAt || s.applyStart || s.applyEnd, t);
    if (!s.grades.includes(g)) { no = true; why.push(`${fmt(s.gradeAt || s.applyStart)}時点で${gradeLabel(g)}（対象は${s.grades.map(gradeLabel).join('・')}）`); }
  }
  if (s.gpaMin != null) {
    if (prof.gpa === '' || prof.gpa == null) { check = true; why.push(`GPA ${s.gpaMin}以上が条件`); }
    else if (+prof.gpa < s.gpaMin) { no = true; why.push(`GPA ${s.gpaMin}以上が条件`); }
  }
  if (s.region) {
    if (!prof.pref) { check = true; why.push(`${s.region}在住・在学が条件`); }
    else if (prof.pref !== s.region) { no = true; why.push(`${s.region}在住・在学が条件`); }
  }
  if (s.incomeNote && s.type === '給付') check = true;
  return { state: no ? 'no' : check ? 'check' : 'ok', why };
}
export function scholarshipTiming(s, t) {
  return timing({ start: s.applyStart, end: s.applyEnd, deadline: isDay(s.applyEnd) ? s.applyEnd : undefined }, t);
}

// 表示用
const W = '日月火水木金土';
export function fmt(s) {
  const p = parts(s);
  if (!p) return '';
  if (!p.d) return `${p.y}年${p.m}月`;
  const d = first(s);
  return `${p.y}年${p.m}月${p.d}日(${W[d.getDay()]})`;
}
export function fmtShort(s) {
  const p = parts(s);
  if (!p) return '';
  return p.d ? `${p.m}/${p.d}` : `${p.m}月`;
}
export function fmtRange(e) {
  const a = e.start || e.end, b = e.end && e.end !== e.start ? e.end : null;
  let r = a ? fmt(a) : '';
  if (b) r += ` 〜 ${parts(b).y === parts(a).y ? fmt(b).replace(/^\d+年/, '') : fmt(b)}`;
  return r;
}
export function leftLabel(x) {
  if (x.phase === 'open') return x.left >= 0 ? `受付中・あと${x.left}日` : '受付中';
  if (x.left === 0) return '今日';
  if (x.left > 0) return `あと${x.left}日`;
  return `${-x.left}日前`;
}

// カレンダー：月のマス目（月曜始まり、6週）
export function monthGrid(y, m) {
  const f = new Date(y, m - 1, 1);
  const off = (f.getDay() + 6) % 7;
  return Array.from({ length: 42 }, (_, i) => addDays(f, i - off));
}
// その月に重なる予定
export function inMonth(events, y, m) {
  const a = new Date(y, m - 1, 1), b = new Date(y, m, 0);
  return events.filter(e => { const s = span(e); return s && s.from <= b && s.to >= a; });
}
// その日に印を付ける予定（日付まで確定しているものだけ）
export function onDay(events, d) {
  const k = ymd(d);
  return events.filter(e => [e.start, e.deadline, e.end].some(x => isDay(x) && x === k) ||
    (isDay(e.start) && isDay(e.end) && first(e.start) <= d && d <= last(e.end)));
}

// iCalendar 書き出し
const icsText = s => String(s || '').replace(/\\/g, '\\\\').replace(/[,;]/g, m => '\\' + m).replace(/\r?\n/g, '\\n');
const icsDate = d => ymd(d).replace(/-/g, '');
export function toICS(events, stamp = new Date()) {
  const st = stamp.toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
  const out = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//shukatsu-radar//JA', 'CALSCALE:GREGORIAN', 'X-WR-CALNAME:就活レーダー'];
  const add = (uid, d, title, desc, url) => {
    out.push('BEGIN:VEVENT', `UID:${uid}@shukatsu-radar`, `DTSTAMP:${st}`,
      `DTSTART;VALUE=DATE:${icsDate(d)}`, `DTEND;VALUE=DATE:${icsDate(addDays(d, 1))}`,
      `SUMMARY:${icsText(title)}`, `DESCRIPTION:${icsText(desc)}`);
    if (/^https:\/\//.test(url || '')) out.push(`URL:${url}`);
    out.push('END:VEVENT');
  };
  for (const e of events) {
    const tag = e.status === 'estimated' ? '［推定］' : e.status === 'reported' ? '［報道］' : '';
    const desc = [STATUS[e.status], e.note, e.source && `出典: ${e.source}`].filter(Boolean).join('\n');
    if (parts(e.start)) add(e.id, first(e.start), (isDay(e.start) ? '' : '［時期の目安］') + tag + e.title, desc, e.url);
    if (parts(e.deadline)) add(e.id + '-dl', last(e.deadline), '締切: ' + tag + e.title, desc, e.url);
    if (!parts(e.start) && !parts(e.deadline) && parts(e.end)) add(e.id, first(e.end), tag + e.title, desc, e.url);
  }
  out.push('END:VCALENDAR');
  return out.join('\r\n') + '\r\n';
}

// 収集対象の下書き（選んだ業界・企業・コミュニティ）を、リポジトリの watchlist / communities / profile に当てはめる。
// 既にある企業の lastChecked と別名は引き継ぐ。選んでいない業界の企業は外す。
export function applyTargets({ watchlist, communities, profile }, draft) {
  const old = new Map(watchlist.flatMap(g => g.companies.map(c => [c.name, c])));
  const inds = new Set(draft.industries);
  const groups = Object.keys(INDUSTRIES).filter(i => inds.has(i)).map(i => ({
    industry: i,
    companies: draft.companies.filter(c => c.industry === i).map(c => ({
      name: c.name, aliases: old.get(c.name)?.aliases ?? c.aliases ?? [], lastChecked: old.get(c.name)?.lastChecked ?? null
    }))
  })).filter(g => g.companies.length);
  const comms = communities.map(c => ({ ...c, watch: draft.watchComms[c.id] ?? c.watch !== false }));
  for (const n of draft.newComms || []) if (!comms.some(c => c.id === n.id)) comms.push(n);
  return { watchlist: groups, communities: comms, profile: { ...profile, industries: Object.keys(INDUSTRIES).filter(i => inds.has(i)) } };
}
// 名前か別名が一致するか
export const sameCompany = (a, b) => [a.name, ...(a.aliases || [])].some(n => n === b.name || (b.aliases || []).includes(n));
