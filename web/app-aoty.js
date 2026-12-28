// Gigs in toon front end: Albums of the year (?page=aoty). Loaded after app-vote.js, before app.js.
// Visitors nominate up to 5 albums of the year (unranked): pick from this year's albums on the site or type one in.
// Nominations close 28 Dec; on New Year's Eve the page shows Michael's own albums of the year and the followers' top albums.
let aoty = null, aotyPicks = [], aotyFilter = '', aotyPreview = false, aotyEditing = false;
function aotyToken() { try { return localStorage.getItem('aotyToken') || ''; } catch { return ''; } }
function saveAotyToken(t) { try { localStorage.setItem('aotyToken', t); } catch { /* ignore */ } }
const aotyKey = p => (p.id ? 'id' + p.id : (p.artist + '|' + p.title).toLowerCase());
const aotyDate = iso => new Date(Date.parse(iso) - 60000).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'Europe/London' });

async function showAoty() {
  showOnly('aotyView');
  // /?page=aoty&results=1 opens the owner's results preview straight away (link on the visitors page)
  if (new URLSearchParams(location.search).get('results') === '1') aotyPreview = true;
  const toReaders = new URLSearchParams(location.search).get('to') === 'readers';   // link from the Favourites page (Dec 2026)
  nav('/?page=aoty' + (aotyPreview ? '&results=1' : ''));
  $('aotyBody').innerHTML = '<p class="muted">Loading…</p>';
  try {
    const t = aotyToken();
    const q = [t ? 'token=' + encodeURIComponent(t) : '', aotyPreview ? 'results=1' : ''].filter(Boolean).join('&');
    const r = await fetch('/api/aoty' + (q ? '?' + q : ''), { headers: { Accept: 'application/json' } });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(d.error || 'Not available');
    aoty = d; saveAotyToken(d.token);
    aotyPicks = (d.mine || []).slice();
    aotyEditing = !aotyPicks.length;
    setMeta(`Albums of ${d.year}`, `What were your albums of ${d.year}? Nominate up to ${d.max} – the followers' favourites and my own albums of the year are revealed on New Year's Eve.`);
    drawAoty();
    if (toReaders && $('aotyReaders')) $('aotyReaders').scrollIntoView({ block: 'start' });
  } catch (e) {
    $('aotyBody').innerHTML = `<p class="muted">The albums of the year page isn't available right now. ${esc(e.message)}</p>`;
  }
}

function aotyTile(a) {
  const on = aotyPicks.some(p => p.id === a.id), full = aotyPicks.length >= aoty.max;
  return `<button type="button" class="aotytile${on ? ' sel' : ''}" data-apick="${a.id}" aria-pressed="${on}" ${!on && full ? 'disabled' : ''}>
    <span class="vc">${a.cover ? `<img src="${esc(thumb(a.cover))}" width="320" height="320" decoding="async" alt="Cover of ${esc(a.title)} by ${esc(a.artist)}" loading="lazy">` : '<span class="nocov">💿</span>'}${on ? '<span class="tick">✓</span>' : ''}</span>
    <span class="vt">${esc(a.title)}</span><span class="va">${esc(a.artist)}</span></button>`;
}
function aotyRow(p, i, removable) {
  const a = p.id && aoty.albums.find(x => x.id === p.id);
  return `<li>${a && a.cover ? `<img src="${esc(thumb(a.cover))}" alt="">` : '<span class="nocov">💿</span>'}
    <span class="b"><span class="t">${esc(p.title)}</span><span class="a">${esc(p.artist)}</span></span>
    ${removable ? `<button type="button" class="aotyrm" data-arm="${i}" aria-label="Remove ${esc(p.title)}">✕</button>` : ''}</li>`;
}

function drawAoty() {
  const d = aoty;
  const showRes = d.results != null;
  let html = `<div class="votekicker">ALBUMS OF THE YEAR · ${d.year}</div>
    <h1 class="votetitle">${showRes ? `Albums of ${d.year} – the results` : `What were your albums of ${d.year}?`}</h1>`;
  if (d.owner) html += `<p class="votehidden">${d.voters != null ? `${d.voters} ${d.voters === 1 ? 'person has' : 'people have'} nominated so far. ` : ''}
    ${d.resultsOut ? '' : `<button type="button" class="linkbtn" id="aotyPreview">${aotyPreview ? 'Back to the nominations page' : 'Preview the results (only you can see them)'}</button>`}</p>`;

  if (showRes) html += aotyResults(d);
  if (!showRes && d.open) {
    if (!aotyEditing && d.mine && d.mine.length) {
      html += `<div class="votethanks"><div><div class="t">${esc(d.message || 'Your nominations are in!')}</div>
        <div class="muted">You can change them until nominations close on ${esc(aotyDate(d.closesAt))} at midnight.</div></div></div>
        <ol class="aotylist">${d.mine.map((p, i) => aotyRow(p, i, false)).join('')}</ol>
        <button type="button" class="ghost" id="aotyEdit">Change my nominations</button>`;
      html += aotyShare(d);
    } else {
      const left = Date.parse(d.closesAt) - Date.parse(d.serverNow);
      html += `<p class="voteintro">Nominate up to ${d.max} albums released in ${d.year} – no need to put them in order. Pick from the ${d.year} albums in my collection, or type in anything else.
        On New Year's Eve I'll reveal the followers' favourites alongside my own albums of the year.</p>
        <div class="votechips"><span>${esc(typeof timeLeft === 'function' ? timeLeft(left) : '')}</span><span>Closes ${esc(aotyDate(d.closesAt))} at midnight</span><span>Results 31 Dec</span></div>
        <div class="aotytray"><div class="hd"><b>Your nominations</b><span class="muted small">${aotyPicks.length} of ${d.max}</span></div>
        ${aotyPicks.length ? `<ol class="aotylist">${aotyPicks.map((p, i) => aotyRow(p, i, true)).join('')}</ol>` : '<p class="muted small">Nothing picked yet – tap a cover below or type an album in.</p>'}
        ${aotyPicks.length ? `<button id="aotySend" class="votebtn">${d.mine && d.mine.length ? 'Update my nominations' : `Send my nomination${aotyPicks.length === 1 ? '' : 's'}`}</button>` : ''}
        <p class="voteerr" id="aotyErr" hidden></p></div>
        <h2 class="voteh">Type in an album</h2>
        <form id="aotyType" class="aotytype"><input id="aotyArtist" placeholder="Artist" maxlength="80" autocomplete="off" aria-label="Artist">
          <input id="aotyTitle" placeholder="Album title" maxlength="120" autocomplete="off" aria-label="Album title">
          <button type="submit" ${aotyPicks.length >= d.max ? 'disabled' : ''}>Add</button></form>
        <h2 class="voteh">${d.year} albums in my collection</h2>
        <input id="aotyFind" type="search" class="aotyfind" placeholder="Filter by band or title…" value="${esc(aotyFilter)}" aria-label="Filter albums">
        <div class="votegrid aotygrid" id="aotyGrid">${aotyGridHtml()}</div>`;
    }
  } else if (!showRes) {
    html += `<p class="voteintro">Nominations have closed – thanks to everyone who took part! The results are revealed on New Year's Eve.</p>`;
    if (d.mine && d.mine.length) html += `<h2 class="voteh">Your nominations</h2><ol class="aotylist">${d.mine.map((p, i) => aotyRow(p, i, false)).join('')}</ol>`;
  }
  $('aotyBody').innerHTML = html;
}
function aotyGridHtml() {
  const f = aotyFilter.trim().toLowerCase();
  const list = aoty.albums.filter(a => !f || (a.artist + ' ' + a.title).toLowerCase().includes(f));
  return list.length ? list.map(aotyTile).join('') : '<p class="muted">No albums match – you can type it in above.</p>';
}
function aotyShare(d) {
  const text = `I've nominated my albums of ${d.year} on Gigs in toon – what were yours? 👉 https://www.gigsintoon.co.uk/?page=aoty`;
  return `<div class="voteshare"><div class="t">Get your mates nominating</div><div class="row">
    <a href="https://x.com/intent/post?text=${encodeURIComponent(text)}" target="_blank" rel="noopener">X</a>
    <a href="https://bsky.app/intent/compose?text=${encodeURIComponent(text)}" target="_blank" rel="noopener">Bluesky</a>
    <button type="button" id="aotyCopy">Copy link</button></div></div>`;
}
function aotyResults(d) {
  let html = '';
  if (d.michael && d.michael.length) {
    // same layout as the Favourites page (2025 etc.): ranked cards, number 1 across the top (Dec 2026)
    html += `<h2 class="voteh">My albums of ${d.year}</h2><p class="small"><a href="#aotyReaders">See what the readers voted for ↓</a></p>
      <ol class="favs ranked">${d.michael.map(a => `<li class="fav${Number(a.rank) === 1 ? ' top' : ''}">
      ${a.cover ? `<img src="${esc(thumb(a.cover))}" alt="Cover of ${esc(a.title)} by ${esc(a.artist)}" loading="lazy">` : '<div class="nocover"></div>'}
      <div><span class="rank">${a.rank}</span>
        ${a.bandId ? `<a class="artist" href="/band/${a.bandId}">${esc(a.artist)}</a>` : `<strong>${esc(a.artist)}</strong>`}
        <div class="title">${esc(a.title)}</div>
        ${a.note ? `<div class="meta">${esc(a.note)}</div>` : ''}
        ${a.readers ? `<span class="aotyalso">✓ Also picked in the readers' vote</span>` : ''}</div>
    </li>`).join('')}</ol>`;
  } else if (!d.owner && d.mineAt && new Date(d.serverNow) < new Date(d.mineAt)) html += `<p class="voteintro">My own albums of ${d.year} are being counted down on X, Bluesky and Instagram this morning – the full list goes up here at 12:20.</p>`;
  else if (d.owner) html += '<p class="votehidden">Your own list isn\'t on the site yet – send it to Claude and it\'ll be added.</p>';
  const res = d.results || [];
  html += `<div class="voteresh" id="aotyReaders"><h2 class="voteh">The readers' vote</h2><span class="muted small">${d.voters} ${d.voters === 1 ? 'person' : 'people'} nominated</span></div>`;
  if (!res.length) html += `<p class="muted">${d.singles ? 'Every album got one nomination each this year – thanks to everyone who took part!' : 'Nobody nominated anything this year.'}</p>`;
  else html += `<div class="votebars">${res.map((x, i) => `<div class="votebar">${x.cover ? `<img src="${esc(thumb(x.cover))}" alt="">` : '<span class="nocov sm">💿</span>'}
    <div class="b"><div class="l"><span>${i + 1}. ${esc(x.title)} <em>· ${esc(x.artist)}</em>${x.hidden ? ' <em>(hidden from visitors)</em>' : ''}</span><span>${x.votes}</span></div>
    <div class="track"><i style="width:${Math.max(4, Math.round(100 * x.votes / res[0].votes))}%" class="${i === 0 ? 'mine' : ''}"></i></div></div></div>`).join('')}</div>
    <p class="muted small">The number is how many people nominated each album.${d.singles ? ` Plus ${d.singles} more ${d.singles === 1 ? 'album' : 'albums'} with one nomination each.` : ''}</p>`;
  return html;
}

document.addEventListener('click', async e => {
  if (!aoty || $('aotyView').hidden) return;
  const pick = e.target.closest('[data-apick]'), rm = e.target.closest('[data-arm]');
  if (e.target.id === 'aotyPreview') { aotyPreview = !aotyPreview; showAoty(); return; }
  if (e.target.id === 'aotyEdit') { aotyEditing = true; drawAoty(); return; }
  if (pick) {
    const id = Number(pick.dataset.apick), a = aoty.albums.find(x => x.id === id);
    const i = aotyPicks.findIndex(p => p.id === id);
    if (i >= 0) aotyPicks.splice(i, 1); else if (a && aotyPicks.length < aoty.max) aotyPicks.push({ id: a.id, artist: a.artist, title: a.title });
    drawAoty(); return;
  }
  if (rm) { aotyPicks.splice(Number(rm.dataset.arm), 1); drawAoty(); return; }
  if (e.target.id === 'aotyCopy') { try { await navigator.clipboard.writeText('https://www.gigsintoon.co.uk/?page=aoty'); e.target.textContent = 'Copied ✓'; } catch { /* ignore */ } return; }
  if (e.target.id === 'aotySend' && aotyPicks.length) {
    e.target.disabled = true; e.target.textContent = 'Sending…';
    try {
      const r = await fetch('/api/aoty', { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ token: aotyToken(), picks: aotyPicks }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error || 'Your nominations could not be sent.');
      aoty = d; aotyPicks = (d.mine || []).slice(); aotyEditing = false; saveAotyToken(d.token);
      if (typeof countClick === 'function') countClick('aoty');
      drawAoty(); window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err) {
      e.target.disabled = false; e.target.textContent = 'Try again';
      const p = $('aotyErr'); if (p) { p.textContent = err.message; p.hidden = false; }
    }
  }
});
document.addEventListener('submit', e => {
  if (e.target.id !== 'aotyType') return;
  e.preventDefault();
  const artist = $('aotyArtist').value.trim(), title = $('aotyTitle').value.trim();
  if (!artist || !title || aotyPicks.length >= aoty.max) return;
  const low = (artist + '|' + title).toLowerCase();
  const site = aoty.albums.find(a => (a.artist + '|' + a.title).toLowerCase() === low);
  const p = site ? { id: site.id, artist: site.artist, title: site.title } : { artist, title };
  if (!aotyPicks.some(x => aotyKey(x) === aotyKey(p))) aotyPicks.push(p);
  drawAoty();
});
document.addEventListener('input', e => {
  if (e.target.id !== 'aotyFind') return;
  aotyFilter = e.target.value;
  const g = $('aotyGrid'); if (g) g.innerHTML = aotyGridHtml();
});

// Banner on the On this day page while nominations are open (and once the results are out)
(async () => {
  const b = document.getElementById('aotyBanner');
  if (!b) return;
  try {
    const d = await (await fetch('/api/aoty')).json();
    if (!d || !d.year || (!d.open && !d.resultsOut)) return;   // (finally still runs)
    b.innerHTML = d.resultsOut
      ? `<span class="vbicon">🏆</span><span class="vbtext"><b>Albums of ${d.year}:</b> the results are in!</span><span class="vbgo"><span class="long2">See them </span>›</span>`
      : `<span class="vbicon">💿</span><span class="vbtext"><b>Albums of ${d.year}:</b> <span class="long">what were your favourites? Nominate up to ${d.max}.</span><span class="short">pick your top ${d.max}</span></span><span class="vbgo"><span class="long2">Nominate </span>›</span>`;
    b.hidden = false; bannerShown();
    b.addEventListener('click', e => { if (!e.ctrlKey && !e.metaKey) { e.preventDefault(); showAoty(); } });
  } catch { /* no banner */ } finally { bannerDone(); }
})();
