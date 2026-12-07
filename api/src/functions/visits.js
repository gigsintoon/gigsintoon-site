const { app } = require('@azure/functions');
const {
  json, fail, store, isOwner, isRunner, crypto, S, visitData, ukDay, dayBefore, tallyFor, scoresFor, lastDays
} = require('../shared-releases');

app.http('hit', {
  methods: ['POST'],
  authLevel: 'anonymous',
  route: 'hit',
  handler: async (request, context) => {
    if (isOwner(request)) return { status: 204 };           // don't count Micky's own visits
    const ua = request.headers.get('user-agent') || '';
    // Robots, link previews, uptime checkers and scripts aren't visitors
    if (!ua || /bot|crawl|spider|slurp|preview|monitor|uptime|headless|lighthouse|pagespeed|facebookexternalhit|embedly|python|curl|wget|httpclient|okhttp|axios|node-fetch|undici|go-http|java\/|libwww|scrapy|phantomjs|selenium|puppeteer|playwright/i.test(ua)) return { status: 204 };
    // Only count hits sent from the site itself (not test copies or someone posting to the API directly)
    const from = request.headers.get('origin') || request.headers.get('referer') || '';
    if (from && !/^https:\/\/(www\.)?gigsintoon\.co\.uk(\/|$)/.test(from)) return { status: 204 };
    try {
      const b = await request.json().catch(() => ({}));
      // A button press (e.g. "Surprise me") is counted on its own, not as a page view
      const CLICKS = { surprise: 'Surprise me', surpriselink: 'Surprise me (opened from a link, e.g. a social post)' };
      // What Surprise me landed on (30 Nov 2026) – one row per release per day, shown on the visitors page
      if (b.surprise && Number.isInteger(b.surprise.id)) {
        const t = x => String(x || '').replace(/[<>]/g, '').slice(0, 120);
        await store.incr('surprises', ukDay(), String(b.surprise.id), { Count: 1 }, { Title: t(b.surprise.title), Artist: t(b.surprise.artist), Year: Number(b.surprise.year) || null });
        return { status: 204 };
      }
      if (b.click) {
        if (CLICKS[b.click]) await store.incr('clicks', ukDay(), b.click, { Count: 1 }, { Name: CLICKS[b.click] });
        return { status: 204 };
      }
      const path = String(b.path || '/').replace(/[?#].*$/, '').slice(0, 200) || '/';
      let ref = '';
      try { ref = b.ref ? new URL(b.ref).hostname.replace(/^www\./, '') : ''; } catch { ref = ''; }
      if (b.next || /gigsintoon\.co\.uk$|azurestaticapps\.net$|^localhost$/.test(ref)) ref = '';   // b.next: moving around the site, not a new arrival
      const device = /mobile|android|iphone|ipad/i.test(ua) ? 'mobile' : 'desktop';
      // Counted in Table Storage (no database wake-up for visitors); keyed by UK date
      const today = ukDay();
      const tz = /^[A-Za-z_]+(\/[A-Za-z0-9_+-]+){0,2}$/.test(String(b.tz || '')) ? String(b.tz).slice(0, 60) : 'Unknown';
      await Promise.all([
        store.incr('pageviews', today, `${path}|${ref.slice(0, 200)}|${device}`, { Views: 1 }, { Path: path, RefHost: ref.slice(0, 200), Device: device }),
        // places are counted once per visit (the page they arrived on), so their total is the number of visits
        b.next ? Promise.resolve() : store.incr('pageplaces', today, tz, { Views: 1 }, { Place: tz }).catch(() => {})
      ]);
      return { status: 204 };
    } catch (err) {
      context.error(err);
      return { status: 204 };
    }
  }
});

// ❤️ and "I was there" taps on the given UK days (Dec 2026): one row per day per release/gig, newest first.
// Each tap is kept until it's taken back, so these are taps that still stand.
async function reactLog(dayList) {
  const inPeriod = new Set(dayList);
  const ukOf = iso => new Date(iso).toLocaleDateString('en-CA', { timeZone: 'Europe/London' });
  const by = new Map();
  for (const r of await store.allRows('reactwho')) {
    if (!r.at) continue;
    const d = ukOf(r.at); if (!inPeriod.has(d)) continue;
    const [kind, id] = r.pk.split('-'); const k = `${d}|${kind}|${id}`;
    const e = by.get(k) || { day: d, kind, id: Number(id), count: 0, last: '' };
    e.count++; if (r.at > e.last) e.last = r.at; by.set(k, e);
  }
  const out = [];
  if (!by.size) return out;
  const s = await require('../catalogue').load();
  for (const e of by.values()) {
    if (e.kind === 'rel') {
      const x = s.relById.get(e.id); const b = x && s.bands.get(x.BandId);
      e.label = x ? `${x.Title} – ${(b && b.Name) || ''}${x.ReleaseYear ? ' (' + x.ReleaseYear + ')' : ''}` : 'Release ' + e.id;
      e.link = x ? `/?date=${String(x.ReleaseMonth).padStart(2, '0')}-${String(x.ReleaseDay).padStart(2, '0')}` : null;
    } else {
      const g = s.gigsById.get(e.id); const r = g && require('../fromcatalogue').gigRow(s, g);
      e.label = r ? `${r.Bands || 'Gig'}${r.Venue ? ' – ' + r.Venue : ''} (${String(r.GigDate).slice(0, 10).split('-').reverse().join('/')})` : 'Gig ' + e.id;
      e.link = '/?gig=' + e.id;
    }
    out.push(e);
  }
  return out.sort((a, b) => b.last.localeCompare(a.last));
}

// GET /api/manage/visits?days=30 (owner only) -> page views by day, page and referrer
app.http('visits', {
  methods: ['GET'],
  authLevel: 'anonymous',
  route: 'manage/visits',
  handler: async (request, context) => {
    if (!isOwner(request)) return json({ error: 'Not allowed.' }, 403);
    const yesterday = request.query.get('days') === 'yesterday';
    const days = yesterday ? 1 : Math.min(365, Math.max(1, parseInt(request.query.get('days'), 10) || 30));
    const day = yesterday ? dayBefore(ukDay()) : ukDay();   // the single day shown by the Today / Yesterday filters
    try {
      const { byDay, pages, refs, places, last7, clicks } = await visitData(days, 20, yesterday ? day : null);
      // Guess the cover: everyone who got it right each day (named on the board or not), from the daily tally - storage only
      let guess = null;
      try {
        const ds = lastDays(Math.max(days, 8)), today = day;
        const rows = await store.rowsBetween('guesstally', ds[0], ds[ds.length - 1]);
        const by = rows.filter(r => r.rk === 't').map(r => ({ day: r.pk, tries: Number(r.Tries) || 0, correct: Number(r.Correct) || 0 })).sort((a, b) => a.day < b.day ? -1 : 1);
        const inPeriod = new Set(lastDays(days));
        const t = by.find(r => r.day === today) || { tries: 0, correct: 0 };
        const period = by.filter(r => inPeriod.has(r.day));
        guess = { today: { ...t, named: (await scoresFor(today).catch(() => [])).length },
                  period: { tries: period.reduce((a, r) => a + r.tries, 0), correct: period.reduce((a, r) => a + r.correct, 0), days: period.filter(r => r.tries).length },
                  last7: by.filter(r => new Set(lastDays(7)).has(r.day)) };
      } catch (e) { context.warn('guess figures: ' + e.message); }
      // Surprise me picks in the period, newest day first
      let surprises = [];
      try {
        const ds = yesterday ? [day] : lastDays(days);
        surprises = (await store.rowsBetween('surprises', ds[0], ds[ds.length - 1]))
          .map(r => ({ day: r.pk, id: Number(r.rk), title: r.Title, artist: r.Artist, year: r.Year, count: Number(r.Count) || 0, at: r.timestamp }))
          .sort((a, b) => (b.day + (b.at || '')).localeCompare(a.day + (a.at || ''))).slice(0, 100);
      } catch (e) { context.warn('surprises: ' + e.message); }
      let reacts = [];
      try { reacts = await reactLog(yesterday ? [day] : lastDays(days)); } catch (e) { context.warn('reacts: ' + e.message); }
      return json({ days: yesterday ? 'yesterday' : days, day, byDay, pages, refs, places, last7, clicks, guess, surprises, reacts });
    } catch (err) {
      return fail(context, err);
    }
  }
});

// GET /api/report  (header x-report-key) -> weekly summary for the email: visits, messages, to-dos.
// Only a hash of the key is kept (music.Settings); the GitHub Action that collects the report has the key as a secret.
app.http('report', {
  methods: ['GET'],
  authLevel: 'anonymous',
  route: 'report',
  handler: async (request, context) => {
    try {
      const hashNow = await S.reportKeyHash();
      const want = hashNow ? Buffer.from(hashNow, 'hex') : null;
      const got = crypto.createHash('sha256').update(request.headers.get('x-report-key') || '').digest();
      if (!want || want.length !== got.length || !crypto.timingSafeEqual(want, got)) return json({ error: 'Not allowed.' }, 403);
      let visits = null;
      try {
        const { byDay, pages, refs, clicks } = await visitData(8, 10);
        visits = { byDay, pages, refs, buttonPresses: clicks };
      } catch { visits = { unavailable: 'Visitor counts could not be read.' }; }
      const { messages, todos, additions, counts } = await S.reportData();
      let gday = ukDay(), guess = { tries: 0, correct: 0, days: 0 };
      for (let i = 0; i < 7; i++) { gday = dayBefore(gday); const t = await tallyFor(gday); guess.tries += t.tries; guess.correct += t.correct; if (t.tries) guess.days++; }
      const week = `last 7 days to ${dayBefore(ukDay())}`;
      // ❤️ and "I was there" taps over the same 7 days (Dec 2026)
      let taps = null;
      try {
        const ds = []; let d = ukDay(); for (let i = 0; i < 7; i++) { d = dayBefore(d); ds.unshift(d); }
        const log = await reactLog(ds), sum = k => log.filter(r => r.kind === k).reduce((a, r) => a + r.count, 0);
        const tot = new Map();
        for (const r of log) { const k = r.kind + r.id; const e = tot.get(k) || { kind: r.kind, label: r.label, count: 0 }; e.count += r.count; tot.set(k, e); }
        const all = [...tot.values()].sort((a, b) => b.count - a.count);
        taps = { week, loves: sum('rel'), iWasThere: sum('gig'), topLoved: all.filter(x => x.kind === 'rel').slice(0, 3),
                 topGigs: all.filter(x => x.kind === 'gig').slice(0, 3) };
      } catch (e) { taps = { unavailable: e.message }; }
      return json({ generated: new Date().toISOString(), visits, unreadMessages: messages, openTodos: todos, siteAdditionsWaiting: additions, guessTheCover: { week, ...guess }, taps, counts });
    } catch (err) { return fail(context, err); }
  }
});

// GET /api/health -> checks the storage copy can be read
app.http('health', {
  methods: ['GET'],
  authLevel: 'anonymous',
  route: 'health',
  handler: async (request, context) => {
    try {
      const s = await require('../catalogue').load();
      return json({ ok: true, Bands: s.Bands.length, Releases: s.Releases.length, Gigs: s.Gigs.length, copy: s.manifest.finishedAt });
    } catch (err) {
      context.error(err);
      return json({ ok: false, error: err.message }, 500);
    }
  }
});

// GET /api/nightly/visits?days=7 - the visitor counts for the overnight-run key (GitHub "Visitors now" action),
// so Claude can check them without a browser. Storage only: never touches the database.
app.http('nightlyVisits', {
  methods: ['GET'],
  authLevel: 'anonymous',
  route: 'nightly/visits',
  handler: async (request, context) => {
    if (!isRunner(request)) return json({ error: 'Only the overnight-run key.' }, 403);
    try {
      const days = Math.min(Math.max(parseInt(request.query.get('days') || '7', 10) || 7, 1), 90);
      const { byDay, pages, refs, clicks } = await visitData(days, 10);
      const d = ukDay();
      const guess = { tally: await tallyFor(d).catch(() => null),
        scores: (await scoresFor(d).catch(() => [])).map(x => ({ guesses: x.guesses, at: null })) };
      return json({ today: d, byDay, pages, refs, clicks, guess });
    } catch (err) { return fail(context, err); }
  }
});
