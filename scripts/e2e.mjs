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
const views = ['today', 'calendar', 'roadmap', 'skills', 'communities', 'scholarships', 'coverage'];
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
} finally {
  await browser.close(); srv.kill();
}
console.log(problems.length ? 'NG\n' + problems.join('\n') : 'OK: 全画面と操作に問題なし');
process.exit(problems.length ? 1 : 0);
