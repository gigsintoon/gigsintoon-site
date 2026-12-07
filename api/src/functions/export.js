// The overnight daily copy of the catalogue, and its status.
//
// Private blob container "catalogue":
//   master/latest.json                  points at the current file for each table (see src/master.js)
//   master/YYYY-MM-DD/<Table>.json.gz   a dated copy of every table, made each night (14 days kept)
//   backup/<name>/...                   copies kept for good (never tidied away)
//
// The overnight run (.github/scripts/nightly.py) calls GET /api/nightly/export, which makes today's dated copy.
const { app } = require('@azure/functions');
const { json, fail, ukDay } = require('../db');
const { isRunner, isOwner } = require('../auth');
const { BlobServiceClient } = require('@azure/storage-blob');

function catalogue() {
  return BlobServiceClient.fromConnectionString(process.env.STORAGE_CONNECTION_STRING).getContainerClient('catalogue');
}
const readJson = async (c, path) => JSON.parse((await c.getBlobClient(path).downloadToBuffer()).toString('utf8'));

app.http('nightlyExport', {
  methods: ['GET'],
  authLevel: 'anonymous',
  route: 'nightly/export',
  handler: async (request, context) => {
    if (!isRunner(request)) return json({ error: 'Only the overnight run.' }, 403);
    const day = ukDay();
    try {
      return json({ day, storage: true, daily: await require('../master').daily(day) });
    } catch (err) { return fail(context, err); }
  }
});

// GET /api/manage/export-status (owner) -> the current manifest
app.http('manageExportStatus', {
  methods: ['GET'],
  authLevel: 'anonymous',
  route: 'manage/export-status',
  handler: async (request, context) => {
    if (!isOwner(request)) return json({ error: 'Not allowed.' }, 403);
    try {
      const blob = catalogue().getBlobClient('master/latest.json');
      if (!(await blob.exists())) return json({ ok: false, note: 'No copy yet.' });
      return json(JSON.parse((await blob.downloadToBuffer()).toString('utf8')));
    } catch (err) { return fail(context, err); }
  }
});

// GET  /api/manage/catalogue-backup (owner) -> the dated copies (with where each came from) and the kept backups
// POST /api/manage/catalogue-backup {day:"YYYY-MM-DD", name} -> copies master/<day>/ to backup/<name>/ for good
app.http('manageCatalogueBackup', {
  methods: ['GET', 'POST'],
  authLevel: 'anonymous',
  route: 'manage/catalogue-backup',
  handler: async (request, context) => {
    if (!isOwner(request)) return json({ error: 'Not allowed.' }, 403);
    try {
      const c = catalogue();
      if (request.method === 'GET') {
        const days = new Map(), backups = new Map();
        for await (const b of c.listBlobsFlat({ prefix: '' })) {
          let m = b.name.match(/^master\/(\d{4}-\d{2}-\d{2})\/manifest\.json$/);
          if (m) { const x = await readJson(c, b.name).catch(() => ({})); days.set(m[1], { day: m[1], source: x.source || (x.dailyAt ? 'storage' : 'sql'), ok: x.ok, totalRows: x.totalRows }); }
          m = b.name.match(/^backup\/([^/]+)\//);
          if (m) { const k = backups.get(m[1]) || { name: m[1], files: 0, bytes: 0 }; k.files++; k.bytes += b.properties.contentLength || 0; backups.set(m[1], k); }
        }
        return json({ ok: true, days: [...days.values()].sort((a, b) => (a.day < b.day ? -1 : 1)), backups: [...backups.values()] });
      }
      const b = await request.json().catch(() => ({}));
      const day = String(b.day || ''), name = String(b.name || '');
      if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !/^[\w.-]{3,60}$/.test(name)) return json({ ok: false, error: 'Give day (YYYY-MM-DD) and name' }, 400);
      const copied = [];
      for await (const x of c.listBlobsFlat({ prefix: `master/${day}/` })) {
        const to = `backup/${name}/` + x.name.slice(`master/${day}/`.length);
        const buf = await c.getBlobClient(x.name).downloadToBuffer();
        await c.getBlockBlobClient(to).uploadData(buf, { blobHTTPHeaders: { blobContentType: x.properties.contentType || 'application/octet-stream' } });
        copied.push({ to, bytes: buf.length });
      }
      if (!copied.length) return json({ ok: false, error: `No files under master/${day}/` }, 404);
      return json({ ok: true, copied });
    } catch (err) { return fail(context, err); }
  }
});

// GET /api/manage/catalogue-rows?day=YYYY-MM-DD|backup/<name>&table=Releases&key=ReleaseId&ids=1,2 (owner)
// Reads rows from a dated copy (or kept backup) of the catalogue, e.g. to restore a write-up changed by mistake (Dec 2026).
app.http('manageCatalogueRows', {
  methods: ['GET'],
  authLevel: 'anonymous',
  route: 'manage/catalogue-rows',
  handler: async (request, context) => {
    if (!isOwner(request)) return json({ error: 'Not allowed.' }, 403);
    try {
      const day = String(request.query.get('day') || ''), table = String(request.query.get('table') || '');
      const key = String(request.query.get('key') || ''), ids = String(request.query.get('ids') || '').split(',').filter(Boolean);
      const base = /^\d{4}-\d{2}-\d{2}$/.test(day) ? `master/${day}/` : /^backup\/[\w.-]{3,60}$/.test(day) ? `${day}/` : null;
      if (!base || !/^\w{1,40}$/.test(table)) return json({ ok: false, error: 'Give day and table' }, 400);
      const zlib = require('zlib');
      const buf = await catalogue().getBlobClient(`${base}${table}.json.gz`).downloadToBuffer();
      let rows = JSON.parse(zlib.gunzipSync(buf).toString('utf8')).rows || [];
      if (key && ids.length) rows = rows.filter(r => ids.includes(String(r[key])));
      return json({ ok: true, rows: rows.slice(0, 500) });
    } catch (err) { return fail(context, err); }
  }
});

// POST /api/manage/backup-links (owner / Site jobs) -> download links (valid 1 hour) for a full backup (Dec 2026):
// the newest daily copy of the catalogue (master/<day>/*) plus one file holding every Table Storage table
// (visits, votes, Guess the Cover, Albums of the year, ❤️ taps, memories…), made now. The weekly laptop backup uses it.
app.http('manageBackupLinks', {
  methods: ['POST'],
  authLevel: 'anonymous',
  route: 'manage/backup-links',
  handler: async (request, context) => {
    if (!isOwner(request)) return json({ error: 'Not allowed.' }, 403);
    try {
      const { BlobSASPermissions } = require('@azure/storage-blob');
      const { TableServiceClient, TableClient } = require('@azure/data-tables');
      const zlib = require('zlib');
      const c = catalogue();
      let newest = null;
      for await (const b of c.listBlobsFlat({ prefix: 'master/' })) {
        const m = b.name.match(/^master\/(\d{4}-\d{2}-\d{2})\/manifest\.json$/); if (m && (!newest || m[1] > newest)) newest = m[1];
      }
      if (!newest) return json({ ok: false, error: 'No daily copy found' }, 404);
      // Every table, as one gzipped JSON file
      const cs = process.env.STORAGE_CONNECTION_STRING, tables = {};
      for await (const t of TableServiceClient.fromConnectionString(cs).listTables()) {
        const rows = [];
        for await (const e of TableClient.fromConnectionString(cs, t.name).listEntities()) { const { etag, ...rest } = e; rows.push(rest); }
        tables[t.name] = rows;
      }
      const day = ukDay(), tname = `exports/tables-${day}.json.gz`;
      const tbuf = zlib.gzipSync(Buffer.from(JSON.stringify({ made: new Date().toISOString(), tables })));
      await c.getBlockBlobClient(tname).uploadData(tbuf, { blobHTTPHeaders: { blobContentType: 'application/gzip' } });
      const expiresOn = new Date(Date.now() + 3600e3), files = [];
      const link = async (name, as) => files.push({ as, url: await c.getBlobClient(name).generateSasUrl({ permissions: BlobSASPermissions.parse('r'), expiresOn }) });
      for await (const b of c.listBlobsFlat({ prefix: `master/${newest}/` })) await link(b.name, 'catalogue/' + b.name.slice(`master/${newest}/`.length));
      await link(tname, 'tables.json.gz');
      // tidy old table exports (keep 3)
      const old = [];
      for await (const b of c.listBlobsFlat({ prefix: 'exports/tables-' })) old.push(b.name);
      for (const n of old.sort().slice(0, -3)) await c.deleteBlob(n).catch(() => {});
      return json({ ok: true, catalogueDay: newest, tables: Object.fromEntries(Object.entries(tables).map(([k, v]) => [k, v.length])), files });
    } catch (err) { return fail(context, err); }
  }
});
