const { app } = require('@azure/functions');
const {
  json, fail, store, isOwner, isRunner, seesAll, prelaunch, prelaunchResponse, LAUNCH_AT, isLive, cat, fc, S, blurred, teaserUrl, ukDay, weekCache
} = require('../shared-releases');

// GET /api/me -> is the visitor an admin?
app.http('me', {
  methods: ['GET'],
  authLevel: 'anonymous',
  route: 'me',
  handler: async (request) => json({ owner: isOwner(request) })
});

// GET /api/onthisday?month=11&day=21
app.http('onThisDay', {
  methods: ['GET'],
  authLevel: 'anonymous',
  route: 'onthisday',
  handler: async (request, context) => {
    if (prelaunch(request)) return prelaunchResponse();
    const month = parseInt(request.query.get('month'), 10);
    const day = parseInt(request.query.get('day'), 10);
    if (!(month >= 1 && month <= 12 && day >= 1 && day <= 31)) {
      return json({ error: 'Please give a valid month and day.' }, 400);
    }
    const all = seesAll(request);
    try {
      const snap = await cat.use(request);
      return json(fc.onThisDay(snap, month, day, all));
    } catch (err) {
      return fail(context, err);
    }
  }
});

// GET /api/search?q=travis  -> matching bands (with release counts)
app.http('searchBands', {
  methods: ['GET'],
  authLevel: 'anonymous',
  route: 'search',
  handler: async (request, context) => {
    if (prelaunch(request)) return prelaunchResponse();
    const q = (request.query.get('q') || '').trim();
    const all = seesAll(request);
    if (request.query.get('all') === '1') {   // every band a visitor can see, for searching in the browser
      try {
        const snap = await cat.use(request);
        return json(fc.searchAll(snap));
      } catch (err) { return fail(context, err); }
    }
    if (q.length < 2) return json({ bands: [] });
    try {
      const snap = await cat.use(request);
      return json(fc.search(snap, q, all));
    } catch (err) {
      return fail(context, err);
    }
  }
});

// GET /api/bands/12 -> band details and all their releases
app.http('band', {
  methods: ['GET'],
  authLevel: 'anonymous',
  route: 'bands/{id:int}',
  handler: async (request, context) => {
    if (prelaunch(request)) return prelaunchResponse();
    const id = parseInt(request.params.id, 10);
    const all = seesAll(request);
    try {
      const snap = await cat.use(request);
      const out = fc.band(snap, id, all); return out ? json(out) : json({ error: 'Band not found.' }, 404);
    } catch (err) {
      return fail(context, err);
    }
  }
});

app.http('favourites', {
  methods: ['GET'],
  authLevel: 'anonymous',
  route: 'favourites',
  handler: async (request, context) => {
    if (prelaunch(request)) return prelaunchResponse();
    try {
      const snap = await cat.use(request);
      return json(fc.favourites(snap, isOwner(request)));
    } catch (err) {
      return fail(context, err);
    }
  }
});

// GET /api/teaser/123 -> the cover of a release that's still to come, without its file name (shown blurred)
app.http('teaser', {
  methods: ['GET'],
  authLevel: 'anonymous',
  route: 'teaser/{id:int}',
  handler: async (request, context) => {
    if (prelaunch(request)) return prelaunchResponse();
    try {
      const url = await teaserUrl('r', parseInt(request.params.id, 10),
        `SELECT TOP 1 i.PublicUrl FROM music.Images i JOIN music.Releases r ON r.ReleaseId = i.ReleaseId
          WHERE r.ReleaseId = @id AND r.Status <> 'DoNotPost' ORDER BY i.SortOrder, i.ImageId`, request);
      if (!url) return { status: 404 };
      const rows = [{ PublicUrl: url }];
      const b = Math.max(0, Math.min(40, parseFloat(request.query.get('b') ?? '12') || 0));
      const body = await blurred(rows[0].PublicUrl, isOwner(request) && request.query.get('b') === '0' ? 0 : Math.max(b, 1.5), Math.min(600, Math.max(96, parseInt(request.query.get('s') || '600', 10) || 600)));
      return { status: 200, body, headers: { 'Content-Type': 'image/jpeg', 'Cache-Control': 'public, max-age=86400' } };
    } catch (err) {
      return fail(context, err);
    }
  }
});

// GET /api/gigteaser/5 -> a gig's ticket photo without its file name (shown blurred)
app.http('gigTeaser', {
  methods: ['GET'],
  authLevel: 'anonymous',
  route: 'gigteaser/{id:int}',
  handler: async (request, context) => {
    if (prelaunch(request)) return prelaunchResponse();
    try {
      const url = await teaserUrl('g', parseInt(request.params.id, 10),
        `SELECT TOP 1 i.PublicUrl FROM music.Images i JOIN music.Gigs g ON g.GigId = i.GigId
          WHERE g.GigId = @id AND g.Status = 'Posted' ORDER BY i.SortOrder, i.ImageId`, request);
      if (!url) return { status: 404 };
      const rows = [{ PublicUrl: url }];
      const b = Math.max(0, Math.min(40, parseFloat(request.query.get('b') ?? '12') || 0));
      const body = await blurred(rows[0].PublicUrl, isOwner(request) && request.query.get('b') === '0' ? 0 : Math.max(b, 1.5));
      return { status: 200, body, headers: { 'Content-Type': 'image/jpeg', 'Cache-Control': 'public, max-age=86400' } };
    } catch (err) {
      return fail(context, err);
    }
  }
});

// GET /api/launch -> when the site goes live (used by the countdown page)
app.http('launch', {
  methods: ['GET'],
  authLevel: 'anonymous',
  route: 'launch',
  handler: async (request) => json({ launchAt: LAUNCH_AT, live: isLive(), now: new Date().toISOString(), owner: isOwner(request) })
});

// GET /api/random -> a random release a visitor can see (for "Surprise me")
app.http('randomRelease', {
  methods: ['GET'],
  authLevel: 'anonymous',
  route: 'random',
  handler: async (request, context) => {
    if (prelaunch(request)) return prelaunchResponse();
    try {
      // The list of candidates is kept ready-made for the day, so "Surprise me" is quick.
      const stamp = (await store.dataVersion()) + '|' + ukDay();
      let pool = await store.getCached('randompool', stamp);
      // yesterday's list is fine for a random pick; only the overnight run rebuilds it
      if (!pool && !isRunner(request)) pool = await store.getStale('randompool');
      if (!pool) {
        try {
          const snap = await cat.use(request);
          pool = fc.randomPool(snap);
          await store.setCached('randompool', stamp, pool).catch(() => {});
        } catch (err) {
          pool = await store.getStale('randompool');   // copy unavailable: yesterday's list is fine
          if (!pool) throw err;
        }
      }
      const pick = pool[Math.floor(Math.random() * pool.length)];
      return json(pick ? { ReleaseId: pick[0], Month: pick[1], Day: pick[2] } : {}, 200);
    } catch (err) { return fail(context, err); }
  }
});

// GET /api/years -> years with how many releases and gigs;  GET /api/years/1997 -> everything from that year
app.http('years', {
  methods: ['GET'],
  authLevel: 'anonymous',
  route: 'years/{year:int?}',
  handler: async (request, context) => {
    if (prelaunch(request)) return prelaunchResponse();
    const all = seesAll(request);
    try {
      const year = parseInt(request.params.year, 10);
      const snap = await cat.use(request);
      return json(year ? fc.year(snap, year, all) : fc.yearsList(snap, all));
    } catch (err) { return fail(context, err); }
  }
});

app.http('stats', {
  methods: ['GET'],
  authLevel: 'anonymous',
  route: 'stats',
  handler: async (request, context) => {
    if (prelaunch(request)) return prelaunchResponse();
    try {
      const snap = await cat.use(request);
      return json(fc.stats(snap));
    } catch (err) { return fail(context, err); }
  }
});

// GET /api/sitemap -> sitemap.xml for search engines (rewritten from /sitemap.xml)
app.http('sitemap', {
  methods: ['GET'],
  authLevel: 'anonymous',
  route: 'sitemap',
  handler: async (request, context) => {
    try {
      const base = 'https://www.gigsintoon.co.uk';
      const snap = await cat.use(request);
      const urls = fc.sitemapUrls(snap);
      const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n` +
        urls.map(u => `  <url><loc>${base}${u.replace(/&/g, '&amp;')}</loc></url>`).join('\n') + '\n</urlset>\n';
      return { status: 200, body: xml, headers: { 'Content-Type': 'application/xml; charset=utf-8', 'Cache-Control': 'public, max-age=3600' } };
    } catch (err) { return fail(context, err); }
  }
});

// GET /api/venue?name=Carling%20Academy -> every gig at that venue (names like "... Students' Union" are merged)
app.http('venue', {
  methods: ['GET'],
  authLevel: 'anonymous',
  route: 'venue',
  handler: async (request, context) => {
    if (prelaunch(request)) return prelaunchResponse();
    const all = seesAll(request);
    const name = String(request.query.get('name') || '').trim().slice(0, 200);
    if (!name) return json({ error: 'Which venue?' }, 400);
    try {
      const snap = await cat.use(request);
      return json(fc.venue(snap, name, all));
    } catch (err) { return fail(context, err); }
  }
});

app.http('week', {
  methods: ['GET'],
  authLevel: 'anonymous',
  route: 'week',
  handler: async (request, context) => {
    if (prelaunch(request)) return prelaunchResponse();
    const all = seesAll(request);
    const today = new Date(new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/London' }).format(new Date()));
    const key = (all ? 'a' : 'v') + today.toISOString().slice(0, 10);
    const hit = weekCache.get(key);
    if (hit && Date.now() - hit.at < 5 * 60 * 1000) return json(hit.data);
    try {
      const snap = await cat.use(request);
      return json(fc.week(snap, all));
    } catch (err) { return fail(context, err); }
  }
});

// POST /api/manage/rebuild {month, day} | {favourites:true} | {all:true} (owner) -> refresh the ready-made pages
// (any admin save already does this; use it after changes made outside the admin pages, e.g. direct SQL or blob uploads)
app.http('rebuild', {
  methods: ['POST'],
  authLevel: 'anonymous',
  route: 'manage/rebuild',
  handler: async (request) => {
    if (!isOwner(request)) return json({ error: 'Not allowed.' }, 403);
    // The save wrapper does the work: {month, day} refreshes that day + the list pages, anything else refreshes everything
    return json({ ok: true });
  }
});

// POST /api/manage/favourites (owner) {year, title, note, ranked, albums:[{artist, title, note, cover, rank}]} -> replaces that year's list
app.http('adminFavourites', {
  methods: ['POST'],
  authLevel: 'anonymous',
  route: 'manage/favourites',
  handler: async (request, context) => {
    if (!isOwner(request)) return json({ error: 'Not allowed.' }, 403);
    return S.favourites(request, context);
  }
});
