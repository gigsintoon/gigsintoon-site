const { app } = require('@azure/functions');
const { json, fail } = require('../db');
const cat = require('../catalogue');
const fc = require('../fromcatalogue');
const S = require('../save');
const { isOwner, seesAll, prelaunch, prelaunchResponse, LAUNCH_AT, isLive } = require('../auth');

// GET /api/gigs/5 -> one gig with all its pictures, bill, setlist and playlist
app.http('gig', {
  methods: ['GET'],
  authLevel: 'anonymous',
  route: 'gigs/{id:int}',
  handler: async (request, context) => {
    if (prelaunch(request)) return prelaunchResponse();
    const all = seesAll(request);
    try {
      const id = parseInt(request.params.id, 10);
      const snap = await cat.use(request);
      const out = fc.gig(snap, id, all); return out ? json(out) : json({ error: 'Gig not found.' }, 404);
    } catch (err) {
      return fail(context, err);
    }
  }
});

// POST /api/manage/gig  (owner) – add or update a gig, matched on date + headliner.
// (pass id to update a specific gig, including moving its date)
// { date:"2008-02-24", bands:["Jimmy Eat World","Support"], venue:"O2 Academy Newcastle", city:"Newcastle",
//   tour, writeUp, status:"Posted", setlist:[{band, songs:[...]}], setlistUrl, playlistUrl,
//   images:[{path:"gig tickets/Feb 24 2008 Jimmy Eat World.JPG", kind:"Ticket"}] }
app.http('adminGig', {
  methods: ['POST'],
  authLevel: 'anonymous',
  route: 'manage/gig',
  handler: async (request, context) => {
    if (!isOwner(request)) return json({ error: 'Not allowed.' }, 403);
    return S.gig(request, context);
  }
});

// POST /api/manage/gig-image (owner) { gigId, path, kind } adds a photo; { gigId, url, remove: true } takes one off
app.http('adminGigImage', {
  methods: ['POST'],
  authLevel: 'anonymous',
  route: 'manage/gig-image',
  handler: async (request, context) => {
    if (!isOwner(request)) return json({ error: 'Not allowed.' }, 403);
    return S.gigImage(request, context);
  }
});

// POST /api/manage/gig-delete (owner) { id, confirm: true } removes a gig (its bands and images links go with it).
// Without confirm it just shows what would be deleted.
app.http('adminGigDelete', {
  methods: ['POST'],
  authLevel: 'anonymous',
  route: 'manage/gig-delete',
  handler: async (request, context) => {
    if (!isOwner(request)) return json({ error: 'Not allowed.' }, 403);
    return S.gigDelete(request, context);
  }
});

// GET /api/manage/gaps (owner) -> every gig with what it's missing: photos, setlist, playlist, plus any setlist note (22 Dec 2026)
app.http('manageGaps', {
  methods: ['GET'],
  authLevel: 'anonymous',
  route: 'manage/gaps',
  handler: async (request, context) => {
    if (!isOwner(request)) return json({ error: 'Not allowed.' }, 403);
    try {
      const s = await cat.load();
      const gigs = [...s.gigsById.values()].map(g => {
        const r = fc.gigRow(s, g), imgs = s.imgGig.get(g.GigId) || [];
        let sets = []; try { sets = JSON.parse(g.SetlistJson || '[]'); } catch { sets = []; }
        return { id: g.GigId, date: String(r.GigDate).slice(0, 10), bill: r.Bands, venue: r.Venue, status: g.Status,
                 photos: imgs.filter(i => i.Kind === 'Photo' && !/^gig cards\//i.test(i.BlobPath || '')).length, cards: imgs.filter(i => /^gig cards\//i.test(i.BlobPath || '')).length, tickets: imgs.filter(i => i.Kind !== 'Photo').length,
                 setlist: sets.some(x => (x.songs || []).length), playlist: !!g.PlaylistUrl, note: g.SetlistNote || null, writeUp: !!String(g.WriteUp || '').trim() };
      }).sort((a, b) => a.date < b.date ? -1 : 1);
      return json({ ok: true, gigs });
    } catch (err) { return fail(context, err); }
  }
});

// GET /api/upcoming -> gigs Michael is going to: saved with a date of today or later and status NotPosted (so they stay
// hidden everywhere else), soonest first (22 Dec 2026). Shown as "Coming up" on the home page; after the night, set the
// gig to Posted (with photos/write-up) and it becomes a normal gig memory.
app.http('upcoming', {
  methods: ['GET'],
  authLevel: 'anonymous',
  route: 'upcoming',
  handler: async (request, context) => {
    if (prelaunch(request)) return prelaunchResponse();
    try {
      const s = await cat.load();
      const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/London' }).format(new Date());
      const gigs = [...s.gigsById.values()]
        .filter(g => g.Status === 'NotPosted' && String(fc.gigRow(s, g).GigDate).slice(0, 10) >= today)
        .map(g => { const r = fc.gigRow(s, g);
          const gb = s.gigBands.get(g.GigId) || [];
          const pic = (s.imgGig.get(g.GigId) || []).find(i => i.Kind === 'Poster' || i.Kind === 'Ticket') || (s.imgGig.get(g.GigId) || [])[0];
          return { id: g.GigId, date: String(r.GigDate).slice(0, 10), bands: gb.map(x => (s.bands.get(x.BandId) || {}).Name).filter(Boolean),
                   bandIds: gb.map(x => x.BandId), venue: r.Venue, city: (s.venues.get(g.VenueId) || {}).City || null, tour: g.TourName || null, poster: pic ? pic.PublicUrl : null }; })
        .sort((a, b) => a.date < b.date ? -1 : 1).slice(0, request.query.get('all') ? 50 : 6);
      return { status: 200, jsonBody: { gigs }, headers: { 'Cache-Control': 'public, max-age=600' } };
    } catch (err) { return fail(context, err); }
  }
});
