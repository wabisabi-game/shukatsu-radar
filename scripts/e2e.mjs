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
    page.on('console', m => { if (m.type() === 'error' && !/api\/state/.test(m.location().url)) problems.push(`${name}: console ${m.text()}`); });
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
  await ctx.close();
} finally {
  await browser.close(); srv.kill();
}
console.log(problems.length ? 'NG\n' + problems.join('\n') : 'OK: 全画面と操作に問題なし');
process.exit(problems.length ? 1 : 0);
