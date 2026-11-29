// Gesture controls (Settings: Controls), driven with real touches from the browser:
// on the move pad (a thumb stick) a finger left or right of its middle turns and above
// it thrusts, landing there or sliding there; back to the middle, or lifting, stops;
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
  ok('buttons by default: no move pad', !(await shown('btn-touch-turn')) && (await shown('btn-touch-left')) && (await shown('btn-touch-thrust')));
  await ev(`document.getElementById('btn-settings-controls').click()`);
  ok('Settings: Controls switches to gestures, and says so', (await ev(`${g}.gestureControls`)) && (await shown('btn-touch-turn'))
    && !(await shown('btn-touch-left')) && !(await shown('btn-touch-right')) && !(await shown('btn-touch-thrust'))
    && (await ev(`document.querySelector('[data-controls-status]').textContent`)) === 'GESTURES');
  ok('gestures are saved', (await ev(`JSON.parse(localStorage.getItem('asteroids_settings')).controls`)) === 'gestures');

  await ev(`(() => { const g = ${g}; g.startGame(); g.ship.invulnerable = 1e9; g.asteroids = []; })()`);
  await sleep(300);
  const middle = (id) => ev(`(() => { const r = document.getElementById('${id}').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
  const keys = () => ev(`(() => { const k = ${g}.keys; return { left: k.left, right: k.right, thrust: k.thrust, bullets: ${g}.bullets.length }; })()`);
  const touch = async (type, points) => { await send('Input.dispatchTouchEvent', { type, touchPoints: points }); await sleep(60); };

  // The move pad
  const turn = await middle('btn-touch-turn');
  await touch('touchStart', [{ x: turn.x, y: turn.y, id: 1 }]);
  let k = await keys();
  ok('move pad: a finger landing in its middle does nothing', !k.left && !k.right && !k.thrust, JSON.stringify(k));
  await touch('touchMove', [{ x: turn.x - 30, y: turn.y, id: 1 }]);
  k = await keys();
  ok('move pad: slid left, the ship turns left (and the pad shows it)', k.left && !k.right
    && (await ev(`document.getElementById('btn-touch-turn').classList.contains('turning-left')`)), JSON.stringify(k));
  await touch('touchMove', [{ x: turn.x + 40, y: turn.y + 20, id: 1 }]);
  k = await keys();
  ok('move pad: slid right of the middle, it turns right', !k.left && k.right, JSON.stringify(k));
  await touch('touchMove', [{ x: turn.x + 5, y: turn.y, id: 1 }]);
  k = await keys();
  ok('move pad: back to the middle, it stops', !k.left && !k.right, JSON.stringify(k));
  await touch('touchMove', [{ x: turn.x - 200, y: turn.y - 100, id: 1 }]);
  k = await keys();
  ok('move pad: followed off the pad', k.left, JSON.stringify(k));
  await touch('touchEnd', []);
  k = await keys();
  ok('move pad: lifted, it stops', !k.left && !k.right, JSON.stringify(k));

  // Landing off the middle acts at once: left, right or up
  const pad = await ev(`(() => { const r = document.getElementById('btn-touch-turn').getBoundingClientRect(); return { w: r.width, h: r.height }; })()`);
  for (const [where, x, y, want] of [['left part', turn.x - pad.w / 2 + 12, turn.y, 'left'], ['right part', turn.x + pad.w / 2 - 12, turn.y, 'right'],
    ['top', turn.x, turn.y - pad.h / 2 + 8, 'thrust']]) {
    await touch('touchStart', [{ x, y, id: 7 }]);
    k = await keys();
    ok(`move pad: a finger landing on its ${where} ${want === 'thrust' ? 'thrusts' : `turns ${want}`} at once, and only that`,
      k[want] && ['left', 'right', 'thrust'].every((key) => key === want || !k[key]), JSON.stringify(k));
    await touch('touchEnd', []);
  }

  // The move pad thrusts while slid up, and turns too slid up and to one side
  await touch('touchStart', [{ x: turn.x, y: turn.y, id: 2 }]);
  await touch('touchMove', [{ x: turn.x + 3, y: turn.y - 30, id: 2 }]);
  k = await keys();
  ok('move pad: slid up, the ship thrusts (and the pad shows it), without turning', k.thrust && !k.left && !k.right
    && (await ev(`document.getElementById('btn-touch-turn').classList.contains('thrusting')`)), JSON.stringify(k));
  await touch('touchMove', [{ x: turn.x - 15, y: turn.y - 40, id: 2 }]);
  k = await keys();
  ok('move pad: slid up and a little left (within 30 degrees of up), it only thrusts', k.thrust && !k.left, JSON.stringify(k));
  await touch('touchMove', [{ x: turn.x - 40, y: turn.y - 15, id: 2 }]);
  k = await keys();
  ok('move pad: slid left and a little up (beyond 60 degrees), it only turns', !k.thrust && k.left, JSON.stringify(k));
  await touch('touchMove', [{ x: turn.x - 30, y: turn.y - 22, id: 2 }]);
  k = await keys();
  ok('move pad: slid left and up at about 54 degrees from up, it only turns', !k.thrust && k.left, JSON.stringify(k));
  await touch('touchMove', [{ x: turn.x - 22, y: turn.y - 30, id: 2 }]);
  k = await keys();
  ok('move pad: slid up and left on the diagonal (about 36 degrees), it thrusts and turns left', k.thrust && k.left, JSON.stringify(k));
  await touch('touchMove', [{ x: turn.x, y: turn.y - 16, id: 2 }]);
  k = await keys();
  ok('move pad: only 16 px up, it does not thrust yet', !k.thrust && !k.left, JSON.stringify(k));
  await touch('touchMove', [{ x: turn.x - 30, y: turn.y + 5, id: 2 }]);
  k = await keys();
  ok('move pad: slid back down, it stops thrusting but keeps turning', !k.thrust && k.left, JSON.stringify(k));
  await touch('touchMove', [{ x: turn.x, y: turn.y - 40, id: 2 }]);
  await touch('touchEnd', []);
  k = await keys();
  ok('move pad: lifted, it stops thrusting', !k.thrust && !k.left, JSON.stringify(k));

  // Fire just fires, as a finger lands, while the other thumb steers
  await ev(`${g}.bullets = []`);
  const fire = await middle('btn-touch-fire');
  await touch('touchStart', [{ x: turn.x, y: turn.y, id: 4 }]);
  await touch('touchMove', [{ x: turn.x + 22, y: turn.y - 30, id: 4 }]);
  await touch('touchStart', [{ x: turn.x + 22, y: turn.y - 30, id: 4 }, { x: fire.x, y: fire.y, id: 5 }]);
  k = await keys();
  ok('Fire fires as a finger lands, while the move pad turns right and thrusts', k.bullets === 1 && k.right && k.thrust, JSON.stringify(k));
  await touch('touchMove', [{ x: turn.x + 22, y: turn.y - 30, id: 4 }, { x: fire.x, y: fire.y - 40, id: 5 }]);
  k = await keys();
  ok('Fire: slid, it only fired (no thrust or turn change from it)', k.bullets === 1 && k.right && k.thrust, JSON.stringify(k));
  await touch('touchMove', [{ x: turn.x + 22, y: turn.y - 30, id: 4 }]); // (Fire's finger lifted: a touchEnd lifts them all)
  await touch('touchStart', [{ x: turn.x + 22, y: turn.y - 30, id: 4 }, { x: fire.x, y: fire.y, id: 6 }]);
  k = await keys();
  ok('Fire: tapped again, it fires again, still steering', k.bullets === 2 && k.right && k.thrust, JSON.stringify(k));
  await touch('touchEnd', []);

  // The aim dial: Settings: Controls again. A finger points the way to face; the ship
  // turns the short way round at its usual speed and stops there; outside the inner
  // circle it thrusts too
  await ev(`document.getElementById('btn-settings-controls').click()`);
  const dial = await ev(`(() => { const r = document.getElementById('btn-touch-turn').getBoundingClientRect(); return { w: r.width, h: r.height }; })()`);
  ok('Settings: Controls goes on to the aim dial, round, and says so', (await ev(`${g}.controls`)) === 'aim' && Math.abs(dial.w - dial.h) < 1
    && (await ev(`document.querySelector('[data-controls-status]').textContent`)) === 'AIM'
    && (await ev(`JSON.parse(localStorage.getItem('asteroids_settings')).controls`)) === 'aim', JSON.stringify(dial));
  await ev(`(() => { const g = ${g}; g.ship.angle = -Math.PI / 2; g.ship.vx = g.ship.vy = 0; })()`);
  const at = await ev(`(() => { const d = ${g}.dial; return { x: d.x, y: d.y }; })()`);
  const facing = () => ev(`(() => { const a = ${g}.ship.angle; return Math.atan2(Math.sin(a), Math.cos(a)); })()`);
  await touch('touchStart', [{ x: at.x, y: at.y, id: 8 }]);
  k = await keys();
  ok('aim dial: a finger in the very middle does nothing', !k.left && !k.right && !k.thrust, JSON.stringify(k));
  await touch('touchMove', [{ x: at.x + 15, y: at.y, id: 8 }]);
  k = await keys();
  ok('aim dial: pointed right (the ship facing up), it turns right, without thrust', k.right && !k.left && !k.thrust
    && (await ev(`document.getElementById('btn-touch-turn').classList.contains('aiming')`)), JSON.stringify(k));
  await sleep(700);
  k = await keys();
  let a = await facing();
  ok('aim dial: it stops when it faces right', !k.left && !k.right && Math.abs(a) < 0.25, `${a.toFixed(3)} ${JSON.stringify(k)}`);
  const turned = await ev(`${g}.ship.angle`);
  await sleep(300);
  ok('aim dial: and stays there', Math.abs((await ev(`${g}.ship.angle`)) - turned) < 1e-9);
  await touch('touchMove', [{ x: at.x, y: at.y - 60, id: 8 }]);
  k = await keys();
  ok('aim dial: pointed up beyond the inner circle, it turns left (the short way) and thrusts', k.left && !k.right && k.thrust
    && (await ev(`document.getElementById('btn-touch-turn').classList.contains('thrusting')`)), JSON.stringify(k));
  await sleep(700);
  a = await facing();
  ok('aim dial: it faces up, still thrusting', Math.abs(a + Math.PI / 2) < 0.25 && (await keys()).thrust, a.toFixed(3));
  await touch('touchMove', [{ x: at.x - 6, y: at.y + 15, id: 8 }]);
  k = await keys();
  ok('aim dial: pointed down and a little left, it turns left (the short way), thrust off inside', k.left && !k.right && !k.thrust, JSON.stringify(k));
  await touch('touchMove', [{ x: at.x - 150, y: at.y - 200, id: 8 }]);
  k = await keys();
  const aimed = await ev(`${g}.aim`);
  ok('aim dial: followed off the pad, still aiming (up and left) and thrusting', k.thrust && Math.abs(aimed - Math.atan2(-200, -150)) < 0.01, `${aimed} ${JSON.stringify(k)}`);
  await touch('touchEnd', []);
  k = await keys();
  ok('aim dial: lifted, it stops', !k.left && !k.right && !k.thrust && (await ev(`${g}.aim`)) === null, JSON.stringify(k));
  await touch('touchMove', [{ x: at.x, y: at.y - 22, id: 8 }]);
  await touch('touchStart', [{ x: at.x, y: at.y - 22, id: 8 }]);
  k = await keys();
  ok('aim dial: 22 px out (the inner circle is three quarters of the way out), it aims without thrust', !k.thrust && (await ev(`${g}.aim`)) !== null, JSON.stringify(k));
  await touch('touchEnd', []);
  const beside = await ev(`(() => { const r = document.getElementById('btn-touch-turn').getBoundingClientRect();
    return document.elementFromPoint(r.right + 14, r.top + r.height / 2)?.closest('button')?.id || null; })()`);
  await touch('touchStart', [{ x: at.x + dial.w / 2 + 14, y: at.y, id: 9 }]);
  k = await keys();
  const aimedBeside = await ev(`${g}.aim`);
  ok('aim dial: a finger landing just off its edge counts, aiming that way and thrusting', beside === null && k.thrust && Math.abs(aimedBeside) < 0.01,
    `${beside} ${aimedBeside} ${JSON.stringify(k)}`);
  await touch('touchEnd', []);
  const hyper = await middle('btn-touch-hyperspace');
  await touch('touchStart', [{ x: hyper.x, y: hyper.y, id: 10 }]);
  k = await keys();
  ok('aim dial: a finger on Hyperspace, next to it, is not taken for it', !k.thrust && (await ev(`${g}.aim`)) === null, JSON.stringify(k));
  await touch('touchEnd', []);
  await ev(`(() => { const g = ${g}; if (g.ship.hyperTimer > 0) { g.ship.hyperTimer = 0; g.exitHyperspace(); } })()`);

  // Back to buttons (Settings: Controls once more): the rotate and thrust buttons are back
  await ev(`document.getElementById('btn-settings-controls').click()`);
  ok('back to buttons: the rotate and thrust buttons return, nothing held', (await shown('btn-touch-left')) && (await shown('btn-touch-thrust'))
    && !(await shown('btn-touch-turn')) && JSON.stringify(await keys()).includes('"left":false,"right":false,"thrust":false'));
  ok('buttons are saved', (await ev(`JSON.parse(localStorage.getItem('asteroids_settings')).controls`)) === undefined);
  await send('Emulation.setTouchEmulationEnabled', { enabled: false });
  return out;
}
