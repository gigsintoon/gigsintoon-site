const { app } = require('@azure/functions');
const { BlobServiceClient, BlobSASPermissions } = require('@azure/storage-blob');
const { json, ukDay } = require('../db');
const store = require('../store');

const { isOwner } = require('../auth');
const S = require('../save');

function mediaBaseUrl() {
  const cs = process.env.STORAGE_CONNECTION_STRING || '';
  const account = (cs.match(/AccountName=([^;]+)/) || [])[1];
  return account ? `https://${account}.blob.core.windows.net/media/` : null;
}

async function readImportFile(name) {
  const svc = BlobServiceClient.fromConnectionString(process.env.STORAGE_CONNECTION_STRING);
  const container = svc.getContainerClient('import');
  if (!(await container.exists())) throw new Error("There's no container called 'import' in the storage account.");
  // Accept the file at the top level or inside a folder (e.g. _import/releases-11.json)
  const seen = [];
  for await (const b of container.listBlobsFlat()) {
    seen.push(b.name);
    if (b.name === name || b.name.endsWith('/' + name)) {
      const buf = await container.getBlobClient(b.name).downloadToBuffer();
      return JSON.parse(buf.toString('utf8').replace(/^\uFEFF/, ''));
    }
  }
  throw new Error(`${name} isn't in the 'import' container. Files found: ${seen.slice(0, 20).join(', ') || 'none'}`);
}

// POST or GET /api/manage/import ("admin" is reserved by Azure Functions)?file=releases-11.json
app.http('adminImport', {
  methods: ['GET', 'POST'],
  authLevel: 'anonymous',
  route: 'manage/import',
  handler: async (request, context) => {
    if (!isOwner(request)) return json({ error: 'Not allowed.' }, 403);
    const file = request.query.get('file') || '';
    if (!/^[\w.-]+\.json$/.test(file)) return json({ error: 'Give ?file=releases-MM.json' }, 400);
    try {
      // ?url= lets a month file be supplied from this site's own GitHub repository instead of the import container
      const src = request.query.get('url');
      let rows;
      if (src) {
        if (!src.startsWith('https://raw.githubusercontent.com/gigsintoon/gigsintoon-site/')) return json({ ok: false, error: 'url not allowed' }, 400);
        const r = await fetch(src);
        if (!r.ok) return json({ ok: false, error: 'Could not fetch ' + src + ' (' + r.status + ')' }, 400);
        rows = JSON.parse((await r.text()).replace(/^\uFEFF/, ''));
      } else rows = await readImportFile(file);
      return json({ ok: true, file, ...(await S.importFile(rows)) });
    } catch (err) {
      return failDetail(context, err);
    }
  }
});

function failDetail(context, err) {
  context.error(err);
  const details = [err.name, err.code, err.statusCode, err.message,
    ...(err.precedingErrors || []).map(e => e.message),
    err.originalError && err.originalError.message].filter(Boolean);
  return json({ ok: false, error: details.join(' | ') || String(err) }, 500);
}

function mediaContainer() {
  return BlobServiceClient.fromConnectionString(process.env.STORAGE_CONNECTION_STRING).getContainerClient('media');
}

// Blob paths look like the folder on the laptop: "11 - November/11th/Band - Title.jpg"
function cleanPath(p) {
  const s = String(p || '').replace(/\\/g, '/').replace(/^\/+/, '');
  if (!s || s.includes('..') || s.length > 400) return null;
  return s;
}

const CONTENT_TYPES = { jpg: 'image/jpeg', jpeg: 'image/jpeg', jfif: 'image/jpeg', png: 'image/png',
  webp: 'image/webp', gif: 'image/gif' };


// POST /api/manage/release  body: one release (same shape as a row in releases-MM.json) or an array of them.
// Adds the release, or updates it if band + title + date already exist; links any images listed.
app.http('adminRelease', {
  methods: ['POST'],
  authLevel: 'anonymous',
  route: 'manage/release',
  handler: async (request, context) => {
    if (!isOwner(request)) return json({ error: 'Not allowed.' }, 403);
    return S.release(request, context);
  }
});

// POST /api/manage/upload?path=11 - November/11th/Band - Title.jpg   body: the image bytes
// or  POST /api/manage/upload?path=...&url=https://...   (the site downloads the image itself)
// Saves the image into the media container and returns its permanent public URL.
// When a picture is replaced (same name), throw away its small copies so the site makes fresh ones (Dec 2026)
async function dropThumbs(path) {
  await Promise.all([320, 640].map(w => mediaContainer().getBlockBlobClient(`thumbs/${w}/${path}`).deleteIfExists().catch(() => {})));
}

app.http('adminUpload', {
  methods: ['POST'],
  authLevel: 'anonymous',
  route: 'manage/upload',
  handler: async (request, context) => {
    if (!isOwner(request)) return json({ error: 'Not allowed.' }, 403);
    const path = cleanPath(request.query.get('path'));
    const ext = (path || '').split('.').pop().toLowerCase();
    if (!path || !CONTENT_TYPES[ext]) return json({ ok: false, error: 'Give ?path= ending in .jpg, .jpeg, .png, .webp, .gif or .jfif' }, 400);
    try {
      let buf;
      const from = request.query.get('url');
      if (from) {
        // Fetch the image server-side (e.g. Apple Music / Wikipedia / Discogs cover URL)
        if (!/^https:\/\//i.test(from)) return json({ ok: false, error: 'url must be https' }, 400);
        const r = await fetch(from, { headers: { 'User-Agent': 'gigsintoon-site/1.0 (cover import)' } });
        const type = r.headers.get('content-type') || '';
        if (!r.ok || !type.startsWith('image/')) return json({ ok: false, error: `Couldn't fetch an image (${r.status} ${type})` }, 400);
        buf = Buffer.from(await r.arrayBuffer());
      } else {
        buf = Buffer.from(await request.arrayBuffer());
      }
      if (!buf.length) return json({ ok: false, error: 'The upload was empty.' }, 400);
      await mediaContainer().getBlockBlobClient(path).uploadData(buf, { blobHTTPHeaders: { blobContentType: CONTENT_TYPES[ext] } });
      await dropThumbs(path);
      return json({ ok: true, path, bytes: buf.length, url: mediaBaseUrl() + path.split('/').map(encodeURIComponent).join('/') });
    } catch (err) {
      return failDetail(context, err);
    }
  }
});

// POST /api/manage/media-delete  body: { "paths": [...], "confirm": true }
// Deletes exactly the listed images from the media container. Without "confirm": true it only reports what it would do.
app.http('adminMediaDelete', {
  methods: ['POST'],
  authLevel: 'anonymous',
  route: 'manage/media-delete',
  handler: async (request, context) => {
    if (!isOwner(request)) return json({ error: 'Not allowed.' }, 403);
    try {
      const body = await request.json();
      let paths = (body.paths || []).map(cleanPath).filter(Boolean);
      // { "allTextFiles": true } -> every .txt in the container (never images)
      if (body.allTextFiles === true) {
        paths = [];
        for await (const b of mediaContainer().listBlobsFlat()) if (/\.txt$/i.test(b.name)) paths.push(b.name);
      }
      // { "prefix": "gig videos/" } (2 Jan 2027) -> every file in that one folder (folder name must end with /)
      let byPrefix = false;
      if (typeof body.prefix === 'string' && /^[^./][^.]*\/$/.test(body.prefix)) {
        paths = []; byPrefix = true;
        for await (const b of mediaContainer().listBlobsFlat({ prefix: body.prefix })) paths.push(b.name);
      }
      const inUse = await S.imagePathsInUse();
      const c = mediaContainer();
      const result = { deleted: [], wouldDelete: [], notFound: [], keptInUse: [] };
      const listed = body.allTextFiles === true || byPrefix;   // names came straight from storage, so they exist
      const todo = [];
      for (const p of paths) {
        if (body.allTextFiles === true && !/\.txt$/i.test(p)) continue;
        if (inUse.has(p)) { result.keptInUse.push(p); continue; }
        todo.push(p);
      }
      // 20 at a time so a few thousand files finish inside the 45-second web limit
      for (let k = 0; k < todo.length; k += 20) {
        await Promise.all(todo.slice(k, k + 20).map(async p => {
          const blob = c.getBlobClient(p);
          if (body.confirm === true) {
            const r = await blob.deleteIfExists();
            if (!/^thumbs\//.test(p)) await dropThumbs(p);
            (r.succeeded ? result.deleted : result.notFound).push(p);
          } else if (listed || await blob.exists()) result.wouldDelete.push(p);
          else result.notFound.push(p);
        }));
      }
      return json({ ok: true, confirm: body.confirm === true, counts: Object.fromEntries(Object.entries(result).map(([k, v]) => [k, v.length])), ...result });
    } catch (err) {
      return failDetail(context, err);
    }
  }
});

// POST /api/manage/reset-releases  body: { "confirm": "DELETE ALL RELEASES" }
// Clears releases, their images (database rows only - files in storage are kept) and bands not on a gig bill.
app.http('adminResetReleases', {
  methods: ['POST'],
  authLevel: 'anonymous',
  route: 'manage/reset-releases',
  handler: async (request, context) => {
    if (!isOwner(request)) return json({ error: 'Not allowed.' }, 403);
    return S.resetReleases(request, context);
  }
});

// GET /api/manage/media?path=...  -> the image itself (same-origin, so the browser can read it)
app.http('adminMediaGet', {
  methods: ['GET'],
  authLevel: 'anonymous',
  route: 'manage/media',
  handler: async (request, context) => {
    if (!isOwner(request)) return json({ error: 'Not allowed.' }, 403);
    const path = cleanPath(request.query.get('path'));
    if (!path) return json({ error: 'Give ?path=' }, 400);
    try {
      const blob = mediaContainer().getBlobClient(path);
      if (!(await blob.exists())) return json({ error: 'Not found' }, 404);
      const props = await blob.getProperties();
      return { status: 200, body: await blob.downloadToBuffer(), headers: { 'Content-Type': props.contentType || 'application/octet-stream', 'Cache-Control': 'no-store' } };
    } catch (err) {
      return failDetail(context, err);
    }
  }
});

// POST /api/manage/media-copy  body: { "from": "...", "to": "..." }  -> copies a file inside the media container
app.http('adminMediaCopy', {
  methods: ['POST'],
  authLevel: 'anonymous',
  route: 'manage/media-copy',
  handler: async (request, context) => {
    if (!isOwner(request)) return json({ error: 'Not allowed.' }, 403);
    try {
      const body = await request.json();
      const from = cleanPath(body.from), to = cleanPath(body.to);
      if (!from || !to) return json({ ok: false, error: 'Give from and to' }, 400);
      const c = mediaContainer();
      const src = c.getBlobClient(from);
      if (!(await src.exists())) return json({ ok: false, error: 'Source not found' }, 404);
      const props = await src.getProperties();
      await c.getBlockBlobClient(to).uploadData(await src.downloadToBuffer(), { blobHTTPHeaders: { blobContentType: props.contentType } });
      await dropThumbs(to);
      return json({ ok: true, from, to, url: mediaBaseUrl() + to.split('/').map(encodeURIComponent).join('/') });
    } catch (err) {
      return failDetail(context, err);
    }
  }
});

// POST /api/manage/release-delete  body: { "band": "...", "title": "...", "date": "YYYY-MM-DD", "confirm": true }
// Removes one release (and its image links - the image files stay in storage).
app.http('adminReleaseDelete', {
  methods: ['POST'],
  authLevel: 'anonymous',
  route: 'manage/release-delete',
  handler: async (request, context) => {
    if (!isOwner(request)) return json({ error: 'Not allowed.' }, 403);
    return S.releaseDelete(request, context);
  }
});

// POST /api/manage/release-images  body: [{ band, title, date, images: [{ kind, path, order }] }]
// Links images to releases that already exist, without touching any other release details.
app.http('adminReleaseImages', {
  methods: ['POST'],
  authLevel: 'anonymous',
  route: 'manage/release-images',
  handler: async (request, context) => {
    if (!isOwner(request)) return json({ error: 'Not allowed.' }, 403);
    return S.releaseImages(request, context);
  }
});

// ---------------------------------------------------------------------------
// Admin list page: releases by month, with the spreadsheet colours, and changing a colour.
//
// Colour   Status                     (as in the spreadsheet)
// none     NotPosted
// orange   Drafted (or Posted, not on the Sonos playlist yet)
// green    Posted + on the Sonos playlist
// red      DoNotPost
//
// A change made here is saved straight away and also remembered, so a later
// re-import from the spreadsheet doesn't undo it (kept in music.StatusOverrides). Once the change has been copied into the spreadsheet the
// override can be cleared (DELETE /api/manage/status-overrides).

// GET /api/manage/month?m=6 -> every release in that month (all statuses)
app.http('adminMonth', {
  methods: ['GET'],
  authLevel: 'anonymous',
  route: 'manage/month',
  handler: async (request, context) => {
    if (!isOwner(request)) return json({ error: 'Not allowed.' }, 403);
    return S.month(request, context);
  }
});

// POST /api/manage/status  { "id": 123, "colour": "orange" | "green" | "none" | "red" }
app.http('adminStatus', {
  methods: ['POST'],
  authLevel: 'anonymous',
  route: 'manage/status',
  handler: async (request, context) => {
    if (!isOwner(request)) return json({ error: 'Not allowed.' }, 403);
    return S.status(request, context);
  }
});

// GET /api/manage/status-overrides -> colour changes made on the site that aren't in the spreadsheet yet
// DELETE /api/manage/status-overrides?ids=1,2,3 (or no ids = all) -> forget them once the spreadsheet matches
app.http('adminStatusOverrides', {
  methods: ['GET', 'DELETE'],
  authLevel: 'anonymous',
  route: 'manage/status-overrides',
  handler: async (request, context) => {
    if (!isOwner(request)) return json({ error: 'Not allowed.' }, 403);
    return S.statusOverrides(request, context);
  }
});

// POST /api/manage/charts  { updates: [{ id, pos }], overwrite? } — sets UK chart peaks (by default only where none is set yet)
app.http('adminCharts', {
  methods: ['POST'],
  authLevel: 'anonymous',
  route: 'manage/charts',
  handler: async (request, context) => {
    if (!isOwner(request)) return json({ error: 'Not allowed.' }, 403);
    return S.charts(request, context);
  }
});

// GET /api/manage/site-info -> sizes and counts for the Settings page (cached 10 minutes)
// Page view totals from Table Storage (live, no database needed)
async function trafficNow() {
  const days = []; const t = new Date(ukDay() + 'T12:00:00Z');
  for (const d = new Date('2026-11-12T12:00:00Z'); d <= t; d.setUTCDate(d.getUTCDate() + 1)) days.push(d.toISOString().slice(0, 10));
  const per = await Promise.all(days.map(async d => (await store.rows('pageviews', d)).reduce((s, r) => s + Number(r.Views || 0), 0)));
  const sumLast = n => per.slice(-n).reduce((a, b) => a + b, 0);
  return { Today: per[per.length - 1] || 0, Week: sumLast(7), Month: sumLast(30), AllTime: sumLast(per.length) };
}
app.http('adminSiteInfo', {
  methods: ['GET'],
  authLevel: 'anonymous',
  route: 'manage/site-info',
  handler: async (request, context) => {
    if (!isOwner(request)) return json({ error: 'Not allowed.' }, 403);
    try {
      // Counted once a day (first time you open Settings that day); Refresh forces a new count
      if (!request.query.get('fresh')) {
        const saved = await store.getCached('site-info', ukDay()).catch(() => undefined);
        if (saved) return json({ ...saved, traffic: await trafficNow().catch(() => null) });
      }
      const out = {};
      const fromStorage = await S.siteInfoCounts();
      out.db = fromStorage.db;
      const svc = BlobServiceClient.fromConnectionString(process.env.STORAGE_CONNECTION_STRING);
      const tally = async (name) => {
        const c = { files: 0, bytes: 0, images: 0, imageBytes: 0, folders: {} };
        for await (const b of svc.getContainerClient(name).listBlobsFlat()) {
          const n = b.properties.contentLength || 0; c.files++; c.bytes += n;
          if (/\.(jpe?g|png|gif|webp|jfif)$/i.test(b.name)) { c.images++; c.imageBytes += n; }
          const top = b.name.includes('/') ? b.name.split('/')[0] : '(top level)';
          const f = c.folders[top] || (c.folders[top] = { files: 0, bytes: 0 }); f.files++; f.bytes += n;
        }
        return c;
      };
      out.media = await tally('media');
      out.import = await tally('import');
      out.counts = fromStorage.counts;
      out.traffic = await trafficNow().catch(() => null);
      out.at = new Date().toISOString();
      out.countedAt = new Date().toISOString();
      await store.setCached('site-info', ukDay(), out).catch(() => {});
      return json(out);
    } catch (err) { return failDetail(context, err); }
  }
});

// POST /api/manage/fix-names (owner) { titles: [{ id, title }], bands: [{ from, to }] }
// Corrects spelling of release titles, and band names (merging into an existing band of the right name).
app.http('adminFixNames', {
  methods: ['POST'],
  authLevel: 'anonymous',
  route: 'manage/fix-names',
  handler: async (request, context) => {
    if (!isOwner(request)) return json({ error: 'Not allowed.' }, 403);
    return S.fixNames(request, context);
  }
});

// POST /api/manage/release-fix (owner) { fixes: [{ id, type?, date?, region?, chart?, title?, writeUp? }] } — corrects single fields on releases
// (region: 'UK' | 'US' | 'Japan' | 'Australia' | null; chart: number or null to clear)
app.http('adminReleaseFix', {
  methods: ['POST'],
  authLevel: 'anonymous',
  route: 'manage/release-fix',
  handler: async (request, context) => {
    if (!isOwner(request)) return json({ error: 'Not allowed.' }, 403);
    return S.releaseFix(request, context);
  }
});

// POST /api/manage/upload-link?path=gig photos/Mon D YYYY Band.jpg  (owner)
// Returns a short-lived (15 min), write-only link for that one image, so photos can be
// uploaded straight to storage (PUT with header x-ms-blob-type: BlockBlob) without going via GitHub.
app.http('adminUploadLink', {
  methods: ['POST'],
  authLevel: 'anonymous',
  route: 'manage/upload-link',
  handler: async (request, context) => {
    if (!isOwner(request)) return json({ error: 'Not allowed.' }, 403);
    const path = cleanPath(request.query.get('path'));
    const ext = (path || '').split('.').pop().toLowerCase();
    // Videos too (Dec 2026, for gig reels): .mp4/.mov only under "gig videos/".
    const VIDEO = { mp4: 'video/mp4', mov: 'video/quicktime' };
    const types = /^gig videos\//i.test(path || '') ? { ...CONTENT_TYPES, ...VIDEO } : CONTENT_TYPES;
    if (!path || (!types[ext] && !/^sync\/[^/]+\.json$/i.test(path))) return json({ ok: false, error: 'Give ?path= ending in .jpg, .jpeg, .png, .webp, .gif or .jfif (or .mp4/.mov under gig videos/)' }, 400);
    try {
      // Spreadsheet sync file (15 Dec 2026): sync/<name>.json goes to the PRIVATE catalogue container, not the public media one
      if (/^sync\/[\w .-]{1,80}\.json$/i.test(path)) {
        const blob = BlobServiceClient.fromConnectionString(process.env.STORAGE_CONNECTION_STRING).getContainerClient('catalogue').getBlockBlobClient(path);
        const uploadUrl = await blob.generateSasUrl({ permissions: BlobSASPermissions.parse('cw'),
          startsOn: new Date(Date.now() - 60 * 1000), expiresOn: new Date(Date.now() + 15 * 60 * 1000), contentType: 'application/json' });
        return json({ ok: true, path, uploadUrl, contentType: 'application/json', expiresInMinutes: 15 });
      }
      const blob = mediaContainer().getBlockBlobClient(path);
      if (!VIDEO[ext]) await dropThumbs(path);
      const uploadUrl = await blob.generateSasUrl({ permissions: BlobSASPermissions.parse('cw'),
        startsOn: new Date(Date.now() - 60 * 1000), expiresOn: new Date(Date.now() + 15 * 60 * 1000),
        contentType: types[ext] });
      return json({ ok: true, path, uploadUrl, contentType: types[ext],
        url: mediaBaseUrl() + path.split('/').map(encodeURIComponent).join('/'), expiresInMinutes: 15 });
    } catch (err) {
      return failDetail(context, err);
    }
  }
});

app.http('adminMarkSent', {
  methods: ['POST'],
  authLevel: 'anonymous',
  route: 'manage/mark-sent',
  handler: async (request, context) => {
    if (!isOwner(request)) return json({ error: 'Not allowed.' }, 403);
    return S.markSent(request, context);
  }
});

// GET /api/manage/storage-usage (2 Jan 2027) -> bytes and file counts per container and top-level folder
app.http('adminStorageUsage', {
  methods: ['GET'],
  authLevel: 'anonymous',
  route: 'manage/storage-usage',
  handler: async (request, context) => {
    if (!isOwner(request)) return json({ error: 'Not allowed.' }, 403);
    try {
      const svc = BlobServiceClient.fromConnectionString(process.env.STORAGE_CONNECTION_STRING);
      const out = {};
      for await (const c of svc.listContainers()) {
        const t = { bytes: 0, files: 0, folders: {} };
        for await (const b of svc.getContainerClient(c.name).listBlobsFlat()) {
          const n = b.properties.contentLength || 0, top = b.name.includes('/') ? b.name.split('/')[0] : '(top)';
          t.bytes += n; t.files++;
          const f = t.folders[top] || (t.folders[top] = { bytes: 0, files: 0 });
          f.bytes += n; f.files++;
        }
        out[c.name] = t;
      }
      return json(out);
    } catch (err) {
      return failDetail(context, err);
    }
  }
});

// Blob soft delete (2 Jan 2027): GET shows the media account's blob service settings; POST {days} turns on
// "soft delete" so a deleted or overwritten file can be restored for that many days (0 turns it off).
app.http('adminBlobSettings', {
  methods: ['GET', 'POST'],
  authLevel: 'anonymous',
  route: 'manage/blob-settings',
  handler: async (request, context) => {
    if (!isOwner(request)) return json({ error: 'Not allowed.' }, 403);
    try {
      const svc = BlobServiceClient.fromConnectionString(process.env.STORAGE_CONNECTION_STRING);
      if (request.method === 'POST') {
        const b = await request.json().catch(() => ({}));
        const days = Math.max(0, Math.min(365, parseInt(b.days, 10) || 0));
        await svc.setProperties({ deleteRetentionPolicy: days ? { enabled: true, days } : { enabled: false } });
      }
      const p = await svc.getProperties();
      return json({ ok: true, softDelete: p.deleteRetentionPolicy, versioning: p.isVersioningEnabled ?? null, staticWebsite: p.staticWebsite && p.staticWebsite.enabled });
    } catch (err) {
      return failDetail(context, err);
    }
  }
});

// Social card clean-up (2 Jan 2027): POST {days:60, dryRun} removes files under media/social/ last changed more
// than `days` ago. Buffer keeps its own copy of every picture once a post is made, so old cards aren't needed.
// Run weekly by the "Social card tidy-up" workflow.
app.http('adminSocialPrune', {
  methods: ['POST'],
  authLevel: 'anonymous',
  route: 'manage/social-prune',
  handler: async (request, context) => {
    if (!isOwner(request)) return json({ error: 'Not allowed.' }, 403);
    try {
      const b = await request.json().catch(() => ({}));
      const days = Math.max(30, parseInt(b.days, 10) || 60), dry = !!b.dryRun;
      const cutoff = Date.now() - days * 86400000, c = mediaContainer();
      let removed = 0, bytes = 0, kept = 0; const sample = [];
      for await (const x of c.listBlobsFlat({ prefix: 'social/' })) {
        const t = x.properties.lastModified ? x.properties.lastModified.getTime() : Date.now();
        if (t >= cutoff) { kept++; continue; }
        if (!dry) await c.deleteBlob(x.name, { deleteSnapshots: 'include' }).catch(() => {});
        removed++; bytes += x.properties.contentLength || 0; if (sample.length < 5) sample.push(x.name);
      }
      return json({ ok: true, dryRun: dry, days, removed, mb: Math.round(bytes / 1048576), kept, sample });
    } catch (err) {
      return failDetail(context, err);
    }
  }
});
