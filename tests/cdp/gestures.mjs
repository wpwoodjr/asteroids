// Gesture controls (Settings: Controls), driven with real touches from the browser:
// on the move pad (a thumb stick) a finger landing in its middle third thrusts until it
// lifts, and one left or right of the middle turns, landing there or sliding there;
// Fire just fires, always free for the other thumb. Then the aim dial.
export default async function ({ send, ev, base, sleep }) {
  const out = [];
  const ok = (n, c, x = '') => out.push(`${c ? 'PASS' : 'FAIL'} ${n}${x ? ' — ' + x : ''}`);
  await send('Emulation.setDeviceMetricsOverride', { width: 443, height: 746, deviceScaleFactor: 2.4375, mobile: true });
  await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  await send('Page.navigate', { url: `${base}/asteroids.html` });
  await sleep(2500);

  const g = 'window.__asteroidsGameInstance';
  const shown = (id) => ev(`document.getElementById('${id}').offsetHeight > 0`);
  ok('buttons by default: no move pad', (await ev(`${g}.controls`)) === 'buttons' && !(await shown('btn-touch-turn')) && (await shown('btn-touch-left')) && (await shown('btn-touch-thrust')));
  await ev(`document.getElementById('btn-settings-controls').click()`);
  ok('Settings: Controls switches to the move pad, and says so (MOVE PAD)', (await ev(`${g}.gestureControls`)) && (await shown('btn-touch-turn'))
    && !(await shown('btn-touch-left')) && !(await shown('btn-touch-right')) && !(await shown('btn-touch-thrust'))
    && (await ev(`document.querySelector('[data-controls-status]').textContent`)) === 'MOVE PAD');
  ok('gestures are saved', (await ev(`JSON.parse(localStorage.getItem('asteroids_settings')).controls`)) === 'gestures');

  await ev(`(() => { const g = ${g}; g.startGame(); g.ship.invulnerable = 1e9; g.asteroids = []; })()`);
  await sleep(300);
  const middle = (id) => ev(`(() => { const r = document.getElementById('${id}').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
  const keys = () => ev(`(() => { const k = ${g}.keys; return { left: k.left, right: k.right, thrust: k.thrust, bullets: ${g}.shots || 0 }; })()`);
  const touch = async (type, points) => { await send('Input.dispatchTouchEvent', { type, touchPoints: points }); await sleep(60); };
  // A finger held still (with a real finger's jitter) for 1.2 s, then lifted: the keys
  // while held, and whether the browser made a click from it. A click means the touch
  // went through the browser's gesture detection, which on Android Chrome makes a still
  // finger a long press, and the phone buzzes.
  await ev(`window.__clicks = 0; addEventListener('click', () => window.__clicks++, true)`);
  const hold = async (x, y, id) => {
    await ev('window.__clicks = 0');
    await touch('touchStart', [{ x, y, id }]);
    for (let i = 1; i <= 12; i++) { await sleep(40); await touch('touchMove', [{ x: x + (i % 2), y, id }]); }
    const held = await keys();
    await touch('touchEnd', []); await sleep(300);
    return { held, clicks: await ev('window.__clicks') };
  };

  // The move pad: a finger landing in its middle thrusts until it lifts, turning too as it
  // slides to either side; one landing to either side only turns, wherever it slides
  const turn = await middle('btn-touch-turn');
  const pad = await ev(`(() => { const r = document.getElementById('btn-touch-turn').getBoundingClientRect(); return { w: r.width, h: r.height }; })()`);
  const side = pad.w * 0.35; // (the middle third is pad.w / 6 either side of the middle)
  const has = (id, name) => ev(`document.getElementById('${id}').classList.contains('${name}')`);
  const only = (k, ...want) => ['left', 'right', 'thrust'].every((key) => k[key] === want.includes(key));
  await touch('touchStart', [{ x: turn.x, y: turn.y, id: 1 }]);
  let k = await keys();
  ok('move pad: a finger landing in its middle thrusts (and the pad shows it), without turning', only(k, 'thrust')
    && (await has('btn-touch-turn', 'thrusting')), JSON.stringify(k));
  await touch('touchMove', [{ x: turn.x - side, y: turn.y, id: 1 }]);
  k = await keys();
  ok('move pad: slid left, the ship turns left (and the pad shows it), still thrusting', only(k, 'left', 'thrust')
    && (await has('btn-touch-turn', 'turning-left')), JSON.stringify(k));
  await touch('touchMove', [{ x: turn.x + side, y: turn.y + 20, id: 1 }]);
  k = await keys();
  ok('move pad: slid right of the middle, it turns right, still thrusting', only(k, 'right', 'thrust'), JSON.stringify(k));
  await touch('touchMove', [{ x: turn.x + 5, y: turn.y - 20, id: 1 }]);
  k = await keys();
  ok('move pad: back to the middle, it stops turning, still thrusting', only(k, 'thrust'), JSON.stringify(k));
  await touch('touchMove', [{ x: turn.x - 200, y: turn.y - 100, id: 1 }]);
  k = await keys();
  ok('move pad: followed off the pad', only(k, 'left', 'thrust'), JSON.stringify(k));
  await touch('touchEnd', []);
  k = await keys();
  ok('move pad: lifted, it stops', only(k), JSON.stringify(k));

  for (const [where, x, want] of [['left part', turn.x - side, 'left'], ['right part', turn.x + side, 'right']]) {
    await touch('touchStart', [{ x, y: turn.y, id: 7 }]);
    k = await keys();
    ok(`move pad: a finger landing on its ${where} turns ${want} at once, and only that`, only(k, want), JSON.stringify(k));
    await touch('touchEnd', []);
  }
  await touch('touchStart', [{ x: turn.x - side, y: turn.y, id: 2 }]);
  await touch('touchMove', [{ x: turn.x, y: turn.y, id: 2 }]);
  k = await keys();
  ok('move pad: landed to the left and slid to the middle, it stops, without thrust', only(k), JSON.stringify(k));
  await touch('touchMove', [{ x: turn.x + side, y: turn.y, id: 2 }]);
  k = await keys();
  ok('move pad: and on to the right, it turns right, still without thrust', only(k, 'right'), JSON.stringify(k));
  await touch('touchEnd', []);
  k = await keys();
  ok('move pad: lifted, it stops turning', only(k), JSON.stringify(k));
  let h = await hold(turn.x, turn.y, 3);
  ok('move pad: a finger held still thrusts throughout, and stays out of the browser\'s long press (no buzz on Android)', only(h.held, 'thrust') && h.clicks === 0, JSON.stringify(h));

  // Fire just fires, as a finger lands, while the other thumb steers
  // (counting the shots: a bullet can hit a rock of the next wave and be gone)
  await ev(`(() => { const g = ${g}, fire = g.fireBullet.bind(g); g.bullets = []; g.shots = 0;
    g.fireBullet = () => { const n = g.bullets.length; fire(); g.shots += g.bullets.length - n; }; })()`);
  const fire = await middle('btn-touch-fire');
  const steer = { x: turn.x + side, y: turn.y, id: 4 };
  await touch('touchStart', [{ x: turn.x, y: turn.y, id: 4 }]);
  await touch('touchMove', [steer]);
  await touch('touchStart', [steer, { x: fire.x, y: fire.y, id: 5 }]);
  k = await keys();
  ok('Fire fires as a finger lands, while the move pad turns right and thrusts', k.bullets === 1 && only(k, 'right', 'thrust'), JSON.stringify(k));
  await touch('touchMove', [steer, { x: fire.x, y: fire.y - 40, id: 5 }]);
  k = await keys();
  ok('Fire: slid, it only fired (no thrust or turn change from it)', k.bullets === 1 && only(k, 'right', 'thrust'), JSON.stringify(k));
  await touch('touchMove', [steer]); // (Fire's finger lifted: a touchEnd lifts them all)
  await touch('touchStart', [steer, { x: fire.x, y: fire.y, id: 6 }]);
  k = await keys();
  ok('Fire: tapped again, it fires again, still steering', k.bullets === 2 && only(k, 'right', 'thrust'), JSON.stringify(k));
  await touch('touchEnd', []);

  // The aim dial: Settings: Controls again. A big ring over the move pad's place; a finger
  // on the ring points the way to face, and the ship turns the short way round at its
  // usual speed and stops there; in the middle it keeps the last aim. A finger landing in
  // the inner circle thrusts until it lifts, wherever it slides. (this.aim is the way in
  // the world, a quarter turn back from the screen's when the playfield is drawn upright.)
  await ev(`document.getElementById('btn-settings-controls').click()`);
  const place = await ev(`(() => { const r = document.getElementById('btn-touch-turn').getBoundingClientRect(); return { w: r.width, h: r.height }; })()`);
  ok('Settings: Controls goes on to the aim dial, round, and says so', (await ev(`${g}.controls`)) === 'aim' && Math.abs(place.w - place.h) < 1
    && (await ev(`document.querySelector('[data-controls-status]').textContent`)) === 'AIM PAD'
    && (await ev(`JSON.parse(localStorage.getItem('asteroids_settings')).controls`)) === 'aim'
    && !(await ev(`document.getElementById('aim-dial').classList.contains('hidden')`)), JSON.stringify(place));
  const at = await ev(`${g}.dial`);
  const quarter = (await ev(`${g}.rotated`)) ? Math.PI / 2 : 0;
  ok('aim dial: bigger than the move pad\'s place (2.25 times across)', Math.abs(2 * at.r - 2.25 * place.w) < 1, JSON.stringify(at));
  const world = (screen) => screen - quarter;
  const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
  const aim = () => ev(`${g}.aim`);
  const near = (a, b, tol = 0.02) => a !== null && Math.abs(wrap(a - b)) < tol;
  const facing = () => ev(`${g}.ship.angle`);
  const ring = (screen, r = at.r * 0.6) => ({ x: at.x + r * Math.cos(screen), y: at.y + r * Math.sin(screen) });
  const pointer = async () => parseFloat(await ev(`document.getElementById('aim-dial').style.getPropertyValue('--aim')`));
  await ev(`(() => { const g = ${g}; g.ship.angle = ${world(-Math.PI / 2)}; g.ship.vx = g.ship.vy = 0; })()`);

  await touch('touchStart', [{ x: at.x, y: at.y, id: 8 }]);
  k = await keys();
  ok('aim dial: a finger landing in the middle thrusts (and the dial shows it), without aiming or turning', only(k, 'thrust')
    && (await aim()) === null && (await has('aim-dial', 'thrusting')) && !(await has('aim-dial', 'aiming')), JSON.stringify(k));
  let p = ring(0);
  await touch('touchMove', [{ ...p, id: 8 }]);
  k = await keys();
  let a = await aim();
  ok('aim dial: slid out to the right (the ship facing up), it aims right and turns right, still thrusting', only(k, 'right', 'thrust')
    && near(a, world(0)) && (await has('aim-dial', 'aiming')) && near(await pointer(), Math.PI / 2), `${a} ${JSON.stringify(k)}`);
  await sleep(700);
  k = await keys();
  let f = await facing();
  ok('aim dial: it stops when it faces right, still thrusting', only(k, 'thrust') && near(f, world(0), 0.1), `${f.toFixed(3)} ${JSON.stringify(k)}`);
  await sleep(300);
  ok('aim dial: and stays there', Math.abs((await facing()) - f) < 1e-9);
  await touch('touchMove', [{ x: at.x + 3, y: at.y + 3, id: 8 }]);
  k = await keys();
  ok('aim dial: slid back into the middle, it keeps that aim, still thrusting', only(k, 'thrust') && near(await aim(), world(0)), JSON.stringify(k));
  await touch('touchEnd', []);
  k = await keys();
  ok('aim dial: lifted, it stops', only(k) && (await aim()) === null && !(await has('aim-dial', 'aiming')) && !(await has('aim-dial', 'thrusting')), JSON.stringify(k));

  p = ring(-Math.PI / 2);
  await touch('touchStart', [{ ...p, id: 8 }]);
  k = await keys();
  ok('aim dial: a finger landing on the ring, up, aims that way without thrust, turning left (the short way)', only(k, 'left')
    && near(await aim(), world(-Math.PI / 2)), JSON.stringify(k));
  await sleep(700);
  f = await facing();
  ok('aim dial: it faces up, without thrust', near(f, world(-Math.PI / 2), 0.1) && only(await keys()), f.toFixed(3));
  p = { x: at.x - 0.15 * at.r, y: at.y + 0.6 * at.r };
  await touch('touchMove', [{ ...p, id: 8 }]);
  k = await keys();
  ok('aim dial: slid round to down and a little left, it turns left (the short way)', only(k, 'left'), JSON.stringify(k));
  await touch('touchMove', [{ x: at.x - 150, y: at.y - 200, id: 8 }]);
  k = await keys();
  a = await aim();
  ok('aim dial: followed off the dial, it still aims (up and left), still without thrust', !k.thrust && near(a, world(Math.atan2(-200, -150))), `${a} ${JSON.stringify(k)}`);
  await touch('touchEnd', []);

  // The inner circle is a third of the way out
  for (const [out, thrusts] of [[at.r / 3 - 4, true], [at.r / 3 + 6, false]]) {
    p = ring(-Math.PI / 2, out);
    await touch('touchStart', [{ ...p, id: 9 }]);
    k = await keys();
    a = await aim();
    ok(`aim dial: landing ${Math.round(out)} px out (the inner circle is ${Math.round(at.r / 3)}), it ${thrusts ? 'thrusts without aiming' : 'aims without thrust'}`,
      thrusts ? k.thrust && a === null : !k.thrust && a !== null, `${a} ${JSON.stringify(k)}`);
    await touch('touchEnd', []);
  }

  // A little way off its edge counts, further out doesn't; nor does a button
  const offEdge = (out) => ev(`(() => {
    for (let i = 0; i < 16; i++) {
      const t = i / 16 * 2 * Math.PI, x = ${at.x} + ${out} * Math.cos(t), y = ${at.y} + ${out} * Math.sin(t);
      if (x < 2 || y < 2 || x > innerWidth - 2 || y > innerHeight - 2) continue;
      if (!document.elementFromPoint(x, y)?.closest('button, a, input')) return { x, y, t };
    }
    return null;
  })()`);
  p = await offEdge(at.r + 10);
  if (p) await touch('touchStart', [{ x: p.x, y: p.y, id: 10 }]);
  k = await keys();
  a = await aim();
  ok('aim dial: a finger landing just off its edge counts, aiming that way without thrust', p && !k.thrust && near(a, world(wrap(p.t))), `${JSON.stringify(p)} ${a} ${JSON.stringify(k)}`);
  await touch('touchEnd', []);
  p = await offEdge(at.r + 30);
  if (p) await touch('touchStart', [{ x: p.x, y: p.y, id: 11 }]);
  k = await keys();
  ok('aim dial: one landing further off is not taken for it', p && only(k) && (await aim()) === null, `${JSON.stringify(p)} ${JSON.stringify(k)}`);
  await touch('touchEnd', []);
  h = await hold(at.x, at.y, 13);
  ok('aim dial: a finger held still thrusts throughout, and stays out of the browser\'s long press (no buzz on Android)', only(h.held, 'thrust') && h.clicks === 0, JSON.stringify(h));
  h = p ? await hold(p.x, p.y, 14) : null;
  ok('aim dial: a finger held further off is not taken for it, and on the playfield doesn\'t buzz either', h && only(h.held) && h.clicks === 0, JSON.stringify(h));
  // Paused, the dial does nothing, and a finger resting there still doesn't buzz; the
  // pause menu's buttons keep the browser's handling (a tap is a click)
  await ev(`${g}.togglePause()`); await sleep(300);
  h = await hold(at.x, at.y, 15);
  ok('paused: a finger held on the dial does nothing and doesn\'t buzz', only(h.held) && h.clicks === 0 && (await ev(`${g}.state`)) === 'PAUSED', JSON.stringify(h));
  const resume = await middle('btn-resume-game');
  await ev('window.__clicks = 0');
  await touch('touchStart', [{ ...resume, id: 16 }]); await touch('touchEnd', []); await sleep(300);
  ok('paused: a tap on Resume still works', (await ev('window.__clicks')) === 1 && (await ev(`${g}.state`)) === 'PLAYING');
  const hyper = await middle('btn-touch-hyperspace');
  await touch('touchStart', [{ x: hyper.x, y: hyper.y, id: 12 }]);
  k = await keys();
  ok('aim dial: a finger on Hyperspace, next to it, is not taken for it', !k.thrust && (await aim()) === null, JSON.stringify(k));
  await touch('touchEnd', []);
  await ev(`(() => { const g = ${g}; if (g.ship.hyperTimer > 0) { g.ship.hyperTimer = 0; g.exitHyperspace(); } })()`);

  // On a wide screen the playfield isn't turned: right on the screen is right in the world
  await send('Emulation.setDeviceMetricsOverride', { width: 883, height: 689, deviceScaleFactor: 2.4375, mobile: true });
  await sleep(500);
  const wide = await ev(`${g}.dial`);
  await touch('touchStart', [{ x: wide.x + wide.r * 0.6, y: wide.y, id: 13 }]);
  a = await aim();
  ok('aim dial, wide playfield: pointed right, it aims right', !(await ev(`${g}.rotated`)) && near(a, 0), `${a}`);
  await touch('touchEnd', []);
  // With the buttons at the sides, the dial is level with Fire (below the playfield it's
  // lifted off the page's bottom edge), and moved left out from over the playfield as far
  // as the room there allows: at 790x411 (the phone in landscape) to the page's edge; on
  // the outer screen sideways in fullscreen (961x444), where there's room, clear of it
  await send('Emulation.setDeviceMetricsOverride', { width: 790, height: 411, deviceScaleFactor: 2.625, mobile: true });
  await sleep(500);
  const level = await ev(`(() => { const g = ${g}, f = document.getElementById('btn-touch-fire').getBoundingClientRect(), p = document.getElementById('game-frame').getBoundingClientRect();
    return { sides: g.atSides, dial: g.dial.y, fire: f.top + f.height / 2, dialRight: g.dial.x + g.dial.r, dialLeft: g.dial.x - g.dial.r, playfield: p.left }; })()`);
  ok('aim dial at the sides: level with Fire, as far left as it goes (here at the page\'s edge, still over the playfield)', level.sides && Math.abs(level.dial - level.fire) < 0.5
    && Math.abs(level.dialLeft - 4) < 0.5 && level.dialRight > level.playfield, JSON.stringify(level));
  await send('Emulation.setDeviceMetricsOverride', { width: 961, height: 444, deviceScaleFactor: 2.4375, mobile: true });
  await sleep(500);
  const clear = await ev(`(() => { const g = ${g}, p = document.getElementById('game-frame').getBoundingClientRect();
    return { sides: g.atSides, dialRight: g.dial.x + g.dial.r, playfield: p.left }; })()`);
  ok('aim dial at the sides, with room beside the playfield (961x444): clear of it', clear.sides && clear.dialRight <= clear.playfield, JSON.stringify(clear));
  await send('Emulation.setDeviceMetricsOverride', { width: 790, height: 411, deviceScaleFactor: 2.625, mobile: true });
  await sleep(500);
  // ...as the left column's top button is in each mode, though the right column is held
  // lower here, below the quick settings
  for (const [mode, id] of [['aim', 'turn'], ['gestures', 'turn'], ['buttons', 'left']]) {
    await ev(`${g}.setControls('${mode}', false)`);
    await sleep(300);
    const tops = await ev(`(() => { const middle = (id) => { const r = document.getElementById('btn-touch-' + id).getBoundingClientRect(); return r.top + r.height / 2; };
      return { sides: ${g}.atSides, left: middle('${id}'), fire: middle('fire') }; })()`);
    ok(`${mode} at the sides (790x411): the left column's top button level with Fire`, tops.sides && Math.abs(tops.left - tops.fire) < 0.5, JSON.stringify(tops));
  }
  await ev(`${g}.setControls('aim', false)`);
  // Below the playfield in two rows, Pause is left of Hyperspace, clear of the dial; on a
  // page too narrow for that (276 wide) it goes under Hyperspace instead
  const pauseSpot = `(() => { const g = ${g}, r = (id) => document.getElementById('btn-touch-' + id).getBoundingClientRect();
    const p = r('pause'), h = r('hyperspace'), d = g.dial;
    const near = Math.hypot(d.x - Math.min(Math.max(d.x, p.left), p.right), d.y - Math.min(Math.max(d.y, p.top), p.bottom));
    return { below: !g.atSides, beside: Math.abs(p.top - h.top) < 0.5 && p.right <= h.left, under: Math.abs(p.left - h.left) < 0.5 && p.top > h.bottom, clear: near >= d.r }; })()`;
  await send('Emulation.setDeviceMetricsOverride', { width: 443, height: 746, deviceScaleFactor: 2.4375, mobile: true });
  await sleep(500);
  let spot = await ev(pauseSpot);
  ok('aim, two rows below (443x746): Pause left of Hyperspace, clear of the dial', spot.below && spot.beside && spot.clear, JSON.stringify(spot));
  await send('Emulation.setDeviceMetricsOverride', { width: 276, height: 760, deviceScaleFactor: 2.4375, mobile: true });
  await sleep(500);
  spot = await ev(pauseSpot);
  ok('aim, two rows below on a narrow page (276x760): Pause under Hyperspace, clear of the dial', spot.below && spot.under && spot.clear, JSON.stringify(spot));
  await send('Emulation.setDeviceMetricsOverride', { width: 443, height: 746, deviceScaleFactor: 2.4375, mobile: true });
  await sleep(500);

  // Playing with the keyboard, the touch controls fade, in their places; a touch anywhere
  // brings them back, as does a mouse press on one of them (the aim dial too), but not a
  // mouse press elsewhere, nor a settings key
  const faded = () => ev(`(() => { const t = document.getElementById('touch-controls'); return { faded: document.body.classList.contains('keys-only'),
    opacity: getComputedStyle(t).opacity, dial: getComputedStyle(document.getElementById('aim-dial')).opacity, top: Math.round(t.getBoundingClientRect().top) }; })()`);
  const key = async (code, key, vk) => {
    for (const type of ['rawKeyDown', 'keyUp']) await send('Input.dispatchKeyEvent', { type, code, key, windowsVirtualKeyCode: vk });
    await sleep(350);
  };
  const mouse = async (x, y) => {
    for (const type of ['mousePressed', 'mouseReleased']) await send('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1 });
    await sleep(350);
  };
  const before = await faded();
  await key('KeyM', 'm', 77);
  await key('KeyM', 'm', 77);
  ok('a settings key (M) leaves the touch controls as they are', !(await faded()).faded);
  await key('ArrowLeft', 'ArrowLeft', 37);
  let fd = await faded();
  ok('a ship key fades the touch controls and the aim dial, slowly', fd.faded && +fd.opacity > 0.5, JSON.stringify(fd));
  await sleep(1400);
  fd = await faded();
  ok('...to 0.3, in their places', fd.faded && fd.opacity === '0.3' && fd.dial === '0.3' && fd.top === before.top, JSON.stringify(fd));
  const field = await middle('game-frame');
  await mouse(field.x, field.y);
  ok('a mouse press on the playfield leaves them faded', (await faded()).faded);
  const dialAt = await ev(`${g}.dial`);
  await mouse(dialAt.x, dialAt.y);
  fd = await faded();
  ok('a mouse press on the aim dial brings them back', !fd.faded && fd.opacity === '1', JSON.stringify(fd));
  await key('ArrowLeft', 'ArrowLeft', 37);
  const fireAt = await middle('btn-touch-fire');
  await mouse(fireAt.x, fireAt.y);
  ok('a mouse press on a faded button (Fire) brings them back', !(await faded()).faded);
  await key('Space', ' ', 32);
  const shots = (await keys()).bullets;
  await touch('touchStart', [{ x: fireAt.x, y: fireAt.y, id: 20 }]);
  await touch('touchEnd', []);
  await sleep(300);
  fd = await faded();
  ok('a touch on a faded button brings them back, and works (Fire fires)', !fd.faded && fd.opacity === '1' && (await keys()).bullets > shots, JSON.stringify(fd));

  // Back to buttons (Settings: Controls once more): the rotate and thrust buttons are back
  await ev(`document.getElementById('btn-settings-controls').click()`);
  ok('back to buttons: the rotate and thrust buttons return, nothing held', (await shown('btn-touch-left')) && (await shown('btn-touch-thrust'))
    && !(await shown('btn-touch-turn')) && JSON.stringify(await keys()).includes('"left":false,"right":false,"thrust":false'));
  ok('back to buttons: no aim dial', (await ev(`document.getElementById('aim-dial').classList.contains('hidden')`)) && (await ev(`${g}.dial`)) === null);
  ok('buttons are saved', (await ev(`JSON.parse(localStorage.getItem('asteroids_settings')).controls`)) === 'buttons');
  // ...and kept when the page is opened again (as the move pad would be)
  await send('Page.navigate', { url: `${base}/asteroids.html` });
  await sleep(2500);
  ok('buttons are kept on reopening', (await ev(`${g}.controls`)) === 'buttons' && (await shown('btn-touch-left')) && !(await shown('btn-touch-turn')));
  await send('Emulation.setTouchEmulationEnabled', { enabled: false });
  return out;
}
