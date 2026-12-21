// Shared by the simple public pages (about, contact, privacy, 404): footer year and the visit counter.
// (Moved out of inline <script> tags on 25 Nov 2026 so the CSP can block inline scripts.)
(function () {
  var yr = document.getElementById('yr'); if (yr) yr.textContent = new Date().getFullYear();
  // Not counted: devices Micky has marked as his own, automated browsers, and test/preview copies of the site
  var skip = (function(){try{return localStorage.getItem('gigsNoCount')==='1'||navigator.webdriver||!/(^|\.)gigsintoon\.co\.uk$/.test(location.hostname)}catch(e){return false}})();
  if (!skip) try { fetch('/api/hit', { method: 'POST', headers: { 'Content-Type': 'application/json' }, keepalive: true,
    body: JSON.stringify({ path: location.pathname, ref: document.referrer, tz: (Intl.DateTimeFormat().resolvedOptions().timeZone || '') }) }).catch(function () {}); } catch (e) { /* ignore */ }
})();
// Report faults in the browser (Dec 2026): just the message, file, line and page – shown on the visitors page so problems get fixed.
(function () {
  if (!/(^|\.)gigsintoon\.co\.uk$/.test(location.hostname)) return;
  var sent = 0;
  function report(msg, src, line) {
    if (sent >= 3 || !msg) return; sent++;
    try { fetch('/api/hit', { method: 'POST', headers: { 'Content-Type': 'application/json' }, keepalive: true,
      body: JSON.stringify({ jserr: { msg: String(msg).slice(0, 300), src: String(src || '').slice(0, 200), line: line || 0, page: (location.pathname + location.search).slice(0, 120) } }) }).catch(function () {}); } catch (e) { /* ignore */ }
  }
  // Only the site's own scripts: in-app browsers (Facebook/Instagram iabjs://) and extensions add their own code to the page (21 Dec 2026)
  window.addEventListener('error', function (e) { if (e instanceof ErrorEvent && (!e.filename || /^https?:/.test(e.filename))) report(e.message, e.filename, e.lineno); });
  window.addEventListener('unhandledrejection', function (e) { var r = e.reason; report('Unhandled: ' + (r && r.message ? r.message : String(r)), r && r.stack ? String(r.stack).split('\n')[1] : '', 0); });
})();
