// Shared helpers for the public API functions (releases.js, visits.js, guess.js).
// Split out of src/functions/releases.js on 25 Nov 2026 so each file stays a manageable size.
const { app } = require('@azure/functions');
const { json, fail } = require('./db');
const store = require('./store');
const { buildHandleMap, handlesFor, norm } = require('./handles');
const { isOwner, isRunner, seesAll, prelaunch, prelaunchResponse, LAUNCH_AT, isLive } = require('./auth');
const crypto = require('crypto');
const cat = require('./catalogue');      // the storage copy the public pages are answered from
const fc = require('./fromcatalogue');
const M = require('./master');
const S = require('./save');
let sharpLib = null;
function sharp() { if (!sharpLib) sharpLib = require('sharp'); return sharpLib; }
async function fetchImage(url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error('image ' + r.status);
  return Buffer.from(await r.arrayBuffer());
}
async function blurred(url, sigma, size = 600) {
  const img = sharp()(await fetchImage(url)).resize(size, size, { fit: 'cover' });
  return (sigma > 0.3 ? img.blur(sigma) : img).jpeg({ quality: 82 }).toBuffer();
}







// GET /api/favourites -> favourite albums by year, with covers where the site has them,
// plus the upcoming releases (anything dated after today).

// The picture behind a teaser, looked up once and kept until something is saved (so blurred covers
// on day pages and in Guess the Cover are quick for every visitor).
// The overnight run saves every cover/ticket address in one list (teasermap); anything newer is looked up once.
async function teaserUrl(kind, id, sqlText, request) {
  const map = await store.getStale('teasermap').catch(() => undefined);
  if (map && map[kind] && map[kind][id]) return map[kind][id];
  const snap = request ? await cat.use(request) : null;
  return fc.teaserUrl(snap, kind, id);
}




// Page views by day/page/referrer/place for the last n UK days, from Table Storage
const lastDays = n => { const out = []; let d = ukDay(); for (let i = 0; i < n; i++) { out.unshift(d); d = dayBefore(d); } return out; };
async function visitData(days, top = 20, onlyDay = null) {
  const ds = onlyDay ? [onlyDay] : lastDays(days);   // onlyDay = one UK date (the "Yesterday" filter)
  // one query per table for the whole period (dates sort as text), instead of one per day
  const [pv, pl, cl, ph, au] = await Promise.all([store.rowsBetween('pageviews', ds[0], ds[ds.length - 1]),
    store.rowsBetween('pageplaces', ds[0], ds[ds.length - 1]).catch(() => []),
    store.rowsBetween('clicks', ds[0], ds[ds.length - 1]).catch(() => []),
    store.rowsBetween('pagehours', ds[0], ds[ds.length - 1]).catch(() => []),
    store.rowsBetween('autoviews', ds[0], ds[ds.length - 1]).catch(() => [])]);
  // visits by hour (0–23, UK time) and by weekday × hour (0 = Monday), recorded from 16 Dec 2026
  const hours = Array(24).fill(0), week = Array.from({ length: 7 }, () => Array(24).fill(0));
  for (const r of ph) { const h = Number(r.rk), n = Number(r.Views || 0); if (!(h >= 0 && h < 24)) continue;
    hours[h] += n; week[(new Date(r.pk + 'T12:00:00Z').getUTCDay() + 6) % 7][h] += n; }
  const hourDays = new Set(ph.map(r => r.pk)).size;
  // button presses: total per button, plus how many today and in the last 7 days
  const l7c = new Set(lastDays(7)), todayC = ukDay(), cm = new Map();
  for (const r of cl) { const e = cm.get(r.rk) || { Name: r.Name || r.rk, Count: 0, Last7: 0, Today: 0 }; const n = Number(r.Count || 0);
    e.Count += n; if (l7c.has(r.pk)) e.Last7 += n; if (r.pk === todayC) e.Today += n; cm.set(r.rk, e); }
  const clicks = [...cm.values()].sort((x, y) => y.Count - x.Count);
  const sum = (rows, keyFn) => { const m = new Map(); for (const r of rows) { const k = keyFn(r); if (k === null) continue; m.set(k, (m.get(k) || 0) + Number(r.Views || 0)); } return m; };
  const dayMap = new Map(); for (const r of pv) { const e = dayMap.get(r.pk) || { Views: 0, Mobile: 0 }; e.Views += Number(r.Views || 0); if (r.Device === 'mobile') e.Mobile += Number(r.Views || 0); dayMap.set(r.pk, e); }
  // visits per day = arrivals (from the places table, one row per visit); null on days before places were counted
  const visDay = new Map(); for (const r of pl) visDay.set(r.pk, (visDay.get(r.pk) || 0) + Number(r.Views || 0));
  // automated / no-interaction loads (from 22 Dec 2026): pages opened by something that never scrolled, tapped or stayed
  const autoDay = new Map(); for (const r of au) autoDay.set(r.pk, (autoDay.get(r.pk) || 0) + Number(r.Views || 0));
  for (const d of autoDay.keys()) if (!dayMap.has(d)) dayMap.set(d, { Views: 0, Mobile: 0 });
  const byDay = [...dayMap.entries()].sort().map(([d, e]) => ({ ViewDate: d + 'T00:00:00.000Z', Views: e.Views, Mobile: e.Mobile, Visits: visDay.has(d) ? visDay.get(d) : (e.Views ? null : 0), Auto: autoDay.get(d) || 0 }));
  const topList = (m, name) => [...m.entries()].sort((x, y) => y[1] - x[1]).slice(0, top).map(([k, v]) => ({ [name]: k, Views: v }));
  const l7 = new Set(lastDays(7));
  return { byDay, pages: topList(sum(pv, r => r.Path || '/'), 'Path'), refs: topList(sum(pv, r => r.RefHost ? r.RefHost : null), 'RefHost'),
           places: topList(sum(pl, r => r.Place || r.rk), 'Place'),
           last7: byDay.filter(r => l7.has(r.ViewDate.slice(0, 10))).map(r => ({ ViewDate: r.ViewDate, Views: r.Views, Visits: r.Visits })), clicks,
           hours: { byHour: hours, byWeekdayHour: week, days: hourDays },
           // visits = arrivals on the site (one per visit, whatever pages they then look at) – same count as the places and the hours
           visits: pl.reduce((a, r) => a + Number(r.Views || 0), 0),
           auto: au.reduce((a, r) => a + Number(r.Views || 0), 0), autoPlaces: topList(sum(au, r => r.Place || r.rk), 'Place').slice(0, 8) };
}





// GET /api/stats -> numbers for the stats page (only what visitors can see)

// Guess the cover: one blurred cover a week (same for everyone), picked from releases visitors can see.
function ukWeek(d = new Date()) {
  const t = new Date(new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/London' }).format(d));
  const day = (t.getUTCDay() + 6) % 7;                 // Monday = 0
  t.setUTCDate(t.getUTCDate() - day + 3);
  const firstThu = new Date(Date.UTC(t.getUTCFullYear(), 0, 4));
  const week = 1 + Math.round(((t - firstThu) / 86400000 - 3 + ((firstThu.getUTCDay() + 6) % 7)) / 7);
  return `${t.getUTCFullYear()}-W${String(week).padStart(2, '0')}`;
}
// Since 15 Nov 2026 it's a new cover every day: the key is the UK date, e.g. "2026-11-14".
function ukDay(d = new Date()) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/London' }).format(d);
}
const DAILY_FROM = '2026-11-15';
// The puzzle key for "now": the UK date from DAILY_FROM, the ISO week before that.
const guessPeriod = (d = new Date()) => ukDay(d) >= DAILY_FROM ? ukDay(d) : ukWeek(d);
const ukHour = (d = new Date()) => Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', hour: '2-digit', hour12: false }).format(d)) % 24;
const dayBefore = day => { const t = new Date(day + 'T12:00:00Z'); t.setUTCDate(t.getUTCDate() - 1); return t.toISOString().slice(0, 10); };
async function puzzleFor(period, { create = true } = {}) {
  return S.puzzle(period, { create });
}
const gnorm = s => String(s || '').toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/&/g, 'and').replace(/\b(the|a|an)\b/g, '').replace(/[^a-z0-9]/g, '');
function isRight(guess, p) {
  const g = gnorm(guess);
  if (g.length < 2) return false;
  return [p.Title, p.Artist].map(gnorm).some(t => t && (g === t || (t.length >= 4 && g.includes(t)) || (g.length >= 5 && t.includes(g) && g.length >= t.length * 0.6)));
}

// Leaderboard tokens: signed so guesses and time are counted by the server, not the browser
const boardKey = () => crypto.createHash('sha256').update('guess-board|' + (process.env.STORAGE_CONNECTION_STRING || '')).digest();
const signTok = o => { const b = Buffer.from(JSON.stringify(o)).toString('base64url'); return b + '.' + crypto.createHmac('sha256', boardKey()).update(b).digest('base64url'); };
function readTok(t) {
  const [b, m] = String(t || '').split('.');
  if (!b || !m) return null;
  const want = crypto.createHmac('sha256', boardKey()).update(b).digest('base64url');
  if (want.length !== m.length || !crypto.timingSafeEqual(Buffer.from(want), Buffer.from(m))) return null;
  try { return JSON.parse(Buffer.from(b, 'base64url').toString('utf8')); } catch { return null; }
}
const cleanName = n => String(n || '').replace(/[<>\u0000-\u001f]/g, '').replace(/\s+/g, ' ').trim().slice(0, 24);
const BAD_NAME = /f+u+c+k|c+u+n+t|sh[i1]t|n[i1]gg|wank|tw[a@]t|bastard|bitch|slag|whore|fag|retard|penis|vagina|dick/i;
const boardTop = (list, n = 10) => list.slice().sort((a, b) => a.guesses - b.guesses || a.ms - b.ms).slice(0, n)
  .map(e => ({ id: e.id, name: e.name, guesses: e.guesses, ms: e.ms }));
// Guess the cover tally and leaderboard. Daily puzzles keep them in Table Storage (tables "guesstally" and
// "guessscores") (the old weekly ones were in the SQL database, which has gone).
const isDaily = period => /^\d{4}-\d{2}-\d{2}$/.test(period);
async function tallyFor(week) {
  if (isDaily(week)) { const e = await store.get('guesstally', week, 't'); return { tries: Number(e && e.Tries) || 0, correct: Number(e && e.Correct) || 0 }; }
  return { tries: 0, correct: 0 };   // old weekly puzzles aren't kept any more
}
async function bumpTally(week, ok) {
  if (isDaily(week)) { await store.incr('guesstally', week, 't', { Tries: 1, Correct: ok ? 1 : 0 }); return; }
}
async function scoresFor(week) {
  if (isDaily(week)) {
    return (await store.rows('guessscores', week)).map(e => ({ id: e.rk, name: e.Name, guesses: Number(e.Guesses), ms: Number(e.Ms) }))
      .sort((x, y) => x.guesses - y.guesses || x.ms - y.ms);
  }
  return [];
}
async function addScore(week, id, name, guesses, ms) {
  if (isDaily(week)) return store.insertIfNew('guessscores', week, id, { Name: name, Guesses: guesses, Ms: ms, CreatedAt: new Date().toISOString() });
  return false;
}
async function removeScore(week, id) {
  if (isDaily(week)) return store.del('guessscores', week, id);
}
async function resetDay(week) {
  if (isDaily(week)) {
    await store.del('guesstally', week, 't');
    for (const e of await store.rows('guessscores', week)) await store.del('guessscores', week, e.rk);
    return;
  }
}
// The day's puzzle itself is kept ready-made too (it's fixed once picked)
async function puzzleCached(period, opts) {
  if (!isDaily(period)) return puzzleFor(period, opts);
  const stamp = await store.dataVersion();
  const k = 'guess-puzzle-' + period;
  const hit = await store.getCached(k, stamp).catch(() => undefined);
  if (hit) return hit;
  const p = await puzzleFor(period, opts);
  if (p) await store.setCached(k, stamp, p).catch(() => {});
  return p;
}







// Small thumbnails of our own covers, so pages with lots of covers stay light
const thumbCache = new Map();
const MEDIA_PREFIX = 'https://gigsintoonmedia.blob.core.windows.net/media/';

// GET /api/week -> the next seven days in one go (counts and up to 12 small covers a day), cached 5 minutes
const weekCache = new Map();

// Rough per-connection limit (22 Dec 2026) for the public endpoints that had none (page counter, Guess the Cover).
// The connection is scrambled with the scope and time window, so no IP address is ever stored. True = over the limit.
async function overLimit(request, scope, max, windowMins = 60) {
  try {
    const ip = (request.headers.get('x-forwarded-for') || request.headers.get('x-client-ip') || '').split(',')[0].trim().replace(/:\d+$/, '');
    if (!ip) return false;
    const slot = Math.floor(Date.now() / (windowMins * 60000));
    const k = crypto.createHash('sha256').update(scope + '|' + slot + '|' + ip).digest('hex').slice(0, 32);
    const e = await store.incr('ratelimit', scope + '-' + slot, k, { N: 1 });
    return Number(e.N) > max;
  } catch { return false; }   // never block a visitor because the counter itself failed
}

module.exports = { overLimit, app, json, fail, store, buildHandleMap, handlesFor, norm, isOwner, isRunner, seesAll, prelaunch, prelaunchResponse, LAUNCH_AT, isLive, crypto, cat, fc, M, S, sharpLib, sharp, fetchImage, blurred, teaserUrl, lastDays, visitData, ukWeek, ukDay, DAILY_FROM, guessPeriod, ukHour, dayBefore, puzzleFor, gnorm, isRight, boardKey, signTok, readTok, cleanName, BAD_NAME, boardTop, isDaily, tallyFor, bumpTally, scoresFor, addScore, removeScore, resetDay, puzzleCached, thumbCache, MEDIA_PREFIX, weekCache };
