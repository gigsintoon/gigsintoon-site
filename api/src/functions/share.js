const { app } = require('@azure/functions');

// Share links with proper preview cards.
// X, Bluesky, WhatsApp, Facebook etc. don't run the site's JavaScript, so a link like /?gig=150 always shows the
// general site card. These short links (/gig/150, /day/11-15, /band/701) are rewritten here by staticwebapp.config.json:
// we send back a tiny page with that gig's / day's / band's title, text and picture, which sends people on to the real page.
// The details come from the site's own public API (its ready-made answers), so a crawler doesn't wake the database
// and only things visitors can already see are ever shown.
const BASE = 'https://www.gigsintoon.co.uk';
const DEFAULT_IMG = BASE + '/share.jpg';
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const ord = n => n + (n % 10 === 1 && n !== 11 ? 'st' : n % 10 === 2 && n !== 12 ? 'nd' : n % 10 === 3 && n !== 13 ? 'rd' : 'th');
const clip = (s, n = 200) => { s = String(s || '').replace(/\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n - 1).replace(/\s+\S*$/, '') + '…' : s; };
const niceDate = iso => { const d = new Date(iso); return isNaN(d) ? '' : `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()].slice(0, 3)} ${d.getUTCFullYear()}`; };
const list = a => a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1];

async function api(path) {
  const c = new AbortController(); const t = setTimeout(() => c.abort(), 8000);
  try { const r = await fetch(BASE + path, { signal: c.signal }); return r.ok ? await r.json() : null; }
  catch { return null; } finally { clearTimeout(t); }
}

async function cardFor(kind, key) {
  if (kind === 'gig' && /^\d{1,6}$/.test(key)) {
    const target = `/?gig=${key}`;
    const g = (await api(`/api/gigs/${key}`) || {}).gig;
    if (!g) return { target };
    const bands = (g.Bands || []).map(b => b.Name);
    const head = bands[0] + (bands.length > 1 ? ' with ' + list(bands.slice(1)) : '');
    const img = (g.Images || [])[0];
    return { target, data: g, photo: !!img, image: img ? img.Url : DEFAULT_IMG,
      imageAlt: img ? (img.AltText || `${bands[0]} at ${g.Venue}`) : 'Gigs in toon',
      title: `${head} – ${g.Venue}, ${niceDate(g.GigDate)}`,
      description: clip(g.WriteUp) || `Gig memory: ${head} at ${g.Venue}${g.TourName ? ' (' + g.TourName + ')' : ''}.` };
  }
  if (kind === 'day' && /^\d{2}-\d{2}$/.test(key)) {
    const [m, d] = key.split('-').map(Number);
    const target = `/?date=${key}`;
    if (!(m >= 1 && m <= 12 && d >= 1 && d <= 31)) return { target };
    const day = await api(`/api/onthisday?month=${m}&day=${d}`) || {};
    const rel = day.releases || [], gigs = day.gigs || [];
    const label = `${ord(d)} ${MONTHS[m - 1]}`;
    const bits = [];
    // No titles or covers (Michael, 13 Dec 2026): the X reply cards were giving away posts due later in the day
    if (rel.length) bits.push(`${rel.length} release${rel.length === 1 ? '' : 's'} from my collection`);
    if (gigs.length) bits.push(`${gigs.length} gig memor${gigs.length === 1 ? 'y' : 'ies'}`);
    return { target, data: day, label, image: DEFAULT_IMG,
      imageAlt: `Gigs in toon: on this day, ${label}`,
      title: `On this day, ${label} – Gigs in toon`,
      description: bits.length ? clip(`On the ${label}: ${bits.join(', and ')}.`, 240) : `What came out on the ${label}, from a lifetime of music I love.` };
  }
  if (kind === 'band' && /^\d{1,6}$/.test(key)) {
    const target = `/?band=${key}`;
    const b = await api(`/api/bands/${key}`);
    if (!b || !b.band) return { target };
    const rel = b.releases || [], gigs = b.gigs || [];
    const cover = rel.find(r => r.CoverUrl);
    const bits = [];
    if (rel.length) bits.push(`${rel.length} release${rel.length === 1 ? '' : 's'} in my collection`);
    if (gigs.length) bits.push(`${gigs.length} gig memor${gigs.length === 1 ? 'y' : 'ies'}`);
    return { target, data: b, image: cover ? cover.CoverUrl : DEFAULT_IMG,
      imageAlt: cover ? `Cover of ${cover.Title} by ${b.band.Name}` : 'Gigs in toon',
      title: `${b.band.Name} – Gigs in toon`,
      description: bits.length ? `${b.band.Name} on Gigs in toon: ${list(bits)}, each on the day it happened.` : `${b.band.Name} on Gigs in toon.` };
  }
  // Year pages (22 Dec 2026): /year/1997
  if (kind === 'year' && /^\d{4}$/.test(key)) {
    const target = `/?year=${key}`;
    const y = await api(`/api/years/${key}`);
    if (!y || !((y.releases || []).length + (y.gigs || []).length)) return { target };
    const rel = y.releases || [], gigs = y.gigs || [], bits = [];
    if (rel.length) bits.push(`${rel.length} release${rel.length === 1 ? '' : 's'}`);
    if (gigs.length) bits.push(`${gigs.length} gig memor${gigs.length === 1 ? 'y' : 'ies'}`);
    return { target, data: y, imageAlt: `Gigs in toon: music from ${key}`, title: `Music from ${key} – Gigs in toon`,
      description: `What came out in ${key} from my collection – ${list(bits)} – each on the day it happened.` };
  }
  return { target: '/' };
}

// Page content in the HTML itself (26 Dec 2026): Search Console showed ~1,200 pages "Discovered – currently not
// indexed" because each short link only had its title/description until the script ran. The short links now also carry
// a plain version of the page (headings, releases, gigs, setlist, links) in <section id="ssr">, which app-core.js removes
// as soon as the full page is drawn. Only what the public API already shows is used.
const relLine = r => {
  const d = r.ReleaseDate ? niceDate(r.ReleaseDate) : '';
  const chart = r.ChartPosition ? `, ${r.ChartNote ? esc(r.ChartNote) + ' ' : 'UK '}No ${r.ChartPosition}` : '';
  return `<li><a href="/band/${r.BandId}">${esc(r.Artist)}</a> – ${esc(r.Title)} <span>(${esc([r.ReleaseType, d].filter(Boolean).join(', '))}${chart})</span></li>`;
};
const gigLine = g => {
  const bands = Array.isArray(g.Bands) ? g.Bands.map(b => b.Name).join(', ') : (g.Bands || '');
  return `<li><a href="/gig/${g.GigId}">${esc(bands)} – ${esc(g.Venue || '')}, ${esc(niceDate(g.GigDate))}</a>${g.TourName ? ` <span>(${esc(g.TourName)})</span>` : ''}</li>`;
};
// Structured data in the HTML itself (2 Jan 2027): it used to be added only by the page script after loading,
// which search engines read later and less reliably. Only what the page already shows is used.
const SCHEMA = 'https://schema.org';
const relLd = r => {
  const single = /single/i.test(r.ReleaseType || '');
  const o = { '@type': single ? 'MusicRecording' : 'MusicAlbum', name: r.Title, byArtist: { '@type': 'MusicGroup', name: r.Artist },
    datePublished: r.ReleaseDate ? String(r.ReleaseDate).slice(0, 10) : undefined, image: r.CoverUrl || undefined };
  if (!single) o.albumReleaseType = /\bEP\b/i.test(r.ReleaseType || '') ? `${SCHEMA}/EPRelease` : /compil/i.test(r.ReleaseType || '') ? `${SCHEMA}/CompilationAlbum` : `${SCHEMA}/AlbumRelease`;
  return o;
};
const gigLdObj = g => {
  const bands = Array.isArray(g.Bands) ? g.Bands.map(b => b.Name) : String(g.Bands || '').split(/,\s*/).filter(Boolean);
  return { '@type': 'MusicEvent', name: `${bands.join(', ')}${g.Venue ? ' at ' + g.Venue : ''}`, startDate: String(g.GigDate).slice(0, 10),
    eventStatus: `${SCHEMA}/EventScheduled`, eventAttendanceMode: `${SCHEMA}/OfflineEventAttendanceMode`,
    location: { '@type': 'Place', name: g.Venue || 'Newcastle', address: { '@type': 'PostalAddress', addressLocality: g.City || 'Newcastle upon Tyne', addressCountry: 'GB' } },
    performer: bands.map(n => ({ '@type': 'MusicGroup', name: n })), url: `${BASE}/gig/${g.GigId}`,
    image: (g.Images || []).map(i => (typeof i === 'string' ? i : i.Url)).filter(Boolean).slice(0, 4) };
};
const itemList = (name, items) => ({ '@context': SCHEMA, '@type': 'ItemList', name, numberOfItems: items.length,
  itemListElement: items.slice(0, 60).map((x, i) => ({ '@type': 'ListItem', position: i + 1, item: x })) });
function ldFor(kind, key, c) {
  const d = c.data || {};
  try {
    if (kind === 'day') return itemList(c.title, (d.releases || []).map(relLd));
    if (kind === 'year') return itemList(c.title, (d.releases || []).map(relLd));
    if (kind === 'gig') return { '@context': SCHEMA, ...gigLdObj(d), description: clip(d.WriteUp, 300) || c.description };
    if (kind === 'band' && d.band) return { '@context': SCHEMA, '@type': 'MusicGroup', name: d.band.Name, url: `${BASE}/band/${key}`,
      album: (d.releases || []).filter(r => !/single/i.test(r.ReleaseType || '')).slice(0, 60).map(relLd),
      event: (d.gigs || []).slice(0, 30).map(gigLdObj) };
    if (kind === 'venue' && d.venue) return { '@context': SCHEMA, '@type': 'MusicVenue', name: d.venue, url: `${BASE}/venue/${encodeURIComponent(d.venue)}`,
      address: { '@type': 'PostalAddress', addressLocality: d.city || 'Newcastle upon Tyne', addressCountry: 'GB' },
      event: (d.gigs || []).slice(0, 60).map(g => gigLdObj({ ...g, City: d.city })) };
  } catch { /* no structured data */ }
  return null;
}
const ldTag = ld => ld ? `<script type="application/ld+json" id="ld">${JSON.stringify(ld).replace(/</g, '\\u003c')}</script>` : '';

const ul = (items, max = 400) => items.length ? `<ul>${items.slice(0, max).join('')}</ul>` : '';
function ssrBody(kind, key, c) {
  const d = c.data || {}, out = [];
  if (kind === 'gig') {
    const bands = (d.Bands || []);
    out.push(`<h1>${esc(c.title.replace(/ – Gigs in toon$/, ''))}</h1>`);
    out.push(`<p>${esc(niceDate(d.GigDate))} · ${esc([d.Venue, d.City].filter(Boolean).join(', '))}${d.TourName ? ' · ' + esc(d.TourName) : ''}</p>`);
    if (d.WriteUp) out.push(`<p>${esc(d.WriteUp).replace(/\n+/g, '<br>')}</p>`);
    if (bands.length) out.push('<h2>Line-up</h2>' + ul(bands.map(b => `<li><a href="/band/${b.BandId}">${esc(b.Name)}</a>${b.Billing ? ` <span>(${esc(b.Billing)})</span>` : ''}</li>`)));
    for (const s of (d.Setlist || [])) if ((s.songs || []).length) out.push(`<h2>${esc(s.band)} setlist</h2><ol>${s.songs.map(x => `<li>${esc(x)}</li>`).join('')}</ol>`);
    if (d.PlaylistUrl) out.push(`<p><a href="${esc(d.PlaylistUrl)}">Setlist playlist on Deezer</a></p>`);
    const y = new Date(d.GigDate).getUTCFullYear(); if (y) out.push(`<p><a href="/year/${y}">More from ${y}</a></p>`);
  } else if (kind === 'band') {
    const rel = d.releases || [], gigs = d.gigs || [];
    out.push(`<h1>${esc((d.band || {}).Name)}</h1>`, `<p>${esc(c.description)}</p>`);
    if (rel.length) out.push('<h2>Releases</h2>' + ul(rel.map(relLine)));
    if (gigs.length) out.push('<h2>Gig memories</h2>' + ul(gigs.map(gigLine)));
  } else if (kind === 'day') {
    const rel = d.releases || [], gigs = d.gigs || [];
    const [m, dd] = key.split('-').map(Number);
    out.push(`<h1>On this day: ${esc(c.label)}</h1>`, `<p>${esc(c.description)}</p>`);
    if (rel.length) out.push('<h2>Released on this day</h2>' + ul(rel.map(relLine)));
    if (gigs.length) out.push('<h2>Gig memories</h2>' + ul(gigs.map(gigLine)));
    const dt = new Date(Date.UTC(2024, m - 1, dd)), pad = n => String(n).padStart(2, '0');
    const prev = new Date(dt - 864e5), next = new Date(+dt + 864e5);
    out.push(`<p><a href="/day/${pad(prev.getUTCMonth() + 1)}-${pad(prev.getUTCDate())}">Previous day</a> · <a href="/day/${pad(next.getUTCMonth() + 1)}-${pad(next.getUTCDate())}">Next day</a></p>`);
  } else if (kind === 'year') {
    const rel = d.releases || [], gigs = d.gigs || [];
    out.push(`<h1>Music from ${esc(key)}</h1>`, `<p>${esc(c.description)}</p>`);
    if (rel.length) out.push('<h2>Releases</h2>' + ul(rel.map(relLine)));
    if (gigs.length) out.push('<h2>Gig memories</h2>' + ul(gigs.map(gigLine)));
    out.push(`<p><a href="/year/${+key - 1}">${+key - 1}</a> · <a href="/year/${+key + 1}">${+key + 1}</a></p>`);
  }
  else if (kind === 'venue') {
    const gigs = d.gigs || [];
    out.push(`<h1>Gigs at ${esc(d.venue)}</h1>`, `<p>${esc(c.description)}</p>`);
    if (gigs.length) out.push('<h2>Gig memories</h2>' + ul([...gigs].reverse().map(gigLine)));
    out.push('<p><a href="/?page=venues">All venues</a></p>');
  }
  return out.length ? `<section id="ssr" class="ssr">${out.join('\n')}</section>` : '';
}

// Search engines (21 Dec 2026): Google reported ?band= / ?gig= pages as copies of the home page, because every
// address got the same index.html (title "Gigs in toon – On This Day", no canonical) until the script ran.
// So the short links (/band/1343, /gig/112, /day/12-21) are now the real pages: the full site's index.html with that
// page's own title, description, canonical and preview tags already in it. app-core.js then shows the right page.
// If index.html can't be fetched, the old small redirect page is sent instead.
let indexCache = { at: 0, html: '' };
async function indexHtml() {
  if (indexCache.html && Date.now() - indexCache.at < 300000) return indexCache.html;
  const c = new AbortController(); const t = setTimeout(() => c.abort(), 6000);
  try {
    const r = await fetch(BASE + '/index.html', { signal: c.signal });
    const h = r.ok ? await r.text() : '';
    if (/<head>/i.test(h) && /app-core\.js/.test(h)) indexCache = { at: Date.now(), html: h };
  } catch { /* keep the old copy, if any */ } finally { clearTimeout(t); }
  return indexCache.html;
}
function headTags(c, url, canonical) {
  const title = c.title || 'Gigs in toon – music on the day it happened';
  const desc = c.description || 'A lifetime of music I love – my collection and gig memories, on the day they happened.';
  const image = c.image || DEFAULT_IMG;
  const big = !c.image || c.image === DEFAULT_IMG || c.photo || c.card;   // covers are square: small card; photos and the banner: large
  return `<title>${esc(title)}</title>
<meta name="description" content="${esc(desc)}">
<link rel="canonical" href="${esc(BASE + canonical)}">
<meta property="og:type" content="website"><meta property="og:site_name" content="Gigs in toon">
<meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(desc)}">
<meta property="og:url" content="${esc(url)}"><meta property="og:image" content="${esc(image)}">
<meta property="og:image:alt" content="${esc(c.imageAlt || 'Gigs in toon')}">
${image === DEFAULT_IMG || c.card ? '<meta property="og:image:width" content="1200"><meta property="og:image:height" content="630">' : ''}
<meta name="twitter:card" content="${big ? 'summary_large_image' : 'summary'}"><meta name="twitter:site" content="@gigsintoon">
<meta name="twitter:title" content="${esc(title)}"><meta name="twitter:description" content="${esc(desc)}">
<meta name="twitter:image" content="${esc(image)}">${c.ld ? '\n' + ldTag(c.ld) : ''}`;
}
// The full site page for a short link: index.html with its general title/description/preview tags swapped for this page's
function fullPage(html, c, url, canonical, body = '') {
  const head = html
    .replace(/[ \t]*<title>[\s\S]*?<\/title>\s*\n?/i, '')
    .replace(/[ \t]*<meta\s+(name="description"|property="og:[^"]*"|name="twitter:[^"]*")[^>]*>\s*\n?/gi, '')
    .replace(/[ \t]*<link\s+rel="canonical"[^>]*>\s*\n?/gi, '');
  return head.replace(/(<meta\s+name="viewport"[^>]*>)/i, `$1\n${headTags(c, url, canonical)}`)
    .replace(/(<main\b[^>]*>)/i, m => body ? `${m}\n${body}` : m);
}

function page(c, url) {
  const title = c.title || 'Gigs in toon – music on the day it happened';
  // Old-style targets get &nr=1 so oldlinks.js doesn't send the visitor straight back to the short link (no loop, 24 Dec 2026)
  const to = esc(/^\/\?(gig|band|date|year)=/.test(c.target || '') ? c.target + '&nr=1' : (c.target || '/'));
  return `<!doctype html><html lang="en-GB"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
${headTags(c, url, c.target || '/')}
<meta http-equiv="refresh" content="0;url=${to}">
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<style>body{font:16px system-ui,sans-serif;background:#111;color:#eee;display:grid;place-items:center;min-height:90vh}a{color:#f5b041}</style>
</head><body><p><a href="${to}">${esc(title)}</a></p>
<script src="/go.js?v=20261125" data-to="${to}"></script></body></html>`;
}

// Branded preview pictures for the share links (29 Nov 2026): 1200x630, dark background, the cover or gig photo framed
// in gold, the day / gig / band in big type and "Gigs in toon" at the bottom, in the style of the social post cards.
// GET /api/card/day/11-27.jpg, /api/card/gig/150.jpg, /api/card/band/701.jpg, /api/card/vote/open.jpg, /api/card/vote/result.jpg, /api/card/aoty/open.jpg
const wrap = (t, max, lines) => {
  const out = []; let cur = '';
  for (const w of String(t || '').split(/\s+/).filter(Boolean)) {
    if (!cur) cur = w; else if ((cur + ' ' + w).length <= max) cur += ' ' + w; else { out.push(cur); cur = w; }
  }
  if (cur) out.push(cur);
  if (out.length > lines) { out.length = lines; out[lines - 1] = out[lines - 1].replace(/\s*\S*$/, '') + '…'; }
  return out;
};
const MILESTONE = y => y >= 10 && (y === 15 || y % 5 === 0);
async function cardImage(kind, key) {
  const W = 1200, H = 630, S = 470, X = 60, Y = 80;
  let img = null, pill = '', head = '', sub = '', meta = '', years = 0, quad = null;
  if (kind === 'day' && /^\d{2}-\d{2}$/.test(key)) {
    const [m, d] = key.split('-').map(Number);
    const day = await api(`/api/onthisday?month=${m}&day=${d}`) || {};
    const rel = day.releases || [], gigs = day.gigs || [];
    img = null;   // date card with the record graphic, no cover (spoiler-free, 13 Dec 2026)
    pill = 'ON THIS DAY'; head = `${ord(d)} ${MONTHS[m - 1]}`;
    sub = 'What came out on this day?';
    meta = [rel.length ? `${rel.length} release${rel.length === 1 ? '' : 's'}` : '', gigs.length ? `${gigs.length} gig memor${gigs.length === 1 ? 'y' : 'ies'}` : ''].filter(Boolean).join(' · ');
  } else if (kind === 'gig' && /^\d{1,6}$/.test(key)) {
    const g = (await api(`/api/gigs/${key}`) || {}).gig;
    if (!g) return null;
    const bands = (g.Bands || []).map(b => b.Name);
    img = ((g.Images || [])[0] || {}).Url || null;
    pill = 'GIG MEMORY'; head = bands[0] || 'Gig memory'; sub = g.Venue || '';
    meta = [niceDate(g.GigDate), g.TourName].filter(Boolean).join(' · ');
    years = new Date().getUTCFullYear() - new Date(g.GigDate).getUTCFullYear();
  } else if (kind === 'band' && /^\d{1,6}$/.test(key)) {
    const b = await api(`/api/bands/${key}`);
    if (!b || !b.band) return null;
    const rel = b.releases || [], gigs = b.gigs || [];
    const cover = rel.find(r => r.CoverUrl); img = cover && cover.CoverUrl;
    pill = 'BAND'; head = b.band.Name;
    sub = cover ? cover.Title : '';
    meta = [rel.length ? `${rel.length} release${rel.length === 1 ? '' : 's'}` : '', gigs.length ? `${gigs.length} gig memor${gigs.length === 1 ? 'y' : 'ies'}` : ''].filter(Boolean).join(' · ');
  } else if (kind === 'vote' && /^(open|result)$/.test(key)) {
    // Vote of the week: "open" = the four covers (Monday post), "result" = the winner (Saturday post)
    const v = await api('/api/vote');
    if (!v || !(v.entries || []).length) return null;
    const word = { Album: 'Albums', Single: 'Singles', EP: 'EPs' }[v.type] || 'Releases';
    pill = "THIS WEEK'S VOTE";
    if (key === 'open') {
      head = `${word} from ${v.year}`; sub = 'Which one gets your vote?'; meta = 'Voting closes Saturday at 6pm';
      quad = v.entries.slice(0, 4).map(e => e.CoverUrl).filter(Boolean);
    } else {
      const win = (v.winners || []).map(id => v.entries.find(e => e.ReleaseId === id)).filter(Boolean);
      if (!win.length) return null;
      const res = (v.results || []).find(r => r.id === win[0].ReleaseId) || {};
      img = win[0].CoverUrl;
      head = win.length > 1 ? "It's a tie!" : 'The winner is…';
      sub = win.map(w => `${w.Title} – ${w.Artist}`).join(' / ');
      meta = `${word} from ${v.year}` + (res.pct != null && win.length === 1 ? ` · ${res.pct}% of ${v.total} vote${v.total === 1 ? '' : 's'}` : '');
      if (win.length > 1) return tieCard(win.slice(0, 4), v, word);   // tied winners side by side (Dec 2026)
    }
  } else if (kind === 'guess' && /^\d{4}-\d{2}-\d{2}$/.test(key)) {
    // Guess the Cover answer (Dec 2026): the day's answer cover, title and how many got it – for the 11pm winners post
    const g = await api(`/api/guess?results=${key}`);
    const a = g && g.answer;
    if (!a || !a.title) return null;
    const n = (g.winners || []).length;
    img = a.cover || null;
    pill = 'GUESS THE COVER'; head = "Today's answer";
    sub = `${a.title} – ${a.artist}${a.year ? ` (${a.year})` : ''}`;
    meta = n ? `${n} ${n === 1 ? 'person' : 'people'} got it today` : 'Nobody got it today!';
  } else if (kind === 'aoty' && /^open(-\d{1,2})?$/.test(key)) {
    // Albums of the year nominations (Dec 2026): four of this year's album covers from the site.
    // open-N (Michael, 9 Dec 2026) gives set N of four, mixed up but fixed, so each post shows different covers;
    // plain "open" changes each day.
    const a = await api('/api/aoty');
    if (!a || !a.year) return null;
    const hash = t => { let h = 2166136261; for (const c of String(t)) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return h >>> 0; };
    const covers = (a.albums || []).filter(x => x.cover).sort((x, y) => hash(x.id) - hash(y.id));
    const set = key.includes('-') ? Number(key.split('-')[1]) : Math.floor(Date.now() / 86400000);
    quad = covers.length >= 4 ? [0, 1, 2, 3].map(i => covers[(set * 4 + i) % covers.length].cover) : covers.slice(0, 1).map(x => x.cover);
    if (quad.length === 1) { img = quad[0]; quad = null; }
    pill = `ALBUMS OF ${a.year}`; head = `What were your albums of ${a.year}?`;
    sub = `Nominate up to ${a.max || 5} on the site`; meta = 'Closes 28 Dec · results 31 Dec';
  } else return null;
  const { sharp, fetchImage } = require('../shared-releases');
  const layers = [];
  if (quad && quad.length > 1) {   // 2x2 grid of covers in the picture area
    const h = Math.floor(S / 2) - 3;
    for (const [i, u] of quad.entries()) { try { layers.push({ input: await sharp()(await fetchImage(u)).resize(h, h, { fit: 'cover' }).jpeg().toBuffer(), left: X + (i % 2) * (h + 6), top: Y + Math.floor(i / 2) * (h + 6) }); } catch { /* skip */ } }
    img = 'quad';
  } else if (img) { try { layers.push({ input: await sharp()(await fetchImage(img)).resize(S, S, { fit: 'cover' }).jpeg().toBuffer(), left: X, top: Y }); } catch { img = null; } }
  const F = 'font-family="Arial, Helvetica, sans-serif"';
  const TX = X + S + 60, hl = wrap(head, 17, 2), sl = wrap(sub, 30, kind === 'vote' ? 3 : 2);
  let y = 210;
  const t = (txt, size, fill, weight = 400) => { const s = `<text x="${TX}" y="${y}" ${F} font-size="${size}" font-weight="${weight}" fill="${fill}">${esc(txt)}</text>`; return s; };
  let txt = '';
  for (const l of hl) { txt += t(l, 60, '#ececec', 800); y += 68; }
  y += 6; for (const l of sl) { txt += t(l, 34, '#f2b134', 600); y += 44; }
  if (meta) { y += 10; txt += t(meta.length > 38 ? meta.slice(0, 37) + '…' : meta, 28, '#9aa0a6'); }
  const pw = pill.length * 17 + 44;
  const vinyl = img ? '' : `<circle cx="${X + S / 2}" cy="${Y + S / 2}" r="${S / 2 - 10}" fill="#1b1d21"/>` +
    [200, 180, 160, 140, 120].map(r => `<circle cx="${X + S / 2}" cy="${Y + S / 2}" r="${r}" fill="none" stroke="#24262b" stroke-width="2"/>`).join('') +
    `<circle cx="${X + S / 2}" cy="${Y + S / 2}" r="80" fill="#f2b134"/><circle cx="${X + S / 2}" cy="${Y + S / 2}" r="9" fill="#111214"/>`;
  // Milestone badge (bigger since 30 Nov 2026 so "YEARS / AGO" fits comfortably inside the circle)
  const bx = X + S - 38, by = Y + 38;
  const badge = MILESTONE(years) ? `<circle cx="${bx}" cy="${by}" r="84" fill="#f2b134" stroke="#111214" stroke-width="7"/>
    <text x="${bx}" y="${by + 12}" text-anchor="middle" ${F} font-size="60" font-weight="800" fill="#111214">${years}</text>
    <text x="${bx}" y="${by + 38}" text-anchor="middle" ${F} font-size="19" font-weight="800" letter-spacing="1" fill="#111214">YEARS</text>
    <text x="${bx}" y="${by + 60}" text-anchor="middle" ${F} font-size="19" font-weight="800" letter-spacing="1" fill="#111214">AGO</text>` : '';
  const svg = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">${vinyl}
    <rect x="${X - 2}" y="${Y - 2}" width="${S + 3}" height="${S + 3}" fill="none" stroke="#f2b134" stroke-width="3"/>${badge}
    <text x="${X}" y="52" ${F} font-size="28" font-weight="700" fill="#f2b134">gigsintoon.co.uk</text>
    <rect x="${TX}" y="95" width="${pw}" height="46" rx="23" fill="#f2b134"/>
    <text x="${TX + 22}" y="127" ${F} font-size="26" font-weight="800" fill="#111214">${pill}</text>
    ${txt}
    <text x="${W - 60}" y="${H - 42}" text-anchor="end" ${F} font-size="36" font-weight="800" fill="#ececec">Gigs in <tspan fill="#f2b134">toon</tspan></text>
  </svg>`);
  return sharp()({ create: { width: W, height: H, channels: 3, background: '#111214' } })
    .composite([...layers, { input: svg, left: 0, top: 0 }]).jpeg({ quality: 86 }).toBuffer();
}
// Vote result when it's a tie: the tied covers side by side, each with its title, band and share of the vote
async function tieCard(win, v, word) {
  const { sharp, fetchImage } = require('../shared-releases');
  const W = 1200, H = 630, n = win.length, gap = 40;
  const S = n === 2 ? 320 : n === 3 ? 290 : 230;
  const x0 = Math.round((W - (n * S + (n - 1) * gap)) / 2), top = 150;
  const F = 'font-family="Arial, Helvetica, sans-serif"';
  const layers = []; let txt = '';
  for (const [i, w] of win.entries()) {
    const x = x0 + i * (S + gap), cx = x + S / 2;
    try { layers.push({ input: await sharp()(await fetchImage(w.CoverUrl)).resize(S, S, { fit: 'cover' }).jpeg().toBuffer(), left: x, top }); } catch { /* skip */ }
    txt += `<rect x="${x - 2}" y="${top - 2}" width="${S + 3}" height="${S + 3}" fill="none" stroke="#f2b134" stroke-width="3"/>`;
    const res = (v.results || []).find(r => r.id === w.ReleaseId) || {};
    const lines = wrap(w.Title, n === 2 ? 22 : 16, 2);
    let y = top + S + 40;
    for (const l of lines) { txt += `<text x="${cx}" y="${y}" text-anchor="middle" ${F} font-size="28" font-weight="800" fill="#f2b134">${esc(l)}</text>`; y += 32; }
    txt += `<text x="${cx}" y="${y}" text-anchor="middle" ${F} font-size="24" font-weight="600" fill="#ececec">${esc(w.Artist)}${res.pct != null ? ` · ${res.pct}%` : ''}</text>`;
  }
  const pill = "THIS WEEK'S VOTE", pw = pill.length * 17 + 44;
  const svg = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">
    <rect x="60" y="40" width="${pw}" height="46" rx="23" fill="#f2b134"/>
    <text x="82" y="72" ${F} font-size="26" font-weight="800" fill="#111214">${pill}</text>
    <text x="${60 + pw + 24}" y="78" ${F} font-size="48" font-weight="800" fill="#ececec">It's a tie!</text>
    <text x="${W - 60}" y="58" text-anchor="end" ${F} font-size="30" font-weight="800" fill="#ececec">Gigs in <tspan fill="#f2b134">toon</tspan></text>
    <text x="${W - 60}" y="92" text-anchor="end" ${F} font-size="24" fill="#9aa0a6">${esc(`${word} from ${v.year} · ${v.total} vote${v.total === 1 ? '' : 's'}`)}</text>
    ${txt}
  </svg>`);
  return sharp()({ create: { width: W, height: H, channels: 3, background: '#111214' } })
    .composite([...layers, { input: svg, left: 0, top: 0 }]).jpeg({ quality: 86 }).toBuffer();
}
app.http('shareCard', {
  methods: ['GET', 'HEAD'],
  authLevel: 'anonymous',
  route: 'card/{kind}/{key}',
  handler: async (request, context) => {
    const kind = request.params.kind, key = String(request.params.key || '').replace(/\.jpg$/, '');
    try {
      const body = await cardImage(kind, key);
      if (!body) return { status: 302, headers: { Location: DEFAULT_IMG } };
      return { status: 200, body, headers: { 'Content-Type': 'image/jpeg', 'Cache-Control': 'public, max-age=21600' } };
    } catch (e) { context.warn('share card: ' + e.message); return { status: 302, headers: { Location: DEFAULT_IMG } }; }
  }
});

app.http('share', {
  methods: ['GET', 'HEAD'],
  authLevel: 'anonymous',
  route: 'share',
  handler: async (request) => {
    // The address the visitor (or crawler) asked for, e.g. https://www.gigsintoon.co.uk/gig/150
    let path = '';
    try { path = new URL(request.headers.get('x-ms-original-url') || '', BASE).pathname; } catch { }
    if (!/^\/(gig|day|band|year|venue)\/|^\/(aoty|week|favourites|stats|guess)\/?$/.test(path)) path = '/' + String(request.query.get('p') || '').replace(/^\/+/, '');
    // Albums of the year (Dec 2026): /aoty -> the nominations page, with its own preview card
    if (/^\/aoty\/?$/.test(path)) {
      const a = await api('/api/aoty') || {};
      const y = a.year || 2026;
      const c = a.resultsOut
        ? { target: '/?page=aoty', title: `Albums of ${y} – the results – Gigs in toon`, description: `The followers' top albums of ${y}, alongside my own albums of the year.` }
        : { target: '/?page=aoty', title: `What were your albums of ${y}? – Gigs in toon`, description: `Nominate up to ${a.max || 5} albums of ${y} – pick from my collection or type in your own. Nominations close 28 December; the results are revealed on New Year's Eve.` };
      c.image = `${BASE}/api/card/aoty/open.jpg`; c.card = true; c.imageAlt = `Gigs in toon: What were your albums of ${y}? Nominate up to 5`;
      return { status: 200, body: page(c, BASE + '/aoty'), headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'public, max-age=600' } };
    }
    // Menu pages (31 Dec 2026): Google listed /?page=week, /?page=stats and /?page=guess as copies of the home page
    // ("Duplicate, Google chose different canonical than user"), because the address sent the plain index.html.
    // Their short links are now full pages with their own title, description and canonical, like /band/N.
    const pm = /^\/(week|favourites|stats|guess)\/?$/.exec(path);
    if (pm) {
      const P = {
        week: ['This week in music – Gigs in toon', 'Releases from my collection on each day of the coming week.'],
        favourites: ['Favourites – Gigs in toon', 'My all-time favourite albums and gigs from the collection, plus the followers\' favourites.'],
        stats: ['Collection stats – Gigs in toon', 'Facts and figures from my music collection and gig memories.'],
        guess: ['Guess the Cover – daily album cover quiz – Gigs in toon', 'A daily album cover quiz from my collection – can you name the band and the album?']
      }[pm[1]];
      const short = '/' + pm[1], html = await indexHtml(), c = { title: P[0], description: P[1], target: '/?page=' + pm[1] };
      if (html) return { status: 200, body: request.method === 'HEAD' ? '' : fullPage(html, c, BASE + short, short),
        headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'public, max-age=300' } };
      return { status: 200, body: page(c, BASE + short), headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'public, max-age=600' } };
    }
    // Venue pages (2 Jan 2027): /venue/O2%20Academy -> every gig there, with its own title, canonical and structured data
    const vm = /^\/venue\/([^/]{1,120})\/?$/.exec(path);
    if (vm) {
      let name = ''; try { name = decodeURIComponent(vm[1]).replace(/[-_]+/g, ' ').trim(); } catch { name = ''; }
      const v = name ? await api(`/api/venue?name=${encodeURIComponent(name)}`) : null;
      if (v && (v.gigs || []).length) {
        const n = v.gigs.length, y0 = String(v.gigs[0].GigDate).slice(0, 4), y1 = String(v.gigs[n - 1].GigDate).slice(0, 4);
        const bands = [...new Set(v.gigs.flatMap(g => String(g.Bands || '').split(/,\s*/)).filter(Boolean))];
        const c = { target: `/?venue=${encodeURIComponent(v.venue)}`, data: v, title: `Gigs at ${v.venue} – Gigs in toon`,
          description: clip(`${n} gig memor${n === 1 ? 'y' : 'ies'} at ${v.venue}${v.city ? ', ' + v.city : ''}${y0 === y1 ? ` in ${y0}` : ` from ${y0} to ${y1}`}, with photos and setlists – ${list(bands.slice(0, 6))}${bands.length > 6 ? ' and more' : ''}.`, 240) };
        const img = v.gigs.flatMap(g => g.Images || []).find(u => !/gig(%20| )cards/i.test(u));
        if (img) { c.image = img; c.photo = true; c.imageAlt = `Gig photo from ${v.venue}`; }
        c.ld = ldFor('venue', '', c);
        const short = `/venue/${encodeURIComponent(v.venue)}`, html = await indexHtml();
        if (html) return { status: 200, body: request.method === 'HEAD' ? '' : fullPage(html, c, BASE + short, short, ssrBody('venue', '', c)),
          headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'public, max-age=300' } };
        return { status: 200, body: page(c, BASE + short), headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'public, max-age=600' } };
      }
      return { status: 302, headers: { Location: '/?page=venues' } };
    }
    const m = /^\/(gig|day|band|year)\/([\w-]{1,10})\/?$/.exec(path);
    const c = m ? await cardFor(m[1], m[2]) : { target: '/' };
    if (m && c.title) c.ld = ldFor(m[1], m[2], c);
    if (m && c.title && m[1] !== 'year') { c.image = `${BASE}/api/card/${m[1]}/${m[2]}.jpg`; c.card = true; }   // branded preview picture
    if (m && c.title) {
      const short = `/${m[1]}/${m[2]}`, html = await indexHtml();
      if (html) return { status: 200, body: request.method === 'HEAD' ? '' : fullPage(html, c, BASE + short, short, ssrBody(m[1], m[2], c)),
        headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'public, max-age=300' } };
    }
    return { status: 200, body: page(c, BASE + (m ? `/${m[1]}/${m[2]}` : '/')),
      headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'public, max-age=600' } };
  }
});
