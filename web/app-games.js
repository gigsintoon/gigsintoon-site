// Gigs in toon front end, part 3 of 5: Guess the Cover and favourite albums.
// The five app*.js files share one global scope and load in order (index.html): core, pages, games, search, then app.js.
// Guess the cover – a new one every day
const MONTH_NAMES = MONTHS;
async function showGuess() {
  showOnly('guessView');
  nav('/?page=guess');
  setMeta('Guess the Cover', 'A daily music quiz: guess the album from a blurred cover.');
  try {
    const g = await api('guess');
    const daily = window._guessDaily = !/-W\d/.test(g.week || '');            // weekly until 15 Nov 2026, daily after
    const T = daily ? { now: 'today', The: "Today's", the: "today's", last: 'Yesterday', next: 'A new cover every day at midnight – today\'s winners are announced on our socials at 11pm.' }
                    : { now: 'this week', The: "This week's", the: "this week's", last: 'Last week', next: 'A new cover every Monday.' };
    const what = TYPE_WORD[g.type] || 'a release';
    const last = g.lastWeek;   // (yesterday's, since the switch to daily)
    const h = g.hints || {};
    // Each wrong guess sharpens the picture and unlocks another clue
    const BLUR = [14, 10, 7, 4.5, 2.5];
    const CLUES = [
      `It's ${what} from <b>${g.year}</b>, by a band beginning with <b>${esc(g.letter)}</b>.`,
      `It came out in <b>${MONTH_NAMES[(h.month || 1) - 1]}</b>.`,
      `The title has <b>${h.titleWords}</b> word${h.titleWords === 1 ? '' : 's'} and starts with <b>${esc(h.titleLetter)}</b>.`,
      `The band name has <b>${h.bandWords}</b> word${h.bandWords === 1 ? '' : 's'}.`,
      `Last chance – the picture's nearly clear now!`];
    let wrong = 0, token = g.token;
    $('guessBody').innerHTML = `
      <div class="guess">
        <div class="gcover"><img src="/api/teaser/${g.id}?b=${BLUR[0]}" alt="${T.The} mystery cover"></div>
        <div class="gside">
          <p class="lead">Can you name ${T.the} mystery cover? Guess the band or the title.</p>
          <ul id="clues" class="clues"><li>${CLUES[0]}</li></ul>
          <form id="guessForm" class="gform"><input name="guess" aria-label="Your guess: band or title" placeholder="Band or title…" autocomplete="off" maxlength="120" required>
            <button class="btn" type="submit">Guess</button></form>
          <p id="guessResult" class="muted" role="status">${g.tally.tries ? `${g.tally.correct} of ${g.tally.tries} guesses right so far ${T.now}.` : `Be the first to have a go ${T.now}!`}</p>
          <p class="muted" style="font-size:14px">Every wrong guess makes the cover a bit clearer and gives you another clue. ${T.next}</p>
          <button id="giveUp" type="button" class="ghost" hidden>I give up – show me</button>
          <div id="boardJoin"></div>
        </div>
      </div>
      <div id="gstreak"></div>
      <section class="board"><h2>${T.The} leaderboard</h2>
        <p class="muted" style="font-size:14px">Fewest guesses wins; time from opening the page breaks a tie. Adding your name is optional.</p>
        <div id="board">${boardHtml(g.board, g.admin)}</div></section>
      ${daily ? `<section class="board league"><h2>🏆 League</h2>
        <div class="years"><button type="button" class="yearbtn on" data-league="week">This week</button><button type="button" class="yearbtn" data-league="month">This month</button></div>
        <p class="muted" style="font-size:14px">Points from each day's leaderboard: 10 for first, then 8, 6, 5, 4, 3 and 2, and 1 point for everyone else who gets it and adds their name. Use the same name each day!</p>
        <div id="leagueBody"><p class="muted">Loading…</p></div></section>` : ''}
      ${g.lastBoard && g.lastBoard.length ? `<p class="muted">${T.last}'s winner${g.lastBoard.length > 1 ? 's' : ''}: ${g.lastBoard.map((e, i) => `${['🥇', '🥈', '🥉'][i]} <b>${esc(e.name)}</b> (${e.guesses} guess${e.guesses === 1 ? '' : 'es'}, ${fmtTime(e.ms)})`).join(' &nbsp; ')}${g.lastCount > g.lastBoard.length ? ` &nbsp;and ${g.lastCount - g.lastBoard.length} more` : ''}</p>` : ''}
      ${last && last.tally.tries ? `<h2>${T.last}'s answer</h2>
        <div class="fav"><img src="${esc(thumb(last.cover))}" alt="" loading="lazy"><div><button class="artist" data-band="${last.bandId}">${esc(last.artist)}</button>
        <div class="title">${esc(last.title)} (${last.year})</div><div class="meta">${last.tally.correct} of ${last.tally.tries} guessed it</div></div></div>` : ''}`;
    window._guessDay = g.day;
    if (daily) { streakBox(g.day); loadLeague('week'); }
    const img = document.querySelector('.gcover img');
    BLUR.slice(1).forEach(b => { const p = new Image(); p.src = `/api/teaser/${g.id}?b=${b}`; });
    let done = false;   // stops a double tap/second submit revealing twice (Safari error, 12 Dec 2026)
    const started = Date.now();
    const reveal = (a, text, won) => {
      if (done) return; done = true;
      img.src = a.cover; document.querySelector('.gcover').classList.add('revealed');
      $('guessResult').innerHTML = `${text} <b>${esc(a.artist)} – ${esc(a.title)}</b> (${a.year}). <a href="/day/${String(a.month).padStart(2, '0')}-${String(a.day).padStart(2, '0')}">See it on its day</a>${a.bandId ? ` · <a href="/band/${a.bandId}">More from ${esc(a.artist)}</a>` : ''}
        <p class="discover">🎧 New to you? Why not give it a listen today!</p>${a.releaseId ? `<div class="listen" data-rid="${a.releaseId}" hidden></div>` : ''}`;
      $('guessForm')?.remove(); $('giveUp')?.remove();
      if (daily) { recordPlay(g.day, won, wrong + (won ? 1 : 0)); streakBox(g.day); }
      shareButton(won, wrong, Date.now() - started, daily);
    };
    $('guessForm').addEventListener('submit', async e => {
      e.preventDefault();
      if (done) return;
      const r = await fetch('/api/guess', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ guess: e.target.guess.value, token }) }).then(x => x.json());
      if (r.token) token = r.token;
      if (r.correct) {
        reveal(r.answer, wrong ? `🎉 Got it in ${wrong + 1}!` : '🎉 First time – spot on!', true);
        if (r.win) joinBoard(r);
        return;
      }
      wrong++;
      img.src = `/api/teaser/${g.id}?b=${BLUR[Math.min(wrong, BLUR.length - 1)]}`;
      if (CLUES[wrong]) $('clues').insertAdjacentHTML('beforeend', `<li class="new">${CLUES[wrong]}</li>`);
      $('guessResult').textContent = `Not quite – have another go! (${wrong} wrong guess${wrong === 1 ? '' : 'es'})`;
      if (wrong >= 3) $('giveUp').hidden = false;
      e.target.guess.select();
    });
    $('giveUp').addEventListener('click', async () => {
      const r = await fetch('/api/guess', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ giveUp: true, token }) }).then(x => x.json());
      if (r.answer) reveal(r.answer, 'It was', false);
    });
  } catch (e) { $('guessBody').innerHTML = `<p class="muted">${esc(e.message)}</p>`; }
}
// Share your result without giving the answer away (Michael, 13 Dec 2026), Wordle-style:
// 🟥 per wrong guess, 🟩 for the right one (or ❌ if you gave up), the time, and the link.
function shareButton(won, wrong, ms, daily) {
  const d = new Date(), when = daily ? `${d.getDate()} ${MONTHS[d.getMonth()].slice(0, 3)}` : 'this week';
  const grid = '🟥'.repeat(Math.min(wrong, 8)) + (won ? '🟩' : '❌');
  const line = won ? `Got it in ${wrong + 1} guess${wrong ? 'es' : ''} ⏱ ${fmtTime(ms)}` : `Beaten after ${wrong} guesses`;
  const st = daily ? guessStreaks(window._guessDay || new Date().toISOString().slice(0, 10)) : null;
  const text = `🎵 Guess the Cover – ${when}\n${grid}\n${line}${st && st.streak > 1 ? `\n🔥 ${st.streak}-day streak` : ''}\nCan you beat me? 👉 www.gigsintoon.co.uk/guess`;
  $('guessResult').insertAdjacentHTML('afterend', `<div class="gshare"><button type="button" class="btn" id="shareGuess">📤 Share my result</button>
    <span id="shareMsg" class="muted" role="status"></span></div>`);
  $('shareGuess').addEventListener('click', async () => {
    try {
      if (navigator.share) { await navigator.share({ text }); return; }
      await navigator.clipboard.writeText(text); $('shareMsg').textContent = 'Copied – paste it anywhere!';
    } catch (e) { if (e && e.name !== 'AbortError') $('shareMsg').textContent = 'Couldn\'t share – try copying instead.'; }
  });
}
function fmtTime(ms) { const s = Math.round(ms / 1000); return s < 60 ? `${s}s` : s < 3600 ? `${Math.floor(s / 60)}m ${String(s % 60).padStart(2, '0')}s` : `${Math.floor(s / 3600)}h ${Math.floor(s / 60) % 60}m`; }
function boardHtml(list, admin) {
  if (!list || !list.length) return '<p class="empty">No one on the board yet – be the first!</p>';
  return `<ol class="lb">${list.map((e, i) => `<li><span class="lbn">${i < 3 ? ['🥇', '🥈', '🥉'][i] : i + 1}</span><b>${esc(e.name)}</b>
    <span class="lbs">${e.guesses} guess${e.guesses === 1 ? '' : 'es'} · ${fmtTime(e.ms)}</span>${admin ? ` <button class="ghost lbx" data-lbx="${esc(e.id)}" title="Remove">✕</button>` : ''}</li>`).join('')}</ol>`;
}
function joinBoard(r) {
  $('boardJoin').innerHTML = `<form id="boardForm" class="gform lbform">
      <p>You got it in <b>${r.guesses}</b> guess${r.guesses === 1 ? '' : 'es'} and <b>${fmtTime(r.ms)}</b>. Add your name to the leaderboard?</p>
      ${window._guessDaily ? '<p class="muted" style="font-size:13px">Today\'s winners may be shown by name on our socials (X, Bluesky, Instagram) at 11pm.</p>' : ''}
      <input name="name" placeholder="Your name" maxlength="24" autocomplete="nickname" required>
      <button class="btn" type="submit">Add me</button>
      <p id="boardMsg" class="muted" role="status"></p></form>`;
  $('boardForm').addEventListener('submit', async e => {
    e.preventDefault();
    const res = await fetch('/api/guess', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ board: true, name: e.target.name.value, win: r.win }) }).then(x => x.json());
    if (!res.ok) { $('boardMsg').textContent = res.error || 'Something went wrong.'; return; }
    $('board').innerHTML = boardHtml(res.board);
    $('boardJoin').innerHTML = `<p>🏆 You're <b>${ordinal(res.place)}</b> of ${res.of} ${window._guessDaily ? 'today' : 'this week'}!</p>`;
  });
}
document.addEventListener('click', async e => {
  const x = e.target.closest('[data-lbx]');
  if (!x) return;
  const res = await fetch('/api/guess', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ board: true, remove: x.dataset.lbx }) }).then(r => r.json());
  if (res.ok) $('board').innerHTML = boardHtml(res.board, true);
});

// Favourite albums by year, plus what's coming up
async function showFavourites(year) {
  showOnly('favView');
  nav(year ? `/?page=favourites&year=${year}` : '/?page=favourites');
  setMeta(year ? `Albums of the year ${year}` : 'Albums of the year', 'My favourite albums of each year, ranked.');
  $('favBody').innerHTML = '<p class="muted">Loading…</p>';
  try {
    const fav = await api('favourites');
    const upcoming = fav.upcoming;
    const thisYear = new Date().getFullYear();
    const years = fav.years.filter(y => y.year <= thisYear);   // future years stay hidden until they arrive
    const pick = years.find(y => String(y.year) === String(year)) || years.find(y => y.kind !== 'upcoming' && (y.albums || []).length) || years[0]   // the latest year with a list (2026 from 1 Jan 2027);
    $('favYears').innerHTML = years.map(y =>
      `<button type="button" class="yearbtn${y === pick ? ' on' : ''}" data-favyear="${y.year}">${y.year}${y.kind === 'upcoming' ? ' (upcoming)' : ''}</button>`).join('');
    const title = pick.kind !== 'upcoming' && !pick.ranked && !/particular order/i.test(pick.title)
      ? `${pick.title} in no particular order` : pick.title;
    // readers' vote link beside the heading for years that had one (2026 onwards, Dec 2026)
    const readers = pick.kind !== 'upcoming' && pick.year >= 2026 ? `<a class="btn favreaders" href="/?page=aoty&to=readers">See the readers' vote →</a>` : '';
    let html = `<div class="favhead"><h2>${esc(title)}</h2>${readers}</div>${pick.note ? `<p class="muted">${esc(pick.note)}</p>` : ''}`;
    if (pick.kind === 'upcoming') {
      const later = upcoming.filter(r => r.ReleaseYear >= pick.year);
      html += later.length
        ? `<div class="grid">${later.map(r => releaseCard(r, { showDate: true })).join('')}</div>`
        : '<p class="empty">Nothing announced yet.</p>';
    } else {
      const list = (pick.albums || []);
      html += list.length ? favList(list, pick.ranked) : '';
      if (pick.extra) html += `<h3>${esc(pick.extra.heading)}</h3>` + favList(pick.extra.albums, false);
      const soon = upcoming.filter(r => r.ReleaseYear === pick.year);
      if (soon.length) html += `<h3>Still to come in ${pick.year}</h3><div class="grid">${soon.map(r => releaseCard(r, { showDate: true })).join('')}</div>`;
    }
    $('favBody').innerHTML = html;
  } catch (e) {
    $('favBody').innerHTML = `<p class="muted">${esc(e.message)}</p>`;
  }
}
// Followers' favourites page (split from Favourites, 22 Dec 2026): most-loved releases and the weekly vote's top 10
function showFollowersFavs() {
  showOnly('lovedView');
  nav('/?page=followers');
  setMeta("Followers' favourites", 'The releases Gigs in toon followers love most, and the weekly vote winners board.');
  showLoved(lovedPeriod);
  loadFavLeague();
}
async function loadFavLeague() {
  const box = $('favLeague'); if (!box) return;
  try {
    const r = await fetch('/api/vote?league=1', { headers: { Accept: 'application/json' } });
    if (!r.ok) { box.innerHTML = ''; return; }
    const rows = ((await r.json()).league || []).slice(0, 10);
    box.innerHTML = rows.length ? `<h2>Weekly vote: top 10</h2><p class="muted">3 points for a win, 1 for a tie. <a href="/?page=vote">See the full winners board and this week's vote ›</a></p>
      <ol class="loved">${rows.map((x, i) => `<li><span class="lrank">${i + 1}</span>
        ${x.CoverUrl ? `<img src="${esc(thumb(x.CoverUrl))}" alt="" loading="lazy" width="64" height="64">` : '<div class="nocover"></div>'}
        <div class="ltext"><button class="artist" data-band="${x.BandId}">${esc(x.Artist)}</button><div class="title">${esc(x.Title)}</div>
        <div class="meta">${x.won} ${x.won === 1 ? 'win' : 'wins'} · ${x.points} ${x.points === 1 ? 'point' : 'points'} · ${x.votes} ${x.votes === 1 ? 'vote' : 'votes'}</div></div></li>`).join('')}</ol>` : '';
  } catch { box.innerHTML = ''; }
}
// Followers' favourites: the releases with the most ❤️ (Dec 2026)
let lovedPeriod = 'month';
async function showLoved(period) {
  lovedPeriod = period;
  const box = $('lovedBox'); if (!box) return;
  const tabs = [['month', 'This month'], ['year', 'This year'], ['all', 'All time']].map(([k, l]) =>
    `<button type="button" class="yearbtn${k === period ? ' on' : ''}" data-loved="${k}" aria-pressed="${k === period}">${l}</button>`).join('');
  box.innerHTML = `<h2>Most loved releases</h2><p class="muted">The releases you've loved most – tap ❤️ on any release to add yours.</p><div class="years">${tabs}</div><div id="lovedList"><p class="muted">Loading…</p></div>`;
  try {
    const d = await api('reacts/top?period=' + period);
    $('lovedList').innerHTML = d.list.length
      ? `<ol class="loved">${d.list.map((r, i) => `<li><span class="lrank">${i + 1}</span>
          ${r.CoverUrl ? `<img src="${esc(thumb(r.CoverUrl))}" alt="" loading="lazy" width="64" height="64">` : '<div class="nocover"></div>'}
          <div class="ltext"><button class="artist" data-band="${r.BandId}">${esc(r.Artist)}</button><div class="title">${esc(r.Title)}</div><div class="meta">${esc(r.ReleaseType || '')} · ${r.ReleaseYear}</div></div>
          <button type="button" class="react heart" data-react="rel" data-id="${r.ReleaseId}" data-share="/day/${String(r.ReleaseDate || '').slice(5, 10)}" data-what="${esc(r.Title)} by ${esc(r.Artist)}" aria-pressed="false" aria-label="Love ${esc(r.Title)}">${HEART_SVG}<span class="rn">${r.Hearts}</span></button></li>`).join('')}</ol>`
      : `<p class="empty">No hearts yet ${period === 'month' ? 'this month' : period === 'year' ? 'this year' : ''} – tap ❤️ on any release to start the list.</p>`;
    d.list.forEach(r => { reactCounts.rel[r.ReleaseId] = r.Hearts; });
  } catch (e) { $('lovedList').innerHTML = `<p class="muted">${esc(e.message)}</p>`; }
}
document.addEventListener('click', e => { const b = e.target.closest('[data-loved]'); if (b) showLoved(b.dataset.loved); });

function favList(list, ranked) {
  return `<ol class="favs${ranked ? ' ranked' : ''}">${list.map(a => `<li class="fav${ranked && Number(a.rank) === 1 ? ' top' : ''}">
      ${a.cover ? `<img src="${esc(thumb(a.cover))}" alt="" loading="lazy">` : '<div class="nocover"></div>'}
      <div>${ranked && a.rank ? `<span class="rank">${a.rank}</span>` : ''}
        ${a.bandId ? `<button class="artist" data-band="${a.bandId}">${esc(a.artist)}</button>` : `<strong>${esc(a.artist)}</strong>`}
        <div class="title">${esc(a.title)}</div>
        ${a.note ? `<div class="meta">${esc(a.note)}</div>` : ''}</div>
    </li>`).join('')}</ol>`;
}

// Streaks (2 Jan 2027): kept on this browser for now; members' accounts can carry them across devices later.
// gstats = { "2027-01-02": { w: 1|0, n: guesses } }
function guessPlays() { try { return JSON.parse(localStorage.getItem('gstats') || '{}') || {}; } catch { return {}; } }
function recordPlay(day, won, n) {
  const p = guessPlays(); if (p[day]) return;
  p[day] = { w: won ? 1 : 0, n };
  const keys = Object.keys(p).sort(); while (keys.length > 400) delete p[keys.shift()];
  try { localStorage.setItem('gstats', JSON.stringify(p)); } catch { /* ignore */ }
}
function guessStreaks(today) {
  const p = guessPlays(), days = Object.keys(p).sort();
  const prev = k => new Date(new Date(k + 'T12:00:00Z').getTime() - 86400000).toISOString().slice(0, 10);
  let streak = 0, k = p[today] ? today : prev(today);
  while (p[k] && p[k].w) { streak++; k = prev(k); }
  let best = 0, run = 0, last = null;
  for (const d of days) { if (p[d].w && last && prev(d) === last && run) run++; else run = p[d].w ? 1 : 0; if (!p[d].w) run = 0; best = Math.max(best, run); last = d; }
  const wins = days.filter(d => p[d].w), avg = wins.length ? (wins.reduce((a, d) => a + (p[d].n || 1), 0) / wins.length) : 0;
  return { played: days.length, wins: wins.length, streak, best: Math.max(best, streak), avg };
}
function streakBox(today) {
  const el = $('gstreak'); if (!el) return;
  const s = guessStreaks(today);
  if (!s.played) { el.innerHTML = '<p class="muted" style="font-size:14px">🔥 Get it right on consecutive days to build a streak.</p>'; return; }
  el.innerHTML = `<div class="gstreak" aria-label="Your Guess the Cover stats on this device">
    <div><b>${s.streak}</b><span>day streak 🔥</span></div><div><b>${s.best}</b><span>best streak</span></div>
    <div><b>${s.played}</b><span>played</span></div><div><b>${s.played ? Math.round(100 * s.wins / s.played) : 0}%</b><span>got it</span></div>
    ${s.wins ? `<div><b>${s.avg.toFixed(1)}</b><span>avg guesses</span></div>` : ''}</div>`;
}
async function loadLeague(which) {
  const box = $('leagueBody'); if (!box) return;
  document.querySelectorAll('[data-league]').forEach(b => b.classList.toggle('on', b.dataset.league === which));
  try {
    const d = await fetch('/api/guess?league=' + which).then(r => r.json());
    const t = d.table || [];
    box.innerHTML = t.length ? `<ol class="lb">${t.map((e, i) => `<li><span class="lbn">${i < 3 ? ['🥇', '🥈', '🥉'][i] : i + 1}</span><b>${esc(e.name)}</b>
      <span class="lbs">${e.points} pt${e.points === 1 ? '' : 's'} · ${e.days} day${e.days === 1 ? '' : 's'}${e.wins ? ` · ${e.wins} win${e.wins === 1 ? '' : 's'}` : ''}</span></li>`).join('')}</ol>`
      : '<p class="empty">No points yet – get today\'s cover and add your name to get on the board!</p>';
  } catch { box.innerHTML = '<p class="muted">Couldn\'t load the league just now.</p>'; }
}
document.addEventListener('click', e => { const b = e.target.closest('[data-league]'); if (b) loadLeague(b.dataset.league); });
