const { app } = require('@azure/functions');
const crypto = require('crypto');
const { json, fail } = require('../db');
const { isOwner, isRunner } = require('../auth');
const store = require('../store');
const M = require('../master');
const S = require('../save');

// A rough per-visitor limit (5 messages an hour) without storing anyone's IP address
const recent = new Map();
// At most 5 messages an hour from one address (hashed, never stored as an IP). Kept in Table Storage so it
// survives the server restarting; falls back to this instance's memory if that's unavailable.
async function tooMany(request) {
  const ip = (request.headers.get('x-forwarded-for') || '').split(',')[0].trim();
  const hour = new Date().toISOString().slice(0, 13);
  const key = crypto.createHash('sha256').update(ip + hour).digest('hex').slice(0, 32);
  try { const e = await store.incr('ratelimit', hour, key, { N: 1 }); return Number(e.N) > 5; }
  catch {
    const n = (recent.get(key) || 0) + 1;
    recent.set(key, n);
    if (recent.size > 5000) recent.clear();
    return n > 5;
  }
}

// POST /api/contact {name, email, topic, message, website(honeypot), ref?}
// ref (26 Dec 2026, "Spot a mistake?"): the site link of the release or gig the message is about
app.http('contact', {
  methods: ['POST'],
  authLevel: 'anonymous',
  route: 'contact',
  handler: async (request, context) => {
    try {
      const b = await request.json().catch(() => ({}));
      if (b.website) return json({ ok: true });                       // bots fill the hidden field
      const name = String(b.name || '').trim().slice(0, 100);
      const email = String(b.email || '').trim().slice(0, 200);
      const topic = String(b.topic || 'General').trim().slice(0, 50);
      const message = String(b.message || '').trim().slice(0, 4000);
      const ref = /^\/(\?date=\d\d-\d\d&rel=\d{1,6}|gig\/\d{1,6})$/.test(String(b.ref || '')) ? String(b.ref) : null;
      if (message.length < 5) return json({ ok: false, error: 'Please write a message.' }, 400);
      if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return json({ ok: false, error: 'That email address doesn’t look right.' }, 400);
      if ((message.match(/https?:\/\//g) || []).length > 3) return json({ ok: false, error: 'Please include fewer links.' }, 400);
      if (!isRunner(request) && await tooMany(request)) return json({ ok: false, error: 'Thanks – please try again a bit later.' }, 429);
      await S.contactSave({ name, email, topic, message, ref });
      await M.journalAdd({ route: 'contact', method: 'POST', path: '/api/contact', body: JSON.stringify({ name, email, topic, message, ref, receivedAt: new Date().toISOString() }) }).catch(() => {});
      return json({ ok: true });
    } catch (err) {
      return fail(context, err);
    }
  }
});


// GET /api/manage/messages -> { messages, bin } newest first
// POST /api/manage/messages {id, read} | {id, action: delete | restore | purge}
app.http('adminMessages', {
  methods: ['GET', 'POST'],
  authLevel: 'anonymous',
  route: 'manage/messages',
  handler: async (request, context) => {
    if (!isOwner(request)) return json({ error: 'Not allowed.' }, 403);
    return S.messages(request, context);
  }
});

// GET /api/manage/bands -> every band name (for the "add a release" form)
app.http('adminBands', {
  methods: ['GET'],
  authLevel: 'anonymous',
  route: 'manage/bands',
  handler: async (request, context) => {
    if (!isOwner(request)) return json({ error: 'Not allowed.' }, 403);
    return S.bandsList(request, context);
  }
});

// GET/POST/DELETE /api/manage/site-additions -> releases added through the website's form, so they can be
// copied into the spreadsheet and the laptop folders. POST {entry} adds, DELETE ?ids= clears copied ones.
app.http('adminSiteAdditions', {
  methods: ['GET', 'POST', 'DELETE'],
  authLevel: 'anonymous',
  route: 'manage/site-additions',
  handler: async (request, context) => {
    if (!isOwner(request)) return json({ error: 'Not allowed.' }, 403);
    return S.siteAdditions(request, context);
  }
});


// GET/POST /api/manage/todos  – the admin to-do list
// POST {action:'add', title, detail, owner} | {action:'update', id, done?, title?, detail?, owner?, answer?} | {action:'delete', id}
app.http('adminTodos', {
  methods: ['GET', 'POST'],
  authLevel: 'anonymous',
  route: 'manage/todos',
  handler: async (request, context) => {
    if (!isOwner(request)) return json({ error: 'Not allowed.' }, 403);
    return S.todos(request, context);
  }
});

// POST /api/manage/report-key (owner) -> makes a new key for the weekly report and returns it once.
// Only a hash of it is kept (in storage).
app.http('adminReportKey', {
  methods: ['POST'],
  authLevel: 'anonymous',
  route: 'manage/report-key',
  handler: async (request, context) => {
    if (!isOwner(request)) return json({ error: 'Not allowed.' }, 403);
    try {
      const key = crypto.randomBytes(24).toString('hex');
      const hash = crypto.createHash('sha256').update(key).digest('hex');
      await S.reportKeySave(hash);
      return json({ ok: true, key });
    } catch (err) {
      return fail(context, err);
    }
  }
});

// GET/POST /api/manage/remembering (owner) body: [{ month, day, name, year, age, note, bands:[...] }] -> replaces the list
app.http('manageRemembering', {
  methods: ['GET', 'POST'],
  authLevel: 'anonymous',
  route: 'manage/remembering',
  handler: async (request, context) => {
    if (!isOwner(request)) return json({ error: 'Not allowed.' }, 403);
    return S.remembering(request, context);
  }
});

// GET /api/manage/unread (owner) -> { unread: n } for the admin bar (no database needed)
app.http('adminUnread', {
  methods: ['GET'],
  authLevel: 'anonymous',
  route: 'manage/unread',
  handler: async (request) => {
    if (!isOwner(request)) return json({ error: 'Not allowed.' }, 403);
    const [e, m] = await Promise.all([store.get('meta', 'messages', 'unread').catch(() => null), store.get('meta', 'memories', 'pending').catch(() => null)]);
    const memories = Math.max(0, m ? Number(m.N) || 0 : 0);
    return json({ unread: e ? (Number(e.N) || 0) + memories : (memories || null), memories });
  }
});

// GET /api/manage/sync (owner) -> edits made on the site that still need copying to the laptop files and scheduled posts
// POST {done:[key]} ticks them off (the 10pm scheduled task does this)
app.http('adminSync', {
  methods: ['GET', 'POST'],
  authLevel: 'anonymous',
  route: 'manage/sync',
  handler: async (request, context) => {
    if (!isOwner(request)) return json({ error: 'Not allowed.' }, 403);
    return S.sync(request, context);
  }
});

// POST /api/manage/band-handles (owner or the helper workflow) {updates:[{name?, x?, instagram?, bluesky?, hashtag?}], dry?}
// Saves each band's social handles on the band itself (Michael, 13 Dec 2026), so posts and scheduled tasks can
// read them from the site instead of a separate handles document. A band is found by its name, or else by its
// X handle (the band's saved XHandle, or the @handle its write-ups use). Only fields given are changed;
// an empty string clears one. dry:true shows what would change without saving.
app.http('adminBandHandles', {
  methods: ['POST'],
  authLevel: 'anonymous',
  route: 'manage/band-handles',
  handler: async (request, context) => {
    if (!isOwner(request) && !isRunner(request)) return json({ error: 'Not allowed.' }, 403);
    try {
      const b = await request.json();
      const ups = Array.isArray(b.updates) ? b.updates.slice(0, 2000) : [];
      const { cat, fc } = require('../shared-releases');
      const map = fc.handleMap(await cat.use(request));   // { handle (no @, lower case): {id, ...} } from write-ups
      const low = s => String(s || '').trim().toLowerCase();
      const clean = (v, f) => {
        if (v == null) return undefined;
        let s = String(v).trim(); if (!s) return null;
        if (f === 'Hashtag') return '#' + s.replace(/^#+/, '').replace(/[^\w]/g, '');
        return '@' + s.replace(/^@+/, '');
      };
      const FIELDS = [['x', 'XHandle'], ['instagram', 'InstagramHandle'], ['bluesky', 'BlueskyHandle'], ['hashtag', 'Hashtag']];
      const run = t => {
        const changed = [], missing = [];
        for (const u of ups) {
          let band = u.name ? t.Bands.find(x => low(x.Name) === low(u.name)) : null;
          const xh = low(u.x).replace(/^@/, '');
          if (!band && xh) band = t.Bands.find(x => low(x.XHandle).replace(/^@/, '') === xh)
            || (map[xh] && t.Bands.find(x => x.BandId === map[xh].id)) || null;
          if (!band) { missing.push(u.name || u.x); continue; }
          const diff = {};
          for (const [k, f] of FIELDS) {
            const v = clean(u[k], f);
            if (v === undefined || (band[f] || null) === v) continue;
            diff[f] = [band[f] || null, v];
            if (!b.dry) band[f] = v;
          }
          if (Object.keys(diff).length) { changed.push({ id: band.BandId, name: band.Name, ...diff }); if (!b.dry) band.UpdatedAt = new Date().toISOString(); }
        }
        return { changed, missing };
      };
      const out = b.dry ? run(JSON.parse(JSON.stringify(await M.read(['Bands'])))) : await M.change(['Bands'], run, 'band-handles');
      return json({ ok: true, dry: !!b.dry, updated: out.changed.length, changed: out.changed, missing: out.missing });
    } catch (err) { return fail(context, err); }
  }
});

// POST /api/manage/sheet-sync – copy Michael's hand edits in MUSIC RELEASES (colours, Slot, chart) to the site (15 Dec 2026)
app.http('adminSheetSync', {
  methods: ['POST'],
  authLevel: 'anonymous',
  route: 'manage/sheet-sync',
  handler: async (request, context) => {
    if (!isOwner(request) && !isRunner(request)) return json({ error: 'Not allowed.' }, 403);
    return S.sheetSync(request, context);
  }
});
