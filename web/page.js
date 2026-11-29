// Shared by the simple public pages (about, contact, privacy, 404): footer year and the visit counter.
// (Moved out of inline <script> tags on 25 Nov 2026 so the CSP can block inline scripts.)
(function () {
  var yr = document.getElementById('yr'); if (yr) yr.textContent = new Date().getFullYear();
  // Not counted: devices Micky has marked as his own, automated browsers, and test/preview copies of the site
  var skip = (function(){try{return localStorage.getItem('gigsNoCount')==='1'||navigator.webdriver||!/(^|\.)gigsintoon\.co\.uk$/.test(location.hostname)}catch(e){return false}})();
  if (!skip) try { fetch('/api/hit', { method: 'POST', headers: { 'Content-Type': 'application/json' }, keepalive: true,
    body: JSON.stringify({ path: location.pathname, ref: document.referrer, tz: (Intl.DateTimeFormat().resolvedOptions().timeZone || '') }) }); } catch (e) { /* ignore */ }
})();
