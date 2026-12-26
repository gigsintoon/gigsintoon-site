// Accounts & supporters preview (26 Dec 2026, owner-only). Talks to /api/account/*.
(async function () {
  const $ = id => document.getElementById(id);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  async function load() {
    let s;
    try { s = await (await fetch('/api/account/status', { cache: 'no-store' })).json(); } catch { $('acState').textContent = 'Couldn\u2019t check.'; return; }
    const p = s.providers || {};
    const q = new URLSearchParams(location.search).get('signin');
    $('acState').innerHTML = s.me
      ? `Signed in as <b>${esc(s.me.name)}</b> with ${esc(s.me.provider)} (since ${new Date(s.me.since).toLocaleDateString('en-GB')}). ${s.me.supporter ? `⭐ ${esc(s.me.supporter.tier)} until ${new Date(s.me.supporter.until).toLocaleDateString('en-GB')}.` : 'Not a supporter.'}`
      : (q === 'failed' ? 'That sign-in didn\u2019t work – please try again.' : q === 'cancelled' ? 'Sign-in cancelled.' : 'Not signed in.');
    $('acMine').hidden = !s.me;
    $('acGoogle').hidden = !p.google || !!s.me; $('acFacebook').hidden = !p.facebook || !!s.me;
    const tick = (ok, text) => `<li>${ok ? '✅' : '⬜'} ${text}</li>`;
    $('acChecks').innerHTML = [
      tick(s.secretSet, 'ACCOUNT_SESSION_SECRET set in Azure'),
      tick(p.google, 'Google sign-in: GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET set'),
      tick(p.facebook, 'Facebook sign-in: FACEBOOK_APP_ID and FACEBOOK_APP_SECRET set'),
      tick(s.kofiSet, 'Ko-fi: KOFI_VERIFICATION_TOKEN set, and https://www.gigsintoon.co.uk/api/kofi added on Ko-fi\u2019s Webhooks page'),
      tick(false, 'Privacy page updated to cover accounts and supporters'),
      tick(s.live, 'ACCOUNTS_ENABLED=1 (open to visitors)')].join('');
  }
  $('acOut').addEventListener('click', async () => { await fetch('/api/account/signout', { method: 'POST' }); load(); });
  $('acDel').addEventListener('click', async e => {
    if (e.target.dataset.armed !== '1') { e.target.dataset.armed = '1'; e.target.textContent = 'Click again to delete for good'; return; }
    await fetch('/api/account/delete', { method: 'POST' }); e.target.dataset.armed = ''; e.target.textContent = 'Delete my account'; load();
  });
  async function admin() {
    let d;
    try { d = await (await fetch('/api/manage/supporters', { cache: 'no-store' })).json(); } catch { $('acAdmin').textContent = 'Couldn\u2019t load.'; return; }
    if (d.error) { $('acAdmin').textContent = d.error; return; }
    const dt = x => x ? new Date(x).toLocaleDateString('en-GB') : '';
    const opts = '<option value="">– not linked –</option>' + d.supporters.map(x => `<option value="${esc(x.key)}">${esc(x.name || 'Supporter')} (${esc(x.tier)})</option>`).join('');
    $('acAdmin').innerHTML = `<h3>Ko-fi supporters (${d.supporters.filter(x => x.active).length} active)</h3>`
      + (d.supporters.length ? `<ul>${d.supporters.map(x => `<li>${x.active ? '⭐' : '○'} <b>${esc(x.name || 'Supporter')}</b> – ${esc(x.tier)}, since ${dt(x.since)}, ${x.active ? 'active until' : 'ended'} ${dt(x.until)}</li>`).join('')}</ul>` : '<p>None yet.</p>')
      + `<h3>Accounts (${d.accounts.length})</h3>`
      + (d.accounts.length ? `<ul>${d.accounts.map(a => `<li><b>${esc(a.name)}</b> (${esc(a.provider)}, ${dt(a.since)}) ${a.matched ? '– matched by email ✅' : ''}
          <select data-acct="${esc(a.id)}">${opts.replace(`value="${esc(a.linkedTo || '')}"`, `value="${esc(a.linkedTo || '')}" selected`)}</select></li>`).join('')}</ul>` : '<p>None yet.</p>');
  }
  document.addEventListener('change', async e => {
    const sel = e.target.closest && e.target.closest('select[data-acct]'); if (!sel) return;
    sel.disabled = true;
    await fetch('/api/manage/supporters', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ accountId: sel.dataset.acct, supporterKey: sel.value }) });
    sel.disabled = false; load(); admin();
  });
  load(); admin();
})();
