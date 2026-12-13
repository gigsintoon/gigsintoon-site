// Loads the main pages of the live site in headless Chromium and fails if any page has a JavaScript error,
// a failed request to the site's own API, or doesn't show its main content (Michael, 13 Dec 2026 – the
// Guess the Cover error on iPhone would have been caught by this). Run: node tools/smoke/smoke.mjs [baseUrl]
import { chromium, devices } from 'playwright';
const BASE = process.argv[2] || 'https://www.gigsintoon.co.uk';
const PAGES = ['/', '/?page=guess', '/?page=stats', '/?page=week', '/?page=favourites', '/?page=vote',
  '/?page=aoty', '/?page=surprise', '/?date=12-13', '/?band=715', '/about', '/contact'];
const browser = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
const problems = [];
for (const [label, opts] of [['desktop', {}], ['iPhone', devices['iPhone 13']]]) {
  // "playwright" in the user agent keeps these visits out of the site's visitor counts
  const ua = (opts.userAgent || (await browser.newPage().then(async p => { const u = await p.evaluate(() => navigator.userAgent); await p.close(); return u; }))) + ' playwright-smoke';
  const ctx = await browser.newContext({ ...opts, userAgent: ua });
  for (const path of PAGES) {
    const page = await ctx.newPage(); const errs = [];
    page.on('pageerror', e => errs.push('JS error: ' + e.message));
    page.on('response', r => { if (r.url().startsWith(BASE + '/api/') && r.status() >= 500) errs.push(`API ${r.status()}: ${r.url().slice(BASE.length)}`); });
    try {
      const res = await page.goto(BASE + path, { waitUntil: 'networkidle', timeout: 60000 });
      if (!res || res.status() >= 400) errs.push('HTTP ' + (res ? res.status() : 'no response'));
      const txt = (await page.locator('body').innerText()).trim();
      if (txt.length < 200) errs.push('page looks empty');
    } catch (e) { errs.push('load failed: ' + e.message.split('\n')[0]); }
    if (errs.length) problems.push(`${label} ${path}\n  - ` + errs.join('\n  - '));
    else console.log(`ok  ${label} ${path}`);
    await page.close();
  }
  await ctx.close();
}
await browser.close();
if (problems.length) { console.log('\nPROBLEMS:\n' + problems.join('\n')); process.exit(1); }
console.log('\nAll pages fine.');
