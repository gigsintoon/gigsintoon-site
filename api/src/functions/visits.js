const { app } = require('@azure/functions');
const {
  json, fail, store, isOwner, isRunner, overLimit, crypto, S, visitData, ukDay, ukHour, dayBefore, tallyFor, scoresFor, lastDays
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
      // One connection sending hundreds of counts an hour is a script, not a reader – stop counting it for the rest of the hour
      if (await overLimit(request, 'hit', 300)) return { status: 204 };
      const b = await request.json().catch(() => ({}));
      // A page opened by something that never showed a person (no scroll, tap, key or time on screen) – kept apart (22 Dec 2026)
      if (b.auto) {
        const tz = /^[A-Za-z_]+(\/[A-Za-z0-9_+-]+){0,2}$/.test(String(b.tz || '')) ? String(b.tz).slice(0, 60) : 'Unknown';
        await store.incr('autoviews', ukDay(), tz, { Views: 1 }, { Place: tz });
        return { status: 204 };
      }
      // A button press (e.g. "Surprise me") is counted on its own, not as a page view
      const CLICKS = { surprise: 'Surprise me', surpriselink: 'Surprise me (opened from a link, e.g. a social post)' };
      // What Surprise me landed on (30 Nov 2026) – one row per release per day, shown on the visitors page
      if (b.surprise && Number.isInteger(b.surprise.id)) {
        const t = x => String(x || '').replace(/[<>]/g, '').slice(0, 120);
        await store.incr('surprises', ukDay(), String(b.surprise.id), { Count: 1 }, { Title: t(b.surprise.title), Artist: t(b.surprise.artist), Year: Number(b.surprise.year) || null });
        return { status: 204 };
      }
      // A fault in a visitor's browser (Dec 2026): what broke, on which page, in which kind of browser – nothing that identifies anyone
      if (b.jserr && typeof b.jserr === 'object') {
        const t = (x, n) => String(x || '').replace(/[<>]/g, '').slice(0, n);
        const msg = t(b.jserr.msg, 300), src = t(String(b.jserr.src || '').replace(/^https:\/\/www\.gigsintoon\.co\.uk/, ''), 200), line = Number(b.jserr.line) || 0;
        if (!msg || /^Script error\.?$/i.test(msg) || /extension:|ResizeObserver loop/i.test(msg + src)) return { status: 204 };
        const browser = /iPhone|iPad/.test(ua) ? (/CriOS/.test(ua) ? 'Chrome on iPhone' : 'Safari on iPhone') : /Android/.test(ua) ? (/SamsungBrowser/.test(ua) ? 'Samsung Internet on Android' : /Firefox/.test(ua) ? 'Firefox on Android' : 'Chrome on Android')
          : /Edg\//.test(ua) ? 'Edge' : /Firefox/.test(ua) ? 'Firefox' : /Chrome/.test(ua) ? 'Chrome' : /Safari/.test(ua) ? 'Safari on Mac' : 'Other';
        await store.incr('jserrors', ukDay(), crypto.createHash('sha1').update(msg + '|' + src + ':' + line).digest('hex').slice(0, 20), { Count: 1 },
          { Msg: msg, Src: src, Line: line, Page: t(b.jserr.page, 120), Browser: browser });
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
        b.next ? Promise.resolve() : store.incr('pageplaces', today, tz, { Views: 1 }, { Place: tz }).catch(() => {}),
        // visits by UK hour of the day (from 16 Dec 2026), for the "When people visit" chart
        b.next ? Promise.resolve() : store.incr('pagehours', today, String(ukHour()).padStart(2, '0'), { Views: 1 }).catch(() => {}),
        // signed-in members and supporters (26 Dec 2026): one row per member per day
        (async () => {
          if (!/git_acct=/.test(request.headers.get('cookie') || '')) return;
          const m = await require('./accounts').memberOf(request);
          if (m) await store.incr('membervisits', today, m.id, { Views: 1, Visits: b.next ? 0 : 1 }, { Name: m.name, Supporter: m.supporter });
        })().catch(() => {})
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

// Browser faults on the given UK days, most frequent first (Dec 2026)
async function errorLog(dayList) {
  const rows = await store.rowsBetween('jserrors', dayList[0], dayList[dayList.length - 1]);
  const by = new Map();
  for (const r of rows) {
    const e = by.get(r.rk) || { msg: r.Msg, src: r.Src, line: r.Line, page: r.Page, browsers: new Set(), count: 0, last: r.pk };
    e.count += Number(r.Count) || 0; e.browsers.add(r.Browser); if (r.pk > e.last) { e.last = r.pk; e.page = r.Page; } by.set(r.rk, e);
  }
  return [...by.values()].map(e => ({ ...e, browsers: [...e.browsers].filter(Boolean) })).sort((a, b) => b.count - a.count).slice(0, 30);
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
      const { byDay, pages, refs, places, last7, clicks, hours, visits, auto, autoPlaces } = await visitData(days, 20, yesterday ? day : null);
      // Name the band / gig / day behind short page addresses, e.g. /band/710 (AFI) – Dec 2026
      try {
        const s = await require('../catalogue').load();
        const { gigRow } = require('../fromcatalogue');
        const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
        for (const p of pages) {
          let m = /^\/band\/(\d+)/.exec(p.Path || '');
          if (m) { const b = s.bands.get(+m[1]); if (b) p.Label = b.Name; continue; }
          m = /^\/gig\/(\d+)/.exec(p.Path || '');
          if (m) { const g = s.gigsById.get(+m[1]); const r = g && gigRow(s, g); if (r) p.Label = `${r.Bands || 'Gig'}${r.Venue ? ', ' + r.Venue : ''} ${String(r.GigDate).slice(0, 4)}`; continue; }
          m = /^\/day\/(\d\d)-(\d\d)/.exec(p.Path || '');
          if (m) p.Label = `${+m[2]} ${MON[+m[1] - 1]}`;
        }
      } catch (e) { context.warn('page names: ' + e.message); }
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
      let errors = [];
      try { errors = await errorLog(yesterday ? [day] : lastDays(days)); } catch (e) { context.warn('errors: ' + e.message); }
      // Members and supporters (26 Dec 2026)
      let members = null;
      try {
        const ds = yesterday ? [day] : lastDays(days);
        const rows = await store.rowsBetween('membervisits', ds[0], ds[ds.length - 1]);
        const who = new Map(), byDay = new Map();
        for (const r of rows) {
          const sup = r.Supporter === true || r.Supporter === 'true';
          const w = who.get(r.rk) || { name: r.Name, supporter: false, visits: 0, views: 0, days: 0, last: '' };
          w.visits += Number(r.Visits) || 0; w.views += Number(r.Views) || 0; w.days++; w.supporter = w.supporter || sup; if (r.pk > w.last) { w.last = r.pk; w.name = r.Name; }
          who.set(r.rk, w);
          const d = byDay.get(r.pk) || { day: r.pk, members: 0, supporters: 0, visits: 0 };
          d.members++; if (sup) d.supporters++; d.visits += Number(r.Visits) || 0; byDay.set(r.pk, d);
        }
        const list = [...who.values()];
        members = { people: list.length, supporters: list.filter(x => x.supporter).length, visits: list.reduce((a, x) => a + x.visits, 0),
          byDay: [...byDay.values()].sort((a, b) => b.day.localeCompare(a.day)), top: list.sort((a, b) => b.visits - a.visits || b.views - a.views).slice(0, 30) };
      } catch (e) { context.warn('members: ' + e.message); }
      return json({ days: yesterday ? 'yesterday' : days, day, byDay, pages, refs, places, last7, clicks, hours, visits, auto, autoPlaces, guess, surprises, reacts, errors, members });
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
        const { byDay, pages, refs, clicks, visits: realVisits, auto, autoPlaces } = await visitData(8, 10);
        // realVisits = visits where a person showed up; automatedLoads = pages opened with no sign of a person (from 22 Dec 2026)
        visits = { byDay, pages, refs, buttonPresses: clicks, realVisits, automatedLoads: auto, automatedFrom: autoPlaces };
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
      // Gig gaps (22 Dec 2026): how many public gigs still need photos, a setlist, a playlist or a write-up
      let gigGaps = null;
      try {
        const s = await require('../catalogue').load();
        const gs = [...s.gigsById.values()].filter(g => g.Status === 'Posted');
        const photos = g => (s.imgGig.get(g.GigId) || []).filter(i => !/^gig cards\//i.test(i.BlobPath || '')).length;
        const hasSet = g => { try { return JSON.parse(g.SetlistJson || '[]').some(x => (x.songs || []).length); } catch { return false; } };
        gigGaps = { gigs: gs.length, noPictures: gs.filter(g => photos(g) === 0).length, onePicture: gs.filter(g => photos(g) === 1).length,
                    noSetlistNotChecked: gs.filter(g => !hasSet(g) && !g.SetlistNote).length, setlistNoPlaylist: gs.filter(g => hasSet(g) && !g.PlaylistUrl).length,
                    noWriteUp: gs.filter(g => !String(g.WriteUp || '').trim()).length, page: 'https://www.gigsintoon.co.uk/admin/gaps' };
      } catch (e) { gigGaps = { unavailable: e.message }; }
      let browserErrors = null, memoriesWaiting = null;
      try { const ds = []; let d = ukDay(); for (let i = 0; i < 7; i++) { d = dayBefore(d); ds.unshift(d); } browserErrors = (await errorLog(ds)).slice(0, 10); } catch (e) { browserErrors = { unavailable: e.message }; }
      try { const m = await store.get('meta', 'memories', 'pending'); memoriesWaiting = Math.max(0, m ? Number(m.N) || 0 : 0); } catch { /* leave out */ }
      return json({ generated: new Date().toISOString(), visits, unreadMessages: messages, openTodos: todos, siteAdditionsWaiting: additions, guessTheCover: { week, ...guess }, taps, gigGaps, browserErrors, memoriesWaiting, counts });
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
