// Albums of the year (Dec 2026, Michael's idea): visitors nominate up to 5 albums of the year (unranked), either
// picked from that year's albums on the site or typed in. Nominations close 28 Dec at 23:59 UK time; on 31 Dec the
// followers' top albums and Michael's own albums of the year are shown together.
//
// Everything lives in the "aoty" table, one partition per year (e.g. "2026"):
//   nom-<voter>  – one row per browser: its picks (JSON), replaced if they change them before the close
//   ip-<hash>    – how many browsers have nominated from one internet connection (scrambled); at most 3. Deleted after the close.
//   mine         – Michael's own list (JSON), set with POST /api/manage/aoty-mine; only shown from the results time
//   hide-<key>   – a typed-in nomination Michael has hidden from the results (POST /api/manage/aoty-hide)
const { app } = require('@azure/functions');
const crypto = require('crypto');
const store = require('../store');
const cat = require('../catalogue');
const fc = require('../fromcatalogue');
const { isOwner } = require('../auth');
const { ukMoment } = require('./vote');

const T = 'aoty';
const YEAR = 2026;
const MAX = 5;
const PER_CONNECTION = 3;
const CLOSES = () => ukMoment('2026-12-29', 0);      // end of Monday 28 December
const RESULTS = () => ukMoment('2026-12-31', 10);    // New Year's Eve, 10am
// Michael's own list stays hidden until his round-up post goes out (12:20 on 31 Dec), so the 10am–12:10 countdown isn't given away (Dec 2026)
const MINE_AT = () => new Date(ukMoment('2026-12-31', 12).getTime() + 20 * 60000);
const NEVER = /^(anti-?flag|lostprophets)$/i;
const NEVER_N = /^(anti ?flag|lostprophets)$/;   // the same, after norm()
const json = (body, status = 200) => ({ status, jsonBody: body, headers: { 'Cache-Control': 'no-store' } });

const secret = () => crypto.createHash('sha256').update('aoty|' + (process.env.STORAGE_CONNECTION_STRING || '')).digest();
const sign = o => { const b = Buffer.from(JSON.stringify(o)).toString('base64url'); return b + '.' + crypto.createHmac('sha256', secret()).update(b).digest('base64url'); };
function readToken(t) {
  const [b, sig] = String(t || '').split('.');
  if (!b || !sig) return null;
  const want = crypto.createHmac('sha256', secret()).update(b).digest('base64url');
  if (sig.length !== want.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(want))) return null;
  try { return JSON.parse(Buffer.from(b, 'base64url').toString('utf8')); } catch { return null; }
}
const ipHash = request => {
  const ip = (request.headers.get('x-forwarded-for') || request.headers.get('x-client-ip') || '').split(',')[0].trim().replace(/:\d+$/, '');
  return crypto.createHmac('sha256', secret()).update(YEAR + '|' + ip).digest('hex').slice(0, 32);
};

// "The Darkness" / "darkness", "Motörhead" / "Motorhead", "Album (Deluxe)" / "album" all count as the same
const norm = s => String(s || '').normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase()
  .replace(/\(.*?\)|\[.*?\]/g, ' ').replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, ' ').replace(/^the /, '').trim();
const keyOf = (artist, title) => norm(artist) + '|' + norm(title);
const clean = (s, n) => String(s || '').replace(/[\u0000-\u001f\u007f<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, n);

// This year's albums on the site: every album already released this year, posted or not (Michael, 9 Dec 2026),
// except Do-not-post ones
// Albums Michael asked to leave out of the list (9 Dec 2026): Alanis Morissette – Good Weather For Immaculate Conception, Weezer – 1192
const LEAVE_OUT = new Set([7521, 7508]);
function siteAlbums(s) {
  const Td = fc.today();
  const out = [];
  for (const r of s.Releases) {
    if (r.ReleaseType !== 'Album' || r.ReleaseYear !== YEAR || r.Status === 'DoNotPost' || LEAVE_OUT.has(r.ReleaseId)) continue;
    if (!fc.visible(r, Td) && String(r.ReleaseDate || '').slice(0, 10) > Td.s) continue;   // not out yet
    const b = s.bands.get(r.BandId) || {};
    if (b.NeverPost || NEVER.test(String(b.Name || '').trim())) continue;
    if (/anniversary|re-?issue|remaster/i.test(r.Title)) continue;   // reissues of older albums aren't albums of this year
    const x = fc.relRow(s, r, false, Td);
    if (out.some(o => keyOf(o.artist, o.title) === keyOf(x.Artist, x.Title))) continue;   // same album on two dates/formats
    out.push({ id: x.ReleaseId, artist: x.Artist, title: x.Title, cover: x.CoverUrl, month: x.ReleaseMonth, day: x.ReleaseDay, bandId: x.BandId });
  }
  return out.sort((a, b) => a.artist.localeCompare(b.artist) || a.title.localeCompare(b.title));
}

// Turn what a visitor sent into a clean list: site albums by id, typed ones matched to a site album where they're the same
function tidyPicks(raw, albums) {
  const byId = new Map(albums.map(a => [a.id, a])), byKey = new Map(albums.map(a => [keyOf(a.artist, a.title), a]));
  const out = [], seen = new Set();
  for (const p of [].concat(raw || [])) {
    let pick = null;
    if (p && p.id != null && byId.has(Number(p.id))) { const a = byId.get(Number(p.id)); pick = { id: a.id, artist: a.artist, title: a.title }; }
    else if (p && p.artist && p.title) {
      const artist = clean(p.artist, 80), title = clean(p.title, 120);
      if (!norm(artist) || !norm(title)) continue;
      const a = byKey.get(keyOf(artist, title));
      pick = a ? { id: a.id, artist: a.artist, title: a.title } : { artist, title };
    }
    if (!pick) continue;
    const k = keyOf(pick.artist, pick.title);
    if (seen.has(k) || NEVER_N.test(norm(pick.artist))) continue;
    seen.add(k); out.push(pick);
    if (out.length === MAX) break;
  }
  return out;
}

async function tally(albums, rows) {
  const byId = new Map(albums.map(a => [a.id, a]));
  const hidden = new Set(rows.filter(r => r.rk.startsWith('hide-')).map(r => r.rk.slice(5)));
  const counts = new Map();
  let voters = 0;
  for (const r of rows) {
    if (!r.rk.startsWith('nom-')) continue;
    let picks = []; try { picks = JSON.parse(r.Picks || '[]'); } catch { picks = []; }
    if (!picks.length) continue;
    voters++;
    for (const p of picks) {
      const k = keyOf(p.artist, p.title);
      const c = counts.get(k) || { key: k, artist: p.artist, title: p.title, id: null, votes: 0, spellings: new Map() };
      c.votes++;
      if (p.id) c.id = p.id;
      const sp = p.artist + '\u0000' + p.title; c.spellings.set(sp, (c.spellings.get(sp) || 0) + 1);
      counts.set(k, c);
    }
  }
  const list = [...counts.values()].map(c => {
    const a = c.id && byId.get(c.id);
    const [artist, title] = a ? [a.artist, a.title] : [...c.spellings.entries()].sort((x, y) => y[1] - x[1])[0][0].split('\u0000');
    return { key: c.key, id: a ? a.id : null, artist, title, cover: a ? a.cover : null, bandId: a ? a.bandId : null, votes: c.votes,
             pct: voters ? Math.round(100 * c.votes / voters) : 0, hidden: hidden.has(c.key) };
  }).sort((x, y) => y.votes - x.votes || x.artist.localeCompare(y.artist) || x.title.localeCompare(y.title));
  return { voters, list };
}

async function mineList(albums) {
  const r = await store.get(T, String(YEAR), 'mine');
  let list = []; try { list = JSON.parse((r && r.List) || '[]'); } catch { list = []; }
  const byKey = new Map(albums.map(a => [keyOf(a.artist, a.title), a]));
  return list.map((x, i) => {
    const a = (x.id && albums.find(b => b.id === Number(x.id))) || byKey.get(keyOf(x.artist, x.title));
    return { rank: i + 1, artist: a ? a.artist : x.artist, title: a ? a.title : x.title, cover: x.cover || (a && a.cover) || null,
             id: a ? a.id : null, bandId: a ? a.bandId : null, note: x.note || '', key: keyOf(x.artist, x.title) };
  });
}

// GET  /api/aoty?token=      -> the page: this year's site albums, your nominations, and (from 31 Dec) the results
// POST /api/aoty {token, picks:[{id}|{artist,title}]} -> save your nominations (replaces them until the close)
app.http('aoty', {
  methods: ['GET', 'POST'],
  authLevel: 'anonymous',
  route: 'aoty',
  handler: async (request, context) => {
    try {
      const s = await cat.load();
      const albums = siteAlbums(s);
      const now = new Date(), closesAt = CLOSES(), resultsAt = RESULTS();
      const open = now < closesAt, resultsOut = now >= resultsAt;
      const owner = isOwner(request);
      const P = String(YEAR);

      let body = {};
      if (request.method === 'POST') { try { body = await request.json(); } catch { body = {}; } }
      let tok = readToken(body.token || request.query.get('token'));
      if (!tok || tok.y !== YEAR) tok = { y: YEAR, v: crypto.randomBytes(12).toString('base64url') };
      const token = sign(tok);
      const row = await store.get(T, P, 'nom-' + tok.v);
      let mine = []; try { mine = JSON.parse((row && row.Picks) || '[]'); } catch { mine = []; }
      let message = null;

      if (request.method === 'POST') {
        if (!open) return json({ error: 'Nominations have closed – the results are out on New Year\'s Eve.' }, 409);
        const picks = tidyPicks(body.picks, albums);
        if (!picks.length) return json({ error: 'Pick or type at least one album.' }, 400);
        if (!row) {
          const h = 'ip-' + ipHash(request);
          const conn = await store.get(T, P, h);
          if (!owner && conn && Number(conn.Count) >= PER_CONNECTION) {
            return json({ error: 'A few people have already nominated from your internet connection, so this one can\'t be added.' }, 429);
          }
          await store.incr(T, P, h, { Count: 1 });
        }
        await store.put(T, P, 'nom-' + tok.v, { Picks: JSON.stringify(picks), At: new Date().toISOString(), First: row ? row.First || row.At : new Date().toISOString() });
        mine = picks;
        message = row ? 'Your nominations have been updated.' : 'Thanks – your nominations are in!';
      }

      const showResults = resultsOut || (owner && request.query.get('results') === '1');
      let results = null, voters = null, michael = null, singles = 0;
      const rows = (showResults || owner) ? await store.rows(T, P) : null;
      if (showResults) {
        const t = await tally(albums, rows);
        voters = t.voters;
        // Readers' vote shows albums with 2+ nominations; the rest are counted as "one nomination each" (Dec 2026)
        const shown = t.list.filter(x => owner || !x.hidden);
        results = shown.filter(x => x.votes >= 2).slice(0, owner ? 200 : 25);
        singles = shown.filter(x => x.votes < 2).length;
        if (now >= MINE_AT() || owner) michael = await mineList(albums);
        else michael = [];
        // mark Michael's albums that readers nominated too (any number of nominations, not hidden)
        const readerKeys = new Map(t.list.filter(x => !x.hidden).map(x => [x.key, x.votes]));
        const mid = new Map(t.list.filter(x => !x.hidden && x.id).map(x => [x.id, x.votes]));
        michael = michael.map(m => ({ ...m, readers: readerKeys.get(m.key) || (m.id && mid.get(m.id)) || 0 }));
        if (!open && rows.some(r => r.rk.startsWith('ip-'))) for (const r of rows.filter(r => r.rk.startsWith('ip-'))) await store.del(T, P, r.rk).catch(() => {});
      } else if (owner) {
        voters = rows.filter(r => r.rk.startsWith('nom-')).length;
      }
      // owner: how many albums have been nominated in all (each person can nominate up to 5)
      let picks = null;
      if (owner && rows) picks = rows.filter(r => r.rk.startsWith('nom-')).reduce((n, r) => { try { return n + JSON.parse(r.Picks || '[]').length; } catch { return n; } }, 0);
      // owner: when each person first nominated and how many albums they picked, so the visitors page can show a day / period (Dec 2026)
      let byDay = null;
      if (owner && rows) {
        const ukd = iso => new Date(iso).toLocaleDateString('en-CA', { timeZone: 'Europe/London' });
        byDay = rows.filter(r => r.rk.startsWith('nom-')).map(r => {
          let p = []; try { p = JSON.parse(r.Picks || '[]'); } catch { /* none */ }
          return { day: ukd(r.First || r.At), n: p.length, albums: p.map(x => `${x.title} – ${x.artist}`) };
        });
      }
      return json({
        year: YEAR, max: MAX, open, closesAt: closesAt.toISOString(), resultsAt: resultsAt.toISOString(), mineAt: MINE_AT().toISOString(), resultsOut, serverNow: now.toISOString(),
        albums, token, mine, message, voters, picks, byDay, results, singles, michael, owner
      });
    } catch (err) {
      context.error(err);
      return json({ error: 'Something went wrong with the albums of the year.' }, 500);
    }
  }
});

// POST /api/manage/aoty-mine {list:[{artist, title, id?, cover?, note?}, ...]} (owner) – Michael's own albums of the year, in order.
// GET shows what's saved. Only visible to visitors from the results time on 31 Dec.
app.http('aotyMine', {
  methods: ['GET', 'POST'],
  authLevel: 'anonymous',
  route: 'manage/aoty-mine',
  handler: async (request, context) => {
    if (!isOwner(request)) return json({ error: 'Owner only.' }, 403);
    try {
      if (request.method === 'POST') {
        let b = {}; try { b = await request.json(); } catch { b = {}; }
        const list = [].concat(b.list || []).slice(0, 50).map(x => ({ artist: clean(x.artist, 80), title: clean(x.title, 120),
          id: x.id ? Number(x.id) : undefined, cover: x.cover ? clean(x.cover, 400) : undefined, note: x.note ? clean(x.note, 500) : undefined }))
          .filter(x => x.artist && x.title);
        await store.put(T, String(YEAR), 'mine', { List: JSON.stringify(list), At: new Date().toISOString() });
      }
      const s = await cat.load();
      return json({ year: YEAR, list: await mineList(siteAlbums(s)) });
    } catch (err) { context.error(err); return json({ error: 'Could not save the list.' }, 500); }
  }
});

// POST /api/manage/aoty-hide {key, hide:true|false} (owner) – hide a typed-in nomination from the public results (e.g. a joke entry)
app.http('aotyHide', {
  methods: ['POST'],
  authLevel: 'anonymous',
  route: 'manage/aoty-hide',
  handler: async (request, context) => {
    if (!isOwner(request)) return json({ error: 'Owner only.' }, 403);
    let b = {}; try { b = await request.json(); } catch { b = {}; }
    const k = String(b.key || '').slice(0, 300);
    if (!k) return json({ error: 'No key.' }, 400);
    if (b.hide === false) await store.del(T, String(YEAR), 'hide-' + k); else await store.put(T, String(YEAR), 'hide-' + k, { At: new Date().toISOString() });
    return json({ ok: true, key: k, hidden: b.hide !== false });
  }
});

module.exports = { norm, keyOf, tidyPicks, tally };

// GET /api/manage/aoty-totals (owner) – running totals for the albums of the year and this week's vote, for quick checks (Dec 2026).
app.http('aotyTotals', {
  methods: ['GET'],
  authLevel: 'anonymous',
  route: 'manage/aoty-totals',
  handler: async (request, context) => {
    if (!isOwner(request)) return json({ error: 'Owner only.' }, 403);
    try {
      const s = await cat.load();
      const albums = siteAlbums(s);
      const rows = await store.rows(T, String(YEAR));
      const t = await tally(albums, rows);
      const noms = rows.filter(r => r.rk.startsWith('nom-'));
      const picks = noms.reduce((n, r) => { try { return n + JSON.parse(r.Picks || '[]').length; } catch { return n; } }, 0);
      let week = null;
      try { week = await require('./vote').weekTotals(s); } catch (e) { week = { error: String(e.message || e) }; }
      return json({ aoty: { year: YEAR, voters: noms.length, picks, top: t.list.slice(0, 15) }, week });
    } catch (err) { context.error(err); return json({ error: 'Could not get the totals.' }, 500); }
  }
});
