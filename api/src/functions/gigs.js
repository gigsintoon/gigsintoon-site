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
