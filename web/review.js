// "2026 on Gigs in toon" review page (built 26 Dec 2026, not linked from the menu yet).
// Uses only public APIs: /api/years/2026, /api/search?all=1, /api/reacts/top?period=year, /api/vote?past=1, /api/aoty
(function () {
  var Y = 2026;
  var $ = function (id) { return document.getElementById(id); };
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  var nice = function (iso) { var d = new Date(iso); return isNaN(d) ? '' : d.getUTCDate() + ' ' + MON[d.getUTCMonth()]; };
  var get = function (u) { return fetch(u).then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; }); };
  var cover = function (r) { return r.CoverUrl ? '<img src="' + esc(r.CoverUrl) + '" alt="Cover of ' + esc(r.Title) + ' by ' + esc(r.Artist) + '" loading="lazy">' : ''; };
  var stat = function (n, label) { return '<div class="rv-stat"><b>' + esc(n) + '</b><span>' + esc(label) + '</span></div>'; };
  Promise.all([get('/api/years/' + Y), get('/api/search?all=1'), get('/api/reacts/top?period=year'), get('/api/vote?past=1'), get('/api/aoty')]).then(function (res) {
    var yr = res[0] || {}, all = res[1] || {}, loved = (res[2] || {}).list || [], past = ((res[3] || {}).past || []).filter(function (p) { return String(p.week).slice(0, 4) === String(Y); }), aoty = res[4] || {};
    var rel = yr.releases || [], gigs = yr.gigs || [], bands = all.bands || [];
    var totalRel = bands.reduce(function (n, b) { return n + (b.ReleaseCount || 0); }, 0);
    var albums = rel.filter(function (r) { return r.ReleaseType === 'Album'; });
    var artists = {}; rel.forEach(function (r) { artists[r.Artist] = 1; });
    $('rvStats').innerHTML = '<div class="rv-grid">' +
      stat(rel.length, 'new releases from ' + Y) + stat(albums.length, Y + ' albums') + stat(Object.keys(artists).length, 'artists with ' + Y + ' releases') +
      stat(gigs.length, 'gigs in ' + Y) + stat(totalRel.toLocaleString('en-GB'), 'releases on the site') + stat(bands.length.toLocaleString('en-GB'), 'bands on the site') + '</div>';
    if (albums.length) $('rvNew').innerHTML = '<h2>The ' + Y + ' albums</h2><p class="muted">Every new album from ' + Y + ' in my collection, in release order.</p><ul class="rv-covers">' +
      albums.map(function (r) { return '<li><a href="/band/' + r.BandId + '">' + cover(r) + '<b>' + esc(r.Title) + '</b><span>' + esc(r.Artist) + ' · ' + nice(r.ReleaseDate) + '</span></a></li>'; }).join('') + '</ul>';
    if (gigs.length) $('rvGigs').innerHTML = '<h2>Gigs in ' + Y + '</h2><ul class="rv-gigs">' + gigs.map(function (g) {
      return '<li><a href="/gig/' + g.GigId + '">' + (g.ImageUrl ? '<img src="' + esc(g.ImageUrl) + '" alt="' + esc(g.Bands) + ' at ' + esc(g.Venue) + '" loading="lazy">' : '') + '<b>' + esc(g.Bands) + '</b><span>' + esc(g.Venue) + ' · ' + nice(g.GigDate) + '</span></a></li>'; }).join('') + '</ul>';
    if (loved.length) $('rvLoved').innerHTML = '<h2>Your most-loved releases</h2><p class="muted">The releases you tapped ❤️ on most this year.</p><ol class="rv-covers">' +
      loved.slice(0, 10).map(function (r) { return '<li><a href="/band/' + r.BandId + '">' + cover(r) + '<b>' + esc(r.Title) + '</b><span>' + esc(r.Artist) + ' · ' + (r.Hearts || 0) + ' ❤️</span></a></li>'; }).join('') + '</ol>';
    if (past.length) $('rvVote').innerHTML = '<h2>Weekly vote winners</h2><ul class="rv-covers">' + past.slice().reverse().map(function (p) {
      var w = (p.entries || []).find(function (e) { return (p.winners || [])[0] === e.ReleaseId; }) || {};
      var r = (p.results || []).find(function (x) { return x.id === w.ReleaseId; }) || {};
      return '<li>' + cover(w) + '<b>' + esc(w.Title || '') + '</b><span>' + esc(w.Artist || '') + ' · week ' + esc(p.weekNo) + (r.pct != null ? ' · ' + r.pct + '%' : '') + '</span></li>'; }).join('') + '</ul>';
    $('rvAoty').innerHTML = '<h2>Albums of ' + Y + '</h2><p>' + (aoty.resultsOut ? 'The results are in – <a href="/aoty">see the followers\u2019 top albums and my own list</a>.' : 'The results of the albums of the year vote are revealed on New Year\u2019s Eve – <a href="/aoty">see the page</a>.') + '</p>';
  });
})();
