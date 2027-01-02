// RSS feed (2 Jan 2027): /rss.xml -> the last 14 days on Gigs in toon, one item per day, with that day's releases
// and gig memories. Only what the public day pages show is included.
const { app, cat, fc } = require('../shared-releases');

const BASE = 'https://www.gigsintoon.co.uk';
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const ord = n => n + (n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th');
const x = s => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const pad = n => String(n).padStart(2, '0');

let cache = { at: 0, key: '', xml: '' };

app.http('rss', {
  methods: ['GET', 'HEAD'],
  authLevel: 'anonymous',
  route: 'rss',
  handler: async (request, context) => {
    const todayUk = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/London' }).format(new Date());
    if (cache.xml && cache.key === todayUk && Date.now() - cache.at < 30 * 60000)
      return { status: 200, body: request.method === 'HEAD' ? '' : cache.xml, headers: { 'Content-Type': 'application/rss+xml; charset=utf-8', 'Cache-Control': 'public, max-age=1800' } };
    try {
      const snap = await cat.use({ headers: new Map(), query: new URLSearchParams() });
      const t0 = new Date(todayUk + 'T12:00:00Z');
      const items = [];
      for (let i = 0; i < 14; i++) {
        const d = new Date(t0.getTime() - i * 86400000), m = d.getUTCMonth() + 1, dd = d.getUTCDate();
        const day = fc.onThisDay(snap, m, dd, false);
        const rel = day.releases || [], gigs = day.gigs || [];
        if (!rel.length && !gigs.length) continue;
        const label = `${ord(dd)} ${MONTHS[m - 1]}`, link = `${BASE}/day/${pad(m)}-${pad(dd)}`;
        const bits = [rel.length ? `${rel.length} release${rel.length === 1 ? '' : 's'}` : '', gigs.length ? `${gigs.length} gig memor${gigs.length === 1 ? 'y' : 'ies'}` : ''].filter(Boolean).join(' and ');
        const html = (rel.length ? '<ul>' + rel.map(r => `<li><b>${x(r.Artist)}</b> – ${x(r.Title)} (${x(r.ReleaseType || 'release')}, ${r.ReleaseYear}${r.ChartPosition ? `, UK No ${r.ChartPosition}` : ''})</li>`).join('') + '</ul>' : '')
          + (gigs.length ? '<p>Gig memories:</p><ul>' + gigs.map(g => `<li><a href="${BASE}/gig/${g.GigId}">${x(g.Bands)} at ${x(g.Venue)}, ${g.GigYear}</a></li>`).join('') + '</ul>' : '');
        items.push(`<item><title>${x(`On this day, ${label}: ${bits}`)}</title><link>${link}</link><guid isPermaLink="false">gigsintoon-day-${d.toISOString().slice(0, 10)}</guid>`
          + `<pubDate>${new Date(Date.UTC(d.getUTCFullYear(), m - 1, dd, 7, 0, 0)).toUTCString()}</pubDate><description>${x(html)}</description></item>`);
      }
      const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom"><channel>`
        + `<title>Gigs in toon – on this day</title><link>${BASE}/</link><description>Releases from my collection and gig memories, on the day they happened.</description>`
        + `<language>en-gb</language><atom:link href="${BASE}/rss.xml" rel="self" type="application/rss+xml"/>`
        + `<image><url>${BASE}/apple-touch-icon.png</url><title>Gigs in toon – on this day</title><link>${BASE}/</link></image>`
        + items.join('') + '</channel></rss>\n';
      cache = { at: Date.now(), key: todayUk, xml };
      return { status: 200, body: request.method === 'HEAD' ? '' : xml, headers: { 'Content-Type': 'application/rss+xml; charset=utf-8', 'Cache-Control': 'public, max-age=1800' } };
    } catch (err) {
      context.error('rss: ' + err.message);
      return { status: 503, body: 'Feed unavailable', headers: { 'Content-Type': 'text/plain' } };
    }
  }
});
