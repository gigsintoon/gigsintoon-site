// Festive snow (Michael, 24 Dec 2026).
// Falls gently over the public pages from 1 December to 6 January, then switches itself off
// until next December. Never blocks clicks (pointer-events: none). A small ❄️ button lets a
// visitor turn it off or on again; the choice is remembered in this browser. Skipped when the
// device asks for reduced motion. Fewer flakes on small screens; pauses when the tab is hidden.
(function () {
  var now = new Date(), m = now.getMonth() + 1, d = now.getDate();
  var test = /[?&]snow=1\b/.test(location.search);           // ?snow=1 shows it out of season (for checking)
  if (!test && !(m === 12 || (m === 1 && d <= 6))) return;
  if (/^\/(admin|add|gaps|messages|todo|settings|visitors|followers|socialstats|tonight)\b/.test(location.pathname)) return;
  if (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches) return;

  var KEY = 'gitSnowOff';
  function getOff() { try { return localStorage.getItem(KEY) === '1'; } catch (e) { return false; } }
  function setOff(v) { try { v ? localStorage.setItem(KEY, '1') : localStorage.removeItem(KEY); } catch (e) {} }

  function start() {
    var btn = document.createElement('button');
    btn.type = 'button';
    btn.style.cssText = 'position:fixed;left:12px;bottom:12px;z-index:30;width:40px;height:40px;border-radius:50%;' +
      'border:1px solid #2c2f35;background:rgba(27,29,33,.85);color:#fff;font-size:20px;line-height:1;cursor:pointer;padding:0';
    document.body.appendChild(btn);

    var cv = null, ctx, flakes = [], raf = 0, W = 0, H = 0, dpr = 1, last = 0;

    function size() {
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      W = innerWidth; H = innerHeight;
      cv.width = W * dpr; cv.height = H * dpr;
      cv.style.width = W + 'px'; cv.style.height = H + 'px';
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      var n = Math.round(Math.min(120, Math.max(30, W * H / 14000)));
      while (flakes.length < n) flakes.push(flake(true));
      flakes.length = n;
    }
    function flake(anyY) {
      var r = 1 + Math.random() * 2.6;
      return { x: Math.random() * W, y: anyY ? Math.random() * H : -5, r: r,
               vy: 18 + r * 14 + Math.random() * 12, sway: Math.random() * 6.28, sw: .4 + Math.random() * .8,
               a: .45 + Math.random() * .45 };
    }
    function frame(t) {
      var dt = Math.min(.05, (t - (last || t)) / 1000); last = t;
      ctx.clearRect(0, 0, W, H);
      for (var i = 0; i < flakes.length; i++) {
        var f = flakes[i];
        f.sway += f.sw * dt;
        f.y += f.vy * dt;
        f.x += Math.sin(f.sway) * 12 * dt;
        if (f.y > H + 5 || f.x < -10 || f.x > W + 10) { flakes[i] = flake(false); continue; }
        ctx.globalAlpha = f.a;
        ctx.beginPath(); ctx.arc(f.x, f.y, f.r, 0, 6.2832); ctx.fill();
      }
      raf = requestAnimationFrame(frame);
    }
    function on() {
      if (cv) return;
      cv = document.createElement('canvas');
      cv.setAttribute('aria-hidden', 'true');
      cv.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:30';
      document.body.appendChild(cv);
      ctx = cv.getContext('2d'); ctx.fillStyle = '#fff';
      flakes = []; size(); ctx.fillStyle = '#fff';
      last = 0; raf = requestAnimationFrame(frame);
    }
    function off() {
      cancelAnimationFrame(raf); raf = 0;
      if (cv) { cv.remove(); cv = null; }
    }
    function label() {
      var isOff = getOff();
      btn.textContent = '❄️';
      btn.style.opacity = isOff ? '.45' : '1';
      btn.title = isOff ? 'Turn the snow on' : 'Turn the snow off';
      btn.setAttribute('aria-label', btn.title);
    }
    btn.addEventListener('click', function () { var v = !getOff(); setOff(v); v ? off() : on(); label(); });
    addEventListener('resize', function () { if (cv) { size(); ctx.fillStyle = '#fff'; } });
    document.addEventListener('visibilitychange', function () {
      if (!cv) return;
      if (document.hidden) { cancelAnimationFrame(raf); raf = 0; }
      else if (!raf) { last = 0; raf = requestAnimationFrame(frame); }
    });
    label();
    if (!getOff()) on();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
