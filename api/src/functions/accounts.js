// Visitor accounts – PROTOTYPE (26 Dec 2026). Owner-only until ACCOUNTS_ENABLED=1 is set in the Azure app settings.
//
// Sign in with Google or Facebook using the standard server-side redirect ("authorization code") flow:
//   /api/account/start/google  -> Google's sign-in page -> /api/account/callback/google -> back to the page
// No Google/Facebook scripts are loaded on the site, so there's no third-party tracking and the CSP is unchanged.
// It is separate from the owner's own sign-in (Static Web Apps /.auth with Microsoft), so that's untouched,
// and it works on the free Static Web Apps plan.
//
// What's stored (Table Storage "accounts"): a random account id, which provider, a one-way hash of the provider's
// id for this person (so the same person gets the same account next time), the display name, and dates.
// No profile picture, no friends list. The email address is only used to match Ko-fi supporters: it's kept as a
// one-way keyed hash (EmailKey), never as the address itself.
//
// Supporters (26 Dec 2026): Ko-fi posts every membership payment to /api/kofi (setting KOFI_VERIFICATION_TOKEN).
// Each payment makes that email's supporter row active for 35 days. An account is a supporter when its EmailKey
// (or a key Michael links by hand in admin) matches an active row. isSupporter(request) is exported for gating extras.
//
// App settings needed (Azure portal > Static Web App > Environment variables):
//   ACCOUNT_SESSION_SECRET  – any long random string (signs the sign-in cookie)
//   GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET   – Google Cloud console > APIs & Services > Credentials > OAuth client (Web)
//   FACEBOOK_APP_ID, FACEBOOK_APP_SECRET     – developers.facebook.com > My Apps > (app) > Settings > Basic
//   ACCOUNTS_ENABLED=1      – only when it's ready for visitors
// Redirect addresses to register with the providers:
//   https://www.gigsintoon.co.uk/api/account/callback/google
//   https://www.gigsintoon.co.uk/api/account/callback/facebook
// Facebook data deletion callback URL: https://www.gigsintoon.co.uk/api/account/facebook-deletion
const { app } = require('@azure/functions');
const crypto = require('crypto');
const { json, fail } = require('../db');
const { isOwner } = require('../auth');
const store = require('../store');

const BASE = 'https://www.gigsintoon.co.uk';
const TABLE = 'accounts';
const SESSION = 'git_acct', STATE = 'git_acct_state';
const DAYS = 90;
const env = k => process.env[k] || '';

const PROVIDERS = {
  google: {
    ready: () => !!(env('GOOGLE_CLIENT_ID') && env('GOOGLE_CLIENT_SECRET')),
    authUrl: state => 'https://accounts.google.com/o/oauth2/v2/auth?' + new URLSearchParams({
      client_id: env('GOOGLE_CLIENT_ID'), redirect_uri: `${BASE}/api/account/callback/google`, response_type: 'code',
      scope: 'openid profile email', state, prompt: 'select_account' }),
    // Swap the code for tokens straight from Google over TLS; the id_token's claims can then be read directly.
    async person(code) {
      const r = await fetch('https://oauth2.googleapis.com/token', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ code, client_id: env('GOOGLE_CLIENT_ID'), client_secret: env('GOOGLE_CLIENT_SECRET'),
          redirect_uri: `${BASE}/api/account/callback/google`, grant_type: 'authorization_code' }) });
      const t = await r.json();
      if (!r.ok || !t.id_token) throw new Error('Google sign-in failed');
      const c = JSON.parse(Buffer.from(t.id_token.split('.')[1], 'base64url').toString('utf8'));
      if (c.aud !== env('GOOGLE_CLIENT_ID') || !/accounts\.google\.com$/.test(c.iss || '')) throw new Error('Google sign-in failed');
      return { id: String(c.sub), name: String(c.given_name || c.name || 'Gigs in toon fan'), email: c.email_verified === false ? null : (c.email || null) };
    }
  },
  facebook: {
    ready: () => !!(env('FACEBOOK_APP_ID') && env('FACEBOOK_APP_SECRET')),
    // public_profile + email: name, app-scoped id and email. Neither needs Facebook app review.
    authUrl: state => 'https://www.facebook.com/v21.0/dialog/oauth?' + new URLSearchParams({
      client_id: env('FACEBOOK_APP_ID'), redirect_uri: `${BASE}/api/account/callback/facebook`, state, scope: 'public_profile,email', response_type: 'code' }),
    async person(code) {
      const tr = await fetch('https://graph.facebook.com/v21.0/oauth/access_token?' + new URLSearchParams({
        client_id: env('FACEBOOK_APP_ID'), client_secret: env('FACEBOOK_APP_SECRET'), redirect_uri: `${BASE}/api/account/callback/facebook`, code }));
      const t = await tr.json();
      if (!tr.ok || !t.access_token) throw new Error('Facebook sign-in failed');
      const proof = crypto.createHmac('sha256', env('FACEBOOK_APP_SECRET')).update(t.access_token).digest('hex');
      const mr = await fetch('https://graph.facebook.com/v21.0/me?' + new URLSearchParams({ fields: 'id,first_name,name,email', access_token: t.access_token, appsecret_proof: proof }));
      const m = await mr.json();
      if (!mr.ok || !m.id) throw new Error('Facebook sign-in failed');
      return { id: String(m.id), name: String(m.first_name || m.name || 'Gigs in toon fan'), email: m.email || null };
    }
  }
};

const enabledFor = request => env('ACCOUNTS_ENABLED') === '1' || isOwner(request);
const secret = () => env('ACCOUNT_SESSION_SECRET');
const sign = v => crypto.createHmac('sha256', secret()).update(v).digest('base64url');
const emailKey = e => e ? crypto.createHmac('sha256', secret()).update('email:' + String(e).trim().toLowerCase()).digest('hex').slice(0, 40) : null;
const lookupKey = (provider, id) => crypto.createHmac('sha256', secret()).update(`${provider}:${id}`).digest('hex').slice(0, 40);
function readCookie(request, name) {
  const m = (request.headers.get('cookie') || '').split(/;\s*/).find(c => c.startsWith(name + '='));
  return m ? decodeURIComponent(m.slice(name.length + 1)) : null;
}
function sessionOf(request) {
  const raw = readCookie(request, SESSION); if (!raw || !secret()) return null;
  const [body, sig] = raw.split('.');
  if (!body || !sig || sign(body).length !== sig.length || !crypto.timingSafeEqual(Buffer.from(sign(body)), Buffer.from(sig))) return null;
  try { const s = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')); return s.exp > Date.now() ? s : null; } catch { return null; }
}
const cookie = (name, value, maxAge) => ({ name, value, path: '/', httpOnly: true, secure: true, sameSite: 'Lax', maxAge });
const safeBack = p => (typeof p === 'string' && /^\/(?!\/)[\w\-./?=&%#]*$/.test(p) ? p : '/');
const redirect = (to, cookies = []) => ({ status: 302, headers: { Location: to, 'Cache-Control': 'no-store' }, cookies });

// GET /api/account/status – which providers are set up (for the preview page) and who's signed in
app.http('accountStatus', { methods: ['GET'], authLevel: 'anonymous', route: 'account/status', handler: async request => {
  if (!enabledFor(request)) return json({ enabled: false });
  const s = sessionOf(request);
  let me = null;
  if (s) { const u = await store.get(TABLE, 'u', s.u).catch(() => null); if (u) me = { id: s.u, name: u.Name, provider: u.Provider, since: u.CreatedAt, supporter: await supporterOf(u) }; }
  return json({ enabled: true, live: env('ACCOUNTS_ENABLED') === '1', secretSet: !!secret(), kofiSet: !!env('KOFI_VERIFICATION_TOKEN'),
    providers: Object.fromEntries(Object.entries(PROVIDERS).map(([k, p]) => [k, p.ready()])), me });
} });

// GET /api/account/start/{provider}?back=/path
app.http('accountStart', { methods: ['GET'], authLevel: 'anonymous', route: 'account/start/{provider}', handler: async request => {
  const p = PROVIDERS[request.params.provider];
  if (!p || !enabledFor(request) || !p.ready() || !secret()) return json({ error: 'Sign-in isn\u2019t available yet.' }, 404);
  const nonce = crypto.randomBytes(18).toString('base64url');
  const back = safeBack(request.query.get('back'));
  const state = Buffer.from(JSON.stringify({ n: nonce, b: back })).toString('base64url');
  return redirect(p.authUrl(state + '.' + sign(state)), [cookie(STATE, nonce, 600)]);
} });

// GET /api/account/callback/{provider}?code=&state=
app.http('accountCallback', { methods: ['GET'], authLevel: 'anonymous', route: 'account/callback/{provider}', handler: async (request, context) => {
  const name = request.params.provider, p = PROVIDERS[name];
  try {
    if (!p || !enabledFor(request) || !p.ready() || !secret()) return redirect('/?signin=unavailable');
    const [state, sig] = String(request.query.get('state') || '').split('.');
    if (!state || !sig || sign(state) !== sig) return redirect('/?signin=failed');
    const st = JSON.parse(Buffer.from(state, 'base64url').toString('utf8'));
    if (!st.n || st.n !== readCookie(request, STATE)) return redirect('/?signin=failed');   // stops someone else's sign-in link
    const code = request.query.get('code');
    if (!code) return redirect(safeBack(st.b) + (st.b.includes('?') ? '&' : '?') + 'signin=cancelled', [cookie(STATE, '', 0)]);
    const person = await p.person(code);
    const key = lookupKey(name, person.id);
    let link = await store.get(TABLE, 'p', key).catch(() => null);
    const now = new Date().toISOString();
    let uid = link && link.UserId;
    if (!uid) { uid = crypto.randomBytes(12).toString('hex'); await store.put(TABLE, 'p', key, { UserId: uid, Provider: name }); }
    const u = await store.get(TABLE, 'u', uid).catch(() => null);
    await store.put(TABLE, 'u', uid, { Provider: name, LinkKey: key, Name: person.name.slice(0, 60), EmailKey: emailKey(person.email) || (u && u.EmailKey) || '',
      SupporterKey: (u && u.SupporterKey) || '', CreatedAt: (u && u.CreatedAt) || now, LastSeen: now });
    const body = Buffer.from(JSON.stringify({ u: uid, exp: Date.now() + DAYS * 864e5 })).toString('base64url');
    return redirect(safeBack(st.b), [cookie(SESSION, body + '.' + sign(body), DAYS * 86400), cookie(STATE, '', 0)]);
  } catch (err) { context.error(err); return redirect('/?signin=failed'); }
} });

// POST /api/account/signout
app.http('accountSignout', { methods: ['POST'], authLevel: 'anonymous', route: 'account/signout', handler: async () =>
  ({ ...json({ ok: true }), cookies: [cookie(SESSION, '', 0)] }) });

// POST /api/account/delete – removes the account and everything kept for it
async function deleteAccount(uid) {
  const u = await store.get(TABLE, 'u', uid).catch(() => null);
  if (u && u.LinkKey) await store.del(TABLE, 'p', u.LinkKey).catch(() => {});
  await store.del(TABLE, 'u', uid).catch(() => {});
}
app.http('accountDelete', { methods: ['POST'], authLevel: 'anonymous', route: 'account/delete', handler: async (request, context) => {
  try {
    const s = sessionOf(request); if (!s) return json({ error: 'Not signed in.' }, 401);
    await deleteAccount(s.u);
    return { ...json({ ok: true }), cookies: [cookie(SESSION, '', 0)] };
  } catch (err) { return fail(context, err); }
} });

// POST /api/account/facebook-deletion – Facebook's "data deletion request" callback (signed_request form field)
app.http('accountFacebookDeletion', { methods: ['POST'], authLevel: 'anonymous', route: 'account/facebook-deletion', handler: async (request, context) => {
  try {
    const form = new URLSearchParams(await request.text());
    const [sig, payload] = String(form.get('signed_request') || '').split('.');
    const want = crypto.createHmac('sha256', env('FACEBOOK_APP_SECRET')).update(payload || '').digest('base64url');
    if (!sig || !env('FACEBOOK_APP_SECRET') || sig !== want) return json({ error: 'Bad request' }, 400);
    const data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    const link = await store.get(TABLE, 'p', lookupKey('facebook', String(data.user_id))).catch(() => null);
    if (link && link.UserId) await deleteAccount(link.UserId);
    const code = crypto.randomBytes(8).toString('hex');
    return json({ url: `${BASE}/privacy#delete`, confirmation_code: code });
  } catch (err) { return fail(context, err); }
} });

// ---------------------------------------------------------------------------------------------------------------
// Ko-fi supporters (26 Dec 2026)
const SUP = 'supporters', ACTIVE_DAYS = 35;
async function supporterOf(u) {
  for (const k of [u && u.SupporterKey, u && u.EmailKey].filter(Boolean)) {
    const r = await store.get(SUP, 's', k).catch(() => null);
    if (r && r.Until && Date.parse(r.Until) > Date.now()) return { tier: r.Tier || 'Supporter', until: r.Until };
  }
  return null;
}
// For gating supporter extras elsewhere: const { isSupporter } = require('./accounts'); if (!(await isSupporter(request))) ...
async function isSupporter(request) {
  if (isOwner(request)) return true;
  const s = sessionOf(request); if (!s) return false;
  const u = await store.get(TABLE, 'u', s.u).catch(() => null);
  return !!(u && await supporterOf(u));
}

// POST /api/kofi – Ko-fi's webhook (form field "data" holding JSON). Membership payments only; tips are ignored.
app.http('kofiWebhook', { methods: ['POST'], authLevel: 'anonymous', route: 'kofi', handler: async (request, context) => {
  try {
    const form = new URLSearchParams(await request.text());
    let d; try { d = JSON.parse(form.get('data') || '{}'); } catch { return json({ error: 'Bad data' }, 400); }
    const want = env('KOFI_VERIFICATION_TOKEN');
    if (!want || !d.verification_token || String(d.verification_token).length !== want.length
        || !crypto.timingSafeEqual(Buffer.from(String(d.verification_token)), Buffer.from(want))) return json({ error: 'Not allowed' }, 403);
    // Every payment goes in the income log (26 Dec 2026), tips included – amounts only, no email address
    const at0 = Date.parse(d.timestamp) || Date.now(), month = new Date(at0).toISOString().slice(0, 7);
    const isSub = d.type === 'Subscription' || !!d.is_subscription_payment;
    await store.put('kofipayments', month, String(d.kofi_transaction_id || d.message_id || at0).slice(0, 80), {
      At: new Date(at0).toISOString(), Amount: Number(d.amount) || 0, Currency: String(d.currency || 'GBP').slice(0, 3), Type: String(d.type || '').slice(0, 20),
      Sub: isSub, First: !!d.is_first_subscription_payment, Tier: String(d.tier_name || '').slice(0, 60), Name: String(d.from_name || '').slice(0, 60),
      Key: d.email && secret() ? emailKey(d.email) : '' }).catch(e => context.warn('kofi log: ' + e.message));
    if (!isSub || !d.email || !secret()) return json({ ok: true, logged: true });
    const key = emailKey(d.email), at = Date.parse(d.timestamp) || Date.now();
    const old = await store.get(SUP, 's', key).catch(() => null);
    const until = new Date(Math.max(at + ACTIVE_DAYS * 864e5, old && old.Until ? Date.parse(old.Until) : 0)).toISOString();
    await store.put(SUP, 's', key, { Tier: String(d.tier_name || (old && old.Tier) || 'Supporter').slice(0, 60), Name: String(d.from_name || '').slice(0, 60),
      FirstAt: (old && old.FirstAt) || new Date(at).toISOString(), LastPayment: new Date(at).toISOString(), Until: until, Payments: ((old && old.Payments) || 0) + 1 });
    return json({ ok: true });
  } catch (err) { return fail(context, err); }
} });

// GET /api/manage/supporters – supporters and accounts, for matching by hand
// POST /api/manage/supporters { accountId, supporterKey } links an account to a supporter (supporterKey '' unlinks)
app.http('adminSupporters', { methods: ['GET', 'POST'], authLevel: 'anonymous', route: 'manage/supporters', handler: async (request, context) => {
  if (!isOwner(request)) return json({ error: 'Not allowed.' }, 403);
  try {
    if (request.method === 'POST') {
      const b = await request.json();
      const u = await store.get(TABLE, 'u', String(b.accountId || '')).catch(() => null);
      if (!u) return json({ error: 'No such account' }, 404);
      await store.put(TABLE, 'u', String(b.accountId), { ...u, SupporterKey: String(b.supporterKey || '') });
      return json({ ok: true });
    }
    const sup = (await store.rows(SUP, ['s']).catch(() => [])).map(r => ({ key: r.rk, name: r.Name, tier: r.Tier, since: r.FirstAt, last: r.LastPayment, until: r.Until, active: Date.parse(r.Until) > Date.now() }));
    const accts = (await store.rows(TABLE, ['u']).catch(() => [])).map(r => ({ id: r.rk, name: r.Name, provider: r.Provider, since: r.CreatedAt,
      matched: !!sup.find(x => x.key === r.EmailKey), linkedTo: r.SupporterKey || null }));
    return json({ supporters: sup, accounts: accts });
  } catch (err) { return fail(context, err); }
} });

// POST /api/members/suggest { text, kind } – a supporter's suggestion, saved to admin Messages (topic "Supporter suggestion")
const S = require('../save');
const suggestRecent = new Map();
app.http('membersSuggest', { methods: ['POST'], authLevel: 'anonymous', route: 'members/suggest', handler: async (request, context) => {
  try {
    if (!enabledFor(request)) return json({ error: 'Not available yet.' }, 404);
    const s = sessionOf(request);
    const u = s && await store.get(TABLE, 'u', s.u).catch(() => null);
    const sup = u && await supporterOf(u);
    if (!sup && !isOwner(request)) return json({ error: 'Suggestions are for supporters – thank you for looking!' }, 403);
    const b = await request.json().catch(() => ({}));
    const text = String(b.text || '').trim().slice(0, 2000);
    const kind = ['A feature for the site', 'A release or gig to add', 'Something to fix', 'Anything else'].includes(b.kind) ? b.kind : 'Anything else';
    if (text.length < 5) return json({ error: 'Please write a little more.' }, 400);
    const k = (s && s.u) || 'owner', n = (suggestRecent.get(k) || 0) + 1; suggestRecent.set(k, n);
    if (n > 10) return json({ error: 'Thanks – that\u2019s plenty for today!' }, 429);
    const who = u ? `${u.Name} (${sup ? sup.tier : 'owner preview'}, signed in with ${u.Provider})` : 'Owner preview';
    await S.contactSave({ name: u ? u.Name : 'Owner preview', email: '', topic: 'Supporter suggestion', message: `From: ${who}\nType: ${kind}\n\n${text}` });
    return json({ ok: true });
  } catch (err) { return fail(context, err); }
} });

// For the visitor counter: who is this, if they're signed in to a visitor account? { id, name, supporter } or null
async function memberOf(request) {
  const s = sessionOf(request); if (!s) return null;
  const u = await store.get(TABLE, 'u', s.u).catch(() => null);
  return u ? { id: s.u, name: u.Name, supporter: !!(await supporterOf(u)) } : null;
}

// GET /api/manage/supporter-stats – everything for the Supporter stats page (owner only)
app.http('adminSupporterStats', { methods: ['GET'], authLevel: 'anonymous', route: 'manage/supporter-stats', handler: async (request, context) => {
  if (!isOwner(request)) return json({ error: 'Not allowed.' }, 403);
  try {
    const now = Date.now(), day = 864e5;
    const sup = (await store.rows(SUP, ['s']).catch(() => [])).map(r => ({ key: r.rk, name: r.Name || 'Supporter', tier: r.Tier || 'Supporter', first: r.FirstAt, last: r.LastPayment,
      until: r.Until, payments: Number(r.Payments) || 0, active: Date.parse(r.Until) > now }));
    for (const s of sup) s.months = Math.max(1, Math.round(((s.active ? now : Date.parse(s.until)) - Date.parse(s.first)) / (30.44 * day)));
    const accts = await store.rows(TABLE, ['u']).catch(() => []);
    // income: every month that has payments, from the log
    const pays = (await store.allRows('kofipayments').catch(() => [])).map(r => ({ month: r.pk, at: r.At, amount: Number(r.Amount) || 0, currency: r.Currency || 'GBP',
      sub: r.Sub === true || r.Sub === 'true', first: r.First === true || r.First === 'true', tier: r.Tier, name: r.Name, type: r.Type }));
    const months = new Map();
    for (const p of pays) { const m = months.get(p.month) || { month: p.month, subs: 0, tips: 0, total: 0, payments: 0, newSupporters: 0 };
      if (p.sub) m.subs += p.amount; else m.tips += p.amount; m.total += p.amount; m.payments++; if (p.first) m.newSupporters++; months.set(p.month, m); }
    const tiers = {}; for (const s of sup.filter(x => x.active)) tiers[s.tier] = (tiers[s.tier] || 0) + 1;
    // most frequent visitors among members (all time, from the visitor counter)
    const mv = await store.allRows('membervisits').catch(() => []);
    const who = new Map();
    for (const r of mv) { const w = who.get(r.rk) || { name: r.Name, supporter: false, visits: 0, views: 0, days: 0, last: '' };
      w.visits += Number(r.Visits) || 0; w.views += Number(r.Views) || 0; w.days++; w.supporter = w.supporter || r.Supporter === true || r.Supporter === 'true';
      if (r.pk > w.last) { w.last = r.pk; w.name = r.Name; } who.set(r.rk, w); }
    const money = x => Math.round(x * 100) / 100;
    return json({
      active: sup.filter(x => x.active).length, stopped: sup.filter(x => !x.active).length, ever: sup.length, accounts: accts.length,
      newThisMonth: sup.filter(x => (x.first || '').slice(0, 7) === new Date().toISOString().slice(0, 7)).length,
      tiers, currency: (pays[0] && pays[0].currency) || 'GBP',
      income: { total: money(pays.reduce((a, p) => a + p.amount, 0)), subs: money(pays.filter(p => p.sub).reduce((a, p) => a + p.amount, 0)),
        tips: money(pays.filter(p => !p.sub).reduce((a, p) => a + p.amount, 0)), byMonth: [...months.values()].sort((a, b) => a.month.localeCompare(b.month)).map(m => ({ ...m, subs: money(m.subs), tips: money(m.tips), total: money(m.total) })) },
      longest: [...sup].sort((a, b) => b.months - a.months || b.payments - a.payments).slice(0, 20),
      stoppedList: sup.filter(x => !x.active).sort((a, b) => (b.until || '').localeCompare(a.until || '')).slice(0, 20),
      recent: pays.sort((a, b) => (b.at || '').localeCompare(a.at || '')).slice(0, 25),
      topVisitors: [...who.values()].sort((a, b) => b.visits - a.visits || b.views - a.views).slice(0, 20)
    });
  } catch (err) { return fail(context, err); }
} });

module.exports = { isSupporter, memberOf };
