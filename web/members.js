// Supporters page (26 Dec 2026). Shows the supporter welcome, a "become a supporter" page, or a sign-in prompt.
// The owner sees a preview switcher (?view=supporter|signedin|guest). Ko-fi link is a placeholder until Michael's page exists.
(async function () {
  const $ = id => document.getElementById(id);
  const show = id => ['mbYes', 'mbSignedIn', 'mbGuest'].forEach(x => { $(x).hidden = x !== id; });
  let s = {};
  try { s = await (await fetch('/api/account/status', { cache: 'no-store' })).json(); } catch { /* treat as guest */ }
  const owner = !!document.getElementById('adminBar');
  const view = new URLSearchParams(location.search).get('view');
  if (owner) $('mbPreview').hidden = false;
  let me = s.me;
  if (owner && view === 'supporter') me = { name: (me && me.name) || 'Michael', supporter: { tier: 'Supporter', until: new Date(Date.now() + 30 * 864e5).toISOString() } };
  if (owner && view === 'signedin') me = { name: (me && me.name) || 'Michael', supporter: null };
  if (owner && view === 'guest') me = null;
  if (me && me.supporter) {
    $('mbName').textContent = me.name; $('mbTier').textContent = me.supporter.tier;
    $('mbUntil').textContent = `Your extras are on until at least ${new Date(me.supporter.until).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })} – each Ko-fi payment moves this on a month.`;
    show('mbYes');
  } else if (me) { $('mbName2').textContent = me.name; show('mbSignedIn'); }
  else show('mbGuest');

  $('mbForm').addEventListener('submit', async e => {
    e.preventDefault();
    const f = e.target, msg = $('mbMsg'), btn = f.querySelector('button');
    const v = Object.fromEntries(new FormData(f));
    if ((v.text || '').trim().length < 5) { msg.textContent = 'Please write a little more.'; return; }
    btn.disabled = true; msg.textContent = 'Sending…';
    try {
      const r = await fetch('/api/members/suggest', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(v) });
      const j = await r.json().catch(() => ({}));
      if (r.ok && j.ok) { f.reset(); msg.textContent = 'Thanks – sent to Michael! 🙌'; } else msg.textContent = j.error || 'Sorry, that didn\u2019t send.';
    } catch { msg.textContent = 'Sorry, that didn\u2019t send.'; }
    btn.disabled = false;
  });
})();
