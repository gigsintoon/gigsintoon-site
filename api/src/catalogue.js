// Reads the site's catalogue from the private "catalogue" container in Azure Storage (master/latest.json points at
// the current file for each table) into memory and indexes it, so the public pages can be answered quickly.
// (Before Nov 2026 these tables lived in an Azure SQL database; the names still match its music.* tables.)
const { BlobServiceClient } = require('@azure/storage-blob');
const zlib = require('zlib');
const { isOwner } = require('./auth');

const TABLES = ['Bands', 'Releases', 'Images', 'Gigs', 'GigBands', 'Venues', 'ReleaseLinks', 'Remembering', 'FavouriteYears', 'FavouriteAlbums'];

let containerP;
function container() {
  if (!containerP) containerP = Promise.resolve(BlobServiceClient.fromConnectionString(process.env.STORAGE_CONNECTION_STRING).getContainerClient('catalogue'));
  return containerP;
}

// ---------- loading ----------
// latest.json is checked on every use (one small read); the tables are only re-read when it has changed.
let snap = null, loadedEtag = null, loading = null, checked = { at: 0, etag: null };
function forget() { checked = { at: 0, etag: null }; }
async function load() {
  if (loading) return loading;
  loading = (async () => {
    try {
      const c = await container();
      const blob = c.getBlobClient('master/latest.json');
      let etag = checked.etag;
      if (!etag || Date.now() - checked.at > 0) { etag = (await blob.getProperties()).etag; checked = { at: Date.now(), etag }; }
      if (snap && loadedEtag === etag) return snap;
      const m = JSON.parse((await blob.downloadToBuffer()).toString('utf8'));
      if (!m || !m.ok || !m.day) throw new Error('no good copy');
      const pathOf = n => ((m.tables || []).find(t => t.table === n) || {}).path || `master/${m.day}/${n}.json.gz`;
      const t = {};
      await Promise.all(TABLES.map(async n => {
        const buf = await c.getBlobClient(pathOf(n)).downloadToBuffer();
        t[n] = JSON.parse(zlib.gunzipSync(buf).toString('utf8')).rows;
      }));
      snap = build(t);
      snap.manifest = { day: m.day, finishedAt: m.finishedAt, source: m.source || 'sql' };
      loadedEtag = etag;
      return snap;
    } finally { loading = null; }
  })();
  return loading;
}

const sortBy = (arr, ...keys) => arr.sort((a, b) => { for (const k of keys) { const d = k(a, b); if (d) return d; } return 0; });
function build(t) {
  const s = { ...t };
  s.bands = new Map(t.Bands.map(b => [b.BandId, b]));
  s.venues = new Map(t.Venues.map(v => [v.VenueId, v]));
  s.gigsById = new Map(t.Gigs.map(g => [g.GigId, g]));
  s.relById = new Map(t.Releases.map(r => [r.ReleaseId, r]));
  const group = (rows, key) => { const m = new Map(); for (const r of rows) { const k = key(r); if (k == null) continue; if (!m.has(k)) m.set(k, []); m.get(k).push(r); } return m; };
  const imgOrder = (a, b) => a.SortOrder - b.SortOrder || a.ImageId - b.ImageId;
  s.imgRel = group(t.Images, i => i.ReleaseId); for (const l of s.imgRel.values()) l.sort(imgOrder);
  s.imgGig = group(t.Images, i => i.GigId); for (const l of s.imgGig.values()) l.sort(imgOrder);
  s.gigBands = group(t.GigBands, x => x.GigId); for (const l of s.gigBands.values()) l.sort((a, b) => a.BillOrder - b.BillOrder);
  s.relByMD = group(t.Releases, r => r.ReleaseMonth + '-' + r.ReleaseDay);
  s.relByBand = group(t.Releases, r => r.BandId);
  s.gigsByMD = group(t.Gigs, g => g.GigMonth + '-' + g.GigDay);
  s.links = new Map(t.ReleaseLinks.map(l => [l.ReleaseId, l]));
  return s;
}

// The loaded copy for a request (throws if it can't be read, so the request shows an error instead of wrong data)
async function use(request) { void request; return load(); }

// ---------- matching the old database's behaviour ----------
// The database compared text without regard to case (but with accents), and ignores trailing spaces.
const coll = new Intl.Collator('en', { sensitivity: 'accent' });
// (and, like the database's "word sort", it skips apostrophes and hyphens when ordering: The Killers before The K's)
const wordSort = t => String(t).replace(/['’-]/g, '');
const cmp = (a, b) => (a == null ? (b == null ? 0 : -1) : b == null ? 1 : (coll.compare(wordSort(a), wordSort(b)) || coll.compare(String(a), String(b))));
const eqText = (a, b) => a != null && b != null && coll.compare(String(a).replace(/ +$/, ''), String(b).replace(/ +$/, '')) === 0;
const ukDay = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/London' }).format(new Date());
const d10 = v => (v == null ? null : String(v).slice(0, 10));

module.exports = { forget, load, use, sortBy, coll, cmp, eqText, ukDay, d10, isOwner };
