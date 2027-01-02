// "On this day" widget for other sites (2 Jan 2027). Use in an iframe:
// <iframe src="https://www.gigsintoon.co.uk/embed" width="340" height="420" style="border:0" title="On this day – Gigs in toon"></iframe>
// Options: ?theme=light, ?n=5 (how many releases, 1–10).
(async () => {
  const q = new URLSearchParams(location.search);
  if (q.get('theme') === 'light') document.body.classList.add('light');
  const n = Math.max(1, Math.min(10, parseInt(q.get('n'), 10) || 5));
  const now = new Date(new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/London' }).format(new Date()) + 'T12:00:00Z');
  const m = now.getUTCMonth() + 1, d = now.getUTCDate(), mmdd = `${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const site = 'https://www.gigsintoon.co.uk';
  document.getElementById('d').textContent = now.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', timeZone: 'UTC' });
  const more = document.getElementById('more'); more.href = `${site}/day/${mmdd}?utm_source=embed`;
  const list = document.getElementById('list');
  try {
    const r = await fetch(`/api/onthisday?month=${m}&day=${d}`).then(x => x.json());
    const rel = (r.releases || []).slice(0, n), y = now.getUTCFullYear();
    if (!rel.length) { list.innerHTML = '<li class="t"><span>Nothing from the collection on this day yet – have a look at the rest of the week.</span></li>'; return; }
    list.innerHTML = rel.map(x => {
      const ago = y - x.ReleaseYear, MB = 'https://gigsintoonmedia.blob.core.windows.net/media/', cu = String(x.CoverUrl || ''),
        cover = cu.startsWith(MB) && /\.(jpe?g|png|webp)$/i.test(cu.split('?')[0]) ? MB + 'thumbs/320/' + cu.slice(MB.length).split('?')[0] : cu;
      return `<li><a href="${site}/day/${mmdd}?utm_source=embed" target="_blank" rel="noopener">${cover ? `<img src="${esc(cover)}" alt="" loading="lazy">` : '<img alt="">'}
        <span class="t"><b>${esc(x.Artist)} – ${esc(x.Title)}</b><span>${esc(x.ReleaseType || 'Release')}, ${x.ReleaseYear}${ago > 0 ? ` · ${ago} year${ago === 1 ? '' : 's'} ago today` : ' · out today'}</span></span></a></li>`;
    }).join('');
  } catch { list.innerHTML = '<li class="t"><span>Couldn\'t load today\'s releases just now.</span></li>'; }
})();
