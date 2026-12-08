/**
 * The full-screen page of a Virtual frame (/v/<token>). Plain HTML and ES5 on purpose: it has to
 * run on old tablets and TV browsers, with no build step and no service worker. The picture is a
 * CSS background with `background-size: contain`, which far older browsers draw than `object-fit`.
 * It polls ./display with its window size, preloads the new picture and swaps it in place, keeps
 * the screen awake where the browser allows it and keeps the last picture on screen when the hub
 * can't be reached. Not paired yet and pairing open: it pairs itself (POST ./pair) and keeps the
 * key in localStorage too, sent as a header, in case the browser drops the cookie.
 */
const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

const SCRIPT = (notPaired: string) => `
(function () {
  var NOT_PAIRED = ${JSON.stringify(notPaired).replace(/</g, '\\u003c')};
  var base = location.pathname.replace(/\\/+$/, '');
  var img = document.getElementById('p');
  var current = '';
  var timer = null;
  var failures = 0;
  var lock = null;
  var msg = document.getElementById('msg');
  var storeKey = 'eink_vf:' + base;

  function savedKey() {
    try { return window.localStorage ? localStorage.getItem(storeKey) || '' : ''; } catch (e) { return ''; }
  }
  function saveKey(k) {
    try { if (window.localStorage) localStorage.setItem(storeKey, k); } catch (e) {}
  }

  function request(method, url, done, fail) {
    var xhr = new XMLHttpRequest();
    xhr.open(method, url);
    xhr.timeout = 30000;
    var k = savedKey();
    if (k) xhr.setRequestHeader('X-Kiosk-Key', k);
    xhr.onload = function () {
      var r = null;
      try { r = JSON.parse(xhr.responseText); } catch (e) {}
      done(xhr.status, r);
    };
    xhr.onerror = fail;
    xhr.ontimeout = fail;
    xhr.send();
  }

  // Nothing to show here: no picture, just a short note (or a sign for a link that is gone).
  function blank(text) {
    img.style.visibility = 'hidden';
    current = '';
    msg.innerHTML = '';
    msg.appendChild(document.createTextNode(text));
    msg.style.display = 'flex';
  }

  function pair() {
    request('POST', base + '/pair', function (status, r) {
      if (status === 200 && r) {
        if (r.key) saveKey(r.key);
        return poll();
      }
      if (status === 404) { blank('⊘'); return later(300); }
      blank(NOT_PAIRED);
      later(60);
    }, failed);
  }

  function size() {
    var dpr = window.devicePixelRatio || 1;
    var w = Math.round((window.innerWidth || document.documentElement.clientWidth) * dpr);
    var h = Math.round((window.innerHeight || document.documentElement.clientHeight) * dpr);
    var scale = Math.min(1, 4096 / Math.max(w, h));
    return { w: Math.round(w * scale), h: Math.round(h * scale) };
  }

  function later(seconds) {
    clearTimeout(timer);
    timer = setTimeout(poll, Math.max(5, seconds) * 1000);
  }

  function failed() {
    failures++;
    later(Math.min(300, 10 * Math.pow(2, failures - 1)));
  }

  function show(id, url, next) {
    var pre = new Image();
    pre.onload = function () {
      img.style.backgroundImage = 'url("' + url + '")';
      img.style.visibility = 'visible';
      current = id;
      failures = 0;
      later(next);
    };
    pre.onerror = failed;
    pre.src = url;
  }

  function poll() {
    var s = size();
    var url = base + '/display?w=' + s.w + '&h=' + s.h + '&current=' + encodeURIComponent(current) + '&t=' + new Date().getTime();
    request('GET', url, function (status, r) {
      if (status === 404) { blank('⊘'); return later(300); }
      if (status === 401) {
        if (r && r.pairing) return pair();
        blank(NOT_PAIRED);
        return later(60);
      }
      if (status !== 200 || !r) return failed();
      msg.style.display = 'none';
      if (r.action === 'show' && r.image_url) return show(r.id, r.image_url, r.next_poll_s);
      failures = 0;
      later(r.next_poll_s || 30);
    }, failed);
  }

  function keepAwake() {
    if (!navigator.wakeLock || document.visibilityState !== 'visible' || lock) return;
    navigator.wakeLock.request('screen').then(function (l) {
      lock = l;
      l.addEventListener('release', function () { lock = null; });
    }).catch(function () {});
  }

  var resized = null;
  window.addEventListener('resize', function () {
    clearTimeout(resized);
    resized = setTimeout(poll, 1500);
  });
  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'visible') { keepAwake(); poll(); }
  });

  // The pointer hides itself after a few seconds still, as on a TV.
  var idle = null;
  document.addEventListener('mousemove', function () {
    document.body.style.cursor = '';
    clearTimeout(idle);
    idle = setTimeout(function () { document.body.style.cursor = 'none'; }, 3000);
  });

  // Double tap or double click: full screen, where the browser allows it.
  document.addEventListener('dblclick', function () {
    var el = document.documentElement;
    var req = el.requestFullscreen || el.webkitRequestFullscreen || el.mozRequestFullScreen || el.msRequestFullscreen;
    if (req) try { req.call(el); } catch (e) {}
  });

  keepAwake();
  poll();
})();
`;

export function kioskPage(name: string, notPaired: string) {
  return `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="robots" content="noindex">
<meta name="mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-status-bar-style" content="black">
<meta name="theme-color" content="#000000">
<title>${escapeHtml(name)}</title>
<style>
  html, body { margin: 0; padding: 0; width: 100%; height: 100%; background: #000; overflow: hidden; }
  body { cursor: none; }
  #p { position: absolute; top: 0; left: 0; width: 100%; height: 100%; background: #000 no-repeat center; background-size: contain; visibility: hidden; }
  #msg { display: none; position: absolute; top: 0; left: 0; width: 100%; height: 100%; box-sizing: border-box; padding: 10%; align-items: center; justify-content: center; text-align: center; color: #888; font: 18px/1.5 sans-serif; }
</style>
</head>
<body>
<div id="p"></div>
<div id="msg"></div>
<script>${SCRIPT(notPaired)}</script>
</body>
</html>`;
}
