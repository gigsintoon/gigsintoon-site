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

// YouTube week by week (16 Dec 2026): subscribers, views, videos, and the most watched video of the week
function youtubeTable(weeks, ytGain) {
  const rows = weeks.filter(w => w.youtube || w.ytWeek);
  if (!rows.length) return '';
  const body = rows.map((w, i) => { const p = rows[i + 1] || {}; const y = w.youtube || {}, py = p.youtube || {}; const t = w.ytWeek && w.ytWeek.top;
    const nv = w.ytWeek && w.ytWeek.newVideos && w.ytWeek.newVideos.length;
    return `<tr><td>${short(w.week)}</td><td>${n(y.subscribers)}${diff(y.subscribers, py.subscribers)}</td><td>${n(y.views)}</td><td>${n(ytGain(w, 'views'))}</td><td>${n(y.videos)}${nv ? ` <span class="up">+${nv} new</span>` : ''}</td>
      <td class="bestcell">${t ? `<ol style="margin:0;padding-left:18px">${(w.ytWeek.top5 && w.ytWeek.top5.length ? w.ytWeek.top5 : [t]).map(v => `<li><a href="https://youtu.be/${esc(v.id)}" target="_blank" rel="noopener">${esc(v.title)}</a> <span class="muted small">+${n(v.gained)} (${n(v.views)} in all${v.likes != null ? ` · ${n(v.likes)} 👍` : ''}${v.comments ? ` · ${n(v.comments)} 💬` : ''})</span></li>`).join('')}</ol>` : (w.ytWeek && !w.ytWeek.compared ? '<span class="muted small">Starts from the next weekly reading</span>' : '–')}</td></tr>`; }).join('');
  const mv = (rows.find(w => w.ytWeek && w.ytWeek.mostViewed && w.ytWeek.mostViewed.length) || {}).ytWeek;
  return `<h3 style="color:${COL.youtube}">YouTube</h3><div style="overflow-x:auto"><table class="foltable"><thead><tr><th>Week ending</th><th>Subscribers</th><th>Total views</th><th>Views gained</th><th>Videos</th><th>Top 5 videos that week</th></tr></thead><tbody>${body}</tbody></table></div>
    ${mv ? `<h4 style="margin:14px 0 6px">Most viewed videos of all time</h4><ol style="margin:0;padding-left:22px">${mv.mostViewed.map(v => `<li style="margin:3px 0"><a href="https://youtu.be/${esc(v.id)}" target="_blank" rel="noopener">${esc(v.title)}</a> <span class="muted small">${n(v.views)} views${v.likes != null ? ` · ${n(v.likes)} 👍` : ''}${v.comments ? ` · ${n(v.comments)} 💬` : ''}</span></li>`).join('')}</ol>` : ''}`;
}

function platformTable(weeks, k, t) {
  const rows = weeks.filter(w => w[k]);
  if (!rows.length) return '';
  const cols = [['posts', 'Posts'], ['reactions', 'Likes'], ['comments', 'Comments'], ['reposts', 'Reposts'], ['shares', 'Shares'], ['saves', 'Saves'],
    ['impressions', 'Impressions'], ['views', 'Views'], ['reach', 'Reach'], ['clicks', 'Clicks'], ['engagementRate', 'Eng. %'], ['watchMinutes', 'Watch mins']]
    .filter(([c]) => rows.some(w => w[k][c] != null));
  const body = rows.map(w => `<tr><td>${short(w.week)}</td>${cols.map(([c]) => `<td>${n(w[k][c])}</td>`).join('')}<td>${n(w.site && w.site.arrivals && w.site.arrivals[k])}</td>${bestCell(w, k)}</tr>`).join('');
  return `<h3 style="color:${COL[k]}">${esc(t)}</h3><div style="overflow-x:auto"><table class="foltable"><thead><tr><th>Week ending</th>${cols.map(([, h]) => `<th>${h}</th>`).join('')}<th title="Visits to the site that came from ${esc(t)}">Site visits from ${esc(t)}</th><th>Most popular post</th></tr></thead><tbody>${body}</tbody></table></div>`;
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

    const tiles = P.map(([k, t]) => { const m = latest[k], pm = prev[k];
      return `<div><b>${n(m && m.posts)}</b><span>${t} posts${diff(m && m.posts, pm && pm.posts)}<br>${n(likes(m))} likes${diff(likes(m), likes(pm))}${seen(k, m) != null ? `<br>${n(seen(k, m))} ${k === 'x' ? 'impressions' : 'views'}${diff(seen(k, m), seen(k, pm))}` : ''}</span></div>`; }).join('')
      + (latest.site ? `<div><b>${n(latest.site.visits)}</b><span>Site visits${diff(latest.site.visits, prev.site && prev.site.visits)}<br>${n(latest.site.pageViews)} page views</span></div>` : '')
      + (latest.youtube ? `<div><b>${n(latest.youtube.subscribers)}</b><span>YouTube subscribers${diff(latest.youtube.subscribers, prev.youtube && prev.youtube.subscribers)}<br>${n(latest.youtube.views)} views${ytGain(latest, 'views') != null ? ` (+${n(ytGain(latest, 'views'))} this week)` : ''}</span></div>` : '');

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
      <h3>Every week</h3><div style="overflow-x:auto"><table class="foltable"><thead><tr><th>Week</th><th>Posts (all)</th><th>Likes (all)</th><th>X impressions</th><th>Instagram views</th><th>Site visits</th><th>YouTube views gained</th></tr></thead><tbody>${summary}</tbody></table></div>
      ${P.map(([k, t]) => platformTable(withPosts, k, t)).join('')}
      ${youtubeTable(weeks, ytGain)}`;
  } catch { $('ssBody').textContent = 'Couldn\'t load the social stats – try again in a minute.'; }
}
load();
