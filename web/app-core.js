// Report faults in the browser (Dec 2026): just the message, file, line and page – shown on the visitors page so problems get fixed.
(function () {
  if (!/(^|\.)gigsintoon\.co\.uk$/.test(location.hostname)) return;
  var sent = 0;
  function report(msg, src, line) {
    if (sent >= 3 || !msg) return; sent++;
    try { fetch('/api/hit', { method: 'POST', headers: { 'Content-Type': 'application/json' }, keepalive: true,
      body: JSON.stringify({ jserr: { msg: String(msg).slice(0, 300), src: String(src || '').slice(0, 200), line: line || 0, page: (location.pathname + location.search).slice(0, 120) } }) }).catch(function () {}); } catch (e) { /* ignore */ }
  }
  // Only the site's own scripts: in-app browsers (Facebook/Instagram iabjs://) and extensions add their own code to the page (21 Dec 2026)
  window.addEventListener('error', function (e) { if (e instanceof ErrorEvent && (!e.filename || /^https?:/.test(e.filename))) report(e.message, e.filename, e.lineno); });
  window.addEventListener('unhandledrejection', function (e) { var r = e.reason; report('Unhandled: ' + (r && r.message ? r.message : String(r)), r && r.stack ? String(r.stack).split('\n')[1] : '', 0); });
})();

// Gigs in toon front end, part 1 of 5: Helpers, release and gig cards, listen links, photo viewer.
// The five app*.js files share one global scope and load in order (index.html): core, pages, games, search, then app.js.
// Gigs in toon – front end
const $ = (id) => document.getElementById(id);
const MONTHS = ['January','February','March','April','May','June','July','August','September','October','November','December'];
const STATUS_LABEL = { NotPosted: 'Not posted', Drafted: 'Drafted', Posted: 'Posted', DoNotPost: 'Do not post' };

let current = ukToday();
let isAdmin = false;                                   // signed in as owner
// The plain page content sent with short links for search engines (share.js ssrBody) – the full page replaces it
try { const ssr = document.getElementById('ssr'); if (ssr) ssr.remove(); } catch { /* ignore */ }
// Short links (/band/1343, /gig/112, /day/12-21, /year/1997 from 22 Dec 2026) are now full pages with their own search-engine tags (21 Dec 2026).
// Switch the address to the usual form so the rest of the site works as before, and note the short link for the visit counter.
(() => {
  const pm = /^\/(week|favourites|stats|guess)\/?$/.exec(location.pathname);   // menu short links (31 Dec 2026)
  if (pm) { history.replaceState(history.state, '', `/?page=${pm[1]}${location.search ? '&' + location.search.slice(1) : ''}${location.hash}`); return; }
  const vm = /^\/venue\/([^/]{1,120})\/?$/.exec(location.pathname);   // venue short links (2 Jan 2027)
  if (vm) { let n = ''; try { n = decodeURIComponent(vm[1]); } catch { /* ignore */ } history.replaceState(history.state, '', `/?venue=${encodeURIComponent(n)}${location.hash}`); return; }
  const m = /^\/(band|gig|day|year)\/([\w-]{1,10})\/?$/.exec(location.pathname);
  if (!m) return;
  try { sessionStorage.setItem('landing', JSON.stringify({ p: `/${m[1]}/${m[2]}`, r: document.referrer, t: Date.now() })); } catch { /* ignore */ }
  const extra = location.search ? '&' + location.search.slice(1) : '';
  history.replaceState(history.state, '', `/?${m[1] === 'day' ? 'date' : m[1]}=${encodeURIComponent(m[2])}${extra}${location.hash}`);
})();
// Visitors who typed gigsintoon.com or gigsintoon.net arrive via 123-reg's forwarding as /?via=com or /?via=net.
// Note which domain it was for the visit counter, then tidy the address so the page looks (and is indexed) as normal.
const viaDomain = (() => {
  const v = new URLSearchParams(location.search).get('via');
  if (!v) return '';
  try { const u = new URL(location.href); u.searchParams.delete('via'); history.replaceState(history.state, '', u.pathname + u.search + u.hash); } catch { /* ignore */ }
  return /^(com|net)$/.test(v) ? 'gigsintoon.' + v : '';
})();
const params = new URLSearchParams(location.search);
let asVisitor = sessionStorageGet('asVisitor') === '1'; // owner previewing the public view

function sessionStorageGet(k) { try { return sessionStorage.getItem(k); } catch { return null; } }
function sessionStorageSet(k, v) { try { sessionStorage.setItem(k, v); } catch { /* ignore */ } }

function ukToday() {
  const parts = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', year: 'numeric', month: 'numeric', day: 'numeric' })
    .formatToParts(new Date()).reduce((o, p) => (o[p.type] = p.value, o), {});
  return new Date(Date.UTC(+parts.year, +parts.month - 1, +parts.day));
}
function ordinal(n) { const s = ['th','st','nd','rd'], v = n % 100; return n + (s[(v - 20) % 10] || s[v] || s[0]); }
// Small copies of covers and photos (Dec 2026): pages load a 320px or 640px copy from storage instead of the
// full-size original. If a copy hasn't been made yet, the site makes it on the spot (/api/thumbnail), and if even
// that fails the original is shown – so a picture never goes missing.
const MEDIA_BASE = 'https://gigsintoonmedia.blob.core.windows.net/media/';
function thumb(u, w = 320) {
  u = String(u || '');
  if (!u.startsWith(MEDIA_BASE)) return u;
  const rest = u.slice(MEDIA_BASE.length);
  if (/^(thumbs|social)\//i.test(rest) || !/\.(jpe?g|png|webp)(\?.*)?$/i.test(rest)) return u;
  return MEDIA_BASE + 'thumbs/' + w + '/' + rest.split('?')[0];
}
addEventListener('error', e => {
  const img = e.target;
  if (!img || img.tagName !== 'IMG') return;
  const src = img.currentSrc || img.src || '';
  img.removeAttribute('srcset');
  let m = src.startsWith(MEDIA_BASE + 'thumbs/') && src.slice(MEDIA_BASE.length + 7).match(/^(\d+)\/(.+)$/);
  if (m) { img.src = `/api/thumbnail?w=${m[1]}&p=${encodeURIComponent(decodeURIComponent(m[2]))}`; return; }
  // new URL needs a base for relative addresses (Chrome error on Favourites, 14 Dec 2026)
  try { m = src.includes('/api/thumbnail?') && new URL(src, location.href).searchParams.get('p'); } catch { m = null; }
  if (m) img.src = MEDIA_BASE + m.split('/').map(encodeURIComponent).join('/');
}, true);
// Banners above On this day (Albums of the year, This week's vote) arrive a moment after the page. If the last
// visit had one, keep a banner-sized space ready so the releases don't jump down when it appears (Dec 2026).
const BANNER_KEY = 'gitBanner';
try { if (localStorage.getItem(BANNER_KEY) !== '0') document.getElementById('banners')?.classList.add('reserve'); } catch { /* ignore */ }
let bannersPending = 2;
function bannerShown() {
  try { localStorage.setItem(BANNER_KEY, '1'); } catch { /* ignore */ }
  document.getElementById('banners')?.classList.remove('reserve');
}
function bannerDone() {
  if (--bannersPending > 0) return;
  const box = document.getElementById('banners'); if (!box) return;
  box.classList.remove('reserve');
  if (!box.querySelector('.votebanner:not([hidden])')) { try { localStorage.setItem(BANNER_KEY, '0'); } catch { /* ignore */ } }
}
function esc(s) { return String(s ?? '').replace(/[&<>"']/g, c => ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[c])); }

// Show "@badreligion" / "#SilverSun" as the band name, linked to the band page.
// Tags that aren't a band (labels, venues, people) become plain words: "#o2AcademyNewcastle" -> "o2 Academy Newcastle".
let handles = {};
function words(tag) { return tag.replace(/_/g, ' ').replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2'); }
// The write-ups were written as "on this day" posts. On the site the card already shows the date, so lead with the year:
// "On this day in 2021 @band released…" -> "In 2021, @band released…". Display only – the text itself isn't changed.
function yearLed(text) {
  let t = String(text || '');
  t = t.replace(/^\s*(?:also,?\s+)?on\s+t?h?is\s+day,?\s+(?:in|on)?\s*(?:the\s+year\s+)?(\d{4}),?\s*/i, 'In $1, ');
  t = t.replace(/^\s*(?:also\s+)?released\s+on\s+this\s+day\s+in\s+(?:the\s+year\s+)?(\d{4})/i, 'Released in $1');
  t = t.replace(/^\s*Happy\s+Birthday\s+to\s+/i, '');
  t = t.replace(/,?\s*(?:was\s+)?released\s+on\s+this\s+day\s+in\s+(?:the\s+year\s+)?(\d{4})/i, ', released in $1');
  t = t.replace(/\bon\s+this\s+day\s+in\s+(?:the\s+year\s+)?(\d{4})/i, 'in $1');
  return t;
}
function renderWriteUp(text) {
  text = yearLed(text);
  // Bluesky-style handles (@band.bsky.social): drop them when they follow the band's X handle
  // ("@Lightning_Seeds @lightningseeds.bsky.social"), otherwise keep just the name part
  text = text.replace(/([@#][A-Za-z0-9_.]*[A-Za-z0-9_])\s+@[A-Za-z0-9_\-]+(?:\.[A-Za-z0-9\-]+)+/g, '$1')
             .replace(/@([A-Za-z0-9_]+)[A-Za-z0-9_\-]*(?:\.[A-Za-z0-9\-]+)+/g, '@$1');
  // find the tags in the raw text first, then escape the pieces (escaping first turns ' into &#39; and the # gets eaten)
  const re = /([@#])([A-Za-z0-9_.]*[A-Za-z0-9_])/g;
  let out = '', last = 0, m;
  const seen = new Set();
  while ((m = re.exec(text))) {
    out += esc(text.slice(last, m.index));
    const b = handles[m[2].toLowerCase()];
    if (b && b.label) out += esc(b.label);
    else if (b) {
      // "@kingblues @kingbluesband" -> show the band once
      const prevSame = seen.has(b.id) && /^\s*$/.test(text.slice(last, m.index)) && last > 0;
      if (!prevSame) out += `<a class="bandlink" href="/band/${b.id}" data-band="${b.id}">${esc(b.name)}</a>`;
      seen.add(b.id);
    } else out += esc(words(m[2]));
    last = m.index + m[0].length;
  }
  return out + esc(text.slice(last));
}

async function api(path, attempt = 1) {
  const sep = path.includes('?') ? '&' : '?';
  let res, body;
  try {
    res = await fetch('/api/' + path + (isAdmin && asVisitor ? sep + 'view=public' : ''), { headers: { Accept: 'application/json' } });
    body = await res.json().catch(() => ({}));
  } catch (e) { res = { ok: false, status: 0 }; body = {}; }
  // The database can take a few seconds to wake after a quiet spell: wait and try again rather than show an error
  if ((!res.ok && (res.status === 0 || res.status >= 500)) && attempt < 3) {
    showWaking(true);
    await new Promise(r => setTimeout(r, 2500 * attempt));
    try { return await api(path, attempt + 1); } finally { if (attempt === 1) showWaking(false); }
  }
  if (!res.ok) throw new Error(body.error || ('Request failed (' + res.status + ')'));
  return body;
}
function showWaking(on) {
  let el = document.getElementById('wakingNote');
  if (on && !el) {
    el = document.createElement('div'); el.id = 'wakingNote'; el.setAttribute('role', 'status');
    el.textContent = '⏳ Just a moment – waking things up…';
    el.style.cssText = 'position:fixed;left:50%;bottom:18px;transform:translateX(-50%);background:#222;color:#fff;padding:8px 14px;border-radius:20px;font-size:14px;z-index:999;box-shadow:0 2px 10px rgba(0,0,0,.4)';
    document.body.appendChild(el);
  } else if (!on && el) el.remove();
}

// Cover, with CD1 / CD2 / CD3 buttons when a single came out on more than one CD
// (or named buttons, e.g. Cover / Contents, when the pictures are labelled with what they show)
const KIND_LABEL = { Cover: 'Cover', Back: 'Back', Other: 'Contents' };
const imageLabel = (r, i) => (r.ImageKinds && (KIND_LABEL[r.ImageKinds[i]] || r.ImageKinds[i])) || `CD${i + 1}`;
function coverHtml(r) {
  const imgs = (r.Images && r.Images.length ? r.Images : (r.CoverUrl ? [r.CoverUrl] : []));
  if (!imgs.length) return '<div class="cover">No cover yet</div>';
  const tabs = imgs.length > 1
    ? `<div class="cdtabs">${imgs.map((u, i) => `<button type="button" class="cdtab${i ? '' : ' on'}" data-src="${esc(thumb(u, 640))}">${esc(imageLabel(r, i))}</button>`).join('')}</div>`
    : '';
  return `<div class="cover"><img src="${esc(thumb(imgs[0], 320))}" srcset="${esc(thumb(imgs[0], 320))} 320w, ${esc(thumb(imgs[0], 640))} 640w" sizes="(max-width:640px) 40vw, 280px" alt="Cover of ${esc(r.Title)}" loading="lazy" decoding="async" width="640" height="640">${tabs}</div>`;
}

const relById = {};   // releases on screen, for the owner's Edit form
function releaseCard(r, { showDate = false, viewYear = null, isToday = false } = {}) {
  relById[r.ReleaseId] = r;
  const chartName = /album|compilation|live/i.test(r.ReleaseType || '') ? 'UK Albums Chart' : 'UK Singles Chart';
  const chart = r.ChartPosition ? `${chartName} No. ${r.ChartPosition}` : '';
  const note = isAdmin && !asVisitor ? r.ChartNote : null;   // chart notes are Michael's own jottings
  const when = showDate ? `${ordinal(r.ReleaseDay)} ${MONTHS[r.ReleaseMonth - 1]} ${r.ReleaseYear}` : r.ReleaseYear;
  const isNew = viewYear && r.ReleaseYear === viewYear;
  const flag = isNew ? `<span class="newflag">${isToday ? 'NEW · Out today' : 'NEW'}</span>` : '';
  const status = isAdmin && !asVisitor && r.Status
    ? `<span class="badge s-${esc(r.Status)}">${esc(STATUS_LABEL[r.Status] || r.Status)}</span>` : '';
  return `<article class="card${isNew ? ' isnew' : ''}" data-rid="${r.ReleaseId}">
    ${coverHtml(r)}
    <div class="body">
      <div class="year">${esc(when)} ${flag}</div>
      <button class="artist" data-band="${r.BandId}">${esc(r.Artist)}</button>
      <div class="title">${esc(r.Title)}</div>
      <div class="meta">${esc([isMoment(r) ? 'Moment in time' : r.ReleaseType, r.ReleaseRegion ? `${r.ReleaseRegion} release` : null, chart, note, r.Label].filter(Boolean).join(' · '))}</div>
      ${r.WriteUp ? `<div class="writeup" tabindex="0" aria-expanded="false" aria-label="Write-up – press Enter to show it all">${renderWriteUp(r.WriteUp)}</div>` : ''}
      ${listenLinks(r)}
      ${heartHtml(r)}
      ${spotHtml('rel', r)}
      ${status ? `<div class="badges">${status}</div>` : ''}
      ${isAdmin && !asVisitor ? `<p class="redit"><button class="btn ghost" data-redit="${r.ReleaseId}">✏️ Edit</button></p>` : ''}
    </div>
  </article>`;
}

// Listen links search each service for "band title" (no accounts or keys needed)
// "Other" rows that are moments rather than records (a first gig, the day a band formed) get no listen links
const isMoment = r => r.ReleaseType === 'Other' && /\b(gig|got together|formed|first show|birthday|anniversary)\b/i.test(r.Title || '');
function listenLinks(r) {
  if (isMoment(r)) return '';
  // Filled in by fillListenLinks() with direct Apple Music / Deezer pages; hidden if we don't have a confirmed link
  return `<div class="listen" data-rid="${r.ReleaseId}" hidden></div>`;
}

// Direct "Listen" links: fetched in batches for whatever release cards are on screen
const linkCache = {};
let linkTimer = null;
async function fillListenLinks() {
  const els = [...document.querySelectorAll('.listen[data-rid]:not([data-done])')];
  if (!els.length) return;
  els.forEach(e => e.dataset.done = '1');
  const need = [...new Set(els.map(e => e.dataset.rid).filter(id => !(id in linkCache)))];
  for (let i = 0; i < need.length; i += 200) {
    try {
      const { links } = await api('links?ids=' + need.slice(i, i + 200).join(','));
      need.slice(i, i + 200).forEach(id => { linkCache[id] = links[id] || null; });
    } catch { need.slice(i, i + 200).forEach(id => { linkCache[id] = null; }); }
  }
  for (const e of els) {
    const l = linkCache[e.dataset.rid];
    const a = l && [l.apple && `<a href="${esc(l.apple)}" target="_blank" rel="noopener">Apple Music</a>`,
      l.deezer && `<a href="${esc(l.deezer)}" target="_blank" rel="noopener">Deezer</a>`].filter(Boolean);
    if (a && a.length) { e.innerHTML = `<span>Listen:</span> ${a.join(' ')}`; e.hidden = false; }
  }
}
new MutationObserver(() => { clearTimeout(linkTimer); linkTimer = setTimeout(fillListenLinks, 60); })
  .observe(document.body, { childList: true, subtree: true });

// ❤️ on releases and "I was there" on gig memories (Dec 2026). No sign-in: this browser gets a random token,
// remembers what it has tapped, and the site counts one tap per browser.
const HEART_SVG = '<svg class="ri" width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20.5s-7.5-4.6-9.5-9.3C1.1 7.9 3.3 4.5 6.7 4.5c2.1 0 3.6 1.1 4.3 2.6h2c.7-1.5 2.2-2.6 4.3-2.6 3.4 0 5.6 3.4 4.2 6.7-2 4.7-9.5 9.3-9.5 9.3z"/></svg>';
const TICKET_SVG = '<svg class="ri" width="20" height="20" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 8a2 2 0 0 0 2-2h14a2 2 0 0 0 2 2v2a2 2 0 0 0 0 4v2a2 2 0 0 0-2 2H5a2 2 0 0 0-2-2v-2a2 2 0 0 0 0-4z"/><path d="M14 6v12" stroke-dasharray="2 2"/></svg>';
const REACT_KEY = 'gitReacts', TOKEN_KEY = 'gitToken';
function reactToken() {
  try {
    let t = localStorage.getItem(TOKEN_KEY);
    if (!t) { const a = new Uint8Array(18); crypto.getRandomValues(a); t = [...a].map(x => x.toString(16).padStart(2, '0')).join(''); localStorage.setItem(TOKEN_KEY, t); }
    return t;
  } catch { return null; }
}
function myReacts() { try { return JSON.parse(localStorage.getItem(REACT_KEY)) || { rel: [], gig: [] }; } catch { return { rel: [], gig: [] }; } }
function setMine(kind, id, on) {
  const m = myReacts(); m[kind] = (m[kind] || []).filter(x => x !== id); if (on) m[kind].push(id);
  if (m[kind].length > 3000) m[kind] = m[kind].slice(-3000);
  try { localStorage.setItem(REACT_KEY, JSON.stringify(m)); } catch { /* ignore */ }
}
const isMine = (kind, id) => (myReacts()[kind] || []).includes(id);
function heartHtml(r) {
  if (!r.ReleaseDate || String(r.ReleaseDate).slice(0, 10) > new Date().toISOString().slice(0, 10)) return '';   // not out yet
  const md = String(r.ReleaseDate).slice(5, 10);
  return `<div class="reactrow"><button type="button" class="react heart" data-react="rel" data-id="${r.ReleaseId}" data-share="/day/${md}" data-what="${esc(r.Title)} by ${esc(r.Artist)}" aria-pressed="false" aria-label="Love ${esc(r.Title)}">${HEART_SVG}<span class="rn"></span></button><span class="rh">Tap if you love it</span><button type="button" class="ghost rshare" data-rshare="${md}" data-y="${r.ReleaseYear}" data-a="${esc(r.Artist)}" data-t="${esc(r.Title)}" data-k="${esc(r.ReleaseType || '')}" aria-label="Share ${esc(r.Title)}">📤 Share</button></div>`;
}
function wentHtml(id) {
  return `<div class="wentrow"><div class="rq">Were you there?</div><div class="wentline"><button type="button" class="react went" data-react="gig" data-id="${id}" data-share="/gig/${id}" aria-pressed="false">${TICKET_SVG}<span class="rl">I was there</span></button><span class="rc"></span></div></div>`;
}
const reactCounts = { rel: {}, gig: {} };
function drawReact(btn) {
  const kind = btn.dataset.react, id = +btn.dataset.id, on = isMine(kind, id), n = reactCounts[kind][id] || 0;
  btn.classList.toggle('on', on); btn.setAttribute('aria-pressed', on ? 'true' : 'false');
  if (kind === 'rel') {
    btn.querySelector('.rn').textContent = n ? String(n) : '';
    const h = btn.parentElement.querySelector('.rh'); if (h) h.textContent = on ? 'You love this' : (n ? '' : 'Tap if you love it');
  } else {
    btn.querySelector('.rl').textContent = on ? 'I was there ✓' : 'I was there';
    const row = btn.closest('.wentrow'); row.querySelector('.rq').textContent = on ? 'You were there' : 'Were you there?';
    row.querySelector('.rc').innerHTML = n ? `<b>${n}</b> ${n === 1 ? 'person was' : 'people were'} there` : 'Be the first to say you were there';
  }
}
let reactTimer = null;
async function fillReacts() {
  const btns = [...document.querySelectorAll('.react:not([data-filled])')];
  if (!btns.length) return;
  btns.forEach(b => { b.dataset.filled = '1'; drawReact(b); });
  const want = { rel: new Set(), gig: new Set() };
  btns.forEach(b => want[b.dataset.react].add(b.dataset.id));
  try {
    const d = await api(`reacts?rel=${[...want.rel].join(',')}&gig=${[...want.gig].join(',')}`);
    for (const k of ['rel', 'gig']) for (const id of want[k]) reactCounts[k][id] = (d[k] || {})[id] || 0;
    btns.forEach(drawReact);
  } catch { /* counts just stay hidden */ }
}
new MutationObserver(() => { clearTimeout(reactTimer); reactTimer = setTimeout(fillReacts, 80); })
  .observe(document.body, { childList: true, subtree: true });
document.addEventListener('click', async e => {
  const btn = e.target.closest('.react'); if (!btn) return;
  e.stopPropagation(); e.preventDefault();          // don't open the gig page behind the button
  if (btn.dataset.busy) return;
  const kind = btn.dataset.react, id = +btn.dataset.id, on = !isMine(kind, id), t = reactToken();
  if (!t) return;
  const before = reactCounts[kind][id] || 0;
  setMine(kind, id, on); reactCounts[kind][id] = Math.max(0, before + (on ? 1 : -1)); drawReact(btn);
  btn.dataset.busy = '1';
  try {
    const r = await fetch('/api/reacts', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ kind, id, on, t }) }).then(x => x.json());
    if (!r.ok) throw new Error(r.error || 'Could not save');
    reactCounts[kind][id] = r.n;
    if (on) reactThanks(btn);
  } catch (err) {
    setMine(kind, id, !on); reactCounts[kind][id] = before; btn.title = err.message;
  } finally {
    delete btn.dataset.busy;
    document.querySelectorAll(`.react[data-react="${kind}"][data-id="${id}"]`).forEach(drawReact);
  }
}, true);

// After a ❤️ or "I was there": a short thank-you with share buttons (Dec 2026), like the one after voting
function reactThanks(btn) {
  const path = btn.dataset.share; if (!path) return;
  const url = 'https://www.gigsintoon.co.uk' + path, gig = btn.dataset.react === 'gig';
  const text = gig ? `I was there! 🎟️ Were you? 👉 ${url}` : `I ❤️ ${btn.dataset.what || 'this one'} – what else came out that day? 👉 ${url}`;
  let box = document.getElementById('reactToast');
  if (!box) { box = document.createElement('div'); box.id = 'reactToast'; box.className = 'reacttoast'; box.setAttribute('role', 'status'); document.body.appendChild(box); }
  box.innerHTML = `<div class="t">${gig ? 'Thanks – you were there!' : 'Thanks for the ❤️'}</div><div class="row">
    <a href="https://x.com/intent/post?text=${encodeURIComponent(text)}" target="_blank" rel="noopener">Share on X</a>
    <a href="https://bsky.app/intent/compose?text=${encodeURIComponent(text)}" target="_blank" rel="noopener">Bluesky</a>
    <button type="button" data-rt="copy">Copy link</button><button type="button" class="x" data-rt="close" aria-label="Close">×</button></div>`;
  box.hidden = false;
  box.querySelector('[data-rt="copy"]').onclick = async e => { try { await navigator.clipboard.writeText(url); e.target.textContent = 'Copied ✓'; } catch { e.target.textContent = url; } };
  box.querySelector('[data-rt="close"]').onclick = () => { box.hidden = true; };
  clearTimeout(box._t); box._t = setTimeout(() => { box.hidden = true; }, 12000);
}

function gigWhen(g) { const d = new Date(g.GigDate); return `${ordinal(d.getUTCDate())} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`; }
function gigCardDated(g) { return gigCard({ ...g, WriteUp: null }).replace(/Gig memory · \d{4}/, `Gig memory · ${gigWhen(g)}`); }

function rememberCard(x) {
  const yrs = x.year ? new Date().getUTCFullYear() - x.year : null;
  const links = (x.bands || []).map(b => `<a class="bandlink" href="/band/${b.id}" data-band="${b.id}">${esc(b.name)}</a>`);
  return `<article class="remember${x.image ? ' withpic' : ''}">
    ${x.image ? `<img src="${esc(thumb(x.image, 320))}" alt="${esc(x.imageAlt || x.name)}" loading="lazy">` : ''}<div>
    <div class="rk">🕯️ Remembering</div>
    <h2>${esc(x.name)}</h2>
    <p>Died on this day in ${x.year}${x.age ? `, aged ${x.age}` : ''}${yrs ? ` – ${yrs} year${yrs === 1 ? '' : 's'} ago` : ''}.</p>
    ${x.note ? `<p>${esc(x.note)}</p>` : ''}
    ${links.length ? `<p class="muted">From my collection: ${links.join(' · ')}</p>` : ''}
  </div></article>`;
}

// Day page shows the start of a gig write-up; the full story is on the gig's own page
const SHORT = 200;
function shortText(t) {
  t = String(t);
  if (t.length <= SHORT) return t;
  const cut = t.slice(0, SHORT).replace(/\s+\S*$/, '');
  return cut.replace(/[\s,.;:!-]+$/, '') + '…';
}
// Card photos: one picture, or a strip visitors can swipe / step through when there are several
function gigPics(g) {
  const alt = `From the night: ${g.Bands || 'gig'}${g.Venue ? ' at ' + g.Venue : ''}, ${g.GigYear}`;
  const list = (g.Images && g.Images.length) ? g.Images : (g.ImageUrl ? [g.ImageUrl] : []);
  if (!list.length) return '';
  if (list.length === 1) return `<img src="${esc(thumb(list[0], 640))}" alt="${esc(alt)}" loading="lazy">`;
  return `<div class="gslide"><div class="gtrack">${list.map((u, n) => `<img src="${esc(thumb(u, 640))}" alt="${esc(alt + ` (photo ${n + 1} of ${list.length})`)}" loading="lazy">`).join('')}</div>
    <button class="gnav prev" data-gstep="-1" aria-label="Previous photo">‹</button><button class="gnav next" data-gstep="1" aria-label="Next photo">›</button>
    <span class="gcount">1 / ${list.length}</span></div>`;
}
document.addEventListener('click', e => {
  const b = e.target.closest('[data-gstep]'); if (!b) return;
  e.stopPropagation(); e.preventDefault();
  const t = b.parentElement.querySelector('.gtrack'), n = t.children.length;
  const at = (Math.round(t.scrollLeft / t.clientWidth) + +b.dataset.gstep + n) % n;   // wraps round at either end
  t.scrollTo({ left: at * t.clientWidth, behavior: 'smooth' });
  const c = b.parentElement.querySelector('.gcount'); if (c) c.textContent = `${at + 1} / ${n}`;
}, true);
document.addEventListener('scroll', e => {
  const t = e.target; if (!t.classList || !t.classList.contains('gtrack')) return;
  const n = Math.round(t.scrollLeft / t.clientWidth) + 1;
  const c = t.parentElement.querySelector('.gcount'); if (c) c.textContent = `${n} / ${t.children.length}`;
}, true);
function gigCard(g) {
  return `<div class="gig" data-gig="${g.GigId}" role="link" tabindex="0">
    ${gigPics(g)}
    <div><div class="year">Gig memory · ${esc(g.GigYear)}${g.ImageCount > 1 ? ` · 📷 ${g.ImageCount} photos` : ''}</div>
      <strong>${esc(g.Bands || '')}</strong>${g.Venue ? ` at <button class="bandlink" data-venue="${esc(g.Venue)}">${esc(g.Venue)}</button>` : ''}
      ${g.TourName ? `<div class="meta">${esc(g.TourName)}</div>` : ''}
      ${g.WriteUp ? `<div class="writeup">${renderWriteUp(shortText(g.WriteUp))}${g.WriteUp.length > SHORT ? ' <span class="more">Read more ›</span>' : ''}</div>` : ''}
      ${g.PlaylistUrl ? `<p class="gplay"><a href="${esc(g.PlaylistUrl)}" target="_blank" rel="noopener">🎧 Listen to the setlist on Deezer</a></p>` : ''}
      ${wentHtml(g.GigId)}</div>
  </div>`;
}

// A release that's still to come this year: a clue and a blurred cover, for visitors to guess
const TYPE_WORD = { Album: 'an album', Single: 'a single', EP: 'an EP', Live: 'a live album', Compilation: 'a compilation' };
function teaserCard(t) {
  const what = TYPE_WORD[t.ReleaseType] || 'a release';
  return `<div class="card teaser">
    <div class="cover">${t.HasCover ? `<img src="/api/teaser/${t.Id}?b=12" alt="Blurred cover – can you guess it?" loading="lazy">` : '<span>?</span>'}</div>
    <div class="body"><div class="year">${esc(t.ReleaseYear)}</div>
      <div>Coming up: ${what} from ${esc(t.ReleaseYear)} by a band beginning with <strong>${esc(t.Letter)}</strong>.</div>
      <div class="meta">Can you guess it? Check back on the day.</div></div>
  </div>`;
}

// Shrink a photo in the browser before upload (max 2000px, JPEG)
function shrink(file, max = 2000) {
  return new Promise((res, rej) => {
    const img = new Image();
    img.onload = () => {
      const k = Math.min(1, max / Math.max(img.width, img.height));
      const c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      c.toBlob(b => b ? res(b) : rej(new Error('Could not read that image')), 'image/jpeg', 0.86);
      URL.revokeObjectURL(img.src);
    };
    img.onerror = () => rej(new Error('Could not read that image'));
    img.src = URL.createObjectURL(file);
  });
}
async function addGigPhotos(g, files) {
  const d = g.GigDate.slice(0, 10), head = (g.Bands[0] && g.Bands[0].Name || 'Gig').replace(/[\\/:*?"<>|]/g, '');
  let n = g.Images.length;
  for (const [i, f] of files.entries()) {
    $('picMsg').textContent = `Uploading ${i + 1} of ${files.length}…`;
    try {
      const blob = await shrink(f);
      const path = `gig photos/${d} ${head} ${++n}-${Date.now().toString(36)}.jpg`;
      const up = await (await fetch('/api/manage/upload?path=' + encodeURIComponent(path), { method: 'POST', body: blob })).json();
      if (!up.ok) throw new Error(up.error || 'Upload failed');
      const r = await (await fetch('/api/manage/gig-image', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ gigId: g.GigId, path, kind: 'Photo' }) })).json();
      if (!r.ok) throw new Error(r.error || 'Could not attach photo');
    } catch (e) { $('picMsg').textContent = `${f.name}: ${e.message}`; return; }
  }
  showGig(g.GigId);
}
// Tap a gig photo to see it full size
function openPic(n) {
  const list = window.__gigPics || []; if (!list.length) return;
  let i = n;
  const opener = document.activeElement; const box = document.createElement('div'); box.className = 'lightbox'; box.tabIndex = -1;
  box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true'); box.setAttribute('aria-label', 'Photo viewer – press Escape to close');
  const draw = () => { box.innerHTML = `<img src="${esc(list[i])}" alt="Photo ${i + 1} of ${list.length}">${list.length > 1 ? `<button class="lbp" aria-label="Previous">‹</button><button class="lbn2" aria-label="Next">›</button><span class="lbc">${i + 1} / ${list.length}</span>` : ''}<button class="lbclose" aria-label="Close">✕</button>`; };
  draw(); document.body.append(box); box.focus();
  const close = () => { box.remove(); document.removeEventListener('keydown', key); try { opener && opener.focus(); } catch { /* ignore */ } };
  const move = s => { i = (i + s + list.length) % list.length; draw(); };
  const key = e => { if (e.key === 'Escape') close(); if (e.key === 'ArrowRight') move(1); if (e.key === 'ArrowLeft') move(-1); };
  document.addEventListener('keydown', key);
  box.addEventListener('click', e => { if (e.target.closest('.lbp')) move(-1); else if (e.target.closest('.lbn2')) move(1); else close(); });
}
document.addEventListener('click', async e => {
  const p = e.target.closest('[data-pic]'); if (p) { openPic(+p.dataset.pic); return; }
  const x = e.target.closest('[data-picx]'); if (!x) return;
  if (x.dataset.armed !== '1') { x.dataset.armed = '1'; x.textContent = 'Remove?'; return; }
  await fetch('/api/manage/gig-image', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ gigId: +new URLSearchParams(location.search).get('gig'), url: x.dataset.picx, remove: true }) });
  showGig(+new URLSearchParams(location.search).get('gig'));
});

// ---------- Owner: edit a release in place (Dec 2026) ----------
// Saved straight away; the change is also listed for the 10pm task, which updates the laptop .txt file,
// the spreadsheet and any posts still scheduled in Buffer.
const REL_TYPES = ['Album', 'Single', 'EP', 'Compilation', 'Live', 'Reissue', 'Other'];
document.addEventListener('click', e => {
  const b = e.target.closest('[data-redit]'); if (!b) return;
  e.stopPropagation(); e.preventDefault();
  const r = relById[b.dataset.redit]; if (!r) return;
  // Opens as a large panel over the page (the card itself is too narrow to edit in)
  document.querySelector('.reledit')?.remove();
  const ov = document.createElement('div'); ov.className = 'reledit'; ov.setAttribute('role', 'dialog'); ov.setAttribute('aria-modal', 'true');
  const box = document.createElement('div'); box.className = 'releditbox'; ov.append(box); document.body.append(ov);
  document.body.classList.add('noscroll');
  const shut = () => { ov.remove(); document.body.classList.remove('noscroll'); document.removeEventListener('keydown', esck); };
  const esck = ev => { if (ev.key === 'Escape') shut(); };
  document.addEventListener('keydown', esck);
  ov.addEventListener('click', ev => { if (ev.target === ov) shut(); });
  const d = String(r.ReleaseDate || '').slice(0, 10) || `${r.ReleaseYear}-${String(r.ReleaseMonth).padStart(2, '0')}-${String(r.ReleaseDay).padStart(2, '0')}`;
  box.innerHTML = `<form class="form relform">
    <h3>Edit release <span class="muted">– ${esc(r.Artist)}</span></h3>
    <label>Title <input name="title" value="${esc(r.Title)}" required></label>
    <label>Release date <input name="date" type="date" value="${esc(d)}" required></label>
    <label>Type <select name="type">${REL_TYPES.map(t => `<option${t === r.ReleaseType ? ' selected' : ''}>${t}</option>`).join('')}</select></label>
    <label>UK chart position <input name="chart" type="number" min="1" max="200" value="${esc(r.ChartPosition || '')}" placeholder="blank = didn't chart"></label>
    <label>Label <input name="label" value="${esc(r.Label || '')}"></label>
    <label>Write-up <textarea name="writeUp" rows="12">${esc(r.WriteUp || '')}</textarea></label>
    <label>New cover (optional) <input name="cover" type="file" accept="image/*"></label>
    <p><button class="btn" type="submit">Save</button> <button class="btn ghost" type="button" data-rcancel>Cancel</button> <span class="muted rmsg"></span></p>
    <p class="muted small">Your laptop .txt file, the spreadsheet and any scheduled posts are updated at 10pm.</p>
  </form>`;
  const form = box.querySelector('form'), msg = box.querySelector('.rmsg');
  box.querySelector('[data-rcancel]').onclick = ev => { ev.stopPropagation(); shut(); };
  form.title.focus();
  form.addEventListener('click', ev => ev.stopPropagation());
  form.onsubmit = async ev => {
    ev.preventDefault();
    const v = Object.fromEntries(new FormData(form));
    const fix = { id: r.ReleaseId };
    if (v.title.trim() !== r.Title) fix.title = v.title.trim();
    if (v.date !== d) fix.date = v.date;
    if (v.type !== r.ReleaseType) fix.type = v.type;
    if ((+v.chart || null) !== (r.ChartPosition || null)) fix.chart = +v.chart || null;
    if (v.label.trim() !== (r.Label || '')) fix.label = v.label.trim();
    if (v.writeUp.trim() !== (r.WriteUp || '').trim()) fix.writeUp = v.writeUp.trim();
    const file = form.cover.files[0];
    if (Object.keys(fix).length === 1 && !file) { shut(); return; }
    try {
      if (Object.keys(fix).length > 1) {
        msg.textContent = 'Saving…';
        const j = await (await fetch('/api/manage/release-fix', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ fixes: [fix] }) })).json();
        if (!j.ok) throw new Error(j.error || 'Save failed');
      }
      if (file) {
        msg.textContent = 'Uploading cover…';
        const date = fix.date || d, [y, m, dd] = date.split('-').map(Number), title = fix.title || r.Title;
        const safe = s => String(s).replace(/[\\/:*?"<>|]/g, '');
        const path = `${String(m).padStart(2, '0')} - ${MONTHS[m - 1]}/${ordinal(dd)}/${safe(r.Artist)} - ${safe(title)} ${Date.now().toString(36)}.jpg`;
        const up = await (await fetch('/api/manage/upload?path=' + encodeURIComponent(path), { method: 'POST', body: await shrink(file) })).json();
        if (!up.ok) throw new Error(up.error || 'Upload failed');
        const j = await (await fetch('/api/manage/release-images', { method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify([{ id: r.ReleaseId, band: r.Artist, title, date, replace: true, images: [{ kind: 'Cover', path }] }]) })).json();
        if (j.ok === false) throw new Error(j.error || 'Could not attach cover');
      }
      msg.textContent = 'Saved ✓'; setTimeout(() => location.reload(), 800);
    } catch (err) { msg.textContent = err.message; }
  };
}, true);

// "Spot a mistake?" (26 Dec 2026): a small link on each release card and gig page. Opens a short form; the
// message goes to the admin Messages page (topic "A mistake on the site") with a link back to the item.
function spotHtml(kind, x) {
  if (!isAdmin) return '';   // 26 Dec 2026: owner-only trial for now – change to `if (isAdmin && !asVisitor) return '';` to open it to visitors
  const id = kind === 'rel' ? x.ReleaseId : x.GigId;
  return `<p class="spot"><button type="button" class="spotlink" data-spot="${kind}" data-id="${id}">Spot a mistake?</button></p>`;
}
function spotDialog() {
  let d = document.getElementById('spotDlg');
  if (d) return d;
  d = document.createElement('dialog'); d.id = 'spotDlg'; d.className = 'spotdlg';
  d.innerHTML = `<form method="dialog" id="spotForm">
      <h2>Spot a mistake?</h2>
      <p class="muted" id="spotWhat"></p>
      <label>What's wrong?
        <select name="what"><option>Release date</option><option>Chart position</option><option>Cover picture</option><option>Write-up or spelling</option><option>Listen link</option><option>Gig details or setlist</option><option>Something else</option></select></label>
      <label>Tell me more <textarea name="details" rows="4" maxlength="1500" required placeholder="What should it say? A link to a source helps."></textarea></label>
      <label>Your name (optional) <input name="name" maxlength="100" autocomplete="name"></label>
      <label>Email (optional, only if you'd like a reply) <input name="email" type="email" maxlength="200" autocomplete="email"></label>
      <input name="website" tabindex="-1" autocomplete="off" class="hp" aria-hidden="true">
      <p class="spotbtns"><button type="submit" class="btn" value="send">Send</button> <button type="button" class="btn ghost" id="spotCancel">Cancel</button></p>
      <p class="muted" id="spotMsg" role="status"></p>
    </form>`;
  document.body.appendChild(d);
  d.querySelector('#spotCancel').addEventListener('click', () => d.close());
  d.querySelector('#spotForm').addEventListener('submit', async e => {
    e.preventDefault();
    const f = e.target, msg = d.querySelector('#spotMsg'), btn = f.querySelector('[type=submit]');
    const v = Object.fromEntries(new FormData(f));
    if ((v.details || '').trim().length < 5) { msg.textContent = 'Please say a little about the mistake.'; return; }
    btn.disabled = true; msg.textContent = 'Sending…';
    try {
      const r = await fetch('/api/contact', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({
        name: v.name, email: v.email, website: v.website, topic: 'A mistake on the site', ref: d.dataset.ref,
        message: `${d.dataset.label}\nWhat: ${v.what}\n\n${v.details.trim()}` }) });
      const j = await r.json().catch(() => ({}));
      if (r.ok && j.ok) { msg.textContent = 'Thanks – I\u2019ll take a look and put it right.'; f.reset(); setTimeout(() => d.close(), 1800); }
      else msg.textContent = j.error || 'Sorry, that didn\u2019t send. Please try again.';
    } catch { msg.textContent = 'Sorry, that didn\u2019t send. Please try again.'; }
    btn.disabled = false;
  });
  return d;
}
document.addEventListener('click', e => {
  const b = e.target.closest && e.target.closest('.spotlink'); if (!b) return;
  e.preventDefault(); e.stopPropagation();
  const id = +b.dataset.id, d = spotDialog();
  if (b.dataset.spot === 'rel') {
    const r = relById[id] || {}, date = String(r.ReleaseDate || '').slice(0, 10);
    d.dataset.ref = `/?date=${date.slice(5, 10)}&rel=${id}`;
    d.dataset.label = `Release ${id}: ${r.Artist} – ${r.Title} (${date})`;
    d.querySelector('#spotWhat').textContent = `${r.Artist} – ${r.Title}`;
  } else {
    const h = (document.querySelector('#gigBody h1') || {}).textContent || 'this gig';
    d.dataset.ref = `/gig/${id}`; d.dataset.label = `Gig ${id}: ${h}`;
    d.querySelector('#spotWhat').textContent = h;
  }
  d.querySelector('#spotMsg').textContent = '';
  d.showModal();
}, true);

// Share a release (2 Jan 2027): "30 years ago today, Band released Title" + the day's link, so fans and bands can repost it
document.addEventListener('click', async e => {
  const b = e.target.closest('[data-rshare]'); if (!b) return;
  e.preventDefault(); e.stopPropagation();
  const now = ukToday(), md = b.dataset.rshare, y = +b.dataset.y, ago = now.getUTCFullYear() - y;
  const isToday = md === `${String(now.getUTCMonth() + 1).padStart(2, '0')}-${String(now.getUTCDate()).padStart(2, '0')}`;
  const kind = (b.dataset.k || '').toLowerCase();
  const what = kind === 'album' ? 'the album ' : kind === 'single' ? 'the single ' : kind === 'ep' ? 'the EP ' : '';
  const when = isToday ? (ago > 0 ? `${ago} year${ago === 1 ? '' : 's'} ago today` : 'Out today') : `On this day in ${y}`;
  const text = `${when}, ${b.dataset.a} released ${what}${b.dataset.t} 🎶`;
  const url = `https://www.gigsintoon.co.uk/day/${md}`;
  try {
    if (navigator.share) { await navigator.share({ text, url }); return; }
    await navigator.clipboard.writeText(`${text}\n${url}`);
    const old = b.textContent; b.textContent = '✅ Copied'; setTimeout(() => { b.textContent = old; }, 2000);
  } catch (err) { if (err && err.name !== 'AbortError') { b.textContent = 'Couldn\'t share'; } }
});

// Accessibility (2 Jan 2027): a release write-up opens with the keyboard too (Enter or Space), and says whether it's open
document.addEventListener('keydown', e => {
  if (e.key !== 'Enter' && e.key !== ' ') return;
  const wu = e.target.closest && e.target.closest('.card .writeup');
  if (!wu || e.target !== wu) return;
  e.preventDefault();
  const c = wu.closest('.card'); c.classList.toggle('open'); wu.setAttribute('aria-expanded', c.classList.contains('open') ? 'true' : 'false');
});
document.addEventListener('click', e => {
  const wu = e.target.closest && e.target.closest('.card .writeup');
  if (wu) setTimeout(() => wu.setAttribute('aria-expanded', wu.closest('.card').classList.contains('open') ? 'true' : 'false'), 0);
});
