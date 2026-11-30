// Weekly social media follower log (added 30 Nov 2026). Michael asked for the follower totals on X, Bluesky and
// Instagram to be recorded every Sunday at midnight, so the growth can be followed week by week.
// Stored in Table Storage "followers": PartitionKey = the Sunday's date (YYYY-MM-DD), RowKey = platform.
const { app } = require('@azure/functions');
const { json, store, isOwner, ukDay } = require('../shared-releases');

const PLATFORMS = ['x', 'bluesky', 'instagram'];
const num = v => { const n = parseInt(String(v ?? '').replace(/[^\d]/g, ''), 10); return Number.isFinite(n) ? n : null; };

// Bluesky's public API needs no sign-in, so the site can always fetch that one itself
async function blueskyCounts() {
  const r = await fetch('https://public.api.bsky.app/xrpc/app.bsky.actor.getProfile?actor=gigsintoon.bsky.social', { headers: { Accept: 'application/json' } });
  if (!r.ok) throw new Error('Bluesky HTTP ' + r.status);
  const d = await r.json();
  return { followers: d.followersCount, following: d.followsCount, posts: d.postsCount };
}

// GET  /api/manage/followers            -> { weeks: [{ week, x:{followers,following,posts,source,recordedAt}, bluesky:{…}, instagram:{…} }] } newest first
// POST /api/manage/followers  body: { week?: 'YYYY-MM-DD' (defaults to today, UK), source?, fetchBluesky?: true,
//                                     counts: { x: { followers, following, posts }, bluesky: {…}, instagram: {…} } }
app.http('followers', {
  methods: ['GET', 'POST'],
  authLevel: 'anonymous',
  route: 'manage/followers',
  handler: async (request, context) => {
    if (!isOwner(request)) return json({ error: 'Owner only.' }, 403);
    try {
      if (request.method === 'POST') {
        const b = await request.json().catch(() => ({}));
        const week = /^\d{4}-\d{2}-\d{2}$/.test(b.week || '') ? b.week : ukDay();
        const counts = { ...(b.counts || {}) };
        const notes = [];
        if (b.fetchBluesky) { try { counts.bluesky = { ...(await blueskyCounts()), source: 'Bluesky public API' }; } catch (e) { notes.push('Bluesky fetch failed: ' + e.message); } }
        const saved = [];
        for (const p of PLATFORMS) {
          const c = counts[p];
          if (!c || num(c.followers) == null) continue;
          await store.put('followers', week, p, { Followers: num(c.followers), Following: num(c.following), Posts: num(c.posts),
            Source: String(c.source || b.source || 'manual').slice(0, 80), RecordedAt: new Date().toISOString() });
          saved.push(p);
        }
        return json({ ok: true, week, saved, notes });
      }
      const rows = await store.rowsBetween('followers', '2000-01-01', '2999-12-31');
      const weeks = new Map();
      for (const r of rows) {
        if (!weeks.has(r.pk)) weeks.set(r.pk, { week: r.pk });
        weeks.get(r.pk)[r.rk] = { followers: r.Followers, following: r.Following, posts: r.Posts, source: r.Source, recordedAt: r.RecordedAt };
      }
      return json({ weeks: [...weeks.values()].sort((a, b) => b.week.localeCompare(a.week)) });
    } catch (err) { context.error(err); return json({ error: 'Could not load the follower log.' }, 500); }
  }
});
