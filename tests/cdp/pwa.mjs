// PWA: service worker, manifest, Chrome installability, and offline play
// (the web server is stopped partway through).
import net from 'node:net';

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

  // A poor connection: the server takes the request and never answers. After
  // NETWORK_TIMEOUT (3 s), the cached copy opens.
  stopServer();
  await sleep(1000);
  const port = Number(new URL(base).port);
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
  const offline = await ev(`(async () => ({ title: document.title, game: !!window.__asteroidsGameInstance,
    tw: getComputedStyle(document.getElementById('screen-pause')).position, // never enlarged (see fitOverlay)
    fonts: await Promise.all(["10px 'Press Start 2P'", "10px 'Share Tech Mono'"].map((f) => document.fonts.load(f)))
      .then((faces) => faces.every((list) => list.length > 0 && list.every((f) => f.status === 'loaded'))) }))()`);
  ok('loads offline', offline?.game && offline.title.startsWith('Asteroids'), JSON.stringify(offline));
  ok('styles work offline', offline?.tw === 'absolute', offline?.tw);
  ok('fonts work offline', offline?.fonts === true);
  await send('Page.navigate', { url: `${base}/` });
  await sleep(3000);
  ok('root URL works offline', await ev('!!window.__asteroidsGameInstance'));
  return out;
}
