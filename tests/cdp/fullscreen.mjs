// Fullscreen button / F key visibility across browser, fullscreen-PWA and standalone modes.
// Headless Chromium can't emulate display-mode, so a controllable fake
// '(display-mode: fullscreen)' query is installed before the page's scripts run.
export default async function ({ send, ev, base, sleep }) {
  const out = [];
  const ok = (n, c, x = '') => out.push(`${c ? 'PASS' : 'FAIL'} ${n}${x ? ' — ' + x : ''}`);
  const hidden = `({ btn: document.getElementById('btn-settings-fullscreen').classList.contains('hidden'),
                     icon: document.getElementById('btn-fullscreen').classList.contains('hidden'),
                     help: document.getElementById('help-fullscreen-key').classList.contains('hidden'),
                     pause: document.getElementById('btn-pause-fullscreen').classList.contains('hidden') })`;

  await send('Page.addScriptToEvaluateOnNewDocument', { source: `
    (() => {
      const real = window.matchMedia.bind(window);
      const listeners = [];
      const fake = { matches: false, media: '(display-mode: fullscreen)',
                     addEventListener: (t, f) => listeners.push(f), removeEventListener() {} };
      window.__setDisplayFullscreen = (v) => { fake.matches = v; listeners.forEach((f) => f({ matches: v })); };
      window.matchMedia = (q) => q.includes('display-mode: fullscreen') ? fake : real(q);
    })();` });
  await send('Page.navigate', { url: `${base}/asteroids.html` });
  await sleep(2500);

  let h = await ev(hidden);
  ok('browser tab: button + help shown, and in the pause menu and the quick settings', !h.btn && !h.help && !h.pause && !h.icon, JSON.stringify(h));

  // The window's and the screen's sizes (the app covers the screen unless told otherwise)
  const sizes = (w, h, sw = w, sh = h, aw = sw, ah = sh) => ev(`(() => {
    Object.defineProperties(window, { outerWidth: { value: ${w}, configurable: true }, outerHeight: { value: ${h}, configurable: true } });
    Object.defineProperties(screen, { width: { value: ${sw}, configurable: true }, height: { value: ${sh}, configurable: true },
      availWidth: { value: ${aw}, configurable: true }, availHeight: { value: ${ah}, configurable: true } });
    window.dispatchEvent(new Event('resize')); })()`);
  await sizes(852, 883, 852, 883, 852, 785);
  await ev('__setDisplayFullscreen(true)');
  h = await ev(hidden);
  ok('fullscreen PWA: button + help hidden (live update), and in the pause menu and the quick settings', h.btn && h.help && h.pause && h.icon, JSON.stringify(h));
  // (on some phones it leaves a strip by the camera, which browser fullscreen doesn't cover either)
  await sizes(852, 850, 852, 883, 852, 785);
  h = await ev(hidden);
  ok('fullscreen PWA short of the screen by a strip by the camera: still hidden', h.btn && h.icon, JSON.stringify(h));
  // In desktop mode (a Googlebook) the "fullscreen" app opens in a window
  await sizes(985, 857, 1773, 1108, 1773, 1072);
  h = await ev(hidden);
  ok('fullscreen PWA in a window (Googlebook): button shown, and in the quick settings', !h.btn && !h.help && !h.pause && !h.icon, JSON.stringify(h));
  await sizes(1773, 1072, 1773, 1108, 1773, 1072);
  h = await ev(hidden);
  ok('fullscreen PWA in a maximized window, beside the taskbar: button shown', !h.btn && !h.icon, JSON.stringify(h));
  await sizes(1773, 1108, 1773, 1108, 1773, 1072);
  h = await ev(hidden);
  ok('fullscreen PWA made fullscreen by the window\'s own button: hidden again', h.btn && h.icon, JSON.stringify(h));
  ok('F key ignored in fullscreen PWA', await ev(`(() => {
    let called = false;
    const orig = document.documentElement.requestFullscreen;
    document.documentElement.requestFullscreen = () => { called = true; return Promise.resolve(); };
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'f', code: 'KeyF' }));
    document.documentElement.requestFullscreen = orig;
    return !called;
  })()`));

  await ev('__setDisplayFullscreen(false)');
  await ev(`(() => { for (const k of ['outerWidth', 'outerHeight']) delete window[k];
    for (const k of ['width', 'height', 'availWidth', 'availHeight']) delete screen[k]; window.dispatchEvent(new Event('resize')); })()`);
  h = await ev(hidden);
  ok('standalone window: button shown again', !h.btn && !h.help && !h.pause && !h.icon, JSON.stringify(h));

  await ev(`document.getElementById('btn-settings-fullscreen').click()`, { userGesture: true });
  await sleep(800);
  const fs = await ev('!!document.fullscreenElement');
  h = await ev(hidden);
  ok('in API fullscreen: button still shown so it can exit', fs && !h.btn, `fullscreen=${fs}`);
  const status = () => ev(`document.getElementById('fullscreen-status').textContent`);
  ok('pause menu says Fullscreen: On', (await status()) === 'ON');
  // The pause menu's Fullscreen button turns it off (and on) too
  await ev(`document.getElementById('btn-pause-fullscreen').click()`, { userGesture: true });
  await sleep(800);
  ok('pause menu Fullscreen button leaves fullscreen, and says Off', !(await ev('!!document.fullscreenElement')) && (await status()) === 'OFF');
  await ev(`document.getElementById('btn-pause-fullscreen').click()`, { userGesture: true });
  await sleep(800);
  ok('pause menu Fullscreen button enters fullscreen again', (await ev('!!document.fullscreenElement')) && (await status()) === 'ON');
  await ev('document.exitFullscreen()');
  await sleep(500);
  // The quick settings button turns it on (showing the exit-fullscreen icon) and off
  const icon = () => ev(`(() => { const b = document.getElementById('btn-fullscreen');
    return { on: !!document.fullscreenElement, exitIcon: b.classList.contains('on') && getComputedStyle(b.querySelector('.fs-exit')).display !== 'none'
      && getComputedStyle(b.querySelector('.fs-enter')).display === 'none' }; })()`);
  await ev(`document.getElementById('btn-fullscreen').click()`, { userGesture: true });
  await sleep(800);
  let ic = await icon();
  ok('quick settings Fullscreen button enters fullscreen, showing the exit icon', ic.on && ic.exitIcon, JSON.stringify(ic));
  await ev(`document.getElementById('btn-fullscreen').click()`, { userGesture: true });
  await sleep(800);
  ic = await icon();
  ok('quick settings Fullscreen button leaves fullscreen, showing the enter icon', !ic.on && !ic.exitIcon, JSON.stringify(ic));

  // (Chromium has the prefixed API too, so both go)
  ok('no Fullscreen API (iPhone): hidden', await ev(`(() => {
    for (const name of ['fullscreenEnabled', 'webkitFullscreenEnabled']) Object.defineProperty(document, name, { value: false, configurable: true });
    const r = !window.__asteroidsGameInstance.canToggleFullscreen();
    delete document.fullscreenEnabled;
    delete document.webkitFullscreenEnabled;
    return r;
  })()`));
  // Safari before 16.4 (iPads) has only the webkit-prefixed API, whose calls return nothing
  ok('only the webkit-prefixed API (older iPads): offered, and the button uses it', await ev(`(() => {
    const el = document.documentElement;
    Object.defineProperty(document, 'fullscreenEnabled', { value: undefined, configurable: true });
    Object.defineProperty(el, 'requestFullscreen', { value: undefined, configurable: true });
    let called = false;
    const orig = el.webkitRequestFullscreen;
    el.webkitRequestFullscreen = () => { called = true; };
    const g = window.__asteroidsGameInstance, offered = g.canToggleFullscreen();
    g.toggleFullscreen();
    el.webkitRequestFullscreen = orig;
    delete document.fullscreenEnabled;
    delete el.requestFullscreen;
    return offered && called;
  })()`));
  return out;
}
