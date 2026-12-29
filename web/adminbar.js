// The gold admin bar, the same on every admin page (and on the main site when signed in as owner).
(function () {
  // 16 Dec 2026: "Add" menu (Release, Gig tonight) like the Stats one
  // 26 Dec 2026: "Upcoming sections" menu for pages being built (owner-only until they go live)
  // Tidied 16 Dec 2026: the three stats pages sit under one "Stats" menu so the bar fits on one line
  const LINKS = [
    ['Release list', '/admin'], ['Add', [['Release', '/admin/add'], ['Gig tonight', '/admin/tonight'], ['Upcoming gig', '/admin/tonight?upcoming=1']]], ['Messages', '/admin/messages'], ['To do', '/admin/todo'],
    ['Stats', [['Visitors', '/admin/visitors'], ['Gig gaps', '/admin/gaps'], ['Followers', '/admin/followers'], ['Social stats', '/admin/social'], ["Followers' favourites", '/?page=followers']]], ['Upcoming sections', [['2026 review', '/admin/review-2026'], ['Accounts & supporters', '/admin/accounts-preview'], ['Supporters page', '/members'], ['Supporter stats', '/admin/supporters']]], ['Settings', '/admin/settings']
  ];
  const here = location.pathname.replace(/\.html$/, '').replace(/^\/(add|messages|todo|visitors|settings|gaps)$/, '/admin/$1').replace(/\/$/, '') || '/';
  window.adminBarHtml = function (extra = '') {
    const link = ([t, h]) => `<a href="${h}"${here === h ? ' class="on" aria-current="page"' : ''}>${t}</a>`;
    const item = ([t, h]) => Array.isArray(h)
      ? `<details class="amenu"><summary${h.some(x => x[1] === here) ? ' class="on"' : ''}>${t} ▾</summary><div class="amenu-list">${h.map(link).join('')}</div></details>`
      : link([t, h]);
    return `<div class="wrap"><span class="abt">Admin</span><nav class="anav">${LINKS.map(item).join('')}</nav>${extra}
      <form class="afind" role="search" autocomplete="off"><input type="search" placeholder="Find a band, release or gig…" aria-label="Find a band, release or gig"><div class="afres" hidden></div></form>
      <a class="signout" href="/logout">Sign out</a></div>`;
  };
  // Admin search: bands, releases and gigs (posted or not). Opens them on the main site.
  const escA = t => String(t ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const md = d => d ? d.slice(5) : '';
  const nice = d => { if (!d) return ''; const [y, m, dd] = d.split('-').map(Number); return `${dd} ${['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'][m - 1]} ${y}`; };
  // Search filters (Dec 2026): remembered in this browser.
  const FILTERS = [['unposted', 'Not posted only'], ['Album', 'Albums'], ['Single', 'Singles'], ['EP', 'EPs'], ['Other', 'Other releases'], ['bands', 'Bands'], ['gigs', 'Gigs']];
  let fset; try { fset = JSON.parse(localStorage.getItem('afindFilters') || '{}'); } catch { fset = {}; }
  const saveF = () => { try { localStorage.setItem('afindFilters', JSON.stringify(fset)); } catch {} };
  const chips = () => `<div class="afflt" role="group" aria-label="Search filters">${FILTERS.map(([k, t]) => {
    const on = k === 'unposted' ? !!fset.unposted : !fset['ex_' + k];
    return `<button type="button" class="afc${on ? ' on' : ''}" data-f="${k}" aria-pressed="${on}">${k === 'unposted' ? '' : (on ? '✓ ' : '✕ ')}${t}</button>`; }).join('')}</div>`;
  const qs = () => { const ex = FILTERS.map(f => f[0]).filter(k => k !== 'unposted' && fset['ex_' + k]);
    return (ex.length ? '&ex=' + ex.join(',') : '') + (fset.unposted ? '&unposted=1' : ''); };
  let ft;
  async function runFind(inp) {
    const box = inp.parentElement.querySelector('.afres'), q = inp.value.trim();
    clearTimeout(ft);
    if (q.length < 2) { box.innerHTML = chips() + '<p class="m afhint">Type at least 2 letters…</p>'; box.hidden = false; return; }
    ft = setTimeout(async () => {
      try {
        const r = await (await fetch('/api/manage/find?q=' + encodeURIComponent(q) + qs(), { cache: 'no-store' })).json();
        const sec = (t, items) => items.length ? `<div class="afh">${t}</div>${items.join('')}` : '';
        const html = sec('Bands', (r.bands || []).map(b => `<a href="/?band=${b.BandId}"><span>${escA(b.Name)}</span><span class="m">${b.ReleaseCount}</span></a>`))
          + sec('Releases', (r.releases || []).map(x => `<a href="/?date=${md(x.Date)}&rel=${x.ReleaseId}"><span>${escA(x.Title)} <span class="m">– ${escA(x.Artist)}</span></span><span class="m">${escA(x.Type || '')} · ${nice(x.Date)}${x.Status ? ' · ' + escA(x.Status) : ''}</span></a>`))
          + sec('Gigs', (r.gigs || []).map(g => `<a href="/?gig=${g.GigId}"><span>${escA(g.Bands || '')} <span class="m">– ${escA(g.Venue || '')}</span></span><span class="m">${nice(g.Date)}</span></a>`));
        box.innerHTML = chips() + (html || '<p class="m afhint">Nothing found</p>');
        box.hidden = false;
      } catch { /* ignore while typing */ }
    }, 250);
  }
  // Safari can send focus events whose target is the page itself (no .closest) – 21 Dec 2026
  const near = (e, sel) => (e.target && e.target.closest ? e.target.closest(sel) : null);
  document.addEventListener('input', e => { const inp = near(e, '.afind input'); if (inp) runFind(inp); });
  document.addEventListener('focusin', e => { const inp = near(e, '.afind input'); if (inp) runFind(inp); });
  document.addEventListener('click', e => {
    const b = near(e, '.afind .afc'); if (!b) return;
    e.preventDefault(); e.stopPropagation();
    const k = b.dataset.f;
    if (k === 'unposted') fset.unposted = !fset.unposted; else fset['ex_' + k] = !fset['ex_' + k];
    saveF(); runFind(b.closest('.afind').querySelector('input'));
  }, true);
  document.addEventListener('submit', e => { const f = near(e, '.afind'); if (!f) return; e.preventDefault(); const a = f.querySelector('.afres a'); if (a) location.href = a.href; });
  document.addEventListener('click', e => { if (!near(e, '.afind')) document.querySelectorAll('.afres').forEach(b => b.hidden = true); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape') { document.querySelectorAll('.afres').forEach(b => b.hidden = true); document.querySelectorAll('.amenu[open]').forEach(d => d.open = false); } });
  document.addEventListener('click', e => { document.querySelectorAll('.amenu[open]').forEach(d => { if (!d.contains(e.target)) d.open = false; }); });
  // Unread messages: "Messages (2)" in red
  window.updateUnread = async function () {
    try {
      const r = await (await fetch('/api/manage/unread', { cache: 'no-store' })).json();
      document.querySelectorAll('.anav a[href="/admin/messages"]').forEach(a => {
        a.textContent = r.unread ? `Messages (${r.unread})` : 'Messages';
        a.classList.toggle('unread', !!r.unread);
      });
    } catch {}
  };
  const slot = document.getElementById('adminBar');
  // Only ask for the unread count on admin pages; on the main site app.js asks once it knows you're signed in
  // (visitors used to send this request too, which bounced to the sign-in page – Dec 2026).
  if (slot && slot.dataset.static !== undefined) setTimeout(window.updateUnread, 300);
  if (slot && slot.dataset.static !== undefined) slot.innerHTML = window.adminBarHtml(`<a class="viewsite" href="/">View site ↗</a>`);
})();
// Keep sticky table headers just under the (now taller) header
(function () {
  const set = () => { const h = document.querySelector('header.top'); if (h) document.documentElement.style.setProperty('--hdr', h.offsetHeight + 'px'); };
  addEventListener('load', set); addEventListener('resize', set); set();
})();
// Footer "Sign in" link (Michael, 29 Dec 2026): hidden once you're signed in (uses the built-in /.auth/me, which never bounces)
(function () {
  const a = document.querySelectorAll('.footsignin'); if (!a.length) return;
  fetch('/.auth/me', { cache: 'no-store' }).then(r => r.json()).then(d => { if (d && d.clientPrincipal) a.forEach(x => x.hidden = true); }).catch(() => {});
})();
