// "Gig tonight" (Michael, 13 Dec 2026): add a gig from the phone, upload the photos, save it to the site and show
// the X / Bluesky / Instagram text the site writes for it. A to-do is left for Claude to post it.
const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const form = $('gform');
const UPCOMING = !!new URLSearchParams(location.search).get('upcoming');
// Gig tonight fills in today; Upcoming gig leaves the date for you to pick (22 Dec 2026)
if (!UPCOMING) form.date.value = new Date().toLocaleDateString('en-CA');
// Suggestions for band and venue names, so they match what's already on the site
fetch('/api/stats').then(r => r.json()).then(s => {
  $('venueList').innerHTML = (s.venues || []).map(v => `<option value="${esc(v.Venue.replace(/,.*$/, ''))}">`).join('');
}).catch(() => {});
fetch('/api/search?all=1').then(r => r.json()).then(s => {
  $('bandList').innerHTML = (s.bands || []).map(b => `<option value="${esc(b.Name)}">`).join('');
}).catch(() => {});
form.photos.addEventListener('change', () => {
  $('previews').innerHTML = [...form.photos.files].map(f => `<img src="${URL.createObjectURL(f)}" alt="">`).join('');
});
// Shrink a phone photo to 2048px on the long side before uploading (keeps the site quick)
function shrink(file) {
  return new Promise((ok, bad) => {
    const img = new Image();
    img.onload = () => {
      const k = Math.min(1, 2048 / Math.max(img.width, img.height));
      const c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      c.toBlob(b => b ? ok(b) : bad(new Error('Could not read the photo')), 'image/jpeg', 0.88);
    };
    img.onerror = () => bad(new Error('Could not read ' + file.name + ' (try a JPEG)'));
    img.src = URL.createObjectURL(file);
  });
}
async function upload(path, blob) {
  // Sent through the site (22 Dec 2026) – the direct upload to storage was refused by the browser ("Failed to fetch")
  const r = await fetch('/api/manage/upload?path=' + encodeURIComponent(path), { method: 'POST', headers: { 'Content-Type': 'image/jpeg' }, body: blob });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.ok === false) throw new Error('Photo upload failed (' + (j.error || r.status) + ')');
  return path;
}
if (new URLSearchParams(location.search).get('upcoming')) {
  const h = document.querySelector('h1'); if (h) h.textContent = '📅 Upcoming gig';
  const lw = form.writeUp.closest('label'); if (lw) lw.firstChild.textContent = 'A line about the gig (optional) ';
  const lp = form.photos.closest('label'); if (lp) lp.firstChild.textContent = 'Poster or ticket (optional) ';
  const p = document.querySelector('.help'); if (p) p.textContent = 'Add a gig you\'re going to. It shows in the "Coming up" box on the home page until the day; then add photos and a line about the night.';
}
// After saving: hide the form and show what was saved, with links to add another (22 Dec 2026)
function showDone(id, future, head, support) {
  const d = new Date(form.date.value + 'T12:00:00');
  const when = d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'long', year: 'numeric' });
  $('gdoneTitle').textContent = future ? '✅ Upcoming gig saved' : '✅ Gig saved';
  $('gdoneText').textContent = `${[head, ...support].join(' / ')} – ${form.venue.value.trim()}, ${when}.` +
    (future ? ' It shows in the “Coming up” box on the home page until the day. On the night, add photos and a line about it.' : ` Saved as gig ${id}. Tell Claude “post tonight's gig” when you're ready.`);
  $('gdoneView').href = future ? '/' : `/gig/${id}`;
  $('gdoneView').textContent = future ? 'See “Coming up” on the home page' : 'View the gig';
  form.hidden = true; form.style.display = 'none'; $('help') && ($('help').hidden = true); $('gdone').hidden = false; window.scrollTo(0, 0);
}
form.addEventListener('submit', async e => {
  e.preventDefault();
  const btn = form.querySelector('button'); btn.disabled = true;
  const msg = t => { $('gmsg').textContent = t; };
  try {
    const d = new Date(form.date.value + 'T12:00:00');
    // A gig in the future (22 Dec 2026): saved as an upcoming gig for the "Coming up" box – no write-up needed, nothing to post yet
    const future = form.date.value > new Date().toLocaleDateString('en-CA', { timeZone: 'Europe/London' });
    if (!future && !form.writeUp.value.trim()) throw new Error('Add a line about the night');
    const head = form.headliner.value.trim();
    const support = form.support.value.split(',').map(x => x.trim()).filter(Boolean);
    const stem = `gig photos/${MON[d.getMonth()]} ${d.getDate()} ${d.getFullYear()} ${head.replace(/[\\/:*?"<>|]/g, '')}`;
    const files = [...form.photos.files], images = [];
    for (const [i, f] of files.entries()) {
      msg(`Uploading photo ${i + 1} of ${files.length}…`);
      images.push({ kind: future ? 'Poster' : 'Photo', path: await upload(`${stem} ${i + 1}.jpg`, await shrink(f)) });
    }
    msg('Saving the gig…');
    const body = { date: form.date.value, bands: [head, ...support], venue: form.venue.value.trim(), city: form.city.value.trim(),
                   tour: form.tour.value.trim() || null, status: 'NotPosted', writeUp: form.writeUp.value.trim(), images };
    const g = await fetch('/api/manage/gig', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).then(r => r.json());
    if (!g.gigId) throw new Error(g.error || 'The gig was not saved');
    if (future) { msg(''); btn.disabled = false; showDone(g.gigId, true, head, support); return; }
    // Leave a note for Claude to post it
    await fetch('/api/manage/todos', { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'add', owner: 'Claude', title: `Post tonight's gig: ${[head, ...support].join(' / ')} (gig ${g.gigId})`,
        detail: `Saved from the Gig tonight page with ${images.length} photo(s). Text from /api/manage/post-drafts?date=${form.date.value.slice(5)}&gig=${g.gigId}.` }) }).catch(() => {});
    msg(''); showDone(g.gigId, false, head, support);
    const p = await fetch(`/api/manage/post-drafts?date=${form.date.value.slice(5)}&gig=${g.gigId}`).then(r => r.json());
    const post = (p.posts || [])[0];
    if (post) {
      $('drafts').hidden = false;
      $('draftList').innerHTML = [['X', post.x + (post.xReply ? '' : '')], ['Bluesky', post.bluesky], ['Instagram', post.instagram]].map(([n, t]) =>
        `<div class="tdraft"><h3>${n}</h3><pre>${esc(t)}</pre><button type="button" class="ghost" data-copy="${esc(t)}">Copy</button></div>`).join('') +
        (post.check.length ? `<p class="muted">To check: ${post.check.map(esc).join('; ')}</p>` : '');
    }
  } catch (err) { msg('⚠️ ' + err.message); }
  btn.disabled = false;
});
document.addEventListener('click', async e => {
  const b = e.target.closest('[data-copy]'); if (!b) return;
  try { await navigator.clipboard.writeText(b.dataset.copy); b.textContent = 'Copied'; } catch { b.textContent = 'Copy failed'; }
});
