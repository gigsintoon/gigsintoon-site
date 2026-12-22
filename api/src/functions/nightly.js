const { app } = require('@azure/functions');
const { json, fail, ukDay, runAsOwner } = require('../db');
const { isRunner } = require('../auth');
const store = require('../store');

// The once-a-day run (GitHub Action "Nightly run", using the report key). Its addresses are under
// /api/nightly/ because /api/manage/* only lets a signed-in owner in:
//   POST /api/nightly/run     {route, method, path, body} -> does an admin call as the owner
//   GET  /api/nightly/urls    -> saves the cover/ticket list for blurred teasers and returns every address with a
//                                ready-made answer, plus every band, gig and year page, to rebuild

app.http('nightlyRun', {
  methods: ['POST'],
  authLevel: 'anonymous',
  route: 'nightly/run',
  handler: async (request, context) => {
    if (!isRunner(request)) return json({ error: 'Only the overnight run.' }, 403);
    try {
      const b = await request.json().catch(() => ({}));
      const route = String(b.route || '');
      if (!/^(manage\/[\w-]+|contact)$/.test(route)) return json({ error: 'Not an admin route.' }, 400);
      const res = await runAsOwner(route, String(b.method || 'POST').toUpperCase(), String(b.path || '/api/' + route), b.body == null ? '' : String(b.body), context);
      const status = (res && res.status) || 200;
      return json({ status, body: res && res.jsonBody !== undefined ? res.jsonBody : null }, status >= 400 ? 502 : 200);
    } catch (err) { return fail(context, err); }
  }
});

app.http('nightlyUrls', {
  methods: ['GET'],
  authLevel: 'anonymous',
  route: 'nightly/urls',
  handler: async (request, context) => {
    if (!isRunner(request)) return json({ error: 'Only the overnight run.' }, 403);
    try {
      // GitHub sometimes starts the run late, so it's scheduled several times: only the first one each day does this
      if (request.query.get('force') !== '1' && await store.getStale('nightly-done').catch(() => null) === ukDay())
        return json({ skipped: true, urls: [] });
      const snap = await require('../catalogue').use(request);
      const fc = require('../fromcatalogue');
      const t = fc.teaserMap(snap), lists = fc.pageLists(snap);
      await store.setCached('teasermap', 'm', t.map);
      const urls = new Set(await store.cachedUrls());
      lists.bands.forEach(id => urls.add(`/api/bands/${id}`));
      lists.gigs.forEach(id => urls.add(`/api/gigs/${id}`));
      lists.years.forEach(y => urls.add(`/api/years/${y}`));
      // Clear out the rate-limit counters (22 Dec 2026): they only matter for an hour, so anything over 2 days old goes
      let tidied = 0;
      try {
        const cutoff = Date.now() - 2 * 86400000;
        for (const r of await store.allRows('ratelimit')) if (r.timestamp && Date.parse(r.timestamp) < cutoff) { await store.del('ratelimit', r.pk, r.rk).catch(() => {}); tidied++; }
      } catch (e) { context.warn('ratelimit tidy: ' + e.message); }
      await store.setCached('nightly-done', 'd', ukDay()).catch(() => {});
      return json({ tidied, teasers: t.count, source: 'catalogue', urls: [...urls].filter(u => u && u.startsWith('/api/')) });
    } catch (err) { return fail(context, err); }
  }
});

// POST /api/nightly/mark-sent (header x-report-key) - the "Mark sent posts" workflow: same as /api/manage/mark-sent
app.http('nightlyMarkSent', {
  methods: ['POST'],
  authLevel: 'anonymous',
  route: 'nightly/mark-sent',
  handler: async (request, context) => {
    if (!isRunner(request)) return json({ error: 'Only the overnight run.' }, 403);
    const body = await request.text();
    return runAsOwner('manage/mark-sent', 'POST', '/api/manage/mark-sent' + (request.query.get('dry') === '1' ? '?dry=1' : ''), body, context);
  }
});

// POST /api/nightly/match-covers (header x-report-key) {posts:[{key,date,text,images}]} -> the release each post is
// about and its covers on Michael's own storage, so the nightly check can swap hotlinked images. Reads only.
app.http('nightlyMatchCovers', {
  methods: ['POST'],
  authLevel: 'anonymous',
  route: 'nightly/match-covers',
  handler: async (request, context) => {
    if (!isRunner(request)) return json({ error: 'Only the overnight run.' }, 403);
    try {
      const b = await request.json().catch(() => ({}));
      if (!Array.isArray(b.posts)) return json({ ok: false, error: 'Give posts' }, 400);
      return json({ ok: true, results: await require('../save').matchCovers(b.posts) });
    } catch (err) { return fail(context, err); }
  }
});

// POST /api/nightly/owner (header x-report-key) {calls:[{route:'manage/status', method:'POST', query:'', body:{...}}]}
// Lets Claude's own site jobs (the "Site jobs" workflow) do owner-only changes without Michael's sign-in, which
// Azure ends after a few hours. Only manage/* routes; runs the calls in order and returns each result.
app.http('nightlyOwner', {
  methods: ['POST'],
  authLevel: 'anonymous',
  route: 'nightly/owner',
  handler: async (request, context) => {
    if (!isRunner(request)) return json({ error: 'Only the overnight run.' }, 403);
    const b = await request.json().catch(() => ({}));
    const calls = Array.isArray(b.calls) ? b.calls.slice(0, 100) : [];
    const results = [];
    for (const c of calls) {
      const route = String(c.route || '');
      if (!/^manage\/[a-z0-9-]+$/.test(route)) { results.push({ route, status: 400, error: 'Only manage/* routes' }); continue; }
      try {
        const r = await runAsOwner(route, (c.method || 'POST').toUpperCase(), '/api/' + route + (c.query ? '?' + c.query : ''),
          c.body == null ? '' : JSON.stringify(c.body), context);
        let body = r.jsonBody;
        if (body === undefined && r.body) { try { body = JSON.parse(r.body); } catch { body = String(r.body).slice(0, 500); } }
        results.push({ route, status: r.status || 200, body });
      } catch (e) { results.push({ route, status: 500, error: e.message }); }
    }
    return json({ ok: true, results });
  }
});
