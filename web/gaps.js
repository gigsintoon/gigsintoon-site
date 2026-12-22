// Gaps: gigs missing photos, a setlist or a playlist (owner only, 22 Dec 2026)
const $ = id => document.getElementById(id);
function esc(s) { return String(s ?? '').replace(/[&<>"']/g, c => ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[c])); }
const FILTERS = [
  ['nopics', 'No pictures at all', g => g.photos + g.tickets === 0],
  ['onepic', 'Only one picture', g => g.photos + g.tickets === 1],
  ['nophoto', 'No photos (ticket or poster only)', g => g.photos === 0 && g.tickets > 0],
  ['noset', 'No setlist', g => !g.setlist],
  ['nonote', 'No setlist and not checked', g => !g.setlist && !g.note],
  ['nopl', 'Setlist but no playlist', g => g.setlist && !g.playlist],
  ['nowu', 'No write-up', g => !g.writeUp],
  ['note', 'Setlist notes', g => !!g.note]
];
let gigs = [], pick = 'nopics';
function draw() {
  const f = FILTERS.find(x => x[0] === pick);
  $('gapBtns').innerHTML = FILTERS.map(([k, t, fn]) => `<button class="yearbtn${k === pick ? ' on' : ''}" data-k="${k}">${esc(t)} <span class="muted">${gigs.filter(fn).length}</span></button>`).join('');
  const rows = gigs.filter(f[2]);
  $('gapBody').innerHTML = rows.length ? `<table class="gaps"><thead><tr><th>Date</th><th>Gig</th><th>Venue</th><th>Photos</th><th>Tickets / posters</th><th>Setlist</th><th>Playlist</th></tr></thead><tbody>` +
    rows.map(g => `<tr><td>${g.date.split('-').reverse().join('/')}</td><td><a href="/?gig=${g.id}">${esc(g.bill)}</a>${g.status !== 'Posted' ? ' <span class="muted">(not public)</span>' : ''}${g.cards ? ' <span class="muted">(name card only)</span>' : ''}${g.note ? `<br><span class="muted small">📝 ${esc(g.note)}</span>` : ''}</td><td>${esc(g.venue)}</td><td>${g.photos}</td><td>${g.tickets}</td><td>${g.setlist ? '✓' : '–'}</td><td>${g.playlist ? '✓' : '–'}</td></tr>`).join('') + '</tbody></table>'
    : '<p class="muted">Nothing here – all done!</p>';
}
$('gapBtns').addEventListener('click', e => { const b = e.target.closest('[data-k]'); if (b) { pick = b.dataset.k; draw(); } });
fetch('/api/manage/gaps').then(r => r.json()).then(d => { gigs = d.gigs || []; $('gapCount').textContent = `${gigs.length} gigs on the site.`; draw(); })
  .catch(() => { $('gapBody').textContent = "Couldn't load the gigs – try refreshing."; });
