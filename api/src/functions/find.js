// Admin search (Dec 2026): GET /api/manage/find?q=  (owner) -> bands, releases and gigs matching the text.
// Used by the search box in the gold admin bar, so Micky can jump straight to anything, posted or not.
const { app, json, isOwner } = require('../shared-releases');
const fc = require('../fromcatalogue');

const fold = t => String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

app.http('adminFind', {
  methods: ['GET'],
  authLevel: 'anonymous',
  route: 'manage/find',
  handler: async (request, context) => {
    if (!isOwner(request)) return json({ error: 'Not allowed.' }, 403);
    const q = fold((request.query.get('q') || '').trim());
    if (q.length < 2) return json({ bands: [], releases: [], gigs: [] });
    // Filters from the search panel: ex=Album,Single,EP,Other,bands,gigs (hide those); unposted=1 (only releases not posted yet).
    const ex = new Set((request.query.get('ex') || '').split(',').map(x => x.trim()).filter(Boolean));
    const unposted = request.query.get('unposted') === '1';
    const typeKey = t => (['Album', 'Single', 'EP'].includes(t) ? t : 'Other');
    try {
      const s = await require('../catalogue').load();
      const has = v => fold(v).includes(q), starts = v => fold(v).startsWith(q);
      const rank = name => (starts(name) ? 0 : 1);
      const bandName = id => (s.bands.get(id) || {}).Name || '';
      const bands = (ex.has('bands') || unposted) ? [] : s.Bands.filter(b => has(b.Name))
        .map(b => ({ BandId: b.BandId, Name: b.Name, ReleaseCount: (s.relByBand.get(b.BandId) || []).length }))
        .sort((a, b) => rank(a.Name) - rank(b.Name) || a.Name.localeCompare(b.Name)).slice(0, 15);
      const releases = s.Releases.filter(r => !ex.has(typeKey(r.ReleaseType)) && (!unposted || (r.Status || 'NotPosted') === 'NotPosted'))
        .filter(r => has(r.Title) || has(r.ArtistDisplay) || has(`${bandName(r.BandId)} ${r.Title}`))
        .map(r => ({ ReleaseId: r.ReleaseId, Title: r.Title, Artist: r.ArtistDisplay || bandName(r.BandId), Type: r.ReleaseType,
                     Date: String(r.ReleaseDate || '').slice(0, 10), Status: r.Status || null }))
        .sort((a, b) => rank(a.Title) - rank(b.Title) || a.Title.localeCompare(b.Title)).slice(0, 25);
      const gigs = (ex.has('gigs') || unposted) ? [] : s.Gigs.map(g => fc.gigRow(s, g)).filter(g => has(g.Bands) || has(g.Venue) || has(g.TourName))
        .map(g => ({ GigId: g.GigId, Date: String(g.GigDate || '').slice(0, 10), Bands: g.Bands, Venue: g.Venue }))
        .sort((a, b) => b.Date.localeCompare(a.Date)).slice(0, 15);
      return json({ bands, releases, gigs });
    } catch (err) { context.error(err); return json({ error: 'Search failed' }, 500); }
  }
});
