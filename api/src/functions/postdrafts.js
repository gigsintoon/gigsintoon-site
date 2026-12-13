// GET /api/manage/post-drafts?date=MM-DD (owner or the helper workflow)
// The site writes the X, Bluesky and Instagram text for a day's posts (Michael, 13 Dec 2026), so the weekly
// posting run and the "gig tonight" page don't have to build every post by hand. Text comes from each release's
// or gig's own write-up (the same words as his .txt files); handles come from the bands' saved X / Instagram /
// Bluesky handles. Anything that can't be swapped safely is listed under "check" rather than guessed.
// Cards are still made by tools/cards/make_cards.py; this returns the cover / photo URLs to use.
const { app } = require('@azure/functions');
const { json, fail } = require('../db');
const { isOwner, isRunner } = require('../auth');
const { cat, fc } = require('../shared-releases');

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const ord = n => n + (n % 10 === 1 && n !== 11 ? 'st' : n % 10 === 2 && n !== 12 ? 'nd' : n % 10 === 3 && n !== 13 ? 'rd' : 'th');
const tag = name => '#' + String(name || '').replace(/&/g, 'And').replace(/^the\s+/i, 'The ').replace(/[^\w]/g, '');
// X counts every link as 23 characters and emoji as 2
const xLen = t => [...t.replace(/https?:\/\/\S+|www\.\S+/g, 'x'.repeat(23))].reduce((n, c) => n + (c.codePointAt(0) > 0xffff ? 2 : 1), 0);
const decadeTag = y => y ? `#${String(y).slice(2, 3)}0sMusic` : '';

function build(s, d) {
  const handles = fc.handleMap(s);                 // { handle (lower, no @): {id, name} } from write-ups
  const byX = new Map();
  for (const b of s.Bands) if (b.XHandle) byX.set(String(b.XHandle).replace(/^@/, '').toLowerCase(), b);
  const bandFor = h => byX.get(h) || (handles[h] && s.bands.get(handles[h].id)) || null;

  // Swap each @handle for the platform's own handle, or a #hashtag of the band name
  const swap = (text, field) => {
    const check = [];
    const out = text.replace(/@(\w{1,30})/g, (m, h) => {
      const b = bandFor(h.toLowerCase());
      if (!b) { check.push(`@${h} isn't a known band – check the ${field === 'InstagramHandle' ? 'Instagram' : 'Bluesky'} handle`); return m; }
      return b[field] || tag(b.Name);
    });
    return { out, check };
  };
  const onThisDay = t => t.replace(/^On this day/i, '#OnThisDay');
  const day = `${d.month}-${d.day}`.replace(/\b(\d)\b/g, '0$1');
  const dayLink = `www.gigsintoon.co.uk/day/${day}`;
  const posts = [];
  const curYear = new Date().getFullYear();

  for (const r of d.releases) {
    const band = s.bands.get(r.BandId) || {};
    if (band.NeverPost || r.Status === 'DoNotPost') continue;   // never Anti-Flag / Lostprophets or red rows
    const text = String(r.WriteUp || '').trim();
    const check = [];
    if (!text) check.push('No write-up on the site – use the .txt file');
    let base = r.ReleaseYear === curYear ? text.replace(/^On this day in \d{4},?\s*/i, 'Out today! ') : onThisDay(text);
    const x = base;
    const ig = swap(base, 'InstagramHandle'), bs = swap(base, 'BlueskyHandle');
    check.push(...ig.check);
    if (xLen(x) > 280) check.push(`X text is ${xLen(x)} characters (limit 280)`);
    const bluesky = `${bs.out}\n\n${dayLink}`;
    posts.push({
      kind: 'release', id: r.ReleaseId, band: r.Artist, bandId: r.BandId, title: r.Title, type: r.ReleaseType, year: r.ReleaseYear,
      status: r.Status || 'NotPosted', cover: r.CoverUrl || null,
      x, xReply: `Everything else released on ${ord(+d.day)} ${MONTHS[d.month - 1]} 👉 ${dayLink}`,
      bluesky: bluesky.length > 300 ? bs.out : bluesky,
      blueskyReply: bluesky.length > 300 ? `More from this day on ${dayLink}` : null,
      instagram: `${ig.out}\n\nMore on gigsintoon.co.uk (link in bio)\n\n${[/^#OnThisDay/.test(ig.out) ? '' : '#OnThisDay', decadeTag(r.ReleaseYear)].filter(Boolean).join(' ')}`,
      check: [...new Set(check)]
    });
  }
  for (const g of d.gigs) {
    const text = String(g.WriteUp || '').trim();
    const check = [];
    if (!text) check.push('No write-up on the gig');
    if (!g.PlaylistUrl) check.push('No Deezer setlist playlist – ask Michael whether to make one');
    const link = `www.gigsintoon.co.uk/gig/${g.GigId}`;
    // Gig write-ups name the bands in plain words: tag the first mention of each band (or add a tag line)
    const gb = (s.gigBands.get(g.GigId) || []).map(x => s.bands.get(x.BandId)).filter(Boolean);
    const tagBands = (t, field) => {
      for (const b of gb) {
        const h = field === 'XHandle' ? (b.XHandle || tag(b.Name)) : (b[field] || tag(b.Name));
        if (t.includes(h)) continue;
        const re = new RegExp(`\\b${b.Name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`);
        t = re.test(t) ? t.replace(re, h) : `${t}\n\n${h}`;
      }
      return t;
    };
    const xText = /@\w/.test(text) ? text : tagBands(text, 'XHandle');
    const ig = /@\w/.test(text) ? swap(text, 'InstagramHandle') : { out: tagBands(text, 'InstagramHandle'), check: [] };
    const bs = /@\w/.test(text) ? swap(text, 'BlueskyHandle') : { out: tagBands(text, 'BlueskyHandle'), check: [] };
    check.push(...ig.check);
    const bsText = `${bs.out}${g.PlaylistUrl ? `\n\n🎧 ${g.PlaylistUrl}` : ''}\n\n${link}`;
    posts.push({
      kind: 'gig', id: g.GigId, bands: g.Bands, venue: g.Venue, year: g.GigYear, status: g.Status, photos: g.Images || [],
      x: xText + (g.PlaylistUrl ? `\n\n🎧 ${g.PlaylistUrl}` : ''),
      xReply: `Photos, setlist and more from this gig 👉 ${link}`,
      bluesky: bsText.length > 300 ? bs.out : bsText,
      blueskyReply: bsText.length > 300 ? `More from this gig on ${link}` : null,
      instagram: `${ig.out}${g.PlaylistUrl ? '\n\n🎧 Search for Gigsintoon on Deezer for the setlist' : ''}\n\nMore on gigsintoon.co.uk (link in bio)\n\n#GigMemories #LiveMusic ${decadeTag(g.GigYear)}`.trim(),
      check: [...new Set(check)]
    });
  }
  return { date: day, posts };
}

app.http('adminPostDrafts', {
  methods: ['GET'],
  authLevel: 'anonymous',
  route: 'manage/post-drafts',
  handler: async (request, context) => {
    if (!isOwner(request) && !isRunner(request)) return json({ error: 'Not allowed.' }, 403);
    try {
      const m = /^(\d{1,2})-(\d{1,2})$/.exec(request.query.get('date') || '');
      if (!m) return json({ error: 'date=MM-DD needed' }, 400);
      const s = await cat.use(request);
      const d = fc.onThisDay(s, +m[1], +m[2], true);
      const only = request.query.get('gig');
      const out = build(s, d);
      if (only) out.posts = out.posts.filter(p => p.kind === 'gig' && String(p.id) === only);
      return json(out);
    } catch (err) { return fail(context, err); }
  }
});
module.exports = { build };
