// Weekly social media stats (added 15 Dec 2026). Michael asked for a page showing, week by week, how many posts went
// out on each platform and how they did (likes, comments, views…), alongside the site's own visits and YouTube.
// Post figures come from Buffer's analytics: a Claude scheduled task reads them every Monday and saves them here.
// Stored in Table Storage "socialstats": PartitionKey = the Sunday that ends the week (Mon–Sun, YYYY-MM-DD),
// RowKey = platform (x, bluesky, instagram), Data = the metrics as JSON.
// Site visits are worked out here from the page view tables; YouTube comes from the weekly follower log.
const { app } = require('@azure/functions');
const { json, store, isOwner } = require('../shared-releases');

const PLATFORMS = ['x', 'bluesky', 'instagram'];
const KEEP = ['posts', 'reactions', 'comments', 'reposts', 'shares', 'saves', 'impressions', 'views', 'reach', 'clicks',
  'engagementRate', 'watchMinutes', 'follows'];
const num = v => { const n = Number(String(v ?? '').replace(/[^\d.\-]/g, '')); return v == null || v === '' || !Number.isFinite(n) ? null : n; };
const addDays = (d, n) => { const t = new Date(d + 'T12:00:00Z'); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); };
const isSunday = d => /^\d{4}-\d{2}-\d{2}$/.test(d) && new Date(d + 'T12:00:00Z').getUTCDay() === 0;

// Which platform a visitor arrived from, by the referring site
function refPlatform(host) {
  const h = String(host || '').toLowerCase();
  if (!h) return null;
  if (/(^|\.)(t\.co|x\.com|twitter\.com)$/.test(h)) return 'x';
  if (/bsky\.(app|social)$|blueskyweb/.test(h)) return 'bluesky';
  if (/instagram\.com$/.test(h)) return 'instagram';
  if (/youtube\.com$|youtu\.be$/.test(h)) return 'youtube';
  if (/facebook\.com$|fb\.me$/.test(h)) return 'facebook';
  if (/google\.|bing\.com$|duckduckgo\.com$|yahoo\.|baidu\.com$/.test(h)) return 'search';
  if (/gigsintoon\.(com|net)$/.test(h)) return 'domains';   // his .com and .net addresses forward here
  return 'other';
}

// Site figures for each Mon–Sun week ending on the given Sundays
async function siteWeeks(sundays) {
  if (!sundays.length) return {};
  const from = addDays(sundays[sundays.length - 1], -6), to = sundays[0];
  const [pv, pl] = await Promise.all([store.rowsBetween('pageviews', from, to).catch(() => []), store.rowsBetween('pageplaces', from, to).catch(() => [])]);
  const weekOf = day => { for (const s of sundays) if (day <= s && day >= addDays(s, -6)) return s; return null; };
  const out = {};
  const get = w => (out[w] = out[w] || { pageViews: 0, visits: 0, arrivals: {} });
  for (const r of pv) {
    const w = weekOf(r.pk); if (!w) continue;
    const o = get(w), v = Number(r.Views) || 0;
    o.pageViews += v;
    const p = refPlatform(r.RefHost); if (p) o.arrivals[p] = (o.arrivals[p] || 0) + v;
  }
  for (const r of pl) { const w = weekOf(r.pk); if (w) get(w).visits += Number(r.Views) || 0; }
  return out;
}

// GET  /api/manage/social-stats  -> { weeks: [{ week, x:{posts,reactions,…}, bluesky:{…}, instagram:{…}, site:{pageViews, visits, arrivals:{x,…}},
//                                               youtube:{subscribers, views, videos} }] } newest first
// POST /api/manage/social-stats  body: { week: '<Sunday YYYY-MM-DD>', platforms: { x: {posts, reactions, …}, … }, top?: [...] , dry? }
app.http('socialStats', {
  methods: ['GET', 'POST'],
  authLevel: 'anonymous',
  route: 'manage/social-stats',
  handler: async (request, context) => {
    if (!isOwner(request)) return json({ error: 'Owner only.' }, 403);
    try {
      if (request.method === 'POST') {
        const b = await request.json().catch(() => ({}));
        if (!isSunday(b.week)) return json({ ok: false, error: 'week must be the Sunday that ends the week (YYYY-MM-DD)' }, 400);
        const saved = [];
        for (const p of PLATFORMS) {
          const m = (b.platforms || {})[p];
          if (!m) continue;
          const clean = {};
          for (const k of KEEP) { const v = num(m[k]); if (v != null) clean[k] = v; }
          if (clean.posts == null) continue;
          if (!b.dry) await store.put('socialstats', b.week, p, { Data: JSON.stringify(clean), Source: String(b.source || 'Buffer analytics').slice(0, 80), RecordedAt: new Date().toISOString() });
          saved.push(p);
        }
        // YouTube video list read from the channel's Videos page (16 Dec 2026): [{id, title, views}]
        if (Array.isArray(b.youtubeVideos) && !b.dry) {
          const vids = b.youtubeVideos.slice(0, 400).filter(v => /^[\w-]{6,20}$/.test(v.id || '')).map(v => ({ id: v.id, t: String(v.title || '').slice(0, 120), v: num(v.views), l: num(v.likes), c: num(v.comments) }));
          await store.put('socialstats', b.week, 'ytvideos', { Data: JSON.stringify(vids), RecordedAt: new Date().toISOString() });
          saved.push('ytvideos');
        }
        // the most popular post of the week on each platform (16 Dec 2026), with its own figures
        if (b.best && typeof b.best === 'object' && !b.dry) {
          const best = {};
          for (const p of PLATFORMS) {
            const t = b.best[p]; if (!t) continue;
            const o = { text: String(t.text || '').slice(0, 280), link: /^https:\/\//.test(t.link || '') ? String(t.link).slice(0, 300) : null,
              image: /^https:\/\//.test(t.image || '') ? String(t.image).slice(0, 500) : null, at: String(t.at || t.dueAt || '').slice(0, 25), kind: String(t.kind || '').slice(0, 20) };
            for (const k of KEEP) { const v = num(t[k]); if (v != null) o[k] = v; }
            best[p] = o;
          }
          await store.put('socialstats', b.week, 'best', { Data: JSON.stringify(best), RecordedAt: new Date().toISOString() });
          saved.push('best');
        }
        if (Array.isArray(b.top) && !b.dry) {
          const top = b.top.slice(0, 15).map(t => ({ platform: String(t.platform || ''), text: String(t.text || '').slice(0, 140), link: String(t.link || '').slice(0, 300),
            reactions: num(t.reactions), comments: num(t.comments), views: num(t.views), impressions: num(t.impressions) }));
          await store.put('socialstats', b.week, 'top', { Data: JSON.stringify(top), RecordedAt: new Date().toISOString() });
          saved.push('top');
        }
        return json({ ok: true, week: b.week, saved, dry: !!b.dry });
      }
      const rows = await store.rowsBetween('socialstats', '2000-01-01', '2999-12-31').catch(() => []);
      const weeks = new Map();
      for (const r of rows) {
        if (!weeks.has(r.pk)) weeks.set(r.pk, { week: r.pk });
        try { weeks.get(r.pk)[r.rk] = JSON.parse(r.Data || '{}'); } catch { /* skip a bad row */ }
      }
      // YouTube from the weekly follower log (same Sunday dates)
      const fol = await store.rowsBetween('followers', '2000-01-01', '2999-12-31').catch(() => []);
      for (const r of fol) {
        if (r.rk !== 'youtube') continue;
        if (!weeks.has(r.pk)) weeks.set(r.pk, { week: r.pk });
        weeks.get(r.pk).youtube = { subscribers: r.Followers ?? null, views: r.Views ?? null, videos: r.Posts ?? null };
      }
      const list = [...weeks.values()].filter(w => isSunday(w.week)).sort((a, b) => b.week.localeCompare(a.week)).slice(0, 104);
      // YouTube: most watched video each week = most views gained since the previous reading; new uploads counted too
      for (let i = 0; i < list.length; i++) {
        const w = list[i], cur = w.ytvideos; if (!Array.isArray(cur)) continue;
        const prev = list.slice(i + 1).find(x => Array.isArray(x.ytvideos));
        const pm = new Map((prev ? prev.ytvideos : []).map(v => [v.id, v.v]));
        const rows = cur.map(v => ({ id: v.id, title: v.t, views: v.v, likes: v.l ?? null, comments: v.c ?? null, gained: prev && pm.has(v.id) && v.v != null && pm.get(v.id) != null ? v.v - pm.get(v.id) : (prev && !pm.has(v.id) ? v.v : null), isNew: !!prev && !pm.has(v.id) }));
        const top = prev ? rows.filter(r => r.gained != null).sort((a, b) => b.gained - a.gained)[0] : null;
        w.ytWeek = { top: top && top.gained > 0 ? top : null, top5: prev ? rows.filter(r => r.gained > 0).sort((a, b) => b.gained - a.gained).slice(0, 5) : [], newVideos: rows.filter(r => r.isNew).map(r => ({ id: r.id, title: r.title, views: r.views })),
          mostViewed: rows.filter(r => r.views != null).sort((a, b) => b.views - a.views).slice(0, 5), compared: !!prev };
        delete w.ytvideos;
      }
      const site = await siteWeeks(list.map(w => w.week));
      for (const w of list) w.site = site[w.week] || null;
      return json({ weeks: list });
    } catch (err) { context.error(err); return json({ error: 'Could not load the social stats.' }, 500); }
  }
});
