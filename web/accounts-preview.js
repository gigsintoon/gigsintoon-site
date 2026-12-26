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
      ? `Signed in as <b>${esc(s.me.name)}</b> with ${esc(s.me.provider)} (since ${new Date(s.me.since).toLocaleDateString('en-GB')}).`
      : (q === 'failed' ? 'That sign-in didn\u2019t work – please try again.' : q === 'cancelled' ? 'Sign-in cancelled.' : 'Not signed in.');
    $('acMine').hidden = !s.me;
    $('acGoogle').hidden = !p.google || !!s.me; $('acFacebook').hidden = !p.facebook || !!s.me;
    const tick = (ok, text) => `<li>${ok ? '✅' : '⬜'} ${text}</li>`;
    $('acChecks').innerHTML = [
      tick(s.secretSet, 'ACCOUNT_SESSION_SECRET set in Azure'),
      tick(p.google, 'Google sign-in: GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET set'),
      tick(p.facebook, 'Facebook sign-in: FACEBOOK_APP_ID and FACEBOOK_APP_SECRET set'),
      tick(false, 'Privacy page updated to cover accounts'),
      tick(s.live, 'ACCOUNTS_ENABLED=1 (open to visitors)')].join('');
  }
  $('acOut').addEventListener('click', async () => { await fetch('/api/account/signout', { method: 'POST' }); load(); });
  $('acDel').addEventListener('click', async e => {
    if (e.target.dataset.armed !== '1') { e.target.dataset.armed = '1'; e.target.textContent = 'Click again to delete for good'; return; }
    await fetch('/api/account/delete', { method: 'POST' }); e.target.dataset.armed = ''; e.target.textContent = 'Delete my account'; load();
  });
  load();
})();
