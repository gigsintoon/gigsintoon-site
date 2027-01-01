// Gigs in toon front end: Vote of the week (?page=vote). Loaded after app-search.js, before app.js.
// Four randomly selected albums, singles or EPs from one year. Open Monday to Saturday 6pm; results until the next Monday.
// Hidden until switched on: the API only answers the owner until then.
const VOTE_WORD = { Album: ['album', 'albums'], Single: ['single', 'singles'], EP: ['EP', 'EPs'] };
let voteData = null, votePick = null, voteOpen = null;
function voteToken() { try { return localStorage.getItem('voteToken') || ''; } catch { return ''; } }
function saveVoteToken(t) { try { localStorage.setItem('voteToken', t); } catch { /* ignore */ } }

function timeLeft(ms) {
  if (ms <= 0) return 'Closed';
  const h = Math.floor(ms / 3600000), d = Math.floor(h / 24);
  if (d >= 1) return `${d} day${d === 1 ? '' : 's'} ${h % 24} hr${h % 24 === 1 ? '' : 's'} left`;
  if (h >= 1) return `${h} hr${h === 1 ? '' : 's'} left`;
  return `${Math.max(1, Math.floor(ms / 60000))} mins left`;
}
const voteDate = r => `${r.ReleaseDay} ${MONTHS[r.ReleaseMonth - 1].slice(0, 3)} ${r.ReleaseYear}`;

async function showVote() {
  showOnly('voteView');
  nav('/?page=vote');
  $('voteBody').innerHTML = '<p class="muted">Loading…</p>';
  try {
    const t = voteToken();
    const r = await fetch('/api/vote' + (t ? '?token=' + encodeURIComponent(t) : ''), { headers: { Accept: 'application/json' } });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(d.error || 'Not available');
    voteData = d; saveVoteToken(d.token);
    votePick = d.voted; voteOpen = null;
    handles = d.handles || {};
    const w = VOTE_WORD[d.type] || ['release', 'releases'];
    setMeta(`This week's vote – ${w[1][0].toUpperCase() + w[1].slice(1)} from ${d.year}`, `Vote for your favourite of four randomly selected ${w[1]} from ${d.year}, from the Gigs in toon collection. New vote every Monday.`);
    drawVote();
    loadPastVotes();
  } catch (e) {
    $('voteBody').innerHTML = `<p class="muted">The vote isn't available right now. ${esc(e.message)}</p>`;
  }
}

function drawVote() {
  const d = voteData, w = VOTE_WORD[d.type] || ['release', 'releases'];
  const left = Date.parse(d.closesAt) - Date.parse(d.serverNow);
  const byId = Object.fromEntries(d.entries.map(x => [x.ReleaseId, x]));
  const owner = isAdmin && !asVisitor && !d.live ? '<p class="votehidden">Only you can see this page – it isn\'t live yet.</p>' : '';
  let html = `${owner}<div class="votekicker">VOTE OF THE WEEK · WEEK ${d.weekNo}</div>
    <h1 class="votetitle">This week's vote – ${esc(w[1][0].toUpperCase() + w[1].slice(1))} from ${d.year}</h1>`;

  if (d.open && d.voted == null) {
    html += `<p class="voteintro">Four randomly selected ${esc(w[1])} from my collection, all released in ${d.year}. Which one's your favourite?</p>
      <div class="votechips"><span>${esc(timeLeft(left))}</span><span>Closes Sat 6pm</span></div>
      <div class="votegrid">${d.entries.map(x => voteCard(x, w)).join('')}</div>
      <div class="votego">${votePick ? `<button id="voteSend" class="votebtn">Vote for ${esc(byId[votePick].Title)} by ${esc(byId[votePick].Artist)}</button>`
        : '<div class="votehint">Tap a cover to pick your favourite</div>'}
      <p class="muted small">One vote each. You'll see how the vote is going once you've voted.</p></div>`;
  } else {
    const mine = d.voted != null ? byId[d.voted] : null;
    if (!d.open && d.winners && d.winners.length) {
      const win = d.winners.map(id => byId[id]);
      const top = d.results[0];
      html += `<h2 class="voteh">${win.length > 1 ? "It's a tie!" : 'And the winner is…'}</h2>
        <div class="votewinners${win.length > 1 ? ' tie' : ''}" style="--n:${win.length}">${win.map(x => `<div class="votewin"><img src="${esc(thumb(x.CoverUrl, 640))}" alt="Cover of ${esc(x.Title)} by ${esc(x.Artist)}">
          <div class="body"><div class="t">🏆 ${esc(x.Title)}</div><div class="a">${esc(x.Artist)} · ${esc(voteDate(x))}${x.ChartPosition ? ' · UK No ' + x.ChartPosition : ''}</div>
          <div><strong>${top.pct}%</strong> of ${d.total} vote${d.total === 1 ? '' : 's'}</div></div></div>`).join('')}</div>`;
    } else if (!d.open) {
      html += '<p class="voteintro">Voting has closed – nobody voted this week.</p>';
    } else {
      html += `<div class="votethanks">${mine ? `<img src="${esc(thumb(mine.CoverUrl))}" alt="">` : ''}<div><div class="t">Thanks – your vote's in!</div>
        ${mine ? `<div class="muted">You picked ${esc(mine.Title)} by ${esc(mine.Artist)}</div>` : ''}</div></div>
        ${d.message ? `<p class="votehidden">${esc(d.message)}</p>` : ''}`;
    }
    if (d.results) {
      html += `<div class="voteresh"><h2 class="voteh">${d.open ? "How it's going" : 'Final standings'}</h2><span class="muted small">${d.total} vote${d.total === 1 ? '' : 's'}${d.open ? ' so far' : ''}</span></div>
        <div class="votebars">${d.results.map((r, i) => { const x = byId[r.id]; const me = r.id === d.voted; const lead = !d.open && d.winners && d.winners.includes(r.id);
          return `<div class="votebar"><img src="${esc(thumb(x.CoverUrl))}" alt=""><div class="b"><div class="l"><span>${esc(x.Title)}${me ? ' <em>· your vote</em>' : ''}</span><span>${r.pct}%</span></div>
          <div class="track"><i style="width:${r.pct}%" class="${me || lead ? 'mine' : ''}"></i></div></div></div>`; }).join('')}</div>
        <p class="muted small">${d.open ? 'The winner is announced on Saturday at 6pm.' : 'A new vote opens on Monday – it could be albums, singles or EPs from any year.'}</p>`;
    }
    html += `<h2 class="voteh">This week's ${esc(w[1])}</h2><p class="muted small" style="margin-top:-4px">Tap a cover to read about it.</p><div class="votegrid">${d.entries.map(x => voteCard(x, w)).join('')}</div>`;
    // Share text (30 Nov 2026): names the week, e.g. "week 49 of 2026"
    const shareText = `I've voted in the Gigs in toon weekly vote – week ${d.weekNo} of ${String(d.week || '').slice(0, 4) || new Date().getFullYear()}: ${w[1]} from ${d.year}. Pick yours 👉 https://www.gigsintoon.co.uk/?page=vote`;
    if (d.open) html += `<div class="voteshare"><div class="t">Get your mates voting</div><div class="row">
      <a href="https://x.com/intent/post?text=${encodeURIComponent(shareText)}" target="_blank" rel="noopener">X</a>
      <a href="https://bsky.app/intent/compose?text=${encodeURIComponent(shareText)}" target="_blank" rel="noopener">Bluesky</a>
      <button type="button" id="voteCopy">Copy link</button></div></div>`;
  }
  html += `<div class="votehow"><div class="t">How it works</div>
    <p>Every Monday the site randomly picks a year and whether it's albums, singles or EPs, then four randomly selected releases of that type from that year in my collection.</p>
    <p>The winner's announced on Saturday and added to the past votes below.</p></div>
    <div id="votePast"></div>
    <div id="voteLeague"></div>`;
  $('voteBody').innerHTML = html + votePanel();
  document.body.classList.toggle('votemodal', voteOpen != null);
  const cls = document.querySelector('.votepanel .voteclose'); if (cls) cls.focus({ preventScroll: true });
}

function voteCard(x, w) {
  const canPick = voteData.open && voteData.voted == null;
  const sel = (canPick ? votePick : voteData.voted) === x.ReleaseId, open = voteOpen === x.ReleaseId;
  return `<div class="votecard${sel ? ' sel' : ''}${open ? ' open' : ''}">
    ${canPick ? `<button type="button" class="votepick" data-vpick="${x.ReleaseId}" aria-pressed="${sel}" aria-label="Pick ${esc(x.Title)} by ${esc(x.Artist)}">`
      : `<button type="button" class="votepick" data-vinfo="${x.ReleaseId}" aria-label="About ${esc(x.Title)} by ${esc(x.Artist)}">`}
      <span class="vc"><img src="${esc(thumb(x.CoverUrl))}" width="320" height="320" decoding="async" alt="Cover of ${esc(x.Title)} by ${esc(x.Artist)}" loading="lazy">${sel ? '<span class="tick">✓</span>' : ''}</span>
      <span class="vt">${esc(x.Title)}</span><span class="va">${esc(x.Artist)}</span>
      <span class="vm">${esc(voteDate(x))}${x.ChartPosition ? ' · UK No ' + x.ChartPosition : ''}</span>
    </button>
    <button type="button" class="voteinfo" data-vinfo="${x.ReleaseId}" aria-expanded="${open}">${open ? `Hide ${esc(w[0])} info` : `About this ${esc(w[0])} ›`}</button>
  </div>`;
}

// The album info: a panel in the middle of the screen (scrolls on its own if it's long)
function votePanel() {
  const d = voteData, x = d && d.entries.find(e => e.ReleaseId === voteOpen);
  if (!x) return '';
  const w = VOTE_WORD[d.type] || ['release', 'releases'];
  const md = `${ordinal(x.ReleaseDay)} ${MONTHS[x.ReleaseMonth - 1]}`;
  const canPick = d.open && d.voted == null;
  return `<div class="voteshade" data-vclose></div>
  <div class="votepanel" role="dialog" aria-modal="true" aria-label="${esc(x.Title)} by ${esc(x.Artist)}">
    <button type="button" class="voteclose" data-vclose aria-label="Close">✕</button>
    <div class="vphead"><img src="${esc(thumb(x.CoverUrl))}" alt="Cover of ${esc(x.Title)} by ${esc(x.Artist)}">
      <div><div class="t">${esc(x.Title)}</div><div class="a">${esc(x.Artist)}</div>
      <div class="muted small">${esc(w[0][0].toUpperCase() + w[0].slice(1))} · ${esc(voteDate(x))}${x.ChartPosition ? ' · UK No ' + x.ChartPosition : ''}</div></div></div>
    ${x.WriteUp ? `<div class="lbl">IN MY WORDS</div><div class="writeup">${renderWriteUp(x.WriteUp)}</div>` : ''}
    <div class="listen" data-rid="${x.ReleaseId}" hidden></div>
    ${canPick ? `<button type="button" class="votebtn" data-vpick="${x.ReleaseId}" data-vclose>Pick ${esc(x.Title)}</button>` : ''}
    <a href="/day/${String(x.ReleaseMonth).padStart(2, '0')}-${String(x.ReleaseDay).padStart(2, '0')}">Everything released on ${esc(md)} ›</a>
  </div>`;
}

// Winners board: every release that's been in a vote. 3 points for a win, 1 for a tie, 0 otherwise.
async function loadLeague() {
  try {
    const r = await fetch('/api/vote?league=1', { headers: { Accept: 'application/json' } });
    const d = await r.json();
    if (!$('voteLeague')) return;
    const rows = d.league || [];
    let html = `<h2 class="voteh">Winners board</h2>
      <p class="muted small" style="margin-top:-4px">Every release that's been in a vote: ${d.points ? d.points.win : 3} points for a win, ${d.points ? d.points.draw : 1} for a tie, 0 otherwise. P = times it's been in a vote.</p>`;
    if (!rows.length) html += '<p class="muted">The board starts once the first vote closes on Saturday 5 December.</p>';
    else html += `<div class="leaguewrap"><table class="league"><thead><tr><th>#</th><th>Release</th><th title="Times in a vote">P</th><th title="Won">W</th><th title="Tied">T</th><th title="Lost">L</th><th title="Points">Pts</th></tr></thead><tbody>
      ${rows.map((x, i) => `<tr${x.won || x.drawn ? ' class="haswin"' : ''}><td>${i + 1}</td>
        <td><div class="lrel"><img src="${esc(thumb(x.CoverUrl))}" alt="" loading="lazy"><div><div class="t">${esc(x.Title)}</div><div class="muted small">${esc(x.Artist)} · ${esc(x.ReleaseType)} · ${x.ReleaseYear}</div></div></div></td>
        <td>${x.played}</td><td>${x.won}</td><td>${x.drawn}</td><td>${x.lost}</td><td><strong>${x.points}</strong></td></tr>`).join('')}
      </tbody></table></div>`;
    $('voteLeague').innerHTML = html;
  } catch { /* the board is optional */ }
}

async function loadPastVotes() {
  loadLeague();
  try {
    const r = await fetch('/api/vote?past=1', { headers: { Accept: 'application/json' } });
    const { past } = await r.json();
    if (!past || !past.length || !$('votePast')) return;
    $('votePast').innerHTML = `<h2 class="voteh">Past winners</h2>` + past.map(p => {
      const by = Object.fromEntries(p.entries.map(x => [x.ReleaseId, x]));
      const win = p.winners.map(id => by[id]).filter(Boolean);
      const rest = p.entries.filter(x => !p.winners.includes(x.ReleaseId)).map(x => x.Title);
      const w = VOTE_WORD[p.type] || ['release', 'releases'];
      return `<div class="votepast">${win[0] ? `<img src="${esc(thumb(win[0].CoverUrl))}" alt="">` : ''}<div>
        <div class="muted small">Week ${p.weekNo} · ${esc(w[1][0].toUpperCase() + w[1].slice(1))} of ${p.year}</div>
        <div class="t">${win.map(x => esc(x.Title)).join(' & ')}</div>
        <div class="small">${esc(win.map(x => x.Artist).join(' & '))}${rest.length ? ' · beat ' + esc(rest.join(', ')) : ''}</div></div></div>`;
    }).join('');
  } catch { /* past winners are optional */ }
}

document.addEventListener('click', async e => {
  if (!voteData || $('voteView').hidden) return;
  const pick = e.target.closest('[data-vpick]'), info = e.target.closest('[data-vinfo]');
  if (pick && voteData.open && voteData.voted == null) { votePick = Number(pick.dataset.vpick); if (pick.hasAttribute('data-vclose')) voteOpen = null; drawVote(); loadPastVotes(); return; }
  if (e.target.closest('[data-vclose]')) { voteOpen = null; drawVote(); loadPastVotes(); return; }
  if (info) { const id = Number(info.dataset.vinfo); voteOpen = voteOpen === id ? null : id; drawVote(); loadPastVotes(); return; }
  if (e.target.id === 'voteCopy') {
    try { await navigator.clipboard.writeText('https://www.gigsintoon.co.uk/?page=vote'); e.target.textContent = 'Copied ✓'; } catch { /* ignore */ }
    return;
  }
  if (e.target.id === 'voteSend' && votePick) {
    e.target.disabled = true; e.target.textContent = 'Sending…';
    try {
      const r = await fetch('/api/vote', { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ id: votePick, token: voteToken() }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error || 'Your vote could not be sent.');
      voteData = d; votePick = d.voted; saveVoteToken(d.token); countClick('vote');
      drawVote(); loadPastVotes(); window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err) {
      e.target.disabled = false; e.target.textContent = 'Try again';
      const p = e.target.parentNode.querySelector('.voteerr') || e.target.insertAdjacentElement('afterend', Object.assign(document.createElement('p'), { className: 'voteerr' }));
      p.textContent = err.message;
    }
  }
});

document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && voteOpen != null && !$('voteView').hidden) { voteOpen = null; drawVote(); loadPastVotes(); }
});

// The Weekly vote link is always in the menu (30 Nov 2026): it shows the open vote, or the latest results once voting closes.
// While a vote is open, a banner at the top of the On this day page points people to it.
(async () => {
  const b = document.getElementById('voteBanner');
  if (!b) return;
  try {
    const d = await (await fetch('/api/vote')).json();
    if (!d || !d.open || !d.year) return;
    const w = VOTE_WORD[d.type] || ['release', 'releases'];
    b.innerHTML = `<span class="vbicon">🗳️</span><span class="vbtext"><b>This week's vote:</b> ${esc(w[1][0].toUpperCase() + w[1].slice(1))} from ${esc(String(d.year))}<span class="long"> – have your say!</span></span><span class="vbgo"><span class="long2">Vote </span>›</span>`;
    b.hidden = false; bannerShown();
    b.addEventListener('click', e => { if (!e.ctrlKey && !e.metaKey) { e.preventDefault(); showVote(); } });
  } catch { /* no banner */ } finally { bannerDone(); }
})();

// (The home page "Coming up" box was removed on 22 Dec 2026 – upcoming gigs have their own page.)

// Upcoming gigs page (22 Dec 2026): every future gig Michael is going to, with the poster where there is one.
// Two tabs from 1 Jan 2027: Gigs and Releases (new releases on the way, as on the Favourites "upcoming" year)
async function showUpcoming(tab) {
  showOnly('upcomingView');
  const rel = tab === 'releases';
  nav(rel ? '/?page=upcoming&tab=releases' : '/?page=upcoming');
  document.querySelectorAll('[data-uptab]').forEach(b => b.classList.toggle('on', (b.dataset.uptab === 'releases') === rel));
  $('upRelPane').hidden = !rel; $('upGigPane').hidden = rel;
  if (rel) {
    setMeta('Upcoming releases', 'New albums, EPs and singles on the way from bands in the Gigs in toon collection.');
    const box = $('upRelBody');
    try {
      const fav = await api('favourites');
      const list = (fav.upcoming || []);
      if (!list.length) { box.innerHTML = '<p class="empty">Nothing announced yet – check back soon!</p>'; return; }
      const month = r => new Date(String(r.ReleaseDate).slice(0, 10) + 'T12:00:00Z').toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' });
      const groups = [];
      list.forEach(r => { const m = month(r); if (!groups.length || groups[groups.length - 1].m !== m) groups.push({ m, rs: [] }); groups[groups.length - 1].rs.push(r); });
      box.innerHTML = groups.map(g => `<h2>${esc(g.m)}</h2><div class="grid">${g.rs.map(r => releaseCard(r, { showDate: true })).join('')}</div>`).join('');
    } catch { box.innerHTML = '<p class="muted">Couldn\'t load the upcoming releases just now.</p>'; }
    return;
  }
  setMeta('Upcoming gigs', "Gigs you'll find Gigs in toon at – come and say hello.");
  const body = $('upcomingBody');
  try {
    const d = await (await fetch('/api/upcoming?all=1', { cache: 'no-store' })).json();
    const gigs = (d && d.gigs) || [];
    if (!gigs.length) { body.innerHTML = '<p class="empty">Nothing booked just now – check back soon!</p>'; return; }
    const today = new Date(new Date().toLocaleDateString('en-CA', { timeZone: 'Europe/London' }) + 'T12:00:00Z');
    const fmt = s => new Date(s + 'T12:00:00Z').toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/London' });
    const togo = s => { const n = Math.round((new Date(s + 'T12:00:00Z') - today) / 864e5); return n === 0 ? 'Tonight!' : n === 1 ? 'Tomorrow' : n < 14 ? `In ${n} days` : n < 60 ? `In ${Math.round(n / 7)} weeks` : `In ${Math.round(n / 30.4)} months`; };
    body.innerHTML = `<div class="upgigs">${gigs.map(g => `<article class="upgig">
      ${g.poster ? `<img src="${esc(g.poster)}" alt="Poster for ${esc(g.bands.join(', '))}" loading="lazy">` : '<div class="upnopic">🎟️</div>'}
      <div class="upinfo"><div class="update">${esc(fmt(g.date))} <span class="uptogo">${esc(togo(g.date))}</span></div>
        <h2>${g.bands.map((b, i) => g.bandIds && g.bandIds[i] ? `<button class="artist" data-band="${g.bandIds[i]}">${esc(b)}</button>` : esc(b)).join(' <span class="muted">with</span> ')}</h2>
        <div class="upwhere">${esc(g.venue || '')}${g.city ? ', ' + esc(g.city) : ''}${g.tour ? ` · <em>${esc(g.tour)}</em>` : ''}</div></div>
    </article>`).join('')}</div>`;
  } catch { body.innerHTML = '<p class="muted">Couldn\'t load the upcoming gigs just now.</p>'; }
}

document.addEventListener('click', e => {
  const t = e.target.closest('[data-uptab]');
  if (t) showUpcoming(t.dataset.uptab);
});

// Recommend a gig (22 Dec 2026): goes to Michael's Messages (via the contact form API, topic "Gig recommendation").
document.addEventListener('submit', async e => {
  const f = e.target; if (!f || f.id !== 'recForm') return;
  e.preventDefault();
  const btn = f.querySelector('button'), msg = $('recMsg');
  const v = k => (f[k].value || '').trim();
  if (!v('band')) { msg.textContent = 'Please say who is playing.'; return; }
  const when = v('date') ? new Date(v('date') + 'T12:00:00Z').toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }) : 'date not given';
  const message = `Gig recommendation\nBand(s): ${v('band')}\nDate: ${when}\nVenue: ${v('venue') || 'not given'}${v('link') ? '\nLink: ' + v('link') : ''}${v('why') ? '\n\nWhy: ' + v('why') : ''}`;
  btn.disabled = true; msg.textContent = 'Sending…';
  try {
    const r = await fetch('/api/contact', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: v('name'), topic: 'Gig recommendation', message, website: v('website') }) });
    const d = await r.json().catch(() => ({}));
    if (!r.ok || d.ok === false) throw new Error(d.error || 'Something went wrong – please try again.');
    f.reset(); msg.textContent = '✅ Thanks! Got it – I\'ll take a look. You might just see me there!';
  } catch (err) { msg.textContent = '⚠️ ' + err.message; }
  btn.disabled = false;
});
