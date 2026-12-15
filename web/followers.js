// Admin: weekly follower log for X, Bluesky and Instagram (added 30 Nov 2026); YouTube subscribers added 15 Dec 2026
// (own column and line; the Total stays X + Bluesky + Instagram so older weeks still compare)
const $ = id => document.getElementById(id);
function esc(s) { return String(s ?? '').replace(/[&<>"']/g, c => ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[c])); }
const P = [['x', 'X'], ['bluesky', 'Bluesky'], ['instagram', 'Instagram']];
const COL = { x: '#ececec', bluesky: '#4ea1ff', instagram: '#e1306c', youtube: '#ff3d3d', total: '#f2b134' };
const YT = ['youtube', 'YouTube'];
const n = v => (v == null ? '–' : Number(v).toLocaleString('en-GB'));
const nice = d => new Date(d + 'T12:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
function diff(a, b) {
  if (a == null || b == null) return '';
  const d = a - b;
  if (!d) return '';                               // no change: show nothing (Michael, 15 Dec 2026); drops show as a red minus
  return ` <span class="${d > 0 ? 'up' : 'down'}">${d > 0 ? '+' : '−'}${Math.abs(d).toLocaleString('en-GB')}</span>`;
}
function chart(weeks) {
  const w = weeks.slice().reverse();               // oldest first
  if (w.length < 2) return '';
  const W = 760, H = 220, L = 50, R = 12, T = 12, B = 28;
  const series = [...P.map(([k]) => k), 'youtube', 'total'];
  const val = (row, k) => k === 'total' ? (P.every(([p]) => row[p]) ? P.reduce((s, [p]) => s + row[p].followers, 0) : null) : (row[k] ? row[k].followers : null);
  const all = w.flatMap(r => series.map(k => val(r, k))).filter(v => v != null);
  const max = Math.max(...all) * 1.05, x = i => L + i * (W - L - R) / (w.length - 1), y = v => T + (H - T - B) * (1 - v / max);
  const lines = series.map(k => { const pts = w.map((r, i) => val(r, k) == null ? null : `${x(i).toFixed(1)},${y(val(r, k)).toFixed(1)}`).filter(Boolean);
    return pts.length > 1 ? `<polyline fill="none" stroke="${COL[k]}" stroke-width="${k === 'total' ? 3 : 2}" points="${pts.join(' ')}"/>` : ''; }).join('');
  const ticks = [0, 0.5, 1].map(f => `<text x="${L - 6}" y="${y(max * f) + 4}" text-anchor="end" fill="#9aa0a6" font-size="11">${Math.round(max * f).toLocaleString('en-GB')}</text>`).join('');
  const labels = w.map((r, i) => (i === 0 || i === w.length - 1 || w.length <= 8) ? `<text x="${x(i)}" y="${H - 8}" text-anchor="middle" fill="#9aa0a6" font-size="11">${new Date(r.week + 'T12:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}</text>` : '').join('');
  const key = series.map(k => `<span style="color:${COL[k]}">● ${k === 'total' ? 'Total' : k === 'youtube' ? 'YouTube' : P.find(p => p[0] === k)[1]}</span>`).join(' &nbsp; ');
  return `<svg viewBox="0 0 ${W} ${H}" style="width:100%;max-width:${W}px">${ticks}${lines}${labels}</svg><p class="small">${key}</p>`;
}
async function load() {
  try {
    const r = await fetch('/api/manage/followers', { cache: 'no-store' });
    if (r.status === 401 || r.status === 403 || r.redirected) { $('folBody').innerHTML = 'You\'ve been signed out. <a href="/.auth/login/aad?post_login_redirect_uri=/admin/followers">Sign in again</a>.'; return; }
    const { weeks } = await r.json();
    if (!weeks.length) { $('folBody').innerHTML = '<p>No weeks recorded yet – the first one is saved on Sunday at midnight.</p>'; return; }
    const latest = weeks[0], prev = weeks[1] || {};
    const tot = row => P.every(([p]) => row[p]) ? P.reduce((s, [p]) => s + row[p].followers, 0) : null;
    const tiles = P.map(([k, t]) => `<div><b>${n(latest[k] && latest[k].followers)}</b><span>${t}${prev[k] && latest[k] && diff(latest[k].followers, prev[k].followers) ? diff(latest[k].followers, prev[k].followers) + ' this week' : ''}</span></div>`).join('')
      + `<div><b>${n(tot(latest))}</b><span>Total (X, Bluesky, Instagram)${diff(tot(latest), tot(prev))}</span></div>`
      + `<div><b>${n(latest.youtube && latest.youtube.followers)}</b><span>YouTube subscribers${prev.youtube && latest.youtube && diff(latest.youtube.followers, prev.youtube.followers) ? diff(latest.youtube.followers, prev.youtube.followers) + ' this week' : ''}${latest.youtube && latest.youtube.views != null ? '<br>' + n(latest.youtube.views) + ' views · ' + n(latest.youtube.posts) + ' videos' : ''}</span></div>`;
    const rows = weeks.map((w, i) => { const p = weeks[i + 1] || {};
      return `<tr><td>${nice(w.week)}</td>${P.map(([k]) => `<td>${n(w[k] && w[k].followers)}${w[k] && p[k] ? diff(w[k].followers, p[k].followers) : ''}</td>`).join('')}<td><b>${n(tot(w))}</b>${diff(tot(w), tot(p))}</td><td>${n(w.youtube && w.youtube.followers)}${w.youtube && p.youtube ? diff(w.youtube.followers, p.youtube.followers) : ''}</td></tr>`; }).join('');
    $('folBody').classList.remove('muted');
    $('folBody').innerHTML = `<div class="tiles">${tiles}</div><p class="muted small">Latest: week of ${nice(latest.week)}</p>${chart(weeks)}
      <h3>Every week</h3><table class="foltable"><thead><tr><th>Week</th><th>X</th><th>Bluesky</th><th>Instagram</th><th>Total</th><th>YouTube</th></tr></thead><tbody>${rows}</tbody></table>`;
  } catch { $('folBody').textContent = 'Couldn\'t load the follower log – try again in a minute.'; }
}
$('folForm').addEventListener('submit', async e => {
  e.preventDefault();
  const f = new FormData(e.target), counts = {};
  for (const [k] of [...P, YT]) if (f.get(k)) counts[k] = { followers: f.get(k), source: 'entered by hand' };
  $('folMsg').textContent = 'Saving…';
  const r = await fetch('/api/manage/followers', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ week: f.get('week'), counts }) }).then(x => x.json()).catch(() => null);
  $('folMsg').textContent = r && r.ok ? `Saved ${r.saved.join(', ') || 'nothing'} for ${nice(r.week)}.` : 'Couldn\'t save.';
  if (r && r.ok) load();
});
load();
