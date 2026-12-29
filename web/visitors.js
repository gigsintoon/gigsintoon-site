// Moved out of visitors.html (25 Nov 2026) so the CSP can block inline scripts.
const $ = id => document.getElementById(id);
function esc(s) { return String(s ?? '').replace(/[&<>"']/g, c => ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[c])); }
const TZ_COUNTRY = { 'Europe/London': 'UK', 'Europe/Dublin': 'Ireland', 'Europe/Belfast': 'UK', 'America/New_York': 'USA (East)', 'America/Chicago': 'USA (Central)',
  'America/Denver': 'USA (Mountain)', 'America/Los_Angeles': 'USA (West)', 'America/Phoenix': 'USA (Arizona)', 'America/Toronto': 'Canada (East)', 'America/Vancouver': 'Canada (West)',
  'Australia/Sydney': 'Australia (Sydney)', 'Australia/Melbourne': 'Australia (Melbourne)', 'Australia/Brisbane': 'Australia (Brisbane)', 'Australia/Perth': 'Australia (Perth)',
  'Pacific/Auckland': 'New Zealand', 'Europe/Paris': 'France', 'Europe/Berlin': 'Germany', 'Europe/Madrid': 'Spain', 'Europe/Rome': 'Italy', 'Europe/Amsterdam': 'Netherlands',
  'Europe/Brussels': 'Belgium', 'Europe/Stockholm': 'Sweden', 'Europe/Oslo': 'Norway', 'Europe/Copenhagen': 'Denmark', 'Europe/Helsinki': 'Finland', 'Europe/Warsaw': 'Poland',
  'Europe/Lisbon': 'Portugal', 'Europe/Zurich': 'Switzerland', 'Europe/Vienna': 'Austria', 'Europe/Prague': 'Czechia', 'Asia/Tokyo': 'Japan', 'Asia/Kolkata': 'India',
  'Asia/Singapore': 'Singapore', 'America/Sao_Paulo': 'Brazil', 'America/Mexico_City': 'Mexico', 'Africa/Johannesburg': 'South Africa' };
function placeName(tz) {
  if (!tz || tz === 'Unknown') return 'Unknown';
  if (TZ_COUNTRY[tz]) return TZ_COUNTRY[tz];
  const parts = tz.split('/'); return parts.slice(1).join(' / ').replace(/_/g, ' ') + ' (' + parts[0] + ')';
}
function places(rows) {
  return rows.length ? '<ol>' + rows.map(r => `<li>${esc(placeName(r.Place))} <span class="muted">${r.Views}</span></li>`).join('') + '</ol>' : '<p class="muted">None yet - this started counting on 13 Nov 2026.</p>';
}
function week7(rows) {
  const by = {}; rows.forEach(r => { by[r.ViewDate.slice(0, 10)] = r.Visits ?? r.Views; });   // visits (17 Dec 2026), page views only before visits were counted
  const days = []; const now = new Date(new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/London' }).format(new Date()));
  for (let i = 6; i >= 0; i--) { const d = new Date(now); d.setUTCDate(d.getUTCDate() - i); const k = d.toISOString().slice(0, 10);
    days.push({ k, n: by[k] || 0, label: d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', timeZone: 'UTC' }) }); }
  const max = Math.max(1, ...days.map(d => d.n));
  return `<div class="w7">${days.map(d => `<div class="w7d"><span class="w7n">${d.n}</span><div class="w7b"><i style="height:${Math.round(d.n / max * 100)}%"></i></div><span class="w7l">${d.label}</span></div>`).join('')}</div>`;
}
function guessBlock(g, today, when = 'today') {
  if (!g) return '';
  const t = g.today, ppl = n => n === 1 ? '1 person' : n + ' people';
  const todayLine = `<p><b>${ppl(t.correct)}</b> got ${when}'s cover right <span class="muted">· ${t.tries} guess${t.tries === 1 ? '' : 'es'} made · ${t.named} added their name to the board</span></p>`;
  if (today) return `<h3>Guess the cover ${when}</h3>${todayLine}`;
  const days7 = (g.last7 || []).filter(d => d.tries).map(d => `<li>${new Date(d.day + 'T00:00:00Z').toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', timeZone: 'UTC' })} <span class="muted">${ppl(d.correct)} right · ${d.tries} guess${d.tries === 1 ? "" : "es"}</span></li>`).join('');
  return `<h3>Guess the cover</h3>${todayLine}<p>In this period: <b>${ppl(g.period.correct)}</b> got it right <span class="muted">· ${g.period.tries} guesses over ${g.period.days} day${g.period.days === 1 ? '' : 's'}</span></p>${days7 ? '<ol>' + days7 + '</ol>' : ''}`;
}
// This week's vote: running totals (only Micky sees them while voting is open) – added 30 Nov 2026
async function loadVoteStats(days = 30) {
  const box = $('voteStats');
  if (!box) return;
  try {
    const d = await fetch('/api/vote?results=1', { cache: 'no-store' }).then(r => r.ok ? r.json() : null);
    if (!d || !d.entries || !d.entries.length) { box.innerHTML = ''; return; }
    const word = { Album: 'Albums', Single: 'Singles', EP: 'EPs' }[d.type] || 'Releases';
    const byId = Object.fromEntries(d.entries.map(e => [e.ReleaseId, e]));
    const res = d.results || [], total = d.total || 0;
    // today / yesterday per entry (owner only, from the API's byDay) – 22 Dec 2026
    const dayKey = days === 'yesterday' ? 'yesterday' : 'today', dayWord = days === 'yesterday' ? 'yesterday' : 'today';
    const dayMap = (d.byDay && d.byDay[dayKey]) || {}, dayTotal = Object.values(dayMap).reduce((a, b) => a + b, 0);
    const rows = res.map(r => { const e = byId[r.id] || {}; const n = dayMap[r.id] || 0; return `<li>${esc(e.Title || '')} <span class="muted">– ${esc(e.Artist || '')} · <b>${r.votes}</b> vote${r.votes === 1 ? '' : 's'} (${r.pct}%)${d.byDay ? ` · <b>${n}</b> ${dayWord}` : ''}</span></li>`; }).join('');
    box.innerHTML = `<h3>This week's vote – ${word} from ${d.year} <span class="muted small">(week ${d.weekNo}, ${d.open ? 'open until Saturday 6pm' : 'closed'})</span></h3>
      <p><b>${total}</b> vote${total === 1 ? '' : 's'} so far${d.byDay ? ` · <b>${dayTotal}</b> ${dayWord}` : ''}</p>${rows ? '<ol>' + rows + '</ol>' : '<p class="muted">No votes yet.</p>'}`;
  } catch { box.innerHTML = ''; }
}
// Albums of the year: nominations so far, with a link to the results (owner only) – added 7 Dec 2026
async function loadAotyStats(days = 30) {
  const box = $('aotyStats');
  if (!box) return;
  try {
    const d = await fetch('/api/aoty', { cache: 'no-store' }).then(r => r.ok ? r.json() : null);
    if (!d || !d.year || d.voters == null) { box.innerHTML = ''; return; }
    const closes = new Date(Date.parse(d.closesAt) - 60000).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'Europe/London' });
    // The days covered by the filter at the top (Today / Yesterday / 7 / 30 days…), as UK dates (Dec 2026)
    const ukd = t => new Date(t).toLocaleDateString('en-CA', { timeZone: 'Europe/London' });
    const inPeriod = new Set(days === 'yesterday' ? [ukd(Date.now() - 864e5)] : Array.from({ length: +days || 30 }, (_, i) => ukd(Date.now() - i * 864e5)));
    const when = days === 'yesterday' ? 'yesterday' : +days === 1 ? 'today' : `in the last ${days} days`;
    const rows = (d.byDay || []).filter(r => inPeriod.has(r.day));
    const people = rows.length, albums = rows.reduce((a, r) => a + r.n, 0), allPicks = d.picks || 0;
    box.innerHTML = `<h3>Albums of ${d.year} <span class="muted small">(${d.open ? 'nominations close ' + closes + ' at midnight' : 'nominations closed'})</span></h3>
      <p><b>${people}</b> ${people === 1 ? 'person has' : 'people have'} nominated ${when} <span class="muted">(${d.voters} in total)</span> ·
         <b>${albums}</b> album${albums === 1 ? '' : 's'} nominated ${when} <span class="muted">(${allPicks} in total)</span></p>
      ${albums ? `<p class="muted small">Nominated ${when}:</p><ol>${Object.entries(rows.flatMap(r => r.albums || []).reduce((m, a) => (m[a] = (m[a] || 0) + 1, m), {}))
          .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([a, c]) => `<li>${esc(a)}${c > 1 ? ` <span class="muted">× ${c}</span>` : ''}</li>`).join('')}</ol>` : ''}
      <p><a href="/?page=aoty&results=1">See the results so far ›</a> <span class="muted small">(only you can see them until 31 Dec)</span></p>`;
  } catch { box.innerHTML = ''; }
}
// What Surprise me landed on (added 30 Nov 2026)
// When people visit (added 16 Dec 2026): visits by hour of the day (UK time) and a weekday × hour grid
function hoursBlock(h, when) {
  if (!h || !h.days) return `<h3>When people visit</h3><p class="muted">Times are counted from 16 December 2026 – check back after a few days.</p>`;
  const by = h.byHour, max = Math.max(1, ...by), total = by.reduce((a, b) => a + b, 0);
  if (!total) return `<h3>When people visit</h3><p class="muted">No visits timed ${esc(when)}.</p>`;
  const lbl = i => (i % 12 || 12) + (i < 12 ? 'am' : 'pm');
  const bars = by.map((v, i) => `<div class="hbar" title="${lbl(i)}–${lbl((i + 1) % 24)}: ${v} visit${v === 1 ? '' : 's'}"><span style="height:${Math.round(v / max * 100)}%"></span><i>${i % 3 === 0 ? lbl(i) : ''}</i></div>`).join('');
  // busiest 3-hour stretch
  let bi = 0, bv = -1; for (let i = 0; i < 24; i++) { const v = by[i] + by[(i + 1) % 24] + by[(i + 2) % 24]; if (v > bv) { bv = v; bi = i; } }
  const peak = by.indexOf(Math.max(...by));
  const days = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'], wk = h.byWeekdayHour, wmax = Math.max(1, ...wk.flat());
  const dayTot = wk.map(r => r.reduce((a, b) => a + b, 0)), bestDay = dayTot.indexOf(Math.max(...dayTot));
  const grid = `<table class="hgrid"><thead><tr><th></th>${by.map((_, i) => `<th>${i % 3 === 0 ? lbl(i) : ''}</th>`).join('')}<th>Total</th></tr></thead><tbody>${wk.map((r, d) => `<tr><th>${days[d]}</th>${r.map((v, i) => `<td title="${days[d]} ${lbl(i)}: ${v}" style="background:rgba(242,177,52,${v ? (0.15 + 0.85 * v / wmax).toFixed(2) : 0})">${v || ''}</td>`).join('')}<td><b>${dayTot[d]}</b></td></tr>`).join('')}</tbody></table>`;
  return `<h3>When people visit</h3>
    <p class="muted small">${total} visits ${esc(when)}, by the hour they arrived (UK time). Busiest hour: <b>${lbl(peak)}–${lbl((peak + 1) % 24)}</b> · busiest stretch: <b>${lbl(bi)}–${lbl((bi + 3) % 24)}</b>${h.days > 1 ? ` · busiest day: <b>${['Monday','Tuesday','Wednesday','Thursday','Friday','Saturday','Sunday'][bestDay]}</b>` : ''}.${h.days < 7 ? ' Times are counted from 16 December 2026, so this fills in over the next few weeks.' : ''}</p>
    <div class="hbars">${bars}</div>
    ${h.days > 1 ? `<h4>By day of the week</h4><div style="overflow-x:auto">${grid}</div>` : ''}`;
}

function surpriseBlock(list, when) {
  if (!list.length) return `<h3>Surprise me picks</h3><p class="muted">Nothing picked ${esc(when)} yet.</p>`;
  const d = x => new Date(x + 'T12:00:00Z').toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
  return `<h3>Surprise me picks <span class="muted small">(${list.reduce((a, r) => a + r.count, 0)} in total)</span></h3><ol>${list.map(r =>
    `<li>${esc(r.title)} <span class="muted">– ${esc(r.artist)}${r.year ? ' (' + r.year + ')' : ''} · ${d(r.day)}${r.count > 1 ? ' · ' + r.count + ' times' : ''}</span></li>`).join('')}</ol>`;
}
// ❤️ and "I was there" taps, day by day (added 7 Dec 2026). Taps that were taken back aren't listed.
function reactsBlock(list, when) {
  const head = '<h3>❤️ Loved and 🎟️ "I was there"</h3>';
  if (!list.length) return head + `<p class="muted">No taps ${esc(when)} yet.</p>`;
  const d = x => new Date(x + 'T12:00:00Z').toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
  const days = [...new Set(list.map(r => r.day))];
  const loves = list.filter(r => r.kind === 'rel').reduce((a, r) => a + r.count, 0), went = list.filter(r => r.kind === 'gig').reduce((a, r) => a + r.count, 0);
  return head + `<p class="muted small">${loves} ❤️ and ${went} "I was there" ${esc(when)}.</p>` + days.map(day => `<h4>${d(day)}</h4><ul>${list.filter(r => r.day === day).map(r =>
    `<li>${r.kind === 'rel' ? '❤️' : '🎟️'} ${r.link ? `<a href="${esc(r.link)}">${esc(r.label)}</a>` : esc(r.label)}${r.count > 1 ? ` <span class="muted">× ${r.count}</span>` : ''}</li>`).join('')}</ul>`).join('');
}
// Signed-in members and Ko-fi supporters (added 26 Dec 2026)
function membersBlock(m, when) {
  const head = '<h3>⭐ Members and supporters</h3>';
  if (!m || !m.people) return head + `<p class="muted">No signed-in members ${esc(when)}. (Visitor sign-in isn't open to visitors yet.)</p>`;
  const d = x => new Date(x + 'T12:00:00Z').toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
  return head + `<div class="tiles"><div><b>${m.people}</b><span>members visited</span></div><div><b>${m.supporters}</b><span>of them supporters</span></div><div><b>${m.visits}</b><span>member visits</span></div></div>`
    + (m.byDay.length > 1 ? `<p class="muted small">${m.byDay.map(x => `${d(x.day)}: ${x.members} member${x.members === 1 ? '' : 's'}${x.supporters ? ` (${x.supporters} ⭐)` : ''}`).join(' · ')}</p>` : '')
    + `<ol>${m.top.map(x => `<li>${x.supporter ? '⭐ ' : ''}${esc(x.name || 'Member')} <span class="muted">– ${x.visits} visit${x.visits === 1 ? '' : 's'}, ${x.views} page views${x.days > 1 ? `, on ${x.days} days` : ''} · last ${d(x.last)}</span></li>`).join('')}</ol>`;
}
// Faults in visitors' browsers (added 7 Dec 2026)
function errorsBlock(list, when) {
  const head = '<h3>Errors in visitors\' browsers</h3>';
  if (!list.length) return head + `<p class="muted">No errors ${esc(when)}. 👍</p>`;
  return head + `<p class="muted small">Ask Claude to look into any that keep happening.</p><ol>${list.map(e =>
    `<li><code>${esc(e.msg)}</code> <span class="muted">– ${e.count}×${e.src ? ' · ' + esc(e.src) + (e.line ? ':' + e.line : '') : ''} · page ${esc(e.page || '?')} · ${esc((e.browsers || []).join(', '))}</span></li>`).join('')}</ol>`;
}
// Automated / no-interaction loads (from 22 Dec 2026): kept out of the visitor numbers above, shown here so nothing is hidden
function autoBlock(v, when) {
  if (!v.auto) return '';
  const pl = (v.autoPlaces || []).slice(0, 5).map(p => `${esc(p.Place)} ${p.Views}`).join(' · ');
  return `<h3>Automated / no interaction ${esc(when)}</h3><p><b>${v.auto}</b> page loads where nobody scrolled, tapped, typed or stayed on the page, so they're not counted as visits above.${pl ? `<br><span class="muted small">Mostly from: ${pl}</span>` : ''}</p>`;
}
async function loadVisits(days = 30, attempt = 1) {
  $('visitBody').textContent = attempt > 1 ? 'Still loading – the database was asleep, waking it up…' : 'Loading…';
  try {
    const r = await fetch('/api/manage/visits?days=' + days);
    if (r.status === 401 || r.status === 403 || r.redirected) {   // signed out (sessions expire after a while)
      $('visitBody').innerHTML = 'You\'ve been signed out. <a href="/.auth/login/aad?post_login_redirect_uri=/admin/visitors">Sign in again</a> to see the numbers.';
      return;
    }
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const v = await r.json();
    const isY = days === 'yesterday', when = isY ? 'yesterday' : 'today';
    if (days === 1 || isY) {   // Today/Yesterday only fetches one day, so get the week separately for the 7-day strip and yesterday's figure
      const w = await fetch('/api/manage/visits?days=7').then(x => x.ok ? x.json() : null).catch(() => null);
      if (w) v.last7 = w.last7;
    }
    const total = v.byDay.reduce((s, d) => s + d.Views, 0), mob = v.byDay.reduce((s, d) => s + d.Mobile, 0);
    const vis = d => d.Visits ?? d.Views;   // charts show visits (Michael, 17 Dec 2026)
    const max = Math.max(1, ...v.byDay.map(vis));
    const bars = v.byDay.map(d => `<div class="vbar" title="${d.ViewDate.slice(0, 10)}: ${vis(d)} visits, ${d.Views} page views"><i style="height:${Math.round(vis(d) / max * 100)}%"></i></div>`).join('');
    const best = v.byDay.reduce((a, d) => vis(d) > (a ? vis(a) : 0) ? d : a, null);
    const list = (rows, k) => rows.length ? '<ol>' + rows.map(r => `<li>${esc(r[k] || '(direct)')}${r.Label ? ` <span class="muted">(${esc(r.Label)})</span>` : ''} <span class="muted">${r.Views}</span></li>`).join('') + '</ol>' : '<p class="muted">None yet.</p>';
    const today = days === 1 || isY;   // "Today"/"Yesterday" filter: one day's numbers (UK date), no averages or day-by-day bars
    const yd = new Date(Date.now() - (isY ? 2 : 1) * 864e5), yk = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/London' }).format(yd);
    const yest = (v.last7 || []).find(d => d.ViewDate.slice(0, 10) === yk);
    const tiles = today
      ? `<div class="tiles">${v.visits != null ? `<div><b>${v.visits}</b><span>visits ${when}</span></div>` : ''}<div><b>${total}</b><span>page views ${when}</span></div><div><b>${total ? Math.round(mob / total * 100) : 0}%</b><span>on phones</span></div>
           <div><b>${(v.pages || []).length}${(v.pages || []).length >= 20 ? "+" : ""}</b><span>different pages</span></div><div><b>${yest ? (yest.Visits ?? yest.Views) : 0}</b><span>visits ${isY ? 'the day before' : 'yesterday'}, for comparison</span></div></div>`
      : `<div class="tiles">${v.visits != null ? `<div><b>${v.visits}</b><span>visits</span></div>` : ''}<div><b>${total}</b><span>page views</span></div><div><b>${Math.round(v.byDay.reduce((s, d) => s + vis(d), 0) / Math.max(1, v.byDay.length))}</b><span>visits a day on average</span></div>
           <div><b>${total ? Math.round(mob / total * 100) : 0}%</b><span>on phones</span></div><div><b>${best ? vis(best) : 0}</b><span>visits on the busiest day${best ? ' · ' + new Date(best.ViewDate).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) : ''}</span></div></div>`;
    $('visitBody').innerHTML = total
      ? `${tiles}
         <h3>Visits in the last 7 days</h3>${week7(v.last7 || [])}
         ${today ? '' : `<h3>Visits every day in this period</h3><div class="vbars">${bars}</div>`}
         ${autoBlock(v, today ? when : 'in this period')}
         ${hoursBlock(v.hours, today ? when : 'in this period')}
         ${guessBlock(v.guess, today, when)}
         <div id="voteStats"></div>
         <div id="aotyStats"></div>
         <h3>Buttons pressed${today ? ' ' + when : ''}</h3>${(v.clicks || []).length ? '<ol>' + v.clicks.map(c => `<li>${esc(c.Name)} <span class="muted">${isY ? c.Count + ' yesterday' : today ? c.Today + ' today' : `${c.Count} in this period · ${c.Last7} in the last 7 days · ${c.Today} today`}</span></li>`).join('') + '</ol>' : `<p class="muted">Nobody has used Surprise me ${today ? when : 'in this period'}.</p>`}
         ${surpriseBlock(v.surprises || [], today ? when : 'in this period')}
         <div class="vcols"><div><h3>Pages</h3>${list(v.pages, 'Path')}</div><div><h3>Came from</h3>${list(v.refs.map(r => /^gigsintoon\.(com|net)$/.test(r.RefHost || '') ? { ...r, RefHost: 'typed ' + r.RefHost + ' (your own address)' } : r), 'RefHost')}</div>
           <div><h3>Where visitors are</h3>${places(v.places || [])}<p class="muted small">Worked out from each visitor's clock setting (time zone), so it's the region rather than an exact town.</p></div></div>
         ${membersBlock(v.members, today ? when : 'in this period')}
         ${reactsBlock(v.reacts || [], today ? when : 'in this period')}
         ${errorsBlock(v.errors || [], today ? when : 'in this period')}`
      // no visits yet (e.g. just after midnight): still show the basics – zero tiles, the last 7 days and the vote boxes (Dec 2026)
      : `<p class="muted">No visits counted ${today ? when : 'in this period'}${isY ? '' : ' yet'}.</p>${tiles}
         <h3>Visits in the last 7 days</h3>${week7(v.last7 || [])}
         <div id="voteStats"></div>
         <div id="aotyStats"></div>`;
    loadVoteStats(isY ? 'yesterday' : days);
    loadAotyStats(days);
  } catch {
    // Signed out? The site then sends the request off to the Microsoft sign-in page, which shows up here as a failed request.
    const me = await fetch('/api/me', { cache: 'no-store' }).then(x => x.json()).catch(() => null);
    if (me && !me.owner) {
      $('visitBody').innerHTML = 'You\'ve been signed out (sign-ins expire after a while). <a href="/.auth/login/aad?post_login_redirect_uri=/admin/visitors">Sign in again</a> to see the numbers.';
      return;
    }
    if (attempt < 3) return setTimeout(() => loadVisits(days, attempt + 1), 3000);   // first request after a quiet spell can time out
    $('visitBody').innerHTML = 'Couldn\'t load visitor numbers. <button type="button" class="ghost" id="visitRetry">Try again</button>';
    $('visitRetry').onclick = () => loadVisits(days);
  }
}
// The chosen period (7 days, 30 days…) is remembered on this browser for next time
function pickRange(d) {
  const b = document.querySelector(`#range [data-d="${d}"]`) || document.querySelector('#range [data-d="30"]');
  document.querySelectorAll('#range button').forEach(x => x.classList.toggle('on', x === b));
  try { localStorage.setItem('visitorsRange', b.dataset.d); } catch { /* ignore */ }
  loadVisits(b.dataset.d === 'y' ? 'yesterday' : +b.dataset.d);
}
$('range').addEventListener('click', e => { const b = e.target.closest('[data-d]'); if (b) pickRange(b.dataset.d); });
let savedRange = '30';
try { savedRange = localStorage.getItem('visitorsRange') || '30'; } catch { /* ignore */ }
pickRange(savedRange);

// Micky's own visits: signed-in visits are never counted, and opening this page marks the device as his,
// so it stays uncounted after the sign-in runs out (e.g. on his phone). He can switch it back on here.
function showMe() {
  let off = false; try { off = localStorage.getItem('gigsNoCount') === '1'; } catch { /* ignore */ }
  $('meCount').innerHTML = off ? 'Your visits on this device aren\'t counted. <button class="linkbtn" id="meToggle">Count them again</button>'
    : 'Your visits on this device are being counted when you\'re signed out. <button class="linkbtn" id="meToggle">Stop counting this device</button>';
  $('meToggle').onclick = () => { try { if (off) localStorage.setItem('gigsNoCount', '0'); else localStorage.setItem('gigsNoCount', '1'); } catch { /* ignore */ } showMe(); };
}
try { if (localStorage.getItem('gigsNoCount') === null) localStorage.setItem('gigsNoCount', '1'); } catch { /* ignore */ }
showMe();
