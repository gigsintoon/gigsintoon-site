// Shared helpers for every function: JSON answers, errors and the wrapper that keeps ready-made public answers.
// (The site ran from an Azure SQL database until Nov 2026; everything now lives in Azure Storage.)

function json(body, status = 200) {
  return { status, jsonBody: body, headers: { 'Cache-Control': 'no-store' } };
}

function fail(context, err) {
  context.error(err);
  return json({ error: 'Something went wrong.' }, 500);
}

// ---------------------------------------------------------------------------------------------
// Ready-made answers for visitors: public GET answers are kept in blob storage and only rebuilt when
// something changes:
//   - the data version (bumped whenever Micky saves anything in the admin pages, or via POST /api/manage/rebuild)
//   - and, where an answer depends on the date, the part of the date it depends on.
// Micky (owner) always gets live answers. Nothing here changes what a visitor sees - only where it comes from.
const { app } = require('@azure/functions');
const store = require('./store');
const { isOwner, isRunner, markRunner } = require('./auth');
const crypto = require('crypto');

const ukDay = (d = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/London' }).format(d);
const pad = n => String(n).padStart(2, '0');
// How an answer depends on the date
const STAMPS = {
  // a day's page only changes when that day arrives (releases become visible) or the year turns
  onthisday: r => { const t = ukDay(); const md = `${pad(r.query.get('month'))}-${pad(r.query.get('day'))}`;
                    return t.slice(0, 4) + '|' + (md < t.slice(5) ? 'past' : md === t.slice(5) ? 'today' : 'future'); },
  favourites: () => ukDay().slice(0, 4) + (Date.now() >= Date.parse('2026-12-31T12:20:00Z') ? '|aoty26' : ''),   // 2026 list revealed at 12:20 on 31 Dec
  'years/{year:int?}': r => (r.params.year && Number(r.params.year) < Number(ukDay().slice(0, 4))) ? 'old' : ukDay(),
};
const DAILY = ['week', 'stats', 'sitemap', 'search', 'roundup/{date}'];
// links only change when Micky saves something, so they don't need rebuilding every day
const ON_CHANGE = ['venue', 'bands/{id:int}', 'gigs/{id:int}', 'links'];   // only rebuilt when something is saved
const cacheKey = (route, r) => route.replace(/[{}:?]/g, '') + '?' + [...Object.entries(r.params || {}), ...[...r.query.entries()].sort()]
  .map(([k, v]) => `${k}=${String(v).slice(0, 60)}`).join('&');

async function cachedCall(name, route, handler, request, context) {
  const stampFn = STAMPS[route] || (DAILY.includes(route) ? () => ukDay() : ON_CHANGE.includes(route) ? () => 'c' : null);
  if (!stampFn || request.method !== 'GET') return handler(request, context);
  const runner = isRunner(request);
  let k, stamp;
  try {
    k = cacheKey(route, request);
    const v = await store.versions();
    // a day's page only depends on its own day; everything else on the list version
    const part = route === 'onthisday' ? (v.d[`${pad(request.query.get('month'))}-${pad(request.query.get('day'))}`] || '0') : v.l;
    stamp = v.g + '|' + part + '|' + stampFn(request);
  } catch (err) { context.warn('cache read failed: ' + err.message); }
  // Working an answer out is cheap (it comes from the storage copy), so out-of-date answers are simply worked
  // out again straight away - a save shows on the site at once. The owner gets live answers.
  if (isOwner(request) && !runner) return handler(request, context);
  if (k && stamp) {
    const hit = await store.getCached(k, stamp).catch(() => undefined);
    if (hit !== undefined) return { status: 200, jsonBody: hit, headers: { 'Cache-Control': 'public, max-age=300', 'X-Cache': 'hit' } };
  }
  // Not saved for this version yet (or the overnight run): work it out and save it
  const res = await handler(request, context);
  if (!runner && res && (res.status || 200) >= 500 && k) {     // couldn't work it out: the last good answer is better than an error
    const old = await store.getStale(k).catch(() => undefined);
    if (old !== undefined) return { status: 200, jsonBody: old, headers: { 'Cache-Control': 'public, max-age=60', 'X-Cache': 'saved-after-error' } };
  }
  if (stamp && res && (res.status || 200) === 200 && res.jsonBody !== undefined) {
    await store.setCached(k, stamp, res.jsonBody, pathOf(request)).catch(err => context.warn('cache write failed: ' + err.message));
    res.headers = { ...(res.headers || {}), 'Cache-Control': 'public, max-age=300', 'X-Cache': 'miss' };
  }
  return res;
}
const pathOf = request => { try { const u = new URL(request.url); return u.pathname + u.search; } catch { return null; } };

// The overnight run proves who it is with the weekly-report key (only its hash is stored)
let keyHash = null;
async function checkRunner(request) {
  const got = request.headers.get('x-report-key');
  if (!got) return false;
  if (!keyHash) keyHash = await store.getStale('runner-keyhash').catch(() => undefined) || null;
  if (!keyHash) {
    keyHash = await require('./save').reportKeyHash();
    if (keyHash) await store.setCached('runner-keyhash', 'k', keyHash).catch(() => {});
  }
  if (!keyHash) return false;
  const want = Buffer.from(keyHash, 'hex'), h = crypto.createHash('sha256').update(got).digest();
  return want.length === h.length && crypto.timingSafeEqual(want, h);
}
function forgetRunnerKey() { keyHash = null; return store.setCached('runner-keyhash', 'k', '').catch(() => {}); }

// Admin routes that never change the catalogue (no journal entry)
const IMMEDIATE = ['manage/backup-links', 'manage/memories', 'manage/thumbs', 'manage/upload', 'manage/upload-link', 'manage/media-copy', 'manage/rebuild', 'manage/report-key',
  'manage/visits', 'manage/media', 'manage/unread', 'manage/nightly', 'manage/find'];

// Admin saves that don't change anything visitors see
const NO_BUMP = ['manage/backup-links', 'manage/memories', 'manage/thumbs', 'manage/sync', 'manage/deezer-fill', 'manage/messages', 'manage/todos', 'manage/upload-link', 'manage/upload', 'manage/report-key', 'manage/nightly'];
// Saves that name releases by id (release-fix, status, release-links): look up which days those releases are on
const BY_RELEASE_ID = ['manage/release-fix', 'manage/status', 'manage/release-links'];
// Which days ("MM-DD") a save is about, from dates in its body; null = can't tell, refresh everything
async function daysIn(request, route) {
  try {
    const t = await request.clone().text();
    if (!t) return null;
    let body = JSON.parse(t);
    if (route === 'manage/release-fix' && body && Array.isArray(body.fixes)) body = body.fixes;
    if (route === 'manage/mark-sent' && body && Array.isArray(body.posts)) body = body.posts;
    const out = new Set(), ids = [];
    let unknownItem = false;
    for (const item of [].concat(body)) {
      if (!item || typeof item !== 'object') { unknownItem = true; continue; }
      const d = String(item.date || item.ReleaseDate || '');
      const m = /^\d{4}-(\d{2})-(\d{2})/.exec(d);
      if (m) out.add(m[1] + '-' + m[2]);
      else if (item.month && item.day) out.add(pad(item.month) + '-' + pad(item.day));
      // a release named by id: its current day (if the save moves it, the new date above adds the new day too)
      if (BY_RELEASE_ID.includes(route) && Number.isInteger(item.id)) ids.push(item.id);
      else if (!m && !(item.month && item.day)) unknownItem = true;
    }
    if (ids.length && !unknownItem) {
      const ds = await require('./save').daysOfReleases(ids);
      if (!ds.length) return null;
      ds.forEach(x => out.add(x));
    }
    return out.size && !unknownItem ? [...out] : null;
  } catch { return null; }
}

// Wrap every function as it's registered:
//  - the overnight run (report key) is recognised and acts as the owner
//  - public GETs go through the ready-made answers
//  - owner saves change the storage master straight away (and are noted in the journal)
const handlers = {};    // route -> wrapped handler, so the overnight run can call admin routes directly
if (!app.__gigsWrapped) {
  const orig = app.http.bind(app);
  app.http = (name, opts) => {
    const route = opts.route || name, handler = opts.handler;
    return orig(name, { ...opts, handler: handlers[route] = async (request, context) => {
      if (request.headers.get('x-report-key') && await checkRunner(request).catch(() => false)) markRunner(request, route.startsWith('manage/'));
      const runner = isRunner(request);
      if (route.startsWith('manage/') && request.method !== 'GET') {
        const days = await daysIn(request, route);
        const bodyText = !IMMEDIATE.includes(route) ? await request.clone().text().catch(() => '') : null;
        const res = await handler(request, context);
        const saved = !IMMEDIATE.includes(route) && res && (res.status || 200) < 400;
        // every save is kept in the journal too (a record of what changed and when)
        if (saved && isOwner(request)) {
          const u = new URL(request.url);
          await require('./master').journalAdd({ route, method: request.method, path: u.pathname + u.search, body: bodyText }).catch(err => context.warn('journal failed: ' + err.message));
        }
        if (route === 'manage/report-key') await forgetRunnerKey();
        if (res && (res.status || 200) < 400 && isOwner(request) && !NO_BUMP.includes(route)) {
          await store.bumpVersion({ days }).catch(err => context.warn('version bump failed: ' + err.message));
        }
        return res;
      }
      return cachedCall(name, route, handler, request, context);
    } });
  };
  app.__gigsWrapped = true;
}

// Run a route's handler as the overnight run (as the owner), without going through the web address
// (the /api/manage/* addresses only let a signed-in owner in).
async function runAsOwner(route, method, path, body, context) {
  const h = handlers[route];
  if (!h) return { status: 404, jsonBody: { error: 'No such route: ' + route } };
  const u = new URL(path, 'https://www.gigsintoon.co.uk');
  const req = { method, url: u.href, query: u.searchParams, params: {}, user: null,
    headers: new Headers({ 'content-type': 'application/json' }),
    text: async () => body || '', json: async () => JSON.parse(body || 'null'),
    arrayBuffer: async () => Buffer.from(body || ''), clone() { return req; } };
  markRunner(req, true);
  return h(req, context);
}

module.exports = { json, fail, ukDay, runAsOwner };
