// Small copies of covers and gig photos (Dec 2026), so phones don't download 600–1200px originals
// just to show them at ~135px.
// Pages ask for https://gigsintoonmedia.blob.core.windows.net/media/thumbs/<w>/<path> straight from storage.
// The first time a copy doesn't exist yet, the page falls back to /api/thumbnail?w=<w>&p=<path>, which makes it,
// saves it to storage for everyone after, and returns it.
const { BlobServiceClient } = require('@azure/storage-blob');
const { app, sharp, isOwner, json } = require('../shared-releases');

const SIZES = new Set([320, 640]);
let media = null;
const container = () => media || (media = BlobServiceClient.fromConnectionString(process.env.STORAGE_CONNECTION_STRING).getContainerClient('media'));

function cleanPath(p) {
  p = String(p || '').replace(/^\/+/, '');
  if (!p || p.length > 400 || p.includes('..') || p.includes('\\') || /^thumbs\//i.test(p)) return null;
  if (!/\.(jpe?g|png|webp|gif)$/i.test(p)) return null;
  return p;
}

async function makeThumb(p, w) {
  const src = container().getBlockBlobClient(p);
  const buf = await src.downloadToBuffer();
  const out = await sharp()(buf, { failOn: 'none' }).rotate()
    .resize({ width: w, height: w, fit: 'inside', withoutEnlargement: true })
    .flatten({ background: '#26292e' })
    .jpeg({ quality: 78, progressive: true, mozjpeg: true }).toBuffer();
  await container().getBlockBlobClient(`thumbs/${w}/${p}`).uploadData(out, {
    blobHTTPHeaders: { blobContentType: 'image/jpeg', blobCacheControl: 'public, max-age=31536000, immutable' }
  });
  return out;
}

app.http('thumbnail', {
  methods: ['GET'],
  authLevel: 'anonymous',
  route: 'thumbnail',
  handler: async (req) => {
    const w = Number(req.query.get('w')) || 320;
    const p = cleanPath(req.query.get('p'));
    if (!SIZES.has(w) || !p) return { status: 400, body: 'Bad thumbnail request' };
    try {
      const out = await makeThumb(p, w);
      return { status: 200, body: out, headers: { 'Content-Type': 'image/jpeg', 'Cache-Control': 'public, max-age=86400' } };
    } catch (e) {
      // No original (or not an image): send the visitor to the original address instead
      return { status: 302, headers: { Location: 'https://gigsintoonmedia.blob.core.windows.net/media/' + p.split('/').map(encodeURIComponent).join('/'), 'Cache-Control': 'no-store' } };
    }
  }
});

// Owner: make thumbnails in bulk, e.g. {paths:[...]} or {all:true, from:0, count:150}
app.http('manageThumbs', {
  methods: ['POST'],
  authLevel: 'anonymous',
  route: 'manage/thumbs',
  handler: async (req) => {
    if (!isOwner(req)) return json({ error: 'Owner only' }, 403);
    const b = await req.json().catch(() => ({}));
    let paths = Array.isArray(b.paths) ? b.paths : [];
    let total = null;
    if (b.all) {
      const all = [];
      for await (const it of container().listBlobsFlat()) {
        const n = it.name;
        if (/^(thumbs|social|tmp)\//i.test(n) || !/\.(jpe?g|png|webp)$/i.test(n)) continue;
        all.push(n);
      }
      all.sort(); total = all.length;
      const from = Math.max(0, Number(b.from) || 0);
      paths = all.slice(from, from + Math.min(400, Number(b.count) || 150));
    }
    const sizes = (Array.isArray(b.sizes) ? b.sizes : [320, 640]).map(Number).filter(s => SIZES.has(s));
    let made = 0, skipped = 0; const failed = [];
    const work = [];
    for (const raw of paths) { const p = cleanPath(raw); if (!p) { skipped++; continue; } for (const w of sizes) work.push([p, w]); }
    let i = 0;
    await Promise.all(Array.from({ length: 6 }, async () => {
      while (i < work.length) {
        const [p, w] = work[i++];
        try {
          if (!b.force && await container().getBlockBlobClient(`thumbs/${w}/${p}`).exists()) { skipped++; continue; }
          await makeThumb(p, w); made++;
        } catch (e) { failed.push(`${w} ${p}: ${e.message}`.slice(0, 200)); }
      }
    }));
    return json({ ok: true, total, done: paths.length, made, skipped, failed: failed.slice(0, 20), failedCount: failed.length });
  }
});

module.exports = { cleanPath };
