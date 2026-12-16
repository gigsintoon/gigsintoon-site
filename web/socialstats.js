// Admin: weekly social stats (added 15 Dec 2026) – posts and how they did on X, Bluesky and Instagram (from Buffer),
// visits to the site and where they came from, and YouTube (from the weekly follower log).
const $ = id => document.getElementById(id);
function esc(s) { return String(s ?? '').replace(/[&<>"']/g, c => ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[c])); }
const P = [['x', 'X'], ['bluesky', 'Bluesky'], ['instagram', 'Instagram']];
const COL = { x: '#ececec', bluesky: '#4ea1ff', instagram: '#e1306c', youtube: '#ff3d3d', site: '#f2b134' };
const n = v => (v == null ? '–' : Number(v).toLocaleString('en-GB', { maximumFractionDigits: 1 }));
const range = sun => { const e = new Date(sun + 'T12:00:00Z'), s = new Date(e); s.setUTCDate(s.getUTCDate() - 6);
  const f = (d, o) => d.toLocaleDateString('en-GB', o); return `${f(s, { day: 'numeric', month: 'short' })} – ${f(e, { day: 'numeric', month: 'short', year: 'numeric' })}`; };
const short = sun => new Date(sun + 'T12:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
function diff(a, b) {
  if (a == null || b == null) return '';
  const d = a - b; if (!d) return '';
  return ` <span class="${d > 0 ? 'up' : 'down'}">${d > 0 ? '+' : ''}${Number(d).toLocaleString('en-GB', { maximumFractionDigits: 1 })}</span>`;
}
// The figure that best shows how many people saw the posts on each platform
const seen = (k, m) => !m ? null : k === 'x' ? m.impressions ?? null : k === 'instagram' ? (m.views ?? m.reach ?? null) : null;
const likes = m => m ? (m.reactions ?? null) : null;

function lineChart(weeks, series, title) {
  const w = weeks.slice().reverse();
  const pts = series.map(s => ({ ...s, vals: w.map(s.val) }));
  const all = pts.flatMap(s => s.vals).filter(v => v != null);
  if (w.length < 2 || !all.length) return '';
  const W = 760, H = 200, L = 56, R = 12, T = 12, B = 26, max = Math.max(...all, 1) * 1.08;
  const x = i => L + i * (W - L - R) / (w.length - 1), y = v => T + (H - T - B) * (1 - v / max);
  const lines = pts.map(s => { const p = s.vals.map((v, i) => v == null ? null : `${x(i).toFixed(1)},${y(v).toFixed(1)}`).filter(Boolean);
    return p.length > 1 ? `<polyline fill="none" stroke="${s.col}" stroke-width="2" points="${p.join(' ')}"/>` : (p.length ? `<circle cx="${p[0].split(',')[0]}" cy="${p[0].split(',')[1]}" r="3" fill="${s.col}"/>` : ''); }).join('');
  const ticks = [0, 0.5, 1].map(f => `<text x="${L - 6}" y="${y(max * f) + 4}" text-anchor="end" fill="#9aa0a6" font-size="11">${Math.round(max * f).toLocaleString('en-GB')}</text>`).join('');
  const labels = w.map((r, i) => (i === 0 || i === w.length - 1 || w.length <= 8) ? `<text x="${x(i)}" y="${H - 8}" text-anchor="middle" fill="#9aa0a6" font-size="11">${short(r.week)}</text>` : '').join('');
  const key = pts.map(s => `<span style="color:${s.col}">● ${esc(s.name)}</span>`).join(' &nbsp; ');
  return `<h3>${esc(title)}</h3><svg viewBox="0 0 ${W} ${H}" style="width:100%;max-width:${W}px">${ticks}${lines}${labels}</svg><p class="small">${key}</p>`;
}

// Most popular post of the week on each platform (16 Dec 2026): picked by likes + comments + reposts/shares/saves, then views
const STAT = [['reactions', 'likes'], ['comments', 'comments'], ['reposts', 'reposts'], ['shares', 'shares'], ['saves', 'saves'], ['impressions', 'impressions'], ['views', 'views'], ['reach', 'reached'], ['clicks', 'clicks']];
const statLine = t => STAT.filter(([k]) => t[k] != null).map(([k, l]) => `<span><b>${n(t[k])}</b> ${l}</span>`).join('');
const when = at => at ? new Date(at).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' }) : '';
function bestCards(w) {
  if (!w || !w.best) return '';
  const cards = P.filter(([k]) => w.best[k]).map(([k, t]) => { const b = w.best[k];
    return `<div class="bestcard" style="border-color:${COL[k]}">${b.image ? `<img src="${esc(b.image)}" alt="" loading="lazy">` : ''}<div><div class="bp" style="color:${COL[k]}">${t} · ${esc(when(b.at))}</div>
      <p>${esc(b.text).replace(/\n+/g, ' ').slice(0, 200)}${b.text && b.text.length > 200 ? '…' : ''}</p><div class="bstats">${statLine(b)}</div>${b.link ? `<a href="${esc(b.link)}" target="_blank" rel="noopener">Open the post ↗</a>` : ''}</div></div>`; }).join('');
  const yt = w.ytWeek && w.ytWeek.top;
  const ytCard = yt ? `<div class="bestcard" style="border-color:${COL.youtube}"><img src="https://i.ytimg.com/vi/${esc(yt.id)}/mqdefault.jpg" alt="" loading="lazy"><div><div class="bp" style="color:${COL.youtube}">YouTube · most watched this week</div>
      <p>${esc(yt.title)}</p><div class="bstats"><span><b>+${n(yt.gained)}</b> views this week</span><span><b>${n(yt.views)}</b> views in all</span>${yt.likes != null ? `<span><b>${n(yt.likes)}</b> likes</span>` : ''}${yt.comments ? `<span><b>${n(yt.comments)}</b> comments</span>` : ''}</div><a href="https://youtu.be/${esc(yt.id)}" target="_blank" rel="noopener">Watch on YouTube ↗</a></div></div>` : '';
  return `<h3>Most popular posts · ${esc(range(w.week))}</h3><div class="bestgrid">${cards}${ytCard}</div>`;
}
const bestCell = (w, k) => { const b = w.best && w.best[k]; if (!b) return '<td>–</td>';
  return `<td class="bestcell">${b.link ? `<a href="${esc(b.link)}" target="_blank" rel="noopener">` : ''}${esc(b.text.replace(/\n+/g, ' ').slice(0, 60))}…${b.link ? '</a>' : ''}<br><span class="muted small">${STAT.filter(([x]) => b[x] != null && ['reactions', 'comments', 'reposts', 'shares', 'impressions', 'views'].includes(x)).map(([x, l]) => n(b[x]) + ' ' + l).join(' · ')}</span></td>`; };

const ICON = { x: 'M18.9 2H22l-7.6 8.7L23 22h-6.8l-5.3-6.9L4.8 22H1.7l8.1-9.3L1 2h7l4.8 6.3L18.9 2zm-1.2 18h1.9L6.4 3.9H4.4L17.7 20z', instagram: 'M12 7a5 5 0 1 0 0 10 5 5 0 0 0 0-10zm0 8.2a3.2 3.2 0 1 1 0-6.4 3.2 3.2 0 0 1 0 6.4zM17.3 5.5a1.2 1.2 0 1 0 0 2.4 1.2 1.2 0 0 0 0-2.4zM12 2c-2.7 0-3 0-4.1.1C4.3 2.2 2.2 4.3 2.1 7.9 2 9 2 9.3 2 12s0 3 .1 4.1c.1 3.6 2.2 5.7 5.8 5.8 1.1.1 1.4.1 4.1.1s3 0 4.1-.1c3.6-.1 5.7-2.2 5.8-5.8.1-1.1.1-1.4.1-4.1s0-3-.1-4.1c-.1-3.6-2.2-5.7-5.8-5.8C15 2 14.7 2 12 2zm0 1.8c2.7 0 3 0 4 .1 2.6.1 3.9 1.4 4 4 .1 1 .1 1.3.1 4s0 3-.1 4c-.1 2.6-1.4 3.9-4 4-1 .1-1.3.1-4 .1s-3 0-4-.1c-2.6-.1-3.9-1.4-4-4-.1-1-.1-1.3-.1-4s0-3 .1-4c.1-2.6 1.4-3.9 4-4 1-.1 1.3-.1 4-.1z', bluesky: 'M5.2 3.3C7.7 5.2 10.4 9 11.4 11c1-2 3.7-5.8 6.2-7.7 1.8-1.4 4.8-2.4 4.8 1 0 .7-.4 5.7-.6 6.5-.8 2.8-3.6 3.5-6.1 3.1 4.4.8 5.5 3.2 3.1 5.7-4.6 4.7-6.6-1.2-7.1-2.7l-.3-.8-.3.8c-.5 1.5-2.5 7.4-7.1 2.7-2.4-2.5-1.3-4.9 3.1-5.7-2.5.4-5.3-.3-6.1-3.1-.2-.8-.6-5.8-.6-6.5 0-3.4 3-2.4 4.8-1z', youtube: 'M23.5 6.2a3 3 0 0 0-2.1-2.1C19.5 3.6 12 3.6 12 3.6s-7.5 0-9.4.5A3 3 0 0 0 .5 6.2 31 31 0 0 0 0 12a31 31 0 0 0 .5 5.8 3 3 0 0 0 2.1 2.1c1.9.5 9.4.5 9.4.5s7.5 0 9.4-.5a3 3 0 0 0 2.1-2.1A31 31 0 0 0 24 12a31 31 0 0 0-.5-5.8zM9.6 15.6V8.4l6.3 3.6-6.3 3.6z',
  site: 'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm6.9 6h-2.9a15.7 15.7 0 0 0-1.4-3.6A8 8 0 0 1 18.9 8zM12 4c.8 1.2 1.5 2.5 1.9 4h-3.8c.4-1.5 1.1-2.8 1.9-4zM4.3 14a8 8 0 0 1 0-4h3.4a16.5 16.5 0 0 0 0 4H4.3zm.8 2h2.9c.3 1.3.8 2.5 1.4 3.6A8 8 0 0 1 5.1 16zM8 8H5.1a8 8 0 0 1 4.3-3.6C8.8 5.5 8.3 6.7 8 8zm4 12c-.8-1.2-1.5-2.5-1.9-4h3.8c-.4 1.5-1.1 2.8-1.9 4zm2.3-6H9.7a14.7 14.7 0 0 1 0-4h4.6a14.7 14.7 0 0 1 0 4zm.3 5.6c.6-1.1 1.1-2.3 1.4-3.6h2.9a8 8 0 0 1-4.3 3.6zm1.7-5.6a16.5 16.5 0 0 0 0-4h3.4a8 8 0 0 1 0 4h-3.4z' };
const icon = k => `<svg class="ssicon" viewBox="0 0 24 24" aria-hidden="true" style="fill:${COL[k] || '#ccc'}"><path d="${ICON[k]}"/></svg>`;

// YouTube week by week (16 Dec 2026): subscribers, views, videos, and the most watched video of the week
function youtubeTable(weeks, ytGain) {
  const rows = weeks.filter(w => w.youtube || w.ytWeek);
  if (!rows.length) return '';
  const body = rows.map((w, i) => { const p = rows[i + 1] || {}; const y = w.youtube || {}, py = p.youtube || {}; const t = w.ytWeek && w.ytWeek.top;
    const nv = w.ytWeek && w.ytWeek.newVideos && w.ytWeek.newVideos.length;
    return `<tr><td>${short(w.week)}</td><td>${n(y.subscribers)}${diff(y.subscribers, py.subscribers)}</td><td>${n(y.views)}</td><td>${n(ytGain(w, 'views'))}</td><td>${n(y.videos)}${nv ? ` <span class="up">+${nv} new</span>` : ''}</td>
      <td class="bestcell">${t ? `<ol style="margin:0;padding-left:18px">${(w.ytWeek.top5 && w.ytWeek.top5.length ? w.ytWeek.top5 : [t]).map(v => `<li><a href="https://youtu.be/${esc(v.id)}" target="_blank" rel="noopener">${esc(v.title)}</a> <span class="muted small">+${n(v.gained)} (${n(v.views)} in all${v.likes != null ? ` · ${n(v.likes)} 👍` : ''}${v.comments ? ` · ${n(v.comments)} 💬` : ''})</span></li>`).join('')}</ol>` : (w.ytWeek && !w.ytWeek.compared ? '<span class="muted small">Starts from the next weekly reading</span>' : '–')}</td></tr>`; }).join('');
  const mv = (rows.find(w => w.ytWeek && w.ytWeek.mostViewed && w.ytWeek.mostViewed.length) || {}).ytWeek;
  return `<h3 id="ss-youtube" class="ssh" style="color:${COL.youtube}">${icon('youtube')} YouTube</h3><div style="overflow-x:auto"><table class="foltable"><thead><tr><th>Week ending</th><th>Subscribers</th><th>Total views</th><th>Views gained</th><th>Videos</th><th>Top 5 videos that week</th></tr></thead><tbody>${body}</tbody></table></div>
    ${mv ? `<h4 style="margin:14px 0 6px">Most viewed videos of all time</h4><ol style="margin:0;padding-left:22px">${mv.mostViewed.map(v => `<li style="margin:3px 0"><a href="https://youtu.be/${esc(v.id)}" target="_blank" rel="noopener">${esc(v.title)}</a> <span class="muted small">${n(v.views)} views${v.likes != null ? ` · ${n(v.likes)} 👍` : ''}${v.comments ? ` · ${n(v.comments)} 💬` : ''}</span></li>`).join('')}</ol>` : ''}`;
}

function platformTable(weeks, k, t) {
  const rows = weeks.filter(w => w[k]);
  if (!rows.length) return '';
  const cols = [['posts', 'Posts'], ['reactions', 'Likes'], ['comments', 'Comments'], ['reposts', 'Reposts'], ['shares', 'Shares'], ['saves', 'Saves'],
    ['impressions', 'Impressions'], ['views', 'Views'], ['reach', 'Reach'], ['clicks', 'Clicks'], ['engagementRate', 'Eng. %'], ['watchMinutes', 'Watch mins']]
    .filter(([c]) => rows.some(w => w[k][c] != null));
  const body = rows.map(w => `<tr><td>${short(w.week)}</td>${cols.map(([c]) => `<td>${n(w[k][c])}</td>`).join('')}<td>${n(w.site && w.site.arrivals && w.site.arrivals[k])}</td>${bestCell(w, k)}</tr>`).join('');
  return `<h3 id="ss-${k}" class="ssh" style="color:${COL[k]}">${icon(k)} ${esc(t)}</h3><div style="overflow-x:auto"><table class="foltable"><thead><tr><th>Week ending</th>${cols.map(([, h]) => `<th>${h}</th>`).join('')}<th title="Visits to the site that came from ${esc(t)}">Site visits from ${esc(t)}</th><th>Most popular post</th></tr></thead><tbody>${body}</tbody></table></div>`;
}

async function load() {
  try {
    const r = await fetch('/api/manage/social-stats', { cache: 'no-store' });
    if (r.status === 401 || r.status === 403 || r.redirected) { $('ssBody').innerHTML = 'You\'ve been signed out. <a href="/.auth/login/aad?post_login_redirect_uri=/admin/social">Sign in again</a>.'; return; }
    const { weeks } = await r.json();
    const withPosts = weeks.filter(w => P.some(([k]) => w[k]));
    if (!withPosts.length) { $('ssBody').innerHTML = '<p>No weeks recorded yet – the first ones are added from Buffer shortly.</p>'; return; }
    const latest = withPosts[0], prev = withPosts[1] || {};
    // YouTube: views and subscribers gained come from the change since the week before
    const yt = weeks.filter(w => w.youtube);
    const ytGain = (w, f) => { const i = yt.indexOf(w); const p = yt[i + 1]; return w.youtube && p && p.youtube && w.youtube[f] != null && p.youtube[f] != null ? w.youtube[f] - p.youtube[f] : null; };

    const tile = (k, html) => `<a class="sstile" href="#ss-${k}">${icon(k)}${html}</a>`;
    const tiles = P.map(([k, t]) => { const m = latest[k], pm = prev[k];
      return tile(k, `<b>${n(m && m.posts)}</b><span>${t} posts${diff(m && m.posts, pm && pm.posts)}<br>${n(likes(m))} likes${diff(likes(m), likes(pm))}${seen(k, m) != null ? `<br>${n(seen(k, m))} ${k === 'x' ? 'impressions' : 'views'}${diff(seen(k, m), seen(k, pm))}` : ''}</span>`); }).join('')
      + (latest.youtube ? tile('youtube', `<b>${n(latest.youtube.subscribers)}</b><span>YouTube subscribers${diff(latest.youtube.subscribers, prev.youtube && prev.youtube.subscribers)}<br>${n(latest.youtube.views)} views${ytGain(latest, 'views') != null ? ` (+${n(ytGain(latest, 'views'))} this week)` : ''}</span>`) : '')
      + (latest.site ? tile('site', `<b>${n(latest.site.visits)}</b><span>Site visits${diff(latest.site.visits, prev.site && prev.site.visits)}<br>${n(latest.site.pageViews)} page views</span>`) : '');

    const totalPosts = w => P.reduce((s, [k]) => s + ((w[k] && w[k].posts) || 0), 0);
    const totalLikes = w => P.reduce((s, [k]) => s + ((w[k] && w[k].reactions) || 0), 0);
    const summary = withPosts.map((w, i) => { const p = withPosts[i + 1] || {};
      return `<tr><td>${esc(range(w.week))}</td><td>${n(totalPosts(w))}${p.week ? diff(totalPosts(w), totalPosts(p)) : ''}</td><td>${n(totalLikes(w))}${p.week ? diff(totalLikes(w), totalLikes(p)) : ''}</td><td>${n(w.x && w.x.impressions)}</td><td>${n(w.instagram && (w.instagram.views ?? w.instagram.reach))}</td><td>${n(w.site && w.site.visits)}</td><td>${n(ytGain(w, 'views'))}</td></tr>`; }).join('');

    const top = latest.top && latest.top.length ? `<h3>Best posts that week</h3><ol class="small">${latest.top.map(t => `<li><b style="color:${COL[t.platform] || '#ccc'}">${esc((P.find(p => p[0] === t.platform) || [, t.platform])[1])}</b> – ${t.link ? `<a href="${esc(t.link)}" target="_blank" rel="noopener">${esc(t.text)}</a>` : esc(t.text)} <span class="muted">(${[t.reactions != null ? n(t.reactions) + ' likes' : '', t.views != null ? n(t.views) + ' views' : '', t.impressions != null ? n(t.impressions) + ' impressions' : ''].filter(Boolean).join(', ')})</span></li>`).join('')}</ol>` : '';

    const arrivals = latest.site && latest.site.arrivals ? Object.entries(latest.site.arrivals).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${esc({ x: 'X', bluesky: 'Bluesky', instagram: 'Instagram', youtube: 'YouTube', facebook: 'Facebook', search: 'Search engines', domains: 'gigsintoon.com/.net', other: 'Other sites' }[k] || k)} ${n(v)}`).join(' · ') : '';

    $('ssBody').classList.remove('muted');
    $('ssBody').innerHTML = `<div class="tiles">${tiles}</div><p class="muted small">Latest: ${esc(range(latest.week))}${arrivals ? ` · Site visits from other sites: ${arrivals}` : ''}</p>
      ${bestCards(withPosts.find(w => w.best))}
      ${top}
      ${lineChart(withPosts, P.map(([k, t]) => ({ name: t, col: COL[k], val: w => w[k] ? w[k].posts : null })), 'Posts each week')}
      ${lineChart(withPosts, P.map(([k, t]) => ({ name: t, col: COL[k], val: w => likes(w[k]) })), 'Likes each week')}
      ${lineChart(withPosts, [{ name: 'X impressions', col: COL.x, val: w => seen('x', w.x) }, { name: 'Instagram views', col: COL.instagram, val: w => seen('instagram', w.instagram) }], 'Views each week')}
      ${lineChart(withPosts, [{ name: 'Site visits', col: COL.site, val: w => w.site ? w.site.visits : null }, { name: 'YouTube views gained', col: COL.youtube, val: w => ytGain(w, 'views') }], 'Site visits and YouTube views')}
      <h3 id="ss-site" class="ssh">${icon('site')} Every week (with site visits)</h3><div style="overflow-x:auto"><table class="foltable"><thead><tr><th>Week</th><th>Posts (all)</th><th>Likes (all)</th><th>X impressions</th><th>Instagram views</th><th>Site visits</th><th>YouTube views gained</th></tr></thead><tbody>${summary}</tbody></table></div>
      ${P.map(([k, t]) => platformTable(withPosts, k, t)).join('')}
      ${youtubeTable(weeks, ytGain)}`;
  } catch { $('ssBody').textContent = 'Couldn\'t load the social stats – try again in a minute.'; }
}
load();
