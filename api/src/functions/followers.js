// Weekly social media follower log (added 30 Nov 2026). Michael asked for the follower totals on X, Bluesky and
// Instagram to be recorded every Sunday at midnight, so the growth can be followed week by week.
// Stored in Table Storage "followers": PartitionKey = the Sunday's date (YYYY-MM-DD), RowKey = platform.
const { app } = require('@azure/functions');
const { json, store, isOwner, ukDay } = require('../shared-releases');

const PLATFORMS = ['x', 'bluesky', 'instagram', 'youtube'];   // YouTube added 15 Dec 2026 (subscribers; posts = videos, plus total views)
const num = v => { const n = parseInt(String(v ?? '').replace(/[^\d]/g, ''), 10); return Number.isFinite(n) ? n : null; };

// Bluesky's public API needs no sign-in, so the site can always fetch that one itself
async function blueskyCounts() {
  const r = await fetch('https://public.api.bsky.app/xrpc/app.bsky.actor.getProfile?actor=gigsintoon.bsky.social', { headers: { Accept: 'application/json' } });
  if (!r.ok) throw new Error('Bluesky HTTP ' + r.status);
  const d = await r.json();
  return { followers: d.followersCount, following: d.followsCount, posts: d.postsCount };
}

// X and Instagram without a signed-in browser (30 Nov 2026: Michael's laptop is usually off at midnight on a Sunday).
// Each tries a few public sources; whichever answers first with a whole number is used, and the source is recorded.
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';
async function tryJson(url, headers = {}) {
  const r = await fetch(url, { headers: { 'User-Agent': UA, Accept: 'application/json', ...headers }, signal: AbortSignal.timeout(15000) });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.json();
}
async function xCounts() {
  const errs = [];
  try { const d = await tryJson('https://api.fxtwitter.com/gigsintoon'); const u = d.user || {};
    if (Number.isInteger(u.followers)) return { followers: u.followers, following: u.following, posts: u.tweets, source: 'FxTwitter (public)' }; errs.push('fxtwitter: no count'); } catch (e) { errs.push('fxtwitter: ' + e.message); }
  try { const d = await tryJson('https://api.vxtwitter.com/gigsintoon');
    if (Number.isInteger(d.followers_count)) return { followers: d.followers_count, following: d.following_count, posts: d.tweet_count, source: 'vxTwitter (public)' }; errs.push('vxtwitter: no count'); } catch (e) { errs.push('vxtwitter: ' + e.message); }
  try { const d = await tryJson('https://cdn.syndication.twimg.com/widgets/followbutton/info.json?screen_names=gigsintoon');
    if (Array.isArray(d) && d[0] && Number.isInteger(d[0].followers_count)) return { followers: d[0].followers_count, source: 'X follow button (public)' }; errs.push('syndication: no count'); } catch (e) { errs.push('syndication: ' + e.message); }
  throw new Error(errs.join('; '));
}
async function instagramCounts() {
  const errs = [];
  try { const d = await tryJson('https://i.instagram.com/api/v1/users/web_profile_info/?username=gigsintoon', { 'x-ig-app-id': '936619743392459' });
    const u = d.data && d.data.user;
    if (u && u.edge_followed_by) return { followers: u.edge_followed_by.count, following: u.edge_follow && u.edge_follow.count, posts: u.edge_owner_to_timeline_media && u.edge_owner_to_timeline_media.count, source: 'Instagram profile (public)' };
    errs.push('web_profile_info: no count'); } catch (e) { errs.push('web_profile_info: ' + e.message); }
  try { const r = await fetch('https://www.instagram.com/gigsintoon/', { headers: { 'User-Agent': UA, 'Accept-Language': 'en-GB' }, signal: AbortSignal.timeout(15000) });
    const h = await r.text(); const m = h.match(/content="([\d,.]+) Followers, ([\d,.]+) Following, ([\d,.]+) Posts/i);
    if (m && !/[KM]/i.test(m[1])) return { followers: num(m[1]), following: num(m[2]), posts: num(m[3]), source: 'Instagram page (public)' };
    errs.push('page: ' + (r.ok ? 'no count' : 'HTTP ' + r.status)); } catch (e) { errs.push('page: ' + e.message); }
  throw new Error(errs.join('; '));
}

// YouTube Data API v3 (16 Dec 2026): Michael added YOUTUBE_API_KEY to the site's settings, so the channel totals and
// every video's exact views, likes and comments can be read without the laptop browser.
async function youtubeData() {
  const key = process.env.YOUTUBE_API_KEY; if (!key) throw new Error('YOUTUBE_API_KEY is not set');
  const yt = async (path) => { const r = await fetch('https://www.googleapis.com/youtube/v3/' + path + '&key=' + encodeURIComponent(key), { signal: AbortSignal.timeout(20000) });
    const d = await r.json().catch(() => ({})); if (!r.ok) throw new Error('YouTube API ' + r.status + ': ' + ((d.error && d.error.message) || '')); return d; };
  const ch = await yt('channels?part=statistics,contentDetails&forHandle=%40michaelboyle3064');
  const c = ch.items && ch.items[0]; if (!c) throw new Error('channel not found');
  const st = c.statistics || {}, uploads = c.contentDetails.relatedPlaylists.uploads;
  const ids = []; let page = '';
  for (let i = 0; i < 20; i++) { const d = await yt(`playlistItems?part=contentDetails&maxResults=50&playlistId=${uploads}${page ? '&pageToken=' + page : ''}`);
    for (const it of d.items || []) ids.push(it.contentDetails.videoId); if (!d.nextPageToken) break; page = d.nextPageToken; }
  const videos = [];
  for (let i = 0; i < ids.length; i += 50) { const d = await yt('videos?part=snippet,statistics&id=' + ids.slice(i, i + 50).join(','));
    for (const v of d.items || []) videos.push({ id: v.id, title: v.snippet.title, views: num(v.statistics.viewCount) ?? 0, likes: num(v.statistics.likeCount), comments: num(v.statistics.commentCount), published: v.snippet.publishedAt }); }
  return { counts: { followers: num(st.subscriberCount), posts: num(st.videoCount), views: num(st.viewCount), source: 'YouTube Data API' }, videos };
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
        if (b.fetchBluesky || b.fetchAll) { try { counts.bluesky = { ...(await blueskyCounts()), source: 'Bluesky public API' }; } catch (e) { notes.push('Bluesky fetch failed: ' + e.message); } }
        if ((b.fetchX || b.fetchAll) && !(counts.x && counts.x.followers != null)) { try { counts.x = await xCounts(); } catch (e) { notes.push('X fetch failed: ' + e.message); } }
        if ((b.fetchInstagram || b.fetchAll) && !(counts.instagram && counts.instagram.followers != null)) { try { counts.instagram = await instagramCounts(); } catch (e) { notes.push('Instagram fetch failed: ' + e.message); } }
        let ytVideos = null;
        if ((b.fetchYouTube || b.fetchAll) && !(counts.youtube && counts.youtube.followers != null)) { try { const y = await youtubeData(); counts.youtube = y.counts; ytVideos = y.videos; } catch (e) { notes.push('YouTube fetch failed: ' + e.message); } }
        if (b.dry) return json({ ok: true, dry: true, week, counts, notes, videoCount: ytVideos ? ytVideos.length : null, topVideos: ytVideos ? [...ytVideos].sort((a, b) => b.views - a.views).slice(0, 5) : null });
        const saved = [];
        for (const p of PLATFORMS) {
          const c = counts[p];
          if (!c || num(c.followers) == null) continue;
          await store.put('followers', week, p, { Followers: num(c.followers), Following: num(c.following), Posts: num(c.posts), Views: num(c.views),
            Source: String(c.source || b.source || 'manual').slice(0, 80), RecordedAt: new Date().toISOString() });
          saved.push(p);
        }
        if (ytVideos && ytVideos.length) {
          await store.put('socialstats', week, 'ytvideos', { Data: JSON.stringify(ytVideos.slice(0, 400).map(v => ({ id: v.id, t: String(v.title).slice(0, 120), v: v.views, l: v.likes, c: v.comments }))), RecordedAt: new Date().toISOString() });
          saved.push('ytvideos');
        }
        return json({ ok: true, week, saved, notes });
      }
      const rows = await store.rowsBetween('followers', '2000-01-01', '2999-12-31');
      const weeks = new Map();
      for (const r of rows) {
        if (!weeks.has(r.pk)) weeks.set(r.pk, { week: r.pk });
        weeks.get(r.pk)[r.rk] = { followers: r.Followers, following: r.Following, posts: r.Posts, views: r.Views ?? null, source: r.Source, recordedAt: r.RecordedAt };
      }
      return json({ weeks: [...weeks.values()].sort((a, b) => b.week.localeCompare(a.week)) });
    } catch (err) { context.error(err); return json({ error: 'Could not load the follower log.' }, 500); }
  }
});
