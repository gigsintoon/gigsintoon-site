// Supporter stats (26 Dec 2026, owner-only): Ko-fi supporters, income over time, longest supporters, members' visits.
(async function () {
  const $ = id => document.getElementById(id);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const dt = x => x ? new Date(x).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '';
  const mon = m => new Date(m + '-01T12:00:00Z').toLocaleDateString('en-GB', { month: 'short', year: 'numeric' });
  let d;
  try {
    const r = await fetch('/api/manage/supporter-stats', { cache: 'no-store' });
    if (r.status === 401 || r.status === 403 || r.redirected) { $('spBody').innerHTML = 'You\u2019ve been signed out. <a href="/login">Sign in again</a>.'; return; }
    d = await r.json();
  } catch { $('spBody').textContent = 'Couldn\u2019t load the figures.'; return; }
  const sym = { GBP: '£', USD: '$', EUR: '€' }[d.currency] || (d.currency + ' ');
  const money = x => sym + Number(x || 0).toFixed(2);
  const bm = d.income.byMonth;
  const max = Math.max(1, ...bm.map(m => m.total));
  const bars = bm.length ? `<div class="vbars" style="max-width:${Math.max(240, bm.length * 56)}px">${bm.map(m => `<div class="vbar" title="${mon(m.month)}: ${money(m.total)} (memberships ${money(m.subs)}, tips ${money(m.tips)})"><i style="height:${Math.round(m.total / max * 100)}%"></i></div>`).join('')}</div>
      <table class="foltable"><tr><th>Month</th><th>Memberships</th><th>Tips</th><th>Total</th><th>New supporters</th></tr>
      ${[...bm].reverse().map(m => `<tr><td>${mon(m.month)}</td><td>${money(m.subs)}</td><td>${money(m.tips)}</td><td><b>${money(m.total)}</b></td><td>${m.newSupporters}</td></tr>`).join('')}</table>`
    : '<p class="muted">No Ko-fi payments yet. They\u2019ll appear here as soon as Ko-fi starts sending them.</p>';
  const tierList = Object.entries(d.tiers).map(([t, n]) => `${esc(t)} ${n}`).join(' · ');
  const list = (rows, f) => rows.length ? `<ol>${rows.map(f).join('')}</ol>` : '<p class="muted">None yet.</p>';
  $('spBody').innerHTML = `
    <div class="tiles">
      <div><b>${d.active}</b><span>active supporters${tierList ? ' · ' + tierList : ''}</span></div>
      <div><b>${d.newThisMonth}</b><span>new this month</span></div>
      <div><b>${d.stopped}</b><span>stopped${d.ever ? ` (of ${d.ever} ever)` : ''}</span></div>
      <div><b>${money(d.income.total)}</b><span>received in total</span></div>
      <div><b>${money(d.income.subs)}</b><span>from memberships · ${money(d.income.tips)} tips</span></div>
      <div><b>${d.accounts}</b><span>visitor accounts</span></div>
    </div>
    <h3>Income by month</h3>${bars}
    <div class="vcols">
      <div><h3>Longest supporters</h3>${list(d.longest, s => `<li>${s.active ? '⭐' : '○'} <b>${esc(s.name)}</b> <span class="muted">– ${s.months} month${s.months === 1 ? '' : 's'}, ${s.payments} payment${s.payments === 1 ? '' : 's'}, ${esc(s.tier)}, since ${dt(s.first)}${s.active ? '' : ' (stopped)'}</span></li>`)}</div>
      <div><h3>Most frequent visitors (members)</h3>${list(d.topVisitors, v => `<li>${v.supporter ? '⭐ ' : ''}<b>${esc(v.name || 'Member')}</b> <span class="muted">– ${v.visits} visits, ${v.views} page views, on ${v.days} day${v.days === 1 ? '' : 's'} · last ${dt(v.last + 'T12:00:00Z')}</span></li>`)}</div>
      <div><h3>Recently stopped</h3>${list(d.stoppedList, s => `<li><b>${esc(s.name)}</b> <span class="muted">– ${esc(s.tier)}, ${s.months} month${s.months === 1 ? '' : 's'}, ended ${dt(s.until)}</span></li>`)}</div>
    </div>
    <h3>Latest payments</h3>${list(d.recent, p => `<li>${p.sub ? '⭐' : '☕'} ${money(p.amount)} <span class="muted">– ${esc(p.name || 'Someone')}${p.sub ? ` · ${esc(p.tier || 'membership')}${p.first ? ' (new!)' : ''}` : ' · tip'} · ${dt(p.at)}</span></li>`)}
    <p class="muted small">Names are the names supporters give on Ko-fi. Email addresses aren\u2019t stored.</p>`;
})();
