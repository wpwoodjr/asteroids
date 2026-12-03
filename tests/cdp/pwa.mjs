// PWA: service worker, manifest, Chrome installability, and offline play
// (the web server is stopped partway through).
import net from 'node:net';
import http from 'node:http';
import crypto from 'node:crypto';
import fs from 'node:fs';

export default async function ({ send, ev, base, stopServer, sleep }) {
  const out = [];
  const ok = (n, c, x = '') => out.push(`${c ? 'PASS' : 'FAIL'} ${n}${x ? ' — ' + x : ''}`);
  const url = `${base}/asteroids.html`;

  await send('Page.navigate', { url });
  await sleep(4000);
  const state = await ev('navigator.serviceWorker.ready.then((r) => r.active.state)');
  ok('service worker active', state === 'activated', state);
  await send('Page.reload');
  await sleep(3000);
  ok('page controlled by service worker', await ev('!!navigator.serviceWorker.controller'));

  const manifest = (await send('Page.getAppManifest')).result;
  ok('manifest parsed without errors', manifest.url && manifest.errors.length === 0, JSON.stringify(manifest.errors));
  const install = (await send('Page.getInstallabilityErrors')).result;
  ok('Chrome reports installable', install.installabilityErrors?.length === 0, JSON.stringify(install.installabilityErrors));

  const icons = await ev(`Promise.all(['icons/icon-192.png', 'icons/icon-512.png', 'icons/icon.svg', 'icons/apple-touch-icon.png']
    .map((u) => fetch(u).then((r) => r.status)))`);
  ok('icons served', icons.every((s) => s === 200), JSON.stringify(icons));
  const cached = await ev(`caches.keys().then((names) => caches.open(names[0])).then((c) => c.keys())
    .then((reqs) => reqs.map((r) => r.url.replace(location.origin, '')))`);
  ok('app shell cached', cached.includes('/asteroids.html') && cached.includes('/icons/icon-192.png'), `${cached.length} entries`);
  ok('nothing from other sites cached', cached.every((u) => u.startsWith('/')), cached.filter((u) => !u.startsWith('/')).join(', '));

  // Pages are saved without their query string: one copy each, always the latest
  await send('Page.navigate', { url: `${url}?q=1` });
  await sleep(2500);
  const pages = await ev(`caches.keys().then((names) => caches.open(names[0])).then((c) => c.keys())
    .then((reqs) => reqs.map((r) => r.url.replace(location.origin, '')).filter((u) => u.includes('.html')))`);
  ok('pages cached without their query string', pages.length > 0 && pages.every((u) => !u.includes('?')), pages.join(', '));

  // GitHub Pages lets browsers reuse files for 10 minutes (max-age=600). A new version
  // still shows on the next load: the worker checks with the server each time. (A
  // server like GitHub's, which adds a marker to the page for each new version)
  stopServer();
  await sleep(1000);
  const port = Number(new URL(base).port);
  const root = new URL('../../', import.meta.url);
  let deploy = 1, served = [];
  const github = http.createServer((req, res) => {
    let p = decodeURIComponent(new URL(req.url, base).pathname);
    if (p.endsWith('/')) p += 'index.html';
    let body;
    try { body = fs.readFileSync(new URL('.' + p, root)); } catch (e) { res.writeHead(404); return res.end(); }
    if (p === '/asteroids.html') body = Buffer.from(String(body).replace('</head>', `<script>window.__deploy = ${deploy};</script></head>`));
    // (from the third version, a new service worker too)
    if (p === '/sw.js' && deploy >= 3) body = Buffer.from(String(body).replace(/const CACHE_VERSION = '[^']*';/, "const CACHE_VERSION = 'asteroids-test';"));
    const etag = `"${crypto.createHash('sha1').update(body).digest('hex')}"`;
    const headers = { 'Cache-Control': 'max-age=600', ETag: etag };
    const fresh = req.headers['if-none-match'] === etag;
    served.push(`${fresh ? 304 : 200} ${p}`);
    if (fresh) { res.writeHead(304, headers); return res.end(); }
    const type = { html: 'text/html', js: 'text/javascript', png: 'image/png', svg: 'image/svg+xml', webmanifest: 'application/manifest+json' }[p.split('.').pop()];
    res.writeHead(200, { ...headers, 'Content-Type': type || 'application/octet-stream' });
    res.end(body);
  });
  const pageSockets = new Set();
  github.on('connection', (s) => { pageSockets.add(s); s.on('close', () => pageSockets.delete(s)); });
  await new Promise((resolve) => github.listen(port, '127.0.0.1', resolve));
  await send('Page.navigate', { url });
  await sleep(2500);
  await send('Page.navigate', { url });
  await sleep(2500);
  const first = await ev('window.__deploy');
  deploy = 2;
  served = [];
  await send('Page.navigate', { url });
  await sleep(2500);
  ok('a new version shows on the next load, though GitHub Pages says to reuse files for 10 minutes', first === 1 && (await ev('window.__deploy')) === 2,
    `${first} then ${await ev('window.__deploy')}: ${served.join(', ')}`);
  await send('Page.reload');
  await sleep(2500);
  ok('an unchanged page costs only a "not modified" answer', served.includes('304 /asteroids.html'), served.join(', '));
  // A third version with a new service worker, which installs while the browser still
  // holds the second (and may reuse it for 10 minutes): it must save the third. (The
  // worker updates without loading a page, which would refresh the browser's copy first.)
  deploy = 3;
  await ev('navigator.serviceWorker.getRegistration().then((r) => r.update())');
  let names;
  for (let i = 0; i < 30 && JSON.stringify(names) !== '["asteroids-test"]'; i++) { await sleep(200); names = await ev('caches.keys()'); }
  ok('a new service worker installs and replaces the old cache', JSON.stringify(names) === '["asteroids-test"]', JSON.stringify(names));
  await new Promise((resolve) => { github.close(resolve); for (const s of pageSockets) s.destroy(); });
  await sleep(500);

  // A poor connection: the server takes the request and never answers. After
  // NETWORK_TIMEOUT (3 s), the cached copy opens.
  const sockets = new Set();
  const silent = net.createServer((socket) => sockets.add(socket)); // (holds connections open, never answering)
  await new Promise((resolve) => silent.listen(port, '127.0.0.1', resolve));
  await ev('window.__before = true'); // (gone once a new page has opened)
  // (a query the browser hasn't loaded, so it isn't answered from its own HTTP cache;
  // the service worker's copy is found without it)
  // (not waiting on the navigation itself: without the timeout it never ends)
  send('Page.navigate', { url: `${url}?slow=1` });
  await sleep(5000);
  // (nor on the page answering, which it doesn't while that navigation hangs)
  const opened = await Promise.race([ev('!window.__before && !!window.__asteroidsGameInstance'), sleep(2000).then(() => 'no answer')]);
  ok('opens from the cache when the network is too slow', opened === true, String(opened));
  await new Promise((resolve) => { silent.close(resolve); for (const s of sockets) s.destroy(); });

  // Offline: no server at all, load again
  await sleep(500);
  await send('Page.navigate', { url });
  await sleep(3000);
  const offline = await ev(`(async () => ({ title: document.title, game: !!window.__asteroidsGameInstance, deploy: window.__deploy,
    tw: getComputedStyle(document.getElementById('screen-pause')).position, // never enlarged (see fitOverlay)
    fonts: await Promise.all(["10px 'Press Start 2P'", "10px 'Share Tech Mono'"].map((f) => document.fonts.load(f)))
      .then((faces) => faces.every((list) => list.length > 0 && list.every((f) => f.status === 'loaded'))) }))()`);
  ok('loads offline', offline?.game && offline.title.startsWith('Asteroids'), JSON.stringify(offline));
  ok('offline: the latest version, saved from the server by the new service worker', offline?.deploy === 3, `version ${offline?.deploy}`);
  ok('styles work offline', offline?.tw === 'absolute', offline?.tw);
  ok('fonts work offline', offline?.fonts === true);
  await send('Page.navigate', { url: `${base}/` });
  await sleep(3000);
  ok('root URL works offline', await ev('!!window.__asteroidsGameInstance'));
  return out;
}
