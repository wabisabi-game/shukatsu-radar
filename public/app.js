import * as L from './logic.js';

const $ = (s, r = document) => r.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const https = u => (/^https:\/\/[^\s"<>]+$/.test(u || '') ? u : '');
const FILES = ['profile', 'events', 'communities', 'skills', 'scholarships', 'watchlist', 'changelog', 'meta', 'candidates'];
const LS = 'shukatsu-radar-state';
const D = {};
const blank = () => ({ status: {}, notes: {}, skill: {}, profile: { grade: '4', gpa: '', pref: '' }, lastSeen: null, custom: [] });
let S = { data: blank() };
const UI = { month: null, ind: new Set(), kind: new Set(), showDone: false, showNo: false };

const T = () => L.todayStr();
const TD = () => L.first(T());
const all = () => [...D.events, ...S.data.custom];
const find = id => all().find(e => e.id === id);
const indName = i => L.INDUSTRIES[i] || i;

/* ---------- 保存（この端末の中だけ。サーバーには送らない） ---------- */
function persist() { try { localStorage.setItem(LS, JSON.stringify(S)); } catch {} }
function initState() {
  try { const l = JSON.parse(localStorage.getItem(LS) || 'null'); if (l?.data) S = { data: { ...blank(), ...l.data } }; } catch {}
  navigator.storage?.persist?.().catch(() => {});
}
function save() { S.data.savedAt = new Date().toISOString(); persist(); }
// バックアップを読み込むときは、読み込んだ側の内容を優先して今の内容と合わせる
function merge(cur = {}, inc = {}) {
  const s = { ...blank(), ...cur }, l = { ...blank(), ...inc };
  const ids = new Set(l.custom.map(c => c.id));
  return {
    status: { ...s.status, ...l.status }, notes: { ...s.notes, ...l.notes }, skill: { ...s.skill, ...l.skill },
    profile: { ...s.profile, ...l.profile },
    lastSeen: [s.lastSeen, l.lastSeen].filter(Boolean).sort().pop() || null,
    custom: [...s.custom.filter(c => !ids.has(c.id)), ...l.custom]
  };
}
const backupText = () => JSON.stringify({ app: 'shukatsu-radar', v: 1, exportedAt: new Date().toISOString(), data: S.data });
function openBackup(msg = '') {
  $('#d-body').innerHTML = `<button class="btn sm d-close" data-act="close">閉じる</button>
    <h3 id="d-title">バックアップと引っ越し</h3>
    <p>自分の状況・メモ・追加した予定・奨学金用の入力は、<b>この端末のブラウザの中だけ</b>に保存されています。
      PCとスマホで同じ内容を使うときや、機種変更の前に、ここで書き出して、もう一方で読み込んでください。</p>
    <p class="note">iPhone では、ホーム画面に追加して使うと保存が消えにくくなります。</p>
    <div class="bar-ctl"><button class="btn pri" data-act="bk-copy">コピーする</button><button class="btn" data-act="bk-file">ファイルに保存</button></div>
    <label class="f">読み込む（書き出した内容を貼り付けるか、ファイルを選ぶ）<textarea id="bk-in" placeholder='{"app":"shukatsu-radar", ...}'></textarea></label>
    <div class="bar-ctl"><input type="file" id="bk-file" accept=".json,application/json"><button class="btn" data-act="bk-load">貼り付けた内容を読み込む</button></div>
    <p class="flag" role="status">${esc(msg)}</p>`;
  const dlg = $('#detail');
  if (!dlg.open) dlg.showModal();
}
function importBackup(text) {
  try {
    const j = JSON.parse(text);
    if (j?.app !== 'shukatsu-radar' || typeof j.data !== 'object') throw 0;
    S.data = merge(S.data, j.data); save();
    openBackup(`読み込みました（${j.exportedAt ? L.fmt(j.exportedAt.slice(0, 10)) + 'に書き出したもの' : ''}）。`);
  } catch { openBackup('読み込めませんでした。書き出した内容をそのまま貼り付けてください。'); }
}

/* ---------- 部品 ---------- */
const badge = s => `<span class="st st-${esc(s)}">${esc(L.STATUS[s] || s)}</span>`;
const tags = list => (list?.length ? list.map(indName).join('・') : '全業界');
const mineChip = k => (S.data.status[k] && S.data.status[k] !== 'todo' ? `<span class="mine">${esc(L.MINE[S.data.status[k]])}</span>` : '');
function row(e, t = T()) {
  const x = L.timing(e, t);
  const a = L.actionDate(e);
  const dl = L.parts(e.deadline);
  return `<li class="row" data-open="${esc(e.id)}" tabindex="0">
    <div class="when">${esc(L.fmtShort(dl ? e.deadline : (e.start || e.end)))}<small>${dl ? '締切' : L.isDay(e.start) ? L.fmt(e.start).slice(-3) : '目安'}</small></div>
    <div><div class="ttl">${esc(e.title)}</div>
      <div class="meta"><span>${esc(L.KINDS[e.kind] || '')}</span><span>${esc(tags(e.industries))}</span>${badge(e.status)}${mineChip(e.id)}</div></div>
    <div class="left ${x.phase}">${a ? esc(L.leftLabel(x)) : ''}</div></li>`;
}
const rows = (list, empty) => (list.length ? `<ul class="rows">${list.map(e => row(e)).join('')}</ul>` : `<p class="empty">${esc(empty)}</p>`);
const statusSelect = (key, label = '自分の状況') => `<label class="f">${label}<select data-status="${esc(key)}">${Object.entries(L.MINE).map(([k, v]) => `<option value="${k}" ${(S.data.status[key] || 'todo') === k ? 'selected' : ''}>${v}</option>`).join('')}</select></label>`;
const link = (u, t = '出典を開く') => (https(u) ? `<a href="${esc(https(u))}" target="_blank" rel="noopener">${esc(t)}</a>` : '');

/* ---------- 今やること ---------- */
const PHASES = [
  { l: '準備', s: '2026-12', e: '2027-02', d: '自己分析・選抜コミュニティ' },
  { l: 'サマー', s: '2027-03', e: '2027-08', d: 'ES・Webテスト・インターン' },
  { l: '秋冬・早期選考', s: '2027-09', e: '2028-02', d: '外資の内定・商社の早期' },
  { l: '本選考', s: '2028-03', e: '2028-06', d: '日系の選考' },
  { l: '内定〜卒業', s: '2028-07', e: '2029-03', d: '' }
];
function phaseBar() {
  const td = TD();
  const per = p => { const [y1, m1] = p.s.split('-'), [y2, m2] = p.e.split('-'); return `${y1.slice(2)}年${+m1}月–${y1 === y2 ? '' : y2.slice(2) + '年'}${+m2}月`; };
  return `<ol class="steps" aria-label="2026年12月から2029年3月までの段階">${PHASES.map(p => {
    const s = L.first(p.s), e = L.last(p.e), cls = td > e ? 'done' : td >= s ? 'now' : '';
    const pr = cls === 'now' ? Math.round((L.days(s, td) / L.days(s, e)) * 100) : 0;
    return `<li class="${cls}"><span class="per">${per(p)}</span><b>${esc(p.l)}${cls === 'now' ? '<em>いまここ</em>' : ''}</b>${p.d ? `<span class="d">${esc(p.d)}</span>` : ''}${cls === 'now' ? `<i style="--p:${pr}%"></i>` : ''}</li>`;
  }).join('')}</ol>`;
}
function vToday() {
  const t = T(), td = TD(), ev = all();
  const sel = D.events.find(e => e.id === 'jp-selection-open');
  const left = sel ? L.days(td, L.first(sel.start)) : null;
  const act = L.actionable(ev, t, S.data.status, 30);
  const plan = L.skillPlan(D.skills, ev, t).filter(p => p.state === 'late' || p.state === 'now');
  const news = D.changelog.filter(c => !S.data.lastSeen || c.date > S.data.lastSeen).slice(-5).reverse();
  const cov = L.coverage(D.watchlist, ev).flatMap(g => g.companies);
  const miss = cov.filter(c => !c.hits.length).length;
  const stale = L.days(L.first(D.meta.lastRun), td);
  const sch = D.scholarships.map(s => ({ s, x: L.scholarshipTiming(s, t), el: L.eligibility(s, S.data.profile, t) }))
    .filter(o => o.x.phase !== 'past' && o.el.state !== 'no' && !L.settled(S.data.status['s:' + o.s.id]))
    .sort((a, b) => L.last(a.s.applyEnd || a.s.applyStart) - L.last(b.s.applyEnd || b.s.applyStart)).slice(0, 3);
  return `<section class="hero">
    <div><h1>日系大手の本選考開始まで</h1>
      <span class="big">${left ?? '—'}<small>日</small></span>
      <p>新ルール案では2028年3月に始まります（報道段階で、正式決定はまだ）。外資・ITのサマー選考はその1年前、2027年春に始まります。</p></div>
    <div><h2 class="lbl">卒業までの段階</h2>${phaseBar()}</div>
  </section>
  <div class="grid2">
    <section class="sec"><div class="head"><h2>30日以内に動くこと</h2><span class="count">${act.length}</span></div>
      ${rows(act.map(x => x.e), '30日以内に動く予定はありません。')}</section>
    <section class="sec"><div class="head"><h2>今から始めるスキル</h2><span class="count">${plan.length}</span></div>
      ${plan.length ? `<ul class="rows">${plan.map(p => `<li class="row" data-go="skills" tabindex="0">
        <div class="when">${esc(L.fmtShort(L.ymd(p.startBy)))}<small>始める日</small></div>
        <div><div class="ttl">${esc(p.skill.name)}</div><div class="meta"><span>${esc(L.fmt(L.ymd(p.need)))}の「${esc(p.next.title)}」に必要</span></div></div>
        <div class="left urgent">${p.state === 'late' ? `${-p.lead}日遅れ` : `あと${p.lead}日`}</div></li>`).join('')}</ul>` : '<p class="empty">今すぐ始めるべきスキルはありません。</p>'}
    </section>
    <section class="sec"><div class="head"><h2>新着</h2>${news.length ? '<button class="btn sm" data-act="seen">既読にする</button>' : ''}</div>
      ${news.length ? `<ul class="rows">${news.map(c => `<li class="row" data-go="coverage" tabindex="0"><div class="when">${esc(L.fmtShort(c.date))}<small>収集</small></div><div><div class="ttl">${esc(c.summary)}</div><div class="meta">追加 ${c.added?.length || 0}件・更新 ${c.updated?.length || 0}件</div></div><div></div></li>`).join('')}</ul>` : '<p class="empty">前回見てから新しい情報はありません。</p>'}
    </section>
    <section class="sec"><div class="head"><h2>奨学金の締切</h2></div>
      ${sch.length ? `<ul class="rows">${sch.map(o => `<li class="row" data-go="scholarships" tabindex="0"><div class="when">${esc(L.fmtShort(o.s.applyEnd || o.s.applyStart))}<small>${L.isDay(o.s.applyEnd) ? '締切' : '目安'}</small></div><div><div class="ttl">${esc(o.s.name)}</div><div class="meta"><span>${esc(o.s.type)}・${esc(o.s.amount)}</span>${badge(o.s.status)}</div></div><div class="left ${o.x.phase}">${esc(L.leftLabel(o.x))}</div></li>`).join('')}</ul>` : '<p class="empty">対象になりそうな奨学金の締切はありません。</p>'}
    </section>
  </div>
  <section class="sec"><div class="head"><h2>漏れチェック</h2><a href="#coverage">詳しく見る</a></div>
    <p>ウォッチしている ${cov.length}社のうち、<b class="miss">${miss}社</b>はまだ企業別の29卒向け情報がありません。最後の自動収集は ${esc(L.fmt(D.meta.lastRun))}${stale > 8 ? `<b class="miss">（${stale}日前。収集が止まっているかもしれません）</b>` : `（${stale}日前）`}。</p>
  </section>`;
}

/* ---------- カレンダー ---------- */
const filtered = ev => ev.filter(e =>
  (!UI.ind.size || !e.industries?.length || e.industries.some(i => UI.ind.has(i))) &&
  (!UI.kind.size || UI.kind.has(e.kind)) &&
  (UI.showDone || !L.settled(S.data.status[e.id])));
const chips = (map, set, name) => `<div class="chips" role="group" aria-label="${name}">${Object.entries(map).map(([k, v]) => `<button class="chip" data-chip="${name}" data-k="${k}" aria-pressed="${set.has(k)}">${v}</button>`).join('')}</div>`;
function vCal() {
  const td = TD();
  const [y, m] = UI.month || [td.getFullYear(), td.getMonth() + 1];
  UI.month = [y, m];
  const ev = filtered(all());
  const days = L.monthGrid(y, m);
  const list = L.inMonth(ev, y, m).sort(L.byAction);
  const ind = Object.fromEntries(D.profile.industries.map(i => [i, indName(i)]));
  return `<div class="bar-ctl">
      <button class="btn sm" data-act="prev" aria-label="前の月">‹</button><span class="mon">${y}.${String(m).padStart(2, '0')}</span><button class="btn sm" data-act="next" aria-label="次の月">›</button>
      <button class="btn sm" data-act="thismonth">今月</button>
      <button class="btn sm" data-act="ics">カレンダーアプリ用に書き出す（.ics）</button>
    </div>
    ${chips(ind, UI.ind, 'ind')}${chips(L.KINDS, UI.kind, 'kind')}
    <label class="note"><input type="checkbox" data-act="showdone" ${UI.showDone ? 'checked' : ''} style="min-height:auto"> 応募済・対象外にしたものも表示</label>
    <div class="cal" style="margin-top:12px">${'月火水木金土日'.split('').map(w => `<div class="wd">${w}</div>`).join('')}
    ${days.map(d => {
      const items = L.onDay(ev, d);
      const k = L.ymd(d);
      return `<div class="d ${d.getMonth() + 1 !== m ? 'out' : ''} ${k === T() ? 'today' : ''}"><span class="n">${d.getDate()}</span>${items.slice(0, 3).map(e => `<button class="c ${e.deadline === k ? 'dl' : ''} ${esc(e.status)}" data-open="${esc(e.id)}" title="${esc(e.title)}">${e.deadline === k ? '締切 ' : ''}${esc(e.title)}</button>`).join('')}${items.length > 3 ? `<span class="note">他${items.length - 3}件</span>` : ''}</div>`;
    }).join('')}</div>
    <section class="sec"><div class="head"><h2>${m}月に関係する予定</h2><span class="count">${list.length}</span></div>
      <p class="note">日付が決まっていないものは「時期の目安」として、その月全体にかかる予定として出しています。</p>
      ${rows(list, 'この月の予定はありません。')}</section>
    <details class="add"><summary>自分で予定を追加する（説明会・面接・OB訪問など）</summary>
      <form id="addf" class="form" style="margin-top:12px">
        <label class="f">タイトル<input name="title" required maxlength="120"></label>
        <label class="f">日付<input name="start" type="date"></label>
        <label class="f">締切<input name="deadline" type="date"></label>
        <label class="f">種類<select name="kind">${Object.entries(L.KINDS).map(([k, v]) => `<option value="${k}" ${k === 'event' ? 'selected' : ''}>${v}</option>`).join('')}</select></label>
        <label class="f">業界<select name="ind"><option value="">全業界</option>${D.profile.industries.map(i => `<option value="${i}">${esc(indName(i))}</option>`).join('')}</select></label>
        <label class="f">URL<input name="url" type="url" placeholder="https://"></label>
        <label class="f" style="grid-column:1/-1">メモ<textarea name="note" maxlength="2000"></textarea></label>
        <button class="btn pri">追加する</button>
      </form></details>`;
}

/* ---------- ロードマップ ---------- */
function vRoad() {
  const td = TD(), t = T(), mine = new Set(D.profile.industries);
  const ind = Object.fromEntries(D.profile.industries.map(i => [i, indName(i)]));
  const ev = filtered(all()).filter(e => L.span(e) && (!e.industries?.length || e.industries.some(i => mine.has(i))))
    .sort((p, q) => L.span(p).from - L.span(q).from || L.byAction(p, q));
  const m0 = new Date(td.getFullYear(), td.getMonth(), 1);
  const ym = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  // 今月より前に始まって、まだ続いているものは今月にまとめる
  const key = e => { const s = L.span(e); return s.from < m0 ? (s.to >= td ? ym(m0) : 'past') : ym(s.from); };
  const groups = new Map();
  for (const e of ev) { const k = key(e); if (k === 'past' && !UI.roadPast) continue; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(e); }
  if (!groups.has(ym(m0))) groups.set(ym(m0), []);
  const keys = [...groups.keys()].sort((p, q) => (p === 'past' ? -1 : q === 'past' ? 1 : p < q ? -1 : 1));
  const nPast = ev.filter(e => key(e) === 'past').length;
  let lastY = '';
  const item = e => {
    const x = L.timing(e, t), hot = x.phase === 'open' || x.phase === 'urgent', a = L.actionDate(e);
    return `<li class="ri ${hot ? 'hot' : ''} ${x.phase === 'past' ? 'gone' : ''}" data-open="${esc(e.id)}" tabindex="0">
      <div class="ttl">${esc(e.title)}</div>
      <div class="meta"><span>${esc([e.start || e.end ? L.fmtRange(e) : '', e.deadline ? `締切 ${L.fmt(e.deadline)}` : ''].filter(Boolean).join('・'))}</span><span>${esc(L.KINDS[e.kind] || '')}</span><span>${esc(tags(e.industries))}</span>${badge(e.status)}${mineChip(e.id)}</div>
      ${a && x.phase !== 'past' ? `<span class="left ${x.phase}">${esc(L.leftLabel(x))}</span>` : ''}</li>`;
  };
  return `<section class="sec"><h2>2029年3月の卒業までの道のり</h2>
    <p class="note">上から下へ時間が進みます。選んでいる業界の予定と全業界共通の予定を、始まる月ごとにまとめています。朱色は今まさに受付中のもの。押すと詳細を開きます。</p>
    ${chips(ind, UI.ind, 'ind')}${chips(L.KINDS, UI.kind, 'kind')}
    <div class="bar-ctl"><label class="note"><input type="checkbox" data-act="roadpast" ${UI.roadPast ? 'checked' : ''} style="min-height:auto"> 終わった予定も表示（${nPast}件）</label>
      <label class="note"><input type="checkbox" data-act="showdone" ${UI.showDone ? 'checked' : ''} style="min-height:auto"> 応募済・対象外にしたものも表示</label></div>
    <ol class="tl">${keys.map(k => {
      const list = groups.get(k);
      if (k === 'past') return `<li class="tl-m done"><h3>終わった予定</h3><ul class="ris">${list.map(item).join('')}</ul></li>`;
      const [y, m] = k.split('-'), now = k === ym(m0);
      const yr = y !== lastY ? `<li class="tl-y">${y}年</li>` : '';
      lastY = y;
      return `${yr}<li class="tl-m ${now ? 'now' : ''}"><h3>${+m}月${now ? `<em>今月・今日は${td.getDate()}日</em>` : ''}</h3>
        ${list.length ? `<ul class="ris">${list.map(item).join('')}</ul>` : '<p class="note">今月から始まる予定はありません。</p>'}</li>`;
    }).join('')}<li class="tl-y end">2029年3月 修了</li></ol></section>`;
}

/* ---------- スキル ---------- */
const SK_GROUPS = [['今すぐ取りかかる', p => p.state === 'late' || p.state === 'now'], ['これから', p => p.state === 'later'], ['必要になる予定が未登録', p => p.state === 'none']];
const skState = p => (p.state === 'late' ? `${-p.lead}日遅れ` : p.state === 'now' ? `あと${p.lead}日で開始` : p.state === 'later' ? `${L.fmtShort(L.ymd(p.startBy))}から` : '時期未定');
function vSkills() {
  const plan = L.skillPlan(D.skills, all(), T());
  return `<section class="sec"><h2>どのスキルが、いつの、何に必要か</h2>
    <p class="note">押すと、目標・期限・進め方が開きます。「開始の目安」は、そのスキルが最初に必要になる予定から準備期間を逆算した日です。</p>
    ${SK_GROUPS.map(([h, f]) => {
      const list = plan.filter(f);
      return list.length ? `<div class="head"><h2>${esc(h)}</h2><span class="count">${list.length}</span></div>
        <div class="sks">${list.map(p => {
          const s = p.skill, v = +(S.data.skill[s.id] ?? 0), hot = p.state === 'late' || p.state === 'now';
          return `<button class="sk ${hot ? 'hot' : ''}" data-skill-open="${esc(s.id)}" aria-haspopup="dialog"><b>${esc(s.short || s.name)}</b><span>${esc(skState(p))}</span><i class="pb" aria-label="進み具合 ${v}%"><i style="width:${v}%"></i></i></button>`;
        }).join('')}</div>` : '';
    }).join('')}</section>`;
}
function openSkill(id) {
  const p = L.skillPlan(D.skills, all(), T()).find(x => x.skill.id === id);
  if (!p) return;
  const s = p.skill, v = +(S.data.skill[s.id] ?? 0), hot = p.state === 'late' || p.state === 'now';
  const label = { late: 'もう始めどきを過ぎています', now: '2週間以内に始める', later: 'まだ先', none: '必要になる予定が未登録' };
  $('#d-body').innerHTML = `<button class="btn sm d-close" data-act="close">閉じる</button>
    <h3 id="d-title">${esc(s.name)}</h3>
    <span class="${hot ? 'flag' : 'note'}">${label[p.state]}${p.state === 'late' ? `（${-p.lead}日遅れ）` : p.state === 'now' ? `（あと${p.lead}日）` : ''}</span>
    <div class="card"><dl><dt>目標</dt><dd>${esc(s.target)}</dd>
      <dt>いつまでに</dt><dd>${p.need ? `${esc(L.fmt(L.ymd(p.need)))}　<a href="#" data-open="${esc(p.next.id)}">${esc(p.next.title)}</a>` : '—'}</dd>
      <dt>開始の目安</dt><dd>${p.startBy ? esc(L.fmt(L.ymd(p.startBy))) : '—'}（準備に${s.prepWeeks}週間）</dd>
      <dt>なぜ必要か</dt><dd>${esc(s.why)}</dd>
      <dt>進め方</dt><dd>${esc(s.how)}</dd>
      ${s.resources?.length ? `<dt>リンク</dt><dd>${s.resources.map(r => link(r.url, r.label)).join('<br>')}</dd>` : ''}
      ${p.linked.length ? `<dt>必要な予定</dt><dd><ul class="plain">${p.linked.slice(0, 8).map(e => `<li><a href="#" data-open="${esc(e.id)}">${esc(e.title)}</a></li>`).join('')}${p.linked.length > 8 ? `<li class="note">ほか${p.linked.length - 8}件</li>` : ''}</ul></dd>` : ''}</dl></div>
    <label class="prog">進み具合<input type="range" min="0" max="100" step="10" value="${v}" data-skill="${esc(s.id)}" aria-label="${esc(s.name)}の進み具合"><output>${v}%</output></label>`;
  const dlg = $('#detail');
  if (!dlg.open) dlg.showModal();
}

/* ---------- コミュニティ ---------- */
function vComm() {
  const ev = all().filter(e => e.kind === 'community').sort(L.byAction);
  return `<section class="sec"><div class="head"><h2>選抜コミュニティの予定</h2><span class="count">${ev.length}</span></div>${rows(ev, '登録された予定はありません。')}</section>
    <section class="sec"><h2>選抜コミュニティ一覧</h2>
    <p class="note">紹介記事で名前を確かめた段階のものが多く、募集時期は定期収集で公式サイトから埋めていきます。</p>
    <div class="cards">${D.communities.map(c => `<article class="card">
      <h3>${esc(c.name)}</h3><div class="meta">${badge(c.status)}${mineChip('c:' + c.id)}</div>
      <dl><dt>運営</dt><dd>${esc(c.operator || '未確認')}</dd><dt>対象</dt><dd>${esc(c.target)}</dd>
        <dt>業界</dt><dd>${esc(tags(c.industries))}</dd><dt>募集時期</dt><dd>${esc(c.window)}</dd>
        ${c.note ? `<dt>メモ</dt><dd>${esc(c.note)}</dd>` : ''}${https(c.url) ? `<dt>リンク</dt><dd>${link(c.url, '公式・募集ページ')}</dd>` : ''}
        <dt>確認日</dt><dd>${esc(c.verifiedAt)}</dd></dl>
      ${statusSelect('c:' + c.id)}
    </article>`).join('')}</div></section>`;
}

/* ---------- 奨学金 ---------- */
function vSchol() {
  const t = T(), p = S.data.profile;
  const list = D.scholarships.map(s => ({ s, x: L.scholarshipTiming(s, t), el: L.eligibility(s, p, t) }))
    .filter(o => UI.showNo || (o.el.state !== 'no' && o.x.phase !== 'past'))
    .sort((a, b) => L.last(a.s.applyEnd || a.s.applyStart) - L.last(b.s.applyEnd || b.s.applyStart));
  const elb = { ok: ['対象になりそう', 'ok-b'], check: ['条件を要確認', ''], no: ['対象外', 'no-b'] };
  return `<section class="sec"><h2>奨学金の条件と期限</h2>
    <p class="note">ここに入れた内容は、この端末と自分専用のサーバー領域にだけ保存され、データのリポジトリには入りません。</p>
    <form class="form" id="proff" style="margin:12px 0 20px">
      <label class="f">今の学年<select name="grade"><option value="">未設定</option>${[1, 2, 3, 4, 5, 6].map(g => `<option value="${g}" ${+p.grade === g ? 'selected' : ''}>${L.gradeLabel(g)}</option>`).join('')}</select></label>
      <label class="f">累積GPA<input name="gpa" inputmode="decimal" value="${esc(p.gpa)}" placeholder="例 3.2"></label>
      <label class="f">都道府県（在住・在学）<input name="pref" value="${esc(p.pref)}" placeholder="例 東京都"></label>
      <label class="note"><input type="checkbox" data-act="showno" ${UI.showNo ? 'checked' : ''} style="min-height:auto"> 対象外・募集終了も表示</label>
    </form>
    <div class="cards">${list.map(({ s, x, el }) => `<article class="card ${x.phase === 'open' || x.phase === 'urgent' ? 'late' : ''}">
      <h3>${esc(s.name)}</h3>
      <div class="meta"><span class="st ${elb[el.state][1]}">${elb[el.state][0]}</span>${badge(s.status)}<span>${esc(s.type)}</span>${mineChip('s:' + s.id)}</div>
      <dl><dt>募集期間</dt><dd>${esc(L.fmtRange({ start: s.applyStart, end: s.applyEnd }))} <b class="${x.phase === 'open' || x.phase === 'urgent' ? 'flag' : ''}">${x.phase === 'past' ? '終了' : esc(L.leftLabel(x))}</b></dd>
        <dt>実施</dt><dd>${esc(s.provider)}</dd><dt>金額</dt><dd>${esc(s.amount)}</dd>
        <dt>応募の流れ</dt><dd>${esc(s.route)}</dd><dt>対象学年</dt><dd>${esc(s.grades.map(L.gradeLabel).join('・'))}（${esc(L.fmt(s.gradeAt))}時点）</dd>
        <dt>条件</dt><dd><ul>${s.conditions.map(c => `<li>${esc(c)}</li>`).join('')}${s.incomeNote ? `<li>${esc(s.incomeNote)}</li>` : ''}</ul></dd>
        <dt>併用</dt><dd>${esc(s.concurrent)}</dd>
        ${el.why.length ? `<dt>判定の理由</dt><dd>${el.why.map(esc).join('<br>')}</dd>` : ''}
        ${s.note ? `<dt>メモ</dt><dd>${esc(s.note)}</dd>` : ''}
        <dt>出典</dt><dd>${link(s.url, '募集ページ')}（${esc(s.verifiedAt)} 確認）</dd></dl>
      ${statusSelect('s:' + s.id, '応募の状況')}
    </article>`).join('') || '<p class="empty">表示できる奨学金がありません。</p>'}</div>
    ${!D.profile.university ? '<p class="note" style="margin-top:20px">大学独自や自治体の奨学金も探すには、データの profile.json に大学名と都道府県を入れてください（定期収集がそれを使って探します）。</p>' : ''}
  </section>`;
}

/* ---------- 漏れチェック ---------- */
function vCov() {
  const cov = L.coverage(D.watchlist, all());
  const allC = cov.flatMap(g => g.companies), hit = allC.filter(c => c.hits.length).length;
  return `<section class="sec"><h2>情報の網羅状況</h2>
    <p>ウォッチ中 ${allC.length}社のうち、29卒向けの企業別情報があるのは <b>${hit}社</b>。</p>
    <div class="meter" aria-hidden="true"><i style="width:${(hit / allC.length) * 100}%"></i></div>
    <p class="note">最後の自動収集：${esc(L.fmt(D.meta.lastRun))}（${esc(D.meta.runBy)}）。定期収集は確認日が古い企業から順に調べ、見つけた公式情報を追加します。</p>
  </section>
  ${cov.map(g => `<section class="sec"><div class="head"><h2>${esc(indName(g.industry))}</h2><span class="count">${g.companies.filter(c => c.hits.length).length}/${g.companies.length}</span></div>
    <table class="stack"><thead><tr><th>企業</th><th>29卒向けの情報</th><th>最終確認</th></tr></thead><tbody>
    ${g.companies.map(c => `<tr><td>${esc(c.name)}</td><td>${c.hits.length ? c.hits.map(e => `<a href="#" data-open="${esc(e.id)}">${esc(e.title)}</a>`).join('<br>') : '<span class="miss">未取得</span>'}</td><td>${esc(c.lastChecked || '未確認')}</td></tr>`).join('')}
    </tbody></table></section>`).join('')}
  <section class="sec"><div class="head"><h2>収集の履歴</h2></div>
    <ul class="rows">${D.changelog.slice().reverse().map(c => `<li class="row" style="cursor:default"><div class="when">${esc(L.fmtShort(c.date))}<small>${esc(c.date.slice(0, 4))}</small></div><div><div class="ttl">${esc(c.summary)}</div><div class="meta">追加 ${c.added?.length || 0}件・更新 ${c.updated?.length || 0}件</div></div><div></div></li>`).join('')}</ul>
  </section>`;
}

/* ---------- 収集対象 ---------- */
const REPO = 'wabisabi-game/shukatsu-radar';
const TOKEN_KEY = 'shukatsu-radar-gh-token';
const getToken = () => { try { return localStorage.getItem(TOKEN_KEY) || ''; } catch { return ''; } };
function draftInit() {
  if (UI.tg) return UI.tg;
  UI.tg = {
    industries: [...D.profile.industries],
    companies: D.watchlist.flatMap(g => g.companies.map(c => ({ name: c.name, aliases: c.aliases || [], industry: g.industry }))),
    watchComms: Object.fromEntries(D.communities.map(c => [c.id, c.watch !== false])),
    newComms: [], q: '', tag: '', msg: ''
  };
  return UI.tg;
}
const draftResult = () => L.applyTargets({ watchlist: D.watchlist, communities: D.communities, profile: D.profile }, UI.tg);
function changes() {
  const r = draftResult();
  return ['watchlist', 'communities', 'profile'].filter(k => JSON.stringify(r[k]) !== JSON.stringify(D[k]));
}
function vTargets() {
  const g = draftInit(), inds = new Set(g.industries);
  const q = g.q.trim().toLowerCase();
  const picked = c => g.companies.some(x => L.sameCompany(x, c));
  const cands = D.candidates.companies;
  // 候補にない、自分で足した企業も一覧に出す
  const extra = g.companies.filter(x => !cands.some(c => L.sameCompany(x, c))).map(x => ({ ...x, tags: [], mine: true }));
  const list = [...cands, ...extra].filter(c => (!q || c.name.toLowerCase().includes(q)) && (!g.tag || c.tags.includes(g.tag)));
  const ch = changes();
  const nC = g.companies.filter(c => inds.has(c.industry)).length, nM = Object.values(g.watchComms).filter(Boolean).length + g.newComms.length;
  const types = [...new Set(D.communities.map(c => c.type || '選抜コミュニティ'))];
  return `<section class="sec"><h2>毎朝の収集で調べる対象を選ぶ</h2>
    <p>ここで選んだ業界・企業・コミュニティを、定期収集が毎朝順番に調べます。保存すると GitHub のデータが書き換わり、翌朝の収集から使われます。</p>
    <div class="kpis"><div><b>${inds.size}</b>業界</div><div><b>${nC}</b>社</div><div><b>${nM}</b>コミュニティ・サービス</div></div>
  </section>
  <section class="sec"><div class="head"><h2>業界</h2></div>
    <p class="note">外した業界の企業は収集の対象から外れます。</p>
    <div class="chips">${Object.entries(L.INDUSTRIES).map(([k, v]) => `<button class="chip" data-tg-ind="${k}" aria-pressed="${inds.has(k)}">${esc(v)}</button>`).join('')}</div>
  </section>
  <section class="sec"><div class="head"><h2>企業</h2><span class="count">${nC}</span></div>
    <div class="bar-ctl"><input id="tg-q" type="search" placeholder="企業名で絞り込む" value="${esc(g.q)}" aria-label="企業名で絞り込む">
      <div class="chips"><button class="chip" data-tg-tag="" aria-pressed="${!g.tag}">すべて</button>${Object.entries(L.TAGS).map(([k, v]) => `<button class="chip" data-tg-tag="${k}" aria-pressed="${g.tag === k}">${esc(v)}</button>`).join('')}</div></div>
    <details class="add" style="margin-top:0"><summary>候補の出どころ</summary><ul class="note">${Object.entries(D.candidates.sources).map(([k, v]) => `<li><b>${esc(L.TAGS[k])}</b>：${esc(v)}</li>`).join('')}</ul></details>
    ${Object.keys(L.INDUSTRIES).filter(i => inds.has(i)).map(i => {
      const rows = list.filter(c => c.industry === i);
      if (!rows.length) return '';
      return `<h3 class="tg-h">${esc(L.INDUSTRIES[i])}<span>${g.companies.filter(c => c.industry === i).length}社を選択中</span></h3><ul class="tg">${rows.map(c => `<li><label><input type="checkbox" data-tg-co="${esc(c.name)}" data-ind="${esc(c.industry)}" ${picked(c) ? 'checked' : ''}><span>${esc(c.name)}</span></label>${c.tags.map(t => `<span class="tag tag-${t}">${esc(L.TAGS[t])}</span>`).join('')}${c.mine ? '<span class="tag">自分で追加</span>' : ''}</li>`).join('')}</ul>`;
    }).join('')}
    <form id="tg-add" class="form" style="margin-top:16px"><label class="f">候補にない企業を追加<input name="name" required maxlength="80" placeholder="例 三菱重工航空エンジン"></label>
      <label class="f">業界<select name="ind">${Object.entries(L.INDUSTRIES).filter(([k]) => inds.has(k)).map(([k, v]) => `<option value="${k}">${esc(v)}</option>`).join('')}</select></label><button class="btn">追加</button></form>
  </section>
  <section class="sec"><div class="head"><h2>選抜コミュニティ・理系向けサービス</h2><span class="count">${nM}</span></div>
    ${types.map(t => `<h3 class="tg-h">${esc(t)}</h3><ul class="tg">${D.communities.filter(c => (c.type || '選抜コミュニティ') === t).map(c => `<li><label><input type="checkbox" data-tg-cm="${esc(c.id)}" ${g.watchComms[c.id] ? 'checked' : ''}><span>${esc(c.name)}</span></label><span class="note">${esc(c.target)}</span></li>`).join('')}</ul>`).join('')}
    ${g.newComms.length ? `<h3 class="tg-h">自分で追加</h3><ul class="tg">${g.newComms.map(c => `<li><span>${esc(c.name)}</span><button class="btn sm" data-act="tg-delcm" data-id="${esc(c.id)}">取り消す</button></li>`).join('')}</ul>` : ''}
    <form id="tg-addcm" class="form" style="margin-top:16px"><label class="f">知っているコミュニティ・イベントを追加（収集で詳細を調べる）<input name="name" required maxlength="80"></label><button class="btn">追加</button></form>
  </section>
  <section class="sec savebar"><div class="head"><h2>保存</h2><span class="${ch.length ? 'flag' : 'note'}">${ch.length ? '未保存の変更あり' : '変更なし'}</span></div>
    ${getToken() ? `<p>GitHub に保存できます（トークン設定済み）。<button class="btn sm" data-act="tg-forget">トークンを消す</button></p>`
      : `<details class="add" style="margin-top:0"><summary>GitHub に直接保存するための設定（初回だけ）</summary>
        <ol class="note"><li>wabisabi-game で GitHub にログインし、Settings → Developer settings → Personal access tokens → Fine-grained tokens → Generate new token。</li>
          <li>Repository access は Only select repositories で <b>shukatsu-radar だけ</b>を選ぶ。Permissions の Contents を Read and write にする。</li>
          <li>できたトークンを下に貼る。トークンはこの端末のブラウザにだけ保存され、GitHub との通信にだけ使います。</li></ol>
        <div class="bar-ctl"><input id="tg-token" type="password" autocomplete="off" placeholder="github_pat_..." aria-label="GitHub トークン"><button class="btn" data-act="tg-settoken">保存する</button></div></details>`}
    <div class="bar-ctl"><button class="btn pri" data-act="tg-save" ${ch.length && getToken() ? '' : 'disabled'}>GitHub に保存して収集に反映</button>
      <button class="btn" data-act="tg-copy" ${ch.length ? '' : 'disabled'}>変更内容をコピー</button>
      <button class="btn" data-act="tg-reset" ${ch.length ? '' : 'disabled'}>変更を取り消す</button></div>
    <p class="flag" role="status" id="tg-msg">${esc(g.msg)}</p>
  </section>`;
}
const b64dec = b => new TextDecoder().decode(Uint8Array.from(atob(b.replace(/\s/g, '')), c => c.charCodeAt(0)));
async function saveTargets() {
  const tok = getToken();
  const gh = async (path, opt = {}) => {
    const r = await fetch(`https://api.github.com/repos/${REPO}${path}`, { ...opt, headers: { Authorization: `Bearer ${tok}`, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28', ...(opt.body ? { 'Content-Type': 'application/json' } : {}) } });
    if (!r.ok) throw new Error(r.status === 401 ? 'トークンが無効か期限切れです' : r.status === 403 || r.status === 404 ? 'トークンにこのリポジトリへの書き込み権限がありません' : r.status === 409 || r.status === 422 ? 'ほかの更新と重なりました。もう一度保存してください' : `GitHub の応答 ${r.status}`);
    return r.json();
  };
  const ref = await gh('/git/ref/heads/main');
  const head = await gh(`/git/commits/${ref.object.sha}`);
  // 定期収集が先に書き換えているかもしれないので、最新の内容に下書きを当てはめる
  const cur = {};
  for (const k of ['watchlist', 'communities', 'profile']) cur[k] = JSON.parse(b64dec((await gh(`/contents/public/data/${k}.json?ref=${ref.object.sha}`)).content));
  const next = L.applyTargets(cur, UI.tg);
  const files = ['watchlist', 'communities', 'profile'].filter(k => JSON.stringify(next[k]) !== JSON.stringify(cur[k]));
  if (!files.length) return { files, next };
  const tree = await gh('/git/trees', { method: 'POST', body: JSON.stringify({ base_tree: head.tree.sha, tree: files.map(k => ({ path: `public/data/${k}.json`, mode: '100644', type: 'blob', content: JSON.stringify(next[k], null, 1) + '\n' })) }) });
  const who = { name: 'wabisabi-game', email: '350470642+wabisabi-game@users.noreply.github.com', date: new Date().toISOString() };
  const commit = await gh('/git/commits', { method: 'POST', body: JSON.stringify({ message: 'targets: 収集対象を更新（アプリから）', tree: tree.sha, parents: [ref.object.sha], author: who, committer: who }) });
  await gh('/git/refs/heads/main', { method: 'PATCH', body: JSON.stringify({ sha: commit.sha }) });
  return { files, next };
}

/* ---------- 詳細 ---------- */
function openDetail(id) {
  const e = find(id);
  if (!e) return;
  const x = L.timing(e, T());
  const sk = (e.skills || []).map(s => D.skills.find(k => k.id === s)?.name).filter(Boolean);
  $('#d-body').innerHTML = `<button class="btn sm d-close" data-act="close">閉じる</button>
    <h3 id="d-title">${esc(e.title)}</h3>
    <div class="meta">${badge(e.status)}<span>${esc(L.KINDS[e.kind] || '')}</span><span>${esc(tags(e.industries))}</span>${e.org ? `<span>${esc(e.org)}</span>` : ''}</div>
    <div class="card" style="border-top:0"><dl>
      ${e.start || e.end ? `<dt>時期</dt><dd>${esc(L.fmtRange(e))}${L.isDay(e.start) ? '' : '（日付は未確定）'}</dd>` : ''}
      ${e.deadline ? `<dt>締切</dt><dd><b class="flag">${esc(L.fmt(e.deadline))}</b></dd>` : ''}
      ${x.phase !== 'none' ? `<dt>残り</dt><dd>${x.phase === 'past' ? '終了' : esc(L.leftLabel(x))}</dd>` : ''}
      ${sk.length ? `<dt>必要なスキル</dt><dd>${sk.map(esc).join('、')}</dd>` : ''}
      ${e.note ? `<dt>メモ</dt><dd>${esc(e.note)}</dd>` : ''}
      <dt>出典</dt><dd>${e.source ? esc(e.source) + ' ' : ''}${link(e.url) || '（なし）'}</dd>
      ${e.verifiedAt ? `<dt>確認日</dt><dd>${esc(e.verifiedAt)}</dd>` : ''}
    </dl></div>
    ${statusSelect(e.id)}
    <label class="f">自分用メモ<textarea data-note="${esc(e.id)}" maxlength="4000">${esc(S.data.notes[e.id] || '')}</textarea></label>
    ${e.status === 'mine' ? `<button class="btn sm" data-act="del" data-id="${esc(e.id)}">この予定を削除</button>` : ''}`;
  const dlg = $('#detail');
  if (!dlg.open) dlg.showModal();
}

/* ---------- ルーティングと操作 ---------- */
const VIEWS = { today: ['今やること', vToday], calendar: ['カレンダー', vCal], roadmap: ['ロードマップ', vRoad], skills: ['スキル', vSkills], communities: ['コミュニティ', vComm], scholarships: ['奨学金', vSchol], coverage: ['漏れチェック', vCov], targets: ['収集対象', vTargets] };
function render() {
  const k = VIEWS[location.hash.slice(1)] ? location.hash.slice(1) : 'today';
  $('#tabs').innerHTML = Object.entries(VIEWS).map(([id, [n]]) => `<a href="#${id}" ${id === k ? 'aria-current="page"' : ''}>${n}</a>`).join('');
  // 再描画しても、縦の位置と横スクロールする行（絞り込みなど）の位置はそのままにする
  const y = scrollY, keep = [...document.querySelectorAll('#view .chips[role=group], #view .scroll')].map(el => el.scrollLeft);
  $('#view').innerHTML = VIEWS[k][1]();
  document.querySelectorAll('#view .chips[role=group], #view .scroll').forEach((el, i) => { el.scrollLeft = keep[i] || 0; });
  scrollTo(0, y);
}
function centerTab() {
  const tabs = $('#tabs'), a = $('#tabs [aria-current]');
  if (a) tabs.scrollLeft = a.offsetLeft - (tabs.clientWidth - a.offsetWidth) / 2;
}
addEventListener('hashchange', () => { render(); centerTab(); scrollTo(0, 0); });

function downloadICS() {
  const blob = new Blob([L.toICS(filtered(all()))], { type: 'text/calendar;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'shukatsu-radar.ics';
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
document.addEventListener('click', ev => {
  const o = ev.target.closest('[data-open]');
  if (o) { ev.preventDefault(); return openDetail(o.dataset.open); }
  const g = ev.target.closest('[data-go]');
  if (g) { location.hash = g.dataset.go; return; }
  const ti = ev.target.closest('[data-tg-ind]');
  if (ti) { const g = UI.tg, k = ti.dataset.tgInd; g.industries = g.industries.includes(k) ? g.industries.filter(x => x !== k) : [...g.industries, k]; g.msg = ''; return render(); }
  const tt = ev.target.closest('[data-tg-tag]');
  if (tt) { UI.tg.tag = tt.dataset.tgTag; return render(); }
  const sko = ev.target.closest('[data-skill-open]');
  if (sko) return openSkill(sko.dataset.skillOpen);
  const c = ev.target.closest('[data-chip]');
  if (c) { const set = c.dataset.chip === 'ind' ? UI.ind : UI.kind; set.has(c.dataset.k) ? set.delete(c.dataset.k) : set.add(c.dataset.k); return render(); }
  const a = ev.target.closest('[data-act]');
  if (!a) return;
  const act = a.dataset.act;
  if (act === 'prev' || act === 'next') { let [y, m] = UI.month; m += act === 'next' ? 1 : -1; if (m < 1) { m = 12; y--; } if (m > 12) { m = 1; y++; } UI.month = [y, m]; render(); }
  else if (act === 'thismonth') { UI.month = null; render(); }
  else if (act === 'ics') downloadICS();
  else if (act === 'seen') { S.data.lastSeen = T(); save(); render(); }
  else if (act === 'close') $('#detail').close();
  else if (act === 'tg-settoken') { const v = $('#tg-token').value.trim(); if (v) { try { localStorage.setItem(TOKEN_KEY, v); } catch {} UI.tg.msg = 'トークンを保存しました。'; render(); } }
  else if (act === 'tg-forget') { try { localStorage.removeItem(TOKEN_KEY); } catch {} UI.tg.msg = 'トークンを消しました。'; render(); }
  else if (act === 'tg-reset') { UI.tg = null; render(); }
  else if (act === 'tg-delcm') { UI.tg.newComms = UI.tg.newComms.filter(c => c.id !== a.dataset.id); render(); }
  else if (act === 'tg-copy') { const r = draftResult(); const txt = JSON.stringify({ watchlist: r.watchlist, communities: r.communities, industries: r.profile.industries }, null, 1); navigator.clipboard.writeText(txt).then(() => { UI.tg.msg = 'コピーしました。Claude に貼れば反映できます。'; render(); }, () => { UI.tg.msg = 'コピーできませんでした。'; render(); }); }
  else if (act === 'tg-save') {
    a.disabled = true; $('#tg-msg').textContent = '保存しています…';
    saveTargets().then(({ files, next }) => {
      Object.assign(D, { watchlist: next.watchlist, communities: next.communities, profile: next.profile });
      UI.tg = null; draftInit();
      UI.tg.msg = files.length ? '保存しました。1〜2分でサイトに反映され、翌朝の収集から使われます。' : '最新のデータと同じだったので、保存するものはありませんでした。';
      render();
    }, e => { UI.tg.msg = '保存できませんでした：' + e.message; render(); });
  }
  else if (act === 'backup') openBackup();
  else if (act === 'bk-copy') navigator.clipboard.writeText(backupText()).then(() => openBackup('コピーしました。もう一方の端末で貼り付けて読み込んでください。'), () => { openBackup(''); $('#bk-in').value = backupText(); $('#bk-in').select(); });
  else if (act === 'bk-file') { const a2 = document.createElement('a'); a2.href = URL.createObjectURL(new Blob([backupText()], { type: 'application/json' })); a2.download = `shukatsu-radar-backup-${T()}.json`; document.body.append(a2); a2.click(); a2.remove(); }
  else if (act === 'bk-load') importBackup($('#bk-in').value);
  else if (act === 'del') { S.data.custom = S.data.custom.filter(e => e.id !== a.dataset.id); delete S.data.status[a.dataset.id]; delete S.data.notes[a.dataset.id]; save(); $('#detail').close(); render(); }
});
document.addEventListener('keydown', ev => {
  if (ev.key === 'Enter' && ev.target.matches('[data-open],[data-go]')) ev.target.click();
});
document.addEventListener('change', ev => {
  const t = ev.target;
  if (t.dataset.status) { S.data.status[t.dataset.status] = t.value; save(); if (!$('#detail').open) render(); }
  else if (t.dataset.act === 'showdone') { UI.showDone = t.checked; render(); }
  else if (t.dataset.act === 'roadpast') { UI.roadPast = t.checked; render(); }
  else if (t.dataset.act === 'showno') { UI.showNo = t.checked; render(); }
  else if (t.form?.id === 'proff') { S.data.profile[t.name] = t.value.trim(); save(); render(); }
  else if (t.dataset.tgCo !== undefined) {
    const g = UI.tg, c = { name: t.dataset.tgCo, industry: t.dataset.ind };
    g.companies = t.checked ? [...g.companies, { ...c, aliases: [] }] : g.companies.filter(x => !L.sameCompany(x, { name: c.name, aliases: [] }) && !L.sameCompany({ name: c.name, aliases: (D.candidates.companies.find(k => k.name === c.name)?.aliases) || [] }, x));
    g.msg = ''; render();
  }
  else if (t.dataset.tgCm) { UI.tg.watchComms[t.dataset.tgCm] = t.checked; UI.tg.msg = ''; render(); }
  else if (t.dataset.skill) { S.data.skill[t.dataset.skill] = +t.value; save(); }
  else if (t.id === 'bk-file' && t.files[0]) t.files[0].text().then(importBackup);
});
document.addEventListener('input', ev => {
  const t = ev.target;
  if (t.id === 'tg-q') { UI.tg.q = t.value; render(); const i = $('#tg-q'); i.focus(); i.setSelectionRange(i.value.length, i.value.length); return; }
  if (t.dataset.note !== undefined) { S.data.notes[t.dataset.note] = t.value; save(); }
  if (t.dataset.skill) t.nextElementSibling.textContent = t.value + '%';
  if (t.dataset.skill) { const b = document.querySelector(`[data-skill-open="${CSS.escape(t.dataset.skill)}"] .pb i`); if (b) b.style.width = t.value + '%'; }
});
document.addEventListener('submit', ev => {
  if (ev.target.id === 'tg-add' || ev.target.id === 'tg-addcm') {
    ev.preventDefault();
    const f = new FormData(ev.target), name = String(f.get('name')).trim(), g = UI.tg;
    if (!name) return;
    if (ev.target.id === 'tg-add') { if (!g.companies.some(x => L.sameCompany(x, { name }))) g.companies.push({ name, industry: f.get('ind'), aliases: [] }); }
    else g.newComms.push({ id: 'my-' + Date.now().toString(36), name, operator: '', industries: [], target: '未確認', window: '未確認', status: 'estimated', url: '', note: 'アプリから追加。収集で詳細を調べる。', verifiedAt: T(), type: '自分で追加', watch: true });
    g.msg = ''; return render();
  }
  if (ev.target.id !== 'addf') return;
  ev.preventDefault();
  const f = new FormData(ev.target);
  const e = {
    id: 'my-' + Date.now().toString(36), title: f.get('title').trim(), kind: f.get('kind'), status: 'mine',
    industries: f.get('ind') ? [f.get('ind')] : [], start: f.get('start') || undefined, deadline: f.get('deadline') || undefined,
    url: https(f.get('url').trim()), note: f.get('note').trim(), skills: [], source: '自分で追加', verifiedAt: T()
  };
  if (!e.title || (!e.start && !e.deadline)) return;
  S.data.custom.push(e); save(); render();
});
$('#detail').addEventListener('close', render);

(async () => {
  try {
    const got = await Promise.all(FILES.map(f => fetch(`data/${f}.json`, { cache: 'no-cache' }).then(r => { if (!r.ok) throw new Error(f); return r.json(); })));
    FILES.forEach((f, i) => (D[f] = got[i]));
  } catch (e) {
    $('#view').innerHTML = `<p class="empty">データを読み込めませんでした（${esc(e.message)}）。再読み込みしてください。</p>`;
    return;
  }
  initState();
  render();
})();
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
