// YouTube (2 Jan 2027): the latest videos from Michael's channel, for the newsletter (and later the site).
// GET /api/youtube/latest?days=7  -> [{id, title, published, url, short, thumb}]  (from the channel's public RSS feed)
// GET /api/youtube/thumb?id=XXXXXXXXXXX -> the video's preview image (proxied so emails and pages can use it)
const { app } = require('@azure/functions');

const CHANNEL = 'UCPRYC2hBMHbaF96kBKbUrUQ';
const BASE = 'https://www.gigsintoon.co.uk';
let feedCache = { at: 0, list: [] };
const thumbCache = new Map();

const unx = s => String(s || '').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'");
const cleanTitle = t => unx(t).replace(/\s*#\w+/g, '').replace(/\s+/g, ' ').trim();

async function latest() {
  if (feedCache.list.length && Date.now() - feedCache.at < 30 * 60000) return feedCache.list;
  const r = await fetch(`https://www.youtube.com/feeds/videos.xml?channel_id=${CHANNEL}`);
  if (!r.ok) throw new Error('Feed ' + r.status);
  const xml = await r.text();
  const list = [...xml.matchAll(/<entry>([\s\S]*?)<\/entry>/g)].map(m => {
    const e = m[1];
    const id = (e.match(/<yt:videoId>([\w-]{11})<\/yt:videoId>/) || [])[1];
    const link = (e.match(/<link rel="alternate" href="([^"]+)"/) || [])[1] || '';
    return id && {
      id,
      title: cleanTitle((e.match(/<title>([\s\S]*?)<\/title>/) || [])[1]),
      published: (e.match(/<published>([^<]+)<\/published>/) || [])[1] || '',
      url: link || `https://www.youtube.com/watch?v=${id}`,
      short: link.includes('/shorts/'),
      thumb: `${BASE}/api/youtube/thumb?id=${id}`
    };
  }).filter(Boolean);
  feedCache = { at: Date.now(), list };
  return list;
}

app.http('youtubeLatest', {
  methods: ['GET'],
  authLevel: 'anonymous',
  route: 'youtube/latest',
  handler: async (request) => {
    try {
      const days = Math.min(Math.max(parseInt(request.query.get('days') || '7', 10) || 7, 1), 90);
      const since = Date.now() - days * 86400000;
      const list = (await latest()).filter(v => Date.parse(v.published) >= since);
      return { status: 200, jsonBody: list, headers: { 'Cache-Control': 'public, max-age=1800' } };
    } catch (err) {
      return { status: 502, jsonBody: { error: 'Could not read the YouTube feed' } };
    }
  }
});

app.http('youtubeThumb', {
  methods: ['GET'],
  authLevel: 'anonymous',
  route: 'youtube/thumb',
  handler: async (request) => {
    const id = request.query.get('id') || '';
    if (!/^[\w-]{11}$/.test(id)) return { status: 400, body: 'Bad id' };
    try {
      let img = thumbCache.get(id);
      if (!img) {
        // hqdefault always exists (480x360); maxres/sd may not
        const r = await fetch(`https://i.ytimg.com/vi/${id}/hqdefault.jpg`);
        if (!r.ok) return { status: 404, body: 'Not found' };
        img = Buffer.from(await r.arrayBuffer());
        if (thumbCache.size > 200) thumbCache.clear();
        thumbCache.set(id, img);
      }
      return { status: 200, body: img, headers: { 'Content-Type': 'image/jpeg', 'Cache-Control': 'public, max-age=86400' } };
    } catch (err) {
      return { status: 502, body: 'Could not fetch the image' };
    }
  }
});
