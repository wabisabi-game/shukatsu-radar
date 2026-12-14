// Edge で全画面を PC と iPhone 幅で開き、スクショとエラーを確認する。出力: e2e-out/
import { chromium } from 'playwright-core';
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const port = 8799, base = `http://localhost:${port}/`;
mkdirSync('e2e-out', { recursive: true });
const srv = spawn(process.execPath, ['scripts/serve.mjs'], { env: { ...process.env, PORT: port }, stdio: 'ignore' });
await new Promise(r => setTimeout(r, 600));
const browser = await chromium.launch({ executablePath: EDGE });
const problems = [];
const views = ['today', 'calendar', 'roadmap', 'skills', 'communities', 'scholarships', 'coverage', 'targets'];
try {
  for (const [name, vp, scheme] of [['pc', { width: 1280, height: 900 }, 'light'], ['phone', { width: 390, height: 844 }, 'light'], ['phone-dark', { width: 390, height: 844 }, 'dark']]) {
    const ctx = await browser.newContext({ viewport: vp, colorScheme: scheme, acceptDownloads: true, deviceScaleFactor: name === 'pc' ? 1 : 2 });
    const page = await ctx.newPage();
    page.on('pageerror', e => problems.push(`${name}: pageerror ${e.message}`));
    page.on('console', m => { if (m.type() === 'error') problems.push(`${name}: console ${m.text()}`); });
    for (const v of views) {
      await page.goto(base + '#' + v);
      await page.waitForSelector('#view .sec, #view .hero', { timeout: 8000 });
      await page.waitForTimeout(250);
      const w = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      if (w > 1) problems.push(`${name} #${v}: 横にはみ出し ${w}px`);
      if (name !== 'phone-dark' || v === 'today') await page.screenshot({ path: `e2e-out/${name}-${v}.png`, fullPage: v !== 'coverage' });
    }
    await ctx.close();
  }
  // 操作の確認
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, acceptDownloads: true });
  const page = await ctx.newPage();
  page.on('pageerror', e => problems.push(`ops: pageerror ${e.message}`));
  // 絞り込みを押しても、縦と横のスクロール位置が戻らない
  await page.goto(base + '#calendar'); await page.waitForSelector('.cal');
  await page.evaluate(() => { scrollTo(0, 300); document.querySelector('.chips[role=group]').scrollLeft = 150; });
  await page.evaluate(() => document.querySelectorAll('.chips[role=group] .chip')[4].click());
  await page.waitForTimeout(200);
  const pos = await page.evaluate(() => [scrollY, document.querySelector('.chips[role=group]').scrollLeft]);
  if (pos[0] !== 300 || pos[1] < 140) problems.push(`ops: 絞り込みでスクロールが戻る ${pos}`);
  await page.evaluate(() => document.querySelectorAll('.chips[role=group] .chip')[4].click());
  // ロードマップは縦のタイムライン、スキルはタイルから詳細が開く
  await page.goto(base + '#roadmap'); await page.waitForSelector('.tl .ri');
  if (await page.locator('.road, .lane-row').count()) problems.push('ops: ロードマップが横向きのまま');
  if (!(await page.locator('.tl-m.now').count())) problems.push('ops: ロードマップに今月がない');
  await page.goto(base + '#skills'); await page.waitForSelector('.sk');
  await page.click('.sk');
  await page.waitForSelector('dialog[open] [data-skill]');
  await page.screenshot({ path: 'e2e-out/phone-skill-detail.png' });
  await page.fill('dialog [data-skill]', '40').catch(() => {});
  await page.evaluate(() => { const r = document.querySelector('dialog [data-skill]'); r.value = '40'; r.dispatchEvent(new Event('input', { bubbles: true })); r.dispatchEvent(new Event('change', { bubbles: true })); });
  const w = await page.evaluate(() => document.querySelector('.sk .pb i').style.width);
  if (w !== '40%') problems.push('ops: スキルの進み具合がタイルに出ない ' + w);
  await page.click('dialog [data-act=close]');
  await page.evaluate(() => { const s = JSON.parse(localStorage.getItem('shukatsu-radar-state')); s.data.skill = {}; localStorage.setItem('shukatsu-radar-state', JSON.stringify(s)); });
  await page.goto(base + '#today');
  await page.waitForSelector('.row[data-open]');
  await page.click('.row[data-open]');
  await page.waitForSelector('dialog[open]');
  await page.screenshot({ path: 'e2e-out/phone-detail.png' });
  await page.selectOption('dialog [data-status]', 'doing');
  await page.fill('dialog textarea', 'テストメモ');
  await page.click('dialog [data-act=close]');
  await page.reload(); await page.waitForSelector('.row[data-open]');
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('shukatsu-radar-state')));
  const id = Object.keys(saved.data.status)[0];
  if (saved.data.status[id] !== 'doing' || saved.data.notes[id] !== 'テストメモ') problems.push('ops: 状況・メモが保存されない');
  if (!(await page.locator('.mine').count())) problems.push('ops: 準備中の印が出ない');
  await page.goto(base + '#calendar'); await page.waitForSelector('#addf', { state: 'attached' });
  await page.click('details.add summary');
  await page.fill('#addf [name=title]', 'OB訪問（テスト）');
  await page.fill('#addf [name=start]', '2026-12-20');
  await page.click('#addf button');
  await page.waitForTimeout(200);
  if (!(await page.locator('.cal .c', { hasText: 'OB訪問' }).count())) problems.push('ops: 追加した予定がカレンダーに出ない');
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('[data-act=ics]')]);
  const p = await dl.path(); const txt = (await import('node:fs')).readFileSync(p, 'utf8');
  if (!txt.includes('BEGIN:VCALENDAR') || !txt.includes('OB訪問')) problems.push('ops: ics に予定が入っていない');
  await page.click('[data-act=next]'); await page.click('[data-act=next]');
  if (!(await page.locator('.mon').textContent()).includes('2027.02')) problems.push('ops: 月送りがおかしい');
  await page.goto(base + '#scholarships'); await page.waitForSelector('#proff');
  await page.selectOption('#proff [name=grade]', '2');
  await page.fill('#proff [name=gpa]', '2.5'); await page.press('#proff [name=gpa]', 'Tab');
  await page.waitForTimeout(200);
  const names = await page.locator('.card h3').allTextContents();
  if (names.some(n => n.includes('ジャパンドリーム'))) problems.push('ops: GPA 2.5 でもGPA3.0条件の奨学金が出る');
  await page.screenshot({ path: 'e2e-out/phone-scholarships-filled.png', fullPage: true });
  // バックアップ：ファイルに書き出し → 別の端末（新しいコンテキスト）で貼り付けて読み込む
  await page.click('[data-act=backup]'); await page.waitForSelector('dialog[open] [data-act=bk-file]');
  await page.screenshot({ path: 'e2e-out/phone-backup.png' });
  const [bk] = await Promise.all([page.waitForEvent('download'), page.click('[data-act=bk-file]')]);
  const bkText = (await import('node:fs')).readFileSync(await bk.path(), 'utf8');
  await ctx.close();
  const ctx2 = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const p2 = await ctx2.newPage();
  p2.on('pageerror', e => problems.push(`import: pageerror ${e.message}`));
  await p2.goto(base + '#calendar'); await p2.waitForSelector('.cal');
  await p2.click('[data-act=backup]'); await p2.fill('#bk-in', bkText); await p2.click('[data-act=bk-load]');
  if (!(await p2.locator('dialog .flag').textContent()).includes('読み込みました')) problems.push('import: 読み込みに失敗');
  await p2.click('dialog [data-act=close]'); await p2.waitForTimeout(300);
  if (!(await p2.locator('.cal .c', { hasText: 'OB訪問' }).count())) problems.push('import: 読み込んだ予定がカレンダーに出ない');
  await p2.click('[data-act=backup]'); await p2.fill('#bk-in', 'こわれた文字列'); await p2.click('[data-act=bk-load]');
  if (!(await p2.locator('dialog .flag').textContent()).includes('読み込めません')) problems.push('import: 壊れた入力を受け付けた');
  await ctx2.close();

  // 収集対象ページ：GitHub API を偽物に差し替えて、保存の流れと中身を確かめる
  const ctx3 = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const p3 = await ctx3.newPage();
  p3.on('pageerror', e => problems.push(`targets: pageerror ${e.message}`));
  const fs = await import('node:fs');
  const remote = f => JSON.parse(fs.readFileSync(`public/data/${f}.json`, 'utf8'));
  const sent = {};
  await p3.route('https://api.github.com/**', async route => {
    const u = new URL(route.request().url()), m = route.request().method();
    const body = route.request().postData() ? JSON.parse(route.request().postData()) : null;
    if (u.pathname.endsWith('/git/ref/heads/main')) return route.fulfill({ json: { object: { sha: 'c0' } } });
    if (u.pathname.endsWith('/git/commits/c0')) return route.fulfill({ json: { tree: { sha: 't0' } } });
    const cm = u.pathname.match(/contents\/public\/data\/(\w+)\.json$/);
    if (cm) { const w = remote(cm[1]); if (cm[1] === 'watchlist') w[0].companies[0].lastChecked = '2026-12-20'; return route.fulfill({ json: { content: Buffer.from(JSON.stringify(w)).toString('base64') } }); }
    if (u.pathname.endsWith('/git/trees') && m === 'POST') { sent.tree = body; return route.fulfill({ json: { sha: 't1' } }); }
    if (u.pathname.endsWith('/git/commits') && m === 'POST') { sent.commit = body; return route.fulfill({ json: { sha: 'c1' } }); }
    if (u.pathname.endsWith('/git/refs/heads/main') && m === 'PATCH') { sent.ref = body; return route.fulfill({ json: {} }); }
    return route.fulfill({ status: 500, json: {} });
  });
  await p3.goto(base + '#targets'); await p3.waitForSelector('.tg');
  await p3.click('[data-tg-ind=gov]');
  await p3.check('[data-tg-co="防衛装備庁"]');
  await p3.uncheck('[data-tg-co="スカイマーク"]');
  await p3.check('[data-tg-cm=labbase]');
  await p3.fill('#tg-add [name=name]', 'テスト重工'); await p3.click('#tg-add button');
  await p3.fill('#tg-q', '重工');
  if ((await p3.locator('.tg li').count()) < 3) problems.push('targets: 絞り込みで重工が出ない');
  await p3.fill('#tg-q', '');
  await p3.screenshot({ path: 'e2e-out/phone-targets.png', fullPage: true });
  await p3.click('details.add summary >> text=GitHub に直接保存');
  await p3.fill('#tg-token', 'github_pat_test'); await p3.click('[data-act=tg-settoken]');
  await p3.click('[data-act=tg-save]');
  await p3.waitForFunction(() => /保存しました|保存できません/.test(document.querySelector('#tg-msg')?.textContent || ''));
  const msg = await p3.locator('#tg-msg').textContent();
  if (!msg.includes('保存しました')) problems.push('targets: ' + msg);
  const files = Object.fromEntries((sent.tree?.tree || []).map(t => [t.path.split('/').pop(), JSON.parse(t.content)]));
  const wl = files['watchlist.json'];
  const coNames = wl ? wl.flatMap(g => g.companies.map(c => c.name)) : [];
  if (!coNames.includes('防衛装備庁') || !coNames.includes('テスト重工') || coNames.includes('スカイマーク')) problems.push('targets: 保存した企業一覧がおかしい');
  if (wl && wl.flatMap(g => g.companies).find(c => c.name === '三菱重工業')?.lastChecked !== '2026-12-20') problems.push('targets: 収集側の lastChecked を消してしまう');
  if (!files['communities.json']?.find(c => c.id === 'labbase')?.watch) problems.push('targets: コミュニティの選択が保存されない');
  if (!files['profile.json']?.industries.includes('gov')) problems.push('targets: 業界の選択が保存されない');
  if (sent.commit?.author?.name !== 'wabisabi-game' || sent.ref?.sha !== 'c1') problems.push('targets: コミットの作成者か参照の更新がおかしい');
  await ctx3.close();
} finally {
  await browser.close(); srv.kill();
}
console.log(problems.length ? 'NG\n' + problems.join('\n') : 'OK: 全画面と操作に問題なし');
process.exit(problems.length ? 1 : 0);
