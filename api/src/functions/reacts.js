// ❤️ on releases and "I was there" on gig memories (Dec 2026)
// No sign-in: each browser has its own random token (kept in the browser), so one tap per release/gig per
// browser, and each connection is limited per day so counts can't be pumped up.
//   GET  /api/reacts?rel=1,2,3&gig=4      -> { rel: {id: n}, gig: {id: n} }
//   POST /api/reacts {kind:'rel'|'gig', id, on, t}  -> { ok, n, on }
//   GET  /api/reacts/top?period=month|year|all       -> { period, label, list:[release…, Hearts] }
const crypto = require('crypto');
const { app } = require('../shared-releases');
const { get, put, incr, del, insertIfNew, rows, allRows } = require('../store');

const T_COUNT = 'reacts', T_WHO = 'reactwho', T_IP = 'reactip';
const DAY_LIMIT = 150;   // taps per connection per day
const KINDS = new Set(['rel', 'gig']);
const ukParts = () => {
  const s = new Date().toLocaleString('sv-SE', { timeZone: 'Europe/London' });   // "2026-12-07 20:31:00"
  return { day: s.slice(0, 10), month: s.slice(0, 7), year: s.slice(0, 4) };
};
const reply = (body, status = 200) => ({ status, jsonBody: body, headers: { 'Cache-Control': 'no-store' } });
const ipHash = request => {
  const ip = (request.headers.get('x-forwarded-for') || request.headers.get('x-client-ip') || '').split(',')[0].trim().replace(/:\d+$/, '');
  return crypto.createHash('sha256').update('reacts|' + ip).digest('hex').slice(0, 24);
};
const ids = v => [...new Set(String(v || '').split(',').map(n => parseInt(n, 10)).filter(n => n > 0))].slice(0, 120);

async function counts(kind, list) {
  const out = {};
  await Promise.all(list.map(async id => { const e = await get(T_COUNT, kind, String(id)); if (e && e.n > 0) out[id] = e.n; }));
  return out;
}

// Only things visitors can actually see can be tapped
async function exists(kind, id) {
  const s = await require('../catalogue').load();
  if (kind === 'gig') { const g = s.gigsById.get(id); return !!(g && g.Status === 'Posted'); }
  const r = s.relById.get(id);
  if (!r || r.Status === 'DoNotPost') return false;
  const { visible, today } = require('../fromcatalogue');
  const nb = (s.bands.get(r.BandId) || {}).NeverPost;
  return !nb && visible(r, today());
}

app.http('reacts', {
  methods: ['GET', 'POST'],
  authLevel: 'anonymous',
  route: 'reacts',
  handler: async (request, context) => {
    try {
      if (request.method === 'GET') {
        const [rel, gig] = await Promise.all([counts('rel', ids(request.query.get('rel'))), counts('gig', ids(request.query.get('gig')))]);
        return reply({ rel, gig });
      }
      const b = await request.json().catch(() => ({}));
      const kind = String(b.kind || ''), id = parseInt(b.id, 10), on = b.on !== false, t = String(b.t || '');
      if (!KINDS.has(kind) || !(id > 0) || !/^[A-Za-z0-9_-]{16,64}$/.test(t)) return reply({ ok: false, error: 'Bad request' }, 400);
      if (!(await exists(kind, id))) return reply({ ok: false, error: 'Not found' }, 404);
      const P = ukParts();
      const lim = await incr(T_IP, P.day, ipHash(request), { n: 1 });
      // The scrambled addresses only count today's taps: earlier days' rows are cleared out now and then (privacy page)
      if (Math.random() < 0.05) allRows(T_IP).then(all => Promise.all(all.filter(r => r.pk < P.day).map(r => del(T_IP, r.pk, r.rk)))).catch(() => {});
      if (lim.n > DAY_LIMIT) return reply({ ok: false, error: 'That\'s plenty for today – thank you!' }, 429);
      const whoPk = `${kind}-${id}`;
      let changed = 0, bucket = { m: P.month, y: P.year };
      if (on) {
        if (await insertIfNew(T_WHO, whoPk, t, { m: P.month, y: P.year, at: new Date().toISOString() })) changed = 1;
      } else {
        const mine = await get(T_WHO, whoPk, t);
        if (mine) { bucket = { m: mine.m || P.month, y: mine.y || P.year }; await del(T_WHO, whoPk, t); changed = -1; }
      }
      let n;
      if (changed) {
        const e = await incr(T_COUNT, kind, String(id), { n: changed });
        if (e.n < 0) await put(T_COUNT, kind, String(id), { n: 0 });
        n = Math.max(0, e.n);
        if (kind === 'rel') {
          await Promise.all([incr(T_COUNT, 'm-' + bucket.m, String(id), { n: changed }), incr(T_COUNT, 'y-' + bucket.y, String(id), { n: changed })]);
        }
      } else {
        const e = await get(T_COUNT, kind, String(id)); n = Math.max(0, (e && e.n) || 0);
      }
      return reply({ ok: true, n, on });
    } catch (e) {
      context.error(e);
      return reply({ ok: false, error: 'Couldn\'t save that just now – please try again.' }, 500);
    }
  }
});

let topCache = new Map();
app.http('reactsTop', {
  methods: ['GET'],
  authLevel: 'anonymous',
  route: 'reacts/top',
  handler: async (request, context) => {
    try {
      const period = ['month', 'year', 'all'].includes(request.query.get('period')) ? request.query.get('period') : 'month';
      const P = ukParts();
      // ?month=YYYY-MM picks a past month (the monthly "Followers' favourites" post looks back at last month)
      const askMonth = /^\d{4}-(0[1-9]|1[0-2])$/.test(request.query.get('month') || '') ? request.query.get('month') : null;
      if (askMonth && period === 'month') { P.month = askMonth; P.year = askMonth.slice(0, 4); }
      const pk = period === 'all' ? 'rel' : period === 'year' ? 'y-' + P.year : 'm-' + P.month;
      const hit = topCache.get(pk);
      if (hit && Date.now() - hit.at < 60000) return { status: 200, jsonBody: hit.body, headers: { 'Cache-Control': 'public, max-age=60' } };
      const s = await require('../catalogue').load();
      const { relRow, visible, today } = require('../fromcatalogue');
      const T = today();
      const list = (await rows(T_COUNT, pk))
        .map(e => ({ id: parseInt(e.rk, 10), n: Number(e.n) || 0 })).filter(x => x.n > 0)
        .map(x => ({ x, r: s.relById.get(x.id) }))
        .filter(({ r }) => r && visible(r, T) && !(s.bands.get(r.BandId) || {}).NeverPost)
        .sort((a, b) => b.x.n - a.x.n || b.r.ReleaseYear - a.r.ReleaseYear)
        .slice(0, 10)
        .map(({ x, r }) => ({ ...relRow(s, r, false, T), WriteUp: null, Hearts: x.n }));
      const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
      const label = period === 'all' ? 'All time' : period === 'year' ? P.year : `${MONTHS[+P.month.slice(5) - 1]} ${P.year}`;
      const body = { period, label, list };
      topCache.set(pk, { at: Date.now(), body });
      return { status: 200, jsonBody: body, headers: { 'Cache-Control': 'public, max-age=60' } };
    } catch (e) {
      context.error(e);
      return reply({ error: 'Couldn\'t load the favourites just now.' }, 500);
    }
  }
});
