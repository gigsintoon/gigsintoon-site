// Old-style addresses (/?gig=48, /?band=12, /?date=12-22, /?year=2010) go straight to their short link (24 Dec 2026).
// Google was crawling the old forms, getting the plain home page with no canonical, and listing them as
// "Duplicate without user-selected canonical". The short links are full pages with their own title and canonical.
// Runs first in <head>, before anything is drawn. Any other bits of the address (e.g. &rel=) and the #hash are kept.
(function () {
  if (location.pathname !== '/' && location.pathname !== '/index.html') return;
  var p = new URLSearchParams(location.search);
  if (p.has('nr')) return;   // sent here by a short link's fallback page – stay put
  var map = { gig: 'gig', band: 'band', date: 'day', year: 'year' };
  for (var k in map) {
    var v = p.get(k);
    if (v && /^[\w-]{1,10}$/.test(v)) {
      p.delete(k);
      var rest = p.toString();
      location.replace('/' + map[k] + '/' + encodeURIComponent(v) + (rest ? '?' + rest : '') + location.hash);
      return;
    }
  }
})();
