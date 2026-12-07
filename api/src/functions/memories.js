// "Share your memory" on gig pages (Dec 2026): visitors send a line and/or a photo from the night; Michael approves
// it on the Messages page before it shows on the gig page.
//   GET  /api/memories?gig=ID                 -> { list: [{ name, text, photo, at }] }   (approved only)
//   POST /api/memories {gig, name, text, photo?}  photo = data:image/...;base64 (the browser shrinks it first)
//   GET  /api/manage/memories                 -> { pending: [...], approved: [...] }      (owner)
//   GET  /api/manage/memory-photo?pk=&rk=     -> the waiting photo                       (owner)
//   POST /api/manage/memories {action:'approve'|'delete', pk, rk}                         (owner)
const crypto = require('crypto');
const { BlobServiceClient } = require('@azure/storage-blob');
const { app, json, isOwner, sharp } = require('../shared-releases');
const store = require('../store');

const T = 'memories', T_IP = 'memip', DAY_LIMIT = 5;
let svc = null;
const blobs = () => svc || (svc = BlobServiceClient.fromConnectionString(process.env.STORAGE_CONNECTION_STRING));
const pendingBlob = rk => blobs().getContainerClient('cache').getBlockBlobClient(`memories/pending/${rk}.jpg`);
const publicPath = (gig, rk) => `memories/${gig}/${rk}.jpg`;
const MEDIA = 'https://gigsintoonmedia.blob.core.windows.net/media/';
const ukDay = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Europe/London' });
const ipHash = request => {
  const ip = (request.headers.get('x-forwarded-for') || request.headers.get('x-client-ip') || '').split(',')[0].trim().replace(/:\d+$/, '');
  return crypto.createHash('sha256').update('memories|' + ip).digest('hex').slice(0, 24);
};
const clean = (s, n) => String(s || '').replace(/[<>]/g, '').replace(/\s+\n/g, '\n').trim().slice(0, n);
const nostore = body => ({ status: 200, jsonBody: body, headers: { 'Cache-Control': 'no-store' } });
const bumpPending = n => store.incr('meta', 'memories', 'pending', { N: n }).catch(() => {});

async function gigOk(id) {
  const s = await require('../catalogue').load();
  const g = s.gigsById.get(id);
  return g && g.Status === 'Posted' ? g : null;
}

app.http('memories', {
  methods: ['GET', 'POST'],
  authLevel: 'anonymous',
  route: 'memories',
  handler: async (request, context) => {
    try {
      if (request.method === 'GET') {
        const id = parseInt(request.query.get('gig'), 10);
        if (!(id > 0)) return json({ error: 'Bad request' }, 400);
        const list = (await store.rows(T, 'gig-' + id)).filter(r => r.Status === 'ok')
          .sort((a, b) => String(a.At).localeCompare(String(b.At)))
          .map(r => ({ name: r.Name || 'Anonymous', text: r.Text || '', photo: r.Photo || null, at: r.At }));
        return { status: 200, jsonBody: { list }, headers: { 'Cache-Control': 'public, max-age=60' } };
      }
      const b = await request.json().catch(() => ({}));
      const gig = parseInt(b.gig, 10);
      const name = clean(b.name, 40) || 'Anonymous', text = clean(b.text, 1000);
      if (!(gig > 0)) return json({ ok: false, error: 'Bad request' }, 400);
      if (!text && !b.photo) return json({ ok: false, error: 'Please write something or add a photo.' }, 400);
      if (b.website) return json({ ok: true });                 // honeypot field: robots fill it in, people never see it
      if (!(await gigOk(gig))) return json({ ok: false, error: 'That gig isn\'t on the site.' }, 404);
      const day = ukDay();
      const lim = await store.incr(T_IP, day, ipHash(request), { n: 1 });
      if (lim.n > DAY_LIMIT) return json({ ok: false, error: 'Thanks – that\'s plenty for today!' }, 429);
      if (Math.random() < 0.1) store.allRows(T_IP).then(all => Promise.all(all.filter(r => r.pk < day).map(r => store.del(T_IP, r.pk, r.rk)))).catch(() => {});
      const rk = Date.now().toString(36) + '-' + crypto.randomBytes(4).toString('hex');
      let hasPhoto = false;
      if (b.photo) {
        const m = /^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/=]+)$/.exec(String(b.photo));
        if (!m) return json({ ok: false, error: 'That photo couldn\'t be read – please try a JPEG or PNG.' }, 400);
        const raw = Buffer.from(m[2], 'base64');
        if (raw.length > 6 * 1024 * 1024) return json({ ok: false, error: 'That photo is too big.' }, 400);
        // Re-encoded: drops hidden details such as where the photo was taken
        const out = await sharp()(raw, { failOn: 'none' }).rotate().resize({ width: 1600, height: 1600, fit: 'inside', withoutEnlargement: true })
          .flatten({ background: '#111214' }).jpeg({ quality: 82, mozjpeg: true }).toBuffer();
        await pendingBlob(rk).uploadData(out, { blobHTTPHeaders: { blobContentType: 'image/jpeg' } });
        hasPhoto = true;
      }
      await store.put(T, 'gig-' + gig, rk, { Name: name, Text: text, Status: 'pending', HasPhoto: hasPhoto, At: new Date().toISOString() });
      await bumpPending(1);
      return json({ ok: true });
    } catch (e) {
      context.error(e);
      return json({ ok: false, error: 'That didn\'t send – please try again.' }, 500);
    }
  }
});

app.http('manageMemories', {
  methods: ['GET', 'POST'],
  authLevel: 'anonymous',
  route: 'manage/memories',
  handler: async (request, context) => {
    if (!isOwner(request)) return json({ error: 'Not allowed.' }, 403);
    try {
      if (request.method === 'GET') {
        const s = await require('../catalogue').load();
        const { gigRow } = require('../fromcatalogue');
        const all = (await store.allRows(T)).map(r => {
          const id = Number(r.pk.slice(4)), g = s.gigsById.get(id), gr = g && gigRow(s, g);
          return { pk: r.pk, rk: r.rk, gig: id, gigLabel: gr ? `${gr.Bands || 'Gig'} – ${gr.Venue || ''} (${String(gr.GigDate).slice(0, 10).split('-').reverse().join('/')})` : 'Gig ' + id,
                   name: r.Name, text: r.Text, status: r.Status, hasPhoto: !!r.HasPhoto, photo: r.Photo || null, at: r.At };
        }).sort((a, b) => String(b.at).localeCompare(String(a.at)));
        const pending = all.filter(x => x.status === 'pending');
        await store.put('meta', 'memories', 'pending', { N: pending.length }).catch(() => {});   // keep the count honest
        return nostore({ pending, approved: all.filter(x => x.status === 'ok').slice(0, 50) });
      }
      const b = await request.json().catch(() => ({}));
      const pk = String(b.pk || ''), rk = String(b.rk || '');
      const row = /^gig-\d+$/.test(pk) && rk ? await store.get(T, pk, rk) : null;
      if (!row) return json({ ok: false, error: 'Not found' }, 404);
      if (b.action === 'approve' && row.Status === 'pending') {
        let photo = null;
        if (row.HasPhoto) {
          const buf = await pendingBlob(rk).downloadToBuffer();
          const path = publicPath(pk.slice(4), rk);
          await blobs().getContainerClient('media').getBlockBlobClient(path).uploadData(buf, { blobHTTPHeaders: { blobContentType: 'image/jpeg', blobCacheControl: 'public, max-age=31536000' } });
          await pendingBlob(rk).deleteIfExists();
          photo = MEDIA + path.split('/').map(encodeURIComponent).join('/');
        }
        await store.put(T, pk, rk, { ...pick(row), Status: 'ok', ...(photo ? { Photo: photo } : {}), ApprovedAt: new Date().toISOString() });
        await bumpPending(-1);
        return json({ ok: true });
      }
      if (b.action === 'delete') {
        if (row.HasPhoto) {
          await pendingBlob(rk).deleteIfExists().catch(() => {});
          await blobs().getContainerClient('media').getBlockBlobClient(publicPath(pk.slice(4), rk)).deleteIfExists().catch(() => {});
        }
        await store.del(T, pk, rk);
        if (row.Status === 'pending') await bumpPending(-1);
        return json({ ok: true });
      }
      return json({ ok: false, error: 'Bad request' }, 400);
    } catch (e) {
      context.error(e);
      return json({ ok: false, error: e.message }, 500);
    }
  }
});
const pick = r => ({ Name: r.Name, Text: r.Text, HasPhoto: !!r.HasPhoto, At: r.At });

app.http('manageMemoryPhoto', {
  methods: ['GET'],
  authLevel: 'anonymous',
  route: 'manage/memory-photo',
  handler: async (request) => {
    if (!isOwner(request)) return { status: 403 };
    const rk = String(request.query.get('rk') || '');
    if (!/^[a-z0-9]+-[0-9a-f]{8}$/.test(rk)) return { status: 400 };
    try { return { status: 200, body: await pendingBlob(rk).downloadToBuffer(), headers: { 'Content-Type': 'image/jpeg', 'Cache-Control': 'private, no-store' } }; }
    catch { return { status: 404 }; }
  }
});
