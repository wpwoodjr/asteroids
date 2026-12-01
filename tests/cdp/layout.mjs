// Layout at different screen sizes and display scales: there's no header (the
// playfield goes to the top), menu buttons never wrap their text, the footer fits on
// one line, and overlays fit the playfield (shrinking, or scrolling when shrinking
// would make them unreadable).
export default async function ({ send, ev, base, sleep }) {
  const out = [];
  const ok = (n, c, x = '') => out.push(`${c ? 'PASS' : 'FAIL'} ${n}${x ? ' — ' + x : ''}`);
  const sizes = [
    ['small phone', 360, 740, 3, true],
    ['phone at a larger display scale', 735, 663, 2.925],
    ['phone', 883, 796, 2.4375],
    ['desktop', 1280, 800, 1]
  ];
  // (these are the rotate and thrust buttons' layouts: Settings: Controls: Buttons, saved
  // as the player's choice, the move pad being the default)
  const buttonsChosen = `localStorage.setItem('asteroids_settings', JSON.stringify({ controls: 'buttons' }))`;
  await send('Page.navigate', { url: `${base}/asteroids.html` });
  await sleep(1000);
  await ev(buttonsChosen);
  for (const [label, width, height, scale, upright = false] of sizes) {
    await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: scale, mobile: width < 1000 });
    await send('Page.navigate', { url: `${base}/asteroids.html` });
    await sleep(2500);
    const r = await ev(`(() => {
      const f = document.querySelector('footer');
      // (the start screen's smaller buttons: one line of text each, before it's scaled to fit)
      const lineHeight = Math.max(...[...document.querySelectorAll('#screen-start :is(.btn-outline, .btn-gold, #btn-view-leaderboard)')]
        .filter((b) => b.offsetParent).map((b) => b.offsetHeight));
      return {
        noHeader: !document.querySelector('header'),
        tallestButton: Math.round(lineHeight),
        footerFits: f.scrollWidth <= f.clientWidth + 1,
        pageFits: document.documentElement.scrollWidth <= innerWidth + 1 && document.documentElement.scrollHeight <= innerHeight + 1,
        upright: window.__asteroidsGameInstance.rotated,
        aspect: document.getElementById('game-frame').getBoundingClientRect().width / document.getElementById('game-frame').getBoundingClientRect().height,
        buttonGap: document.getElementById('touch-controls').getBoundingClientRect().top - document.getElementById('game-frame').getBoundingClientRect().bottom - 2, // 2: the outline
        sides: document.getElementById('touch-controls').classList.contains('sides'),
        besideGaps: (() => { const f = document.getElementById('game-frame').getBoundingClientRect(), [l, r] = document.getElementById('touch-controls').children;
          return [f.left - 2 - l.getBoundingClientRect().right, r.getBoundingClientRect().left - (f.right + 2)]; })()
      };
    })()`);
    ok(`${label}: no header`, r.noHeader);
    ok(`${label}: no button text wraps`, r.tallestButton <= 40, `tallest button ${r.tallestButton}px`);
    ok(`${label}: footer fits on one line`, r.footerFits);
    ok(`${label}: page fits the screen`, r.pageFits);
    const shape = upright ? 3 / 4 : 4 / 3;
    ok(`${label}: playfield is ${upright ? 'upright, 3:4' : '4:3'}, not squashed`, r.upright === upright && Math.abs(r.aspect - shape) < 0.01, r.aspect.toFixed(3));
    if (r.sides) ok(`${label}: touch buttons sit beside the playfield, clear of it`, r.besideGaps.every((g) => g >= 0), JSON.stringify(r.besideGaps.map(Math.round)));
    else ok(`${label}: touch buttons sit just under the playfield`, r.buttonGap >= 0 && r.buttonGap <= 12, `${Math.round(r.buttonGap)} px gap`);
    for (const id of ['screen-start', 'screen-help', 'screen-game-over']) {
      const v = await ev(`new Promise((done) => {
        document.querySelectorAll('[id^=screen-]').forEach((o) => o.classList.add('hidden'));
        const o = document.getElementById('${id}');
        o.classList.remove('hidden');
        setTimeout(() => {
          const c = o.querySelector('.overlay-fit'), cr = c.getBoundingClientRect(), r = o.getBoundingClientRect();
          const t = getComputedStyle(c).transform, s = t === 'none' ? 1 : new DOMMatrix(t).a;
          const f = document.getElementById('game-frame').getBoundingClientRect();
          done({ scrolls: o.style.overflowY === 'auto', fits: cr.top >= r.top - 0.5 && cr.bottom <= r.bottom + 0.5 && cr.left >= r.left - 0.5 && cr.right <= r.right + 0.5, scale: s,
            onPlayfield: Math.abs(r.top - f.top) < 1 && Math.abs(r.bottom - f.bottom) < 1 });
        }, 300);
      })`);
      const name = id.replace('screen-', '');
      ok(`${label}: ${name} overlay ${v.scrolls ? 'scrolls, on the playfield' : 'fits'}`, (v.scrolls ? v.onPlayfield : v.fits) && v.scale >= 0.5, `scale ${v.scale.toFixed(2)}`);
    }
  }
  // Two-row touch buttons (Hyperspace and Pause on a second row) only when it doesn't
  // shrink the playfield: the unfolded screen turned, in fullscreen, has room; a shorter
  // window doesn't
  for (const [label, width, height, wantTwoRows] of [['unfolded, fullscreen, turned', 883, 852, true], ['landscape', 883, 796, false]]) {
    await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 2.4375, mobile: true });
    await send('Page.navigate', { url: `${base}/asteroids.html` });
    await sleep(2500);
    const t = await ev(`(() => {
      const touch = document.getElementById('touch-controls'), frame = document.getElementById('game-frame');
      // (the playfield's 2 px outline is drawn outside the frame)
      const twoRows = touch.classList.contains('two-row'), w = frame.getBoundingClientRect().width + 4;
      // Playfield width with the buttons forced onto one row, for comparison
      touch.classList.remove('two-row');
      const m = document.querySelector('main'), ms = getComputedStyle(m), mr = m.getBoundingClientRect();
      // (the world fills the space inside the outline, so the outlined box is 4 px more than 4:3 each way)
      const oneRowW = Math.min(mr.width - parseFloat(ms.paddingLeft) - parseFloat(ms.paddingRight), (mr.height - 4) * 4 / 3 + 4);
      window.__asteroidsGameInstance.resize();
      const rows = [...new Set([...touch.querySelectorAll('button')].map((b) => Math.round(b.getBoundingClientRect().top / 20)))].length;
      return { twoRows, w, oneRowW, rows };
    })()`);
    ok(`${label}: ${wantTwoRows ? 'two rows' : 'one row'} of touch buttons`, t.twoRows === wantTwoRows);
    ok(`${label}: playfield not smaller than with one row`, t.w >= t.oneRowW - 1, `${Math.round(t.w)} vs ${Math.round(t.oneRowW)} px wide`);
  }

  // Narrow phone in portrait: the playfield is shown upright, 3:4, which makes it much
  // bigger, and the start screen fits on it
  await send('Emulation.setDeviceMetricsOverride', { width: 411, height: 790, deviceScaleFactor: 2.625, mobile: true });
  await send('Page.navigate', { url: `${base}/asteroids.html` });
  await sleep(2500);
  const u = await ev(`(() => {
    const g = window.__asteroidsGameInstance, f = document.getElementById('game-frame').getBoundingClientRect();
    const o = document.getElementById('screen-start'), t = getComputedStyle(o.querySelector('.overlay-fit')).transform;
    return { rotated: g.rotated, w: f.width, h: f.height, view: [g.viewW, g.viewH], grown: false,
      scale: t === 'none' ? 1 : new DOMMatrix(t).a, canvas: [g.canvas.width, g.canvas.height] };
  })()`);
  ok('portrait phone: playfield shown upright', u.rotated && u.view[0] === 750 && u.view[1] === 1000);
  ok('portrait phone: upright playfield is much bigger than 4:3 would be', u.w * u.h > 1.5 * u.w * (u.w * 3 / 4), `${Math.round(u.w)}x${Math.round(u.h)}`);
  ok('portrait phone: canvas is portrait too', u.canvas[1] > u.canvas[0], u.canvas.join('x'));
  ok('portrait phone: start screen fits on the playfield, at 90% or more', !u.grown && u.scale >= 0.9, `scale ${u.scale.toFixed(2)}`);
  // A playfield limited by the width reaches the page's side margins
  const edges = await ev(`(() => {
    const f = document.getElementById('game-frame').getBoundingClientRect(), b = document.body.getBoundingClientRect(), st = getComputedStyle(document.body);
    return { left: f.left - 2 - (b.left + parseFloat(st.paddingLeft)), right: b.right - parseFloat(st.paddingRight) - (f.right + 2) }; // 2: the outline outside the frame
  })()`);
  ok("portrait phone: playfield reaches the page's side margins", Math.abs(edges.left) <= 1 && Math.abs(edges.right) <= 1, JSON.stringify(edges));

  // A short phone in landscape: the start screen doesn't fit the playfield. Menus never
  // go past the playfield, so it shrinks (or scrolls, rather than shrink below 50%),
  // and the touch buttons at the sides stay in view.
  // Starting a game puts the buttons back.
  await send('Emulation.setDeviceMetricsOverride', { width: 790, height: 411, deviceScaleFactor: 2.625, mobile: true });
  await send('Page.navigate', { url: `${base}/asteroids.html` });
  await sleep(2500);
  const p = await ev(`(() => {
    const o = document.getElementById('screen-start'), c = o.querySelector('.overlay-fit');
    const t = getComputedStyle(c).transform, frame = document.getElementById('game-frame').getBoundingClientRect();
    const r = o.getBoundingClientRect(), cr = c.getBoundingClientRect();
    return { onPlayfield: Math.abs(r.top - frame.top) < 1 && Math.abs(r.bottom - frame.bottom) < 1 && Math.abs(r.left - frame.left) < 1 && Math.abs(r.right - frame.right) < 1,
      scale: t === 'none' ? 1 : new DOMMatrix(t).a, scrolls: o.style.overflowY === 'auto',
      fits: cr.top >= r.top - 0.5 && cr.bottom <= r.bottom + 0.5,
      touchShown: getComputedStyle(document.getElementById('touch-controls')).visibility === 'visible',
      clearOfButtons: r.left >= document.getElementById('btn-touch-hyperspace').getBoundingClientRect().right
        && r.right <= document.getElementById('btn-touch-fire').getBoundingClientRect().left };
  })()`);
  ok('landscape phone: playfield is not upright', !(await ev('window.__asteroidsGameInstance.rotated')));
  ok('landscape phone: start screen stays on the playfield', p.onPlayfield);
  // (below 50% the text is too small to read, so it scrolls at full size instead)
  ok('landscape phone: start screen readable (fits at 50% or more, or scrolls)',
    p.scrolls ? p.scale > 0.95 : p.fits && p.scale >= 0.5, `scale ${p.scale.toFixed(2)}`);
  ok('landscape phone: side touch buttons stay in view beside it', p.touchShown && p.clearOfButtons);
  await ev('window.__asteroidsGameInstance.startGame()');

  // On a landscape phone the touch buttons go to the sides, which makes the playfield
  // much bigger than with them below (310x232 before). Each hand's buttons stand in a
  // column (left: rotate left, rotate right, Hyperspace; right: Fire, Thrust, Pause, top
  // to bottom), with the top one level with the middle of the playfield.
  const sd = await ev(`(() => {
    const box = (id) => document.getElementById(id).getBoundingClientRect(), f = box('game-frame');
    const mid = (id) => { const b = box(id); return b.top + b.height / 2; };
    return { sides: document.getElementById('touch-controls').classList.contains('sides'), frame: [f.width, f.height],
      leftOrder: box('btn-touch-left').top < box('btn-touch-right').top && box('btn-touch-right').top < box('btn-touch-hyperspace').top,
      rightOrder: box('btn-touch-fire').top < box('btn-touch-thrust').top && box('btn-touch-thrust').top < box('btn-touch-pause').top,
      middles: [mid('btn-touch-left'), mid('btn-touch-fire')], half: f.top + f.height / 2,
      // (how far each column's bottom is above the play area's)
      aboveBottom: ['btn-touch-hyperspace', 'btn-touch-pause'].map((id) => Math.round(document.querySelector('main').getBoundingClientRect().bottom - box(id).bottom)),
      // (how far each column's top is below the play area's)
      belowTop: ['btn-touch-left', 'btn-touch-fire'].map((id) => Math.round(box(id).top - document.querySelector('main').getBoundingClientRect().top)),
      clear: box('btn-touch-hyperspace').right <= f.left - 2 && box('btn-touch-fire').left >= f.right + 2 };
  })()`);
  ok('landscape phone: touch buttons at the sides', sd.sides);
  ok('landscape phone: playfield much bigger with them there', sd.frame[0] * sd.frame[1] > 1.5 * 310 * 232, sd.frame.map(Math.round).join('x'));
  ok('landscape phone: side buttons in order, top to bottom', sd.leftOrder && sd.rightOrder);
  // (or as near as they can be while staying in the play area)
  ok("landscape phone: rotate left and Fire level with the playfield's middle, or as near as the play area allows",
    sd.middles.every((m, i) => Math.abs(m - sd.half) <= 1 || (m > sd.half && Math.abs(sd.belowTop[i]) <= 1) || (m < sd.half && Math.abs(sd.aboveBottom[i]) <= 1)), JSON.stringify(sd));
  ok('landscape phone: side buttons clear of the playfield', sd.clear);

  // A very short landscape window (Chrome on the folded phone held sideways, about
  // 961x278): the buttons go in side columns rather than below (which left a 133x99
  // playfield)
  await send('Emulation.setDeviceMetricsOverride', { width: 961, height: 278, deviceScaleFactor: 2.4375, mobile: true });
  await sleep(600);
  const sh = await ev(`(() => { const t = document.getElementById('touch-controls'), f = document.getElementById('game-frame').getBoundingClientRect();
    const hy = document.getElementById('btn-touch-hyperspace').getBoundingClientRect(), pa = document.getElementById('btn-touch-pause').getBoundingClientRect();
    return { sides: t.classList.contains('sides'), small: t.classList.contains('small'), frame: [f.width, f.height],
      onScreen: hy.bottom <= innerHeight && pa.bottom <= innerHeight, fits: document.documentElement.scrollHeight <= innerHeight + 1 }; })()`);
  ok('short landscape window: side columns', sh.sides, JSON.stringify(sh));
  ok('short landscape window: playfield keeps a playable size', sh.frame[0] >= 280, sh.frame.map(Math.round).join('x'));
  ok('short landscape window: buttons on screen, page fits', sh.onScreen && sh.fits);

  // In any layout the footer goes when that makes the playfield bigger (375x281 with it
  // on the phone sideways, 390x519 on the outer screen upright), and the bottom of the
  // page still keeps clear of a gesture-bar strip
  for (const [w, h, before] of [[961, 330, 375 * 281], [443, 746, 390 * 519]]) {
  await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 2.4375, mobile: true });
  for (const inset of [0, 24]) {
    await send('Emulation.setSafeAreaInsetsOverride', { insets: { top: 0, left: 0, right: 0, bottom: inset } });
    await sleep(600);
    const nf = await ev(`(() => { const f = document.getElementById('game-frame').getBoundingClientRect(), [l, r] = document.getElementById('touch-controls').children;
      return { hidden: getComputedStyle(document.querySelector('footer')).display === 'none', frame: [f.width, f.height],
        lowest: Math.max(l.getBoundingClientRect().bottom, r.getBoundingClientRect().bottom), playfieldBottom: f.bottom + 2, sides: document.getElementById('touch-controls').classList.contains('sides'), fits: document.documentElement.scrollHeight <= innerHeight + 1 }; })()`);
    const label = `no footer ${w}x${h}${inset ? ', with a gesture strip' : ''}`;
    ok(`${label}: footer hidden`, nf.hidden);
    if (!inset) ok(`${label}: playfield bigger without it`, nf.frame[0] * nf.frame[1] > 1.05 * before, nf.frame.map(Math.round).join('x'));
    // (the buttons stay above a gesture-bar strip; so does the playfield with the buttons
    // below it, but with them at the sides it goes down into the strip: it isn't tapped)
    ok(`${label}: buttons clear of the bottom, playfield ${inset ? 'into the strip, ' : ''}on the page, page fits`,
      nf.lowest <= h - Math.max(8, inset) + 0.5 && nf.playfieldBottom <= h - (nf.sides ? 4 : Math.max(8, inset)) + 0.5 && nf.fits, JSON.stringify(nf));
  }
  }

  // On the outer screen in Chrome, split with another app (442x296), the side columns
  // fit on screen
  await send('Emulation.setSafeAreaInsetsOverride', { insets: { top: 0, left: 0, right: 0, bottom: 0 } });
  await send('Emulation.setDeviceMetricsOverride', { width: 442, height: 296, deviceScaleFactor: 2.4375, mobile: true });
  await sleep(600);
  const ht = await ev(`(() => { const r = (id) => document.getElementById(id).getBoundingClientRect(), m = document.querySelector('main').getBoundingClientRect();
    return { sides: document.getElementById('touch-controls').classList.contains('sides'),
      onScreen: Math.max(r('btn-touch-hyperspace').bottom, r('btn-touch-pause').bottom) <= innerHeight && Math.min(r('btn-touch-left').top, r('btn-touch-fire').top) >= m.top - 0.5,
      pill: document.getElementById('touch-controls').classList.contains('pill'), shape: +(r('btn-touch-left').height / r('btn-touch-left').width).toFixed(2),
      aboveHalf: ['btn-touch-left', 'btn-touch-fire'].map((id) => { const f = r('game-frame'); return Math.round(f.top + f.height / 2 - (r(id).top + r(id).height / 2)); }) }; })()`);
  ok('side columns on screen, in the play area (442x296)', ht.sides && ht.onScreen, JSON.stringify(ht));
  // ...and there they stay round (pills at the sides lie across, and would take width
  // from the playfield), moved up where there's no room below the playfield's middle
  ok('side buttons stay round where pills would make the playfield smaller, moved up (442x296)', !ht.pill && ht.shape === 1 && ht.aboveHalf.every((d) => d > 0), JSON.stringify(ht));

  // With width to spare beside the playfield (886x278, where the height limits it), the
  // side buttons stretch into pills lying across, half again as long as tall (not
  // Hyperspace or Pause: they're a fixed size); the
  // playfield is as big as the height allows. With gestures, the move pad is always its
  // full length (twice as long as tall), and Fire gets what's left: at 790x411 it's
  // round, at 883x407 long.
  const sideShapes = `(() => { const t = document.getElementById('touch-controls'), b = (id) => document.getElementById(id).getBoundingClientRect();
    return { sides: t.classList.contains('sides'), pill: t.classList.contains('pill'),
      shapes: [...t.querySelectorAll('.touch-btn')].filter((e) => e.offsetWidth && getComputedStyle(e).visibility !== 'hidden' && !['btn-touch-pause', 'btn-touch-hyperspace'].includes(e.id))
        .map((e) => [e.id.replace('btn-touch-', ''), +(e.offsetWidth / e.offsetHeight).toFixed(2)]),
      frame: Math.round(b('game-frame').width), onScreen: [...t.querySelectorAll('.touch-btn')].every((e) => !e.offsetWidth || b(e.id).bottom <= innerHeight && b(e.id).right <= innerWidth) }; })()`;
  await send('Emulation.setDeviceMetricsOverride', { width: 886, height: 278, deviceScaleFactor: 2.4375, mobile: true });
  await sleep(600);
  const rd = await ev(sideShapes);
  ok('side buttons are pills lying across, with width to spare (886x278)', rd.sides && rd.pill && rd.shapes.every(([, r]) => Math.abs(r - 1.5) < 0.05) && rd.frame === 338 && rd.onScreen, JSON.stringify(rd));
  await ev(`window.__asteroidsGameInstance.setControls('gestures', false)`);
  for (const [w, h, dpr, move, fire] of [[790, 411, 2.625, 2, 1], [883, 407, 2.4375, 2, 1.5]]) {
    await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: dpr, mobile: true });
    await sleep(600);
    const gs = await ev(sideShapes), shape = Object.fromEntries(gs.shapes);
    ok(`gestures at the sides: the move pad at its full length, Fire's (${w}x${h}: ${move} and ${fire})`, gs.sides && gs.onScreen
      && Math.abs(shape.turn - move) < 0.05 && Math.abs(shape.fire - fire) < 0.05, JSON.stringify(gs));
  }
  // The move pad is always its full length (160 px): in a narrow window (276x760, the
  // unfolded screen split three ways, with a 32 px gesture strip) the large buttons just
  // fit; a little narrower (268 wide) they don't, and it's the small ones, the move pad
  // as long, with Fire's pill in what's left
  await send('Emulation.setSafeAreaInsetsOverride', { insets: { top: 0, left: 0, right: 0, bottom: 32 } });
  const across = `(() => { const g = window.__asteroidsGameInstance, t = document.getElementById('touch-controls'), b = (id) => document.getElementById(id).getBoundingClientRect(), st = getComputedStyle(t);
    const room = t.clientWidth - parseFloat(st.paddingLeft) - parseFloat(st.paddingRight);
    return { small: g.smallButtons, sides: g.atSides, move: [b('btn-touch-turn').width, b('btn-touch-turn').height], fire: [b('btn-touch-fire').width, b('btn-touch-fire').height],
      fits: t.children[0].offsetWidth + t.children[1].offsetWidth + 16 <= room + 1, onScreen: [...t.querySelectorAll('.touch-btn')].every((e) => !e.offsetWidth || b(e.id).right <= innerWidth && b(e.id).left >= 0 && b(e.id).bottom <= innerHeight - 32),
      frame: Math.round(b('game-frame').width) }; })()`;
  for (const [w, small] of [[276, false], [268, true]]) {
    await send('Emulation.setDeviceMetricsOverride', { width: w, height: 760, deviceScaleFactor: 2.4375, mobile: true });
    await sleep(600);
    const nw = await ev(across);
    ok(`narrow window (${w}x760): ${small ? 'small buttons, the move pad 160x60, Fire\'s pill in what\'s left' : 'large buttons, the move pad 160x80'}`, nw.small === small && !nw.sides
      && nw.move[0] === 160 && nw.move[1] === (small ? 60 : 80) && nw.fire[0] >= (small ? 60 : 80) && nw.fits && nw.onScreen, JSON.stringify(nw));
  }
  await ev(`window.__asteroidsGameInstance.setLayoutChoice('buttonSize', 'auto')`);
  await send('Emulation.setSafeAreaInsetsOverride', { insets: { top: 0, left: 0, right: 0, bottom: 0 } });
  // The playfield is upright only when that makes it clearly bigger (by 15%): on the
  // unfolded screen in portrait (852x883), where it would gain 10%, a 4:3 one with the
  // large buttons below, the move pad at its full length (with the buttons and the aim
  // dial too); with Shape: Tall, the player's choice, a 3:4 one at the sides
  await send('Emulation.setDeviceMetricsOverride', { width: 852, height: 883, deviceScaleFactor: 2.4375, mobile: true });
  await sleep(600);
  const portrait = `(() => { const g = window.__asteroidsGameInstance, m = document.getElementById('btn-touch-turn');
    return { rotated: g.rotated, sides: g.atSides, small: g.smallButtons, move: [m.offsetWidth, m.offsetHeight] }; })()`;
  const up = await ev(portrait);
  ok('move pad, unfolded screen in portrait (852x883): 4:3, large buttons below, the pad at its full length', !up.rotated && !up.sides && !up.small
    && up.move[0] === 160 && up.move[1] === 80, JSON.stringify(up));
  for (const mode of ['aim', 'buttons']) {
    await ev(`window.__asteroidsGameInstance.setControls('${mode}', false)`);
    await sleep(300);
    const other = await ev(portrait);
    ok(`${mode === 'aim' ? 'aim dial' : 'buttons'}, unfolded screen in portrait (852x883): 4:3, large buttons below`, !other.rotated && !other.sides && !other.small, JSON.stringify(other));
  }
  await ev(`window.__asteroidsGameInstance.setControls('gestures', false)`);
  await ev(`window.__asteroidsGameInstance.setLayoutChoice('viewShape', 'tall')`);
  await sleep(300);
  const tall = await ev(portrait);
  ok('move pad, 852x883, Shape: Tall: the player\'s choice, 3:4 at the sides', tall.rotated && tall.sides, JSON.stringify(tall));
  await ev(`window.__asteroidsGameInstance.setLayoutChoice('viewShape', 'auto')`);
  await ev(`window.__asteroidsGameInstance.setControls('buttons', false)`);
  await send('Emulation.setDeviceMetricsOverride', { width: 883, height: 560, deviceScaleFactor: 2.4375, mobile: true });
  await sleep(600);
  // Last, where there's still room, a little more space between the buttons (16 px for
  // the large ones, not 8), when that changes nothing else: here at the sides, and below
  // the playfield on the unfolded screen in Chrome; not in the short 961x330 window,
  // where it would push the columns further up
  const spacing = `(() => { const r = (id) => document.getElementById(id).getBoundingClientRect(), t = document.getElementById('touch-controls');
    return { sides: t.classList.contains('sides'), frame: Math.round(r('game-frame').width),
      gaps: t.classList.contains('sides') ? [r('btn-touch-right').top - r('btn-touch-left').bottom, r('btn-touch-thrust').top - r('btn-touch-fire').bottom].map(Math.round)
        : [r('btn-touch-right').left - r('btn-touch-left').right, r('btn-touch-fire').left - r('btn-touch-thrust').right].map(Math.round) }; })()`;
  const sp1 = await ev(spacing);
  // (small buttons here: 12 px, not their usual 4)
  ok('more space between the side buttons where there is room (883x560)', sp1.sides && sp1.gaps.every((gap) => gap === 12) && sp1.frame === 714, JSON.stringify(sp1));
  await send('Emulation.setDeviceMetricsOverride', { width: 883, height: 689, deviceScaleFactor: 2.4375, mobile: true });
  await sleep(600);
  const sp2 = await ev(spacing);
  ok('more space between the buttons below the playfield where there is room (883x689)', !sp2.sides && sp2.gaps.every((gap) => gap === 16) && sp2.frame === 769, JSON.stringify(sp2));
  await send('Emulation.setDeviceMetricsOverride', { width: 961, height: 330, deviceScaleFactor: 2.4375, mobile: true });
  await sleep(600);
  const sp3 = await ev(spacing);
  ok('the usual space between the buttons where more would move the side columns (961x330)', sp3.sides && sp3.gaps.every((gap) => gap === 8), JSON.stringify(sp3));
  // In two rows below the playfield, the space side by side and between the rows are
  // separate: on the outer screen in Chrome the room side by side goes to longer pills,
  // but more between the rows would make the playfield smaller
  await send('Emulation.setDeviceMetricsOverride', { width: 443, height: 746, deviceScaleFactor: 2.4375, mobile: true });
  await sleep(600);
  const sp4 = await ev(`(() => { const r = (id) => document.getElementById(id).getBoundingClientRect(), t = document.getElementById('touch-controls');
    return { rows: t.classList.contains('two-row'), frame: Math.round(r('game-frame').width), pill: t.style.getPropertyValue('--pill'),
      across: [r('btn-touch-right').left - r('btn-touch-left').right, r('btn-touch-fire').left - r('btn-touch-thrust').right].map(Math.round),
      down: [r('btn-touch-hyperspace').top - Math.max(r('btn-touch-left').bottom, r('btn-touch-right').bottom), r('btn-touch-pause').top - Math.max(r('btn-touch-thrust').bottom, r('btn-touch-fire').bottom)].map(Math.round) }; })()`);
  // (between the rows only what the spare space below the buttons allows: 2 px here)
  ok('two rows: longer pills side by side, little more between the rows (443x746)', sp4.rows && parseFloat(sp4.pill) >= 1.3 && sp4.across.every((gap) => gap >= 8) && sp4.down.every((gap) => gap >= 8 && gap <= 10) && sp4.frame === 423, JSON.stringify(sp4));
  // ...where the playfield leaves spare space below the buttons (the outer screen in
  // fullscreen), the second row moves down into it for more space between the rows:
  // the first row stays just under the playfield
  await send('Emulation.setDeviceMetricsOverride', { width: 443, height: 961, deviceScaleFactor: 2.4375, mobile: true });
  await sleep(600);
  const sp5 = await ev(`(() => { const r = (id) => document.getElementById(id).getBoundingClientRect();
    return { firstRow: Math.round(Math.min(r('btn-touch-left').top, r('btn-touch-fire').top) - r('game-frame').bottom),
      down: [r('btn-touch-hyperspace').top - Math.max(r('btn-touch-left').bottom, r('btn-touch-right').bottom), r('btn-touch-pause').top - Math.max(r('btn-touch-thrust').bottom, r('btn-touch-fire').bottom)].map(Math.round) }; })()`);
  ok('two rows: the second row moves down for more space between the rows, the first stays under the playfield (443x961)',
    sp5.down.every((gap) => gap === 16) && sp5.firstRow === 10, JSON.stringify(sp5));
  // The two hands below the playfield keep 16 px apart, inside the bar's side padding:
  // with large buttons on one row at 735x710 (the unfolded screen at the stuck 2.925
  // scale), 1.5 pills used to spill into the padding, shifting the row right and
  // leaving Hyperspace against Pause
  await send('Emulation.setDeviceMetricsOverride', { width: 735, height: 710, deviceScaleFactor: 2.925, mobile: true });
  await ev(`(() => { const g = window.__asteroidsGameInstance; g.setLayoutChoice('buttonSize', 'large'); g.setLayoutChoice('buttonPlace', 'below'); })()`);
  await sleep(600);
  const apart = await ev(`(() => { const t = document.getElementById('touch-controls'), r = (el) => el.getBoundingClientRect(), st = getComputedStyle(t);
    const [left, right] = t.children, bar = r(t);
    return { gap: Math.round(r(right).left - r(left).right), inside: r(left).left >= bar.left + parseFloat(st.paddingLeft) - 1 && r(right).right <= bar.right - parseFloat(st.paddingRight) + 1,
      pill: t.style.getPropertyValue('--pill'), sides: t.classList.contains('sides') }; })()`);
  ok('the two hands below the playfield keep 16 px apart, inside the bar (large, below, 735x710)', !apart.sides && apart.gap >= 16 && apart.inside, JSON.stringify(apart));
  await ev(`(() => { const g = window.__asteroidsGameInstance; g.setLayoutChoice('buttonSize', 'auto'); g.setLayoutChoice('buttonPlace', 'auto'); })()`);

  // Where the width limits the playfield (the unfolded screen turned, in fullscreen),
  // dropping the footer wouldn't make the playfield bigger: it stays
  await send('Emulation.setDeviceMetricsOverride', { width: 883, height: 852, deviceScaleFactor: 2.4375, mobile: true });
  await sleep(600);
  ok('footer kept where hiding it gains nothing (883x852)', await ev(`getComputedStyle(document.querySelector('footer')).display !== 'none'`));

  // When the footer's controls list and its "ASTEROIDS" would run together (735x574,
  // with a gesture strip so the footer stays), it drops "ASTEROIDS" rather than the list
  await send('Emulation.setDeviceMetricsOverride', { width: 735, height: 574, deviceScaleFactor: 2.925, mobile: true });
  await send('Emulation.setSafeAreaInsetsOverride', { insets: { top: 0, left: 0, right: 0, bottom: 27 } });
  await sleep(600);
  const fn = await ev(`(() => { const f = document.querySelector('footer'), shown = (sel) => !!f.querySelector(sel).offsetParent;
    return { footer: !!f.offsetParent, list: shown('.footer-long'), name: shown('.footer-name'), fits: f.scrollWidth <= f.clientWidth + 1 }; })()`);
  ok('narrow footer: keeps the controls list, drops "ASTEROIDS", fits', fn.footer && fn.list && !fn.name && fn.fits, JSON.stringify(fn));
  // The small buttons are used only when they make the playfield 10% bigger than the
  // large ones do: at 883x600 they do (small side columns, +12%), and at 735x574 not
  const smallButtons = async () => [await ev(`document.getElementById('touch-controls').classList.contains('small')`),
    `small buttons +${Math.round((await ev('window.__asteroidsGameInstance.smallGain') - 1) * 100)}%`];
  await send('Emulation.setSafeAreaInsetsOverride', { insets: { top: 0, left: 0, right: 0, bottom: 0 } });
  await send('Emulation.setDeviceMetricsOverride', { width: 883, height: 600, deviceScaleFactor: 2.4375, mobile: true });
  await sleep(600);
  let [isSmall, gain] = await smallButtons();
  ok('small buttons for a big gain: used at 883x600', isSmall, gain);
  await send('Emulation.setDeviceMetricsOverride', { width: 735, height: 574, deviceScaleFactor: 2.925, mobile: true });
  await send('Page.navigate', { url: `${base}/asteroids.html` });
  await sleep(2500);
  [isSmall, gain] = await smallButtons();
  ok('small buttons only for a big gain: not at 735x574', !isSmall, gain);

  // The pause menu's layout choices: Buttons cycles Auto, Large, Small and Shape cycles
  // Auto, Tall, Wide; each lays the page out again and is remembered
  await send('Emulation.setDeviceMetricsOverride', { width: 883, height: 689, deviceScaleFactor: 2.4375, mobile: true });
  await send('Page.navigate', { url: `${base}/asteroids.html` });
  await sleep(2500);
  const layoutNow = `(() => { const g = window.__asteroidsGameInstance;
    return { rotated: g.rotated, sides: document.getElementById('touch-controls').classList.contains('sides'), fire: Math.round(Math.min(document.getElementById('btn-touch-fire').getBoundingClientRect().width, document.getElementById('btn-touch-fire').getBoundingClientRect().height)),
      labels: [document.getElementById('btn-button-size').textContent.trim(), document.getElementById('btn-view-shape').textContent.trim()],
      title: document.getElementById('layout-config-title').textContent.trim(), screen: [screen.width, screen.height] }; })()`;
  await ev(`window.__asteroidsGameInstance.startGame(); window.__asteroidsGameInstance.togglePause()`);
  const pm0 = await ev(layoutNow);
  await ev(`document.getElementById('btn-button-size').click(); document.getElementById('btn-button-size').click()`);
  const pmSmall = await ev(layoutNow);
  ok('pause menu: no Gravity (it is set on the start screen)', await ev(`!document.querySelector('#screen-pause [data-gravity-toggle]')`));
  // More Settings opens Settings, with the layout choices (and no Gravity)
  ok('pause menu: More Settings opens Settings', await ev(`(() => {
    document.getElementById('btn-pause-settings').click();
    const open = !document.getElementById('screen-settings').classList.contains('hidden');
    const r = open && !document.querySelector('#screen-settings [data-gravity-toggle]') && !!document.querySelector('#screen-settings #btn-view-shape');
    document.getElementById('btn-settings-ok').click();
    return r && window.__asteroidsGameInstance.state === 'PAUSED';
  })()`));
  ok('pause menu: no tooltips', await ev(`!document.querySelector('#screen-pause [title]')`));
  // Sound: On/Off there too, the same setting as in Settings
  const sound = `({ pause: document.getElementById('sound-status').textContent, settings: document.querySelector('#btn-settings-sound [data-sound-status]').textContent, muted: window.__asteroidsGameInstance.sound.muted })`;
  await ev(`document.getElementById('btn-pause-sound').click()`);
  const soundOff = await ev(sound);
  await ev(`document.getElementById('btn-pause-sound').click()`);
  const soundOn = await ev(sound);
  ok("pause menu: Sound turns the sound off and on, and Settings' Sound says so too",
    soundOff.pause === 'OFF' && soundOff.muted && soundOff.settings === 'OFF' && soundOn.pause === 'ON' && !soundOn.muted && soundOn.settings === 'ON', JSON.stringify([soundOff, soundOn]));
  // Sound on plays a sound, so you hear it's on (the one gravity coming on plays)
  ok('pause menu: Sound On plays a sound', await ev(`(() => {
    const g = window.__asteroidsGameInstance, b = document.getElementById('btn-pause-sound'), play = g.sound.playExtraLife.bind(g.sound);
    let played = 0;
    g.sound.playExtraLife = () => { played++; play(); };
    b.click(); const off = played; b.click();
    g.sound.playExtraLife = play;
    return off === 0 && played === 1 && !g.sound.muted;
  })()`));
  ok('pause menu: Fullscreen, Sound, then More Settings', await ev(`(() => { const ids = [...document.querySelectorAll('#screen-pause button')].map((b) => b.id);
    return ids.indexOf('btn-pause-fullscreen') + 1 === ids.indexOf('btn-pause-sound') && ids.indexOf('btn-pause-sound') + 1 === ids.indexOf('btn-pause-settings'); })()`));
  ok('pause menu: Buttons: Small makes the touch buttons smaller', pmSmall.labels[0] === 'BUTTONS: SMALL' && pmSmall.fire < pm0.fire, JSON.stringify([pm0, pmSmall]));
  await ev(`document.getElementById('btn-view-shape').click()`);
  const pmPortrait = await ev(layoutNow);
  ok('pause menu: Shape: Tall shows the playfield upright on a landscape screen, buttons at its sides', !pm0.rotated && pmPortrait.sides && pmPortrait.rotated && pmPortrait.labels[1] === 'SHAPE: TALL', JSON.stringify(pmPortrait));
  await send('Page.navigate', { url: `${base}/asteroids.html` });
  await sleep(2500);
  const pmReloaded = await ev(layoutNow);
  ok('pause menu: layout choices remembered after a reload', pmReloaded.rotated && pmReloaded.fire === pmSmall.fire && pmReloaded.labels.join() === 'BUTTONS: SMALL,SHAPE: TALL', JSON.stringify(pmReloaded));
  ok('pause menu: the layout choices are titled for a wide screen', pmReloaded.title === 'WIDE SCREEN LAYOUT:', pmReloaded.title);
  // Choices are kept for wide (landscape) and tall (portrait) screens separately: those
  // made on this wide screen don't apply on a tall one (the outer screen), and come back
  // when the screen is wide again
  await send('Emulation.setDeviceMetricsOverride', { width: 443, height: 746, deviceScaleFactor: 2.4375, mobile: true });
  await sleep(600);
  const pmPortraitWindow = await ev(layoutNow);
  ok('pause menu: wide screen choices not used on a tall screen', pmPortraitWindow.labels.join() === 'BUTTONS: AUTO,SHAPE: AUTO' && pmPortraitWindow.title === 'TALL SCREEN LAYOUT:', JSON.stringify(pmPortraitWindow));
  await send('Emulation.setDeviceMetricsOverride', { width: 883, height: 689, deviceScaleFactor: 2.4375, mobile: true });
  await sleep(600);
  ok('pause menu: wide screen choices back on a wide screen', (await ev(layoutNow)).labels.join() === 'BUTTONS: SMALL,SHAPE: TALL');
  // It's the screen that counts, not the window: a tall window split with another app on
  // the wide unfolded screen keeps the wide screen's choices
  await send('Emulation.setDeviceMetricsOverride', { width: 442, height: 603, screenWidth: 883, screenHeight: 851, deviceScaleFactor: 2.4375, mobile: true });
  await sleep(600);
  const pmSplit = await ev(layoutNow);
  ok('pause menu: a tall window on a wide screen keeps the wide screen choices', pmSplit.labels.join() === 'BUTTONS: SMALL,SHAPE: TALL' && pmSplit.title === 'WIDE SCREEN LAYOUT:', JSON.stringify(pmSplit));
  await send('Emulation.setDeviceMetricsOverride', { width: 883, height: 689, deviceScaleFactor: 2.4375, mobile: true });
  await sleep(600);
  await ev(`document.getElementById('btn-button-size').click(); document.getElementById('btn-view-shape').click(); document.getElementById('btn-view-shape').click()`);
  const pmAuto = await ev(layoutNow);
  ok('pause menu: back to Auto, the layout is as before', pmAuto.labels.join() === 'BUTTONS: AUTO,SHAPE: AUTO' && !pmAuto.rotated && pmAuto.fire === pm0.fire, JSON.stringify(pmAuto));
  // Place cycles Auto, Sides, Below: Sides puts the buttons at the sides of the unfolded
  // screen's playfield, where Auto has them below
  await ev(`document.getElementById('btn-button-place').click()`);
  await sleep(300);
  const pmSides = await ev(`({ label: document.getElementById('btn-button-place').textContent.trim(), sides: document.getElementById('touch-controls').classList.contains('sides') })`);
  ok('pause menu: Place: Sides puts the buttons at the sides', !pmAuto.sides && pmSides.sides && pmSides.label === 'PLACE: SIDES', JSON.stringify(pmSides));
  await ev(`document.getElementById('btn-button-place').click(); document.getElementById('btn-button-place').click()`);
  await sleep(300);
  ok('pause menu: Place back to Auto', await ev(`document.getElementById('btn-button-place').textContent.trim() === 'PLACE: AUTO' && !document.getElementById('touch-controls').classList.contains('sides')`));

  // Buttons at the sides win unless below makes the playfield bigger: with the large
  // buttons at 883x640 with a gesture strip, the sides give a playfield a little (0.1%)
  // smaller than below, so they go below
  await send('Emulation.setDeviceMetricsOverride', { width: 883, height: 640, deviceScaleFactor: 2.4375, mobile: true });
  await send('Emulation.setSafeAreaInsetsOverride', { insets: { top: 0, left: 0, right: 0, bottom: 32 } });
  await ev(`localStorage.setItem('asteroids_settings', JSON.stringify({ controls: 'buttons', layout: { landscape: { buttonSize: 'large' } } }))`);
  await send('Page.navigate', { url: `${base}/asteroids.html` });
  await sleep(2500);
  const ps = await ev(`(() => { const g = window.__asteroidsGameInstance, t = document.getElementById('touch-controls');
    return { sides: t.classList.contains('sides'), small: t.classList.contains('small'), gain: g.sidesGain }; })()`);
  ok('buttons below when that\'s even slightly bigger (large buttons, 883x640 with a gesture strip)',
    !ps.sides && !ps.small && ps.gain < 1, JSON.stringify(ps));
  // A Shape saved as Portrait (its old name) is taken as Tall
  await ev(`localStorage.setItem('asteroids_settings', JSON.stringify({ controls: 'buttons', layout: { landscape: { viewShape: 'portrait' } } }))`);
  await send('Page.navigate', { url: `${base}/asteroids.html` });
  await sleep(2500);
  ok('a Shape saved as Portrait is taken as Tall', await ev(`window.__asteroidsGameInstance.viewShape === 'tall' && window.__asteroidsGameInstance.rotated`));
  await ev(`window.__asteroidsGameInstance.setLayoutChoice('viewShape', 'auto')`);
  await ev(buttonsChosen);
  await send('Emulation.setSafeAreaInsetsOverride', { insets: { top: 0, left: 0, right: 0, bottom: 0 } });

  // The diagnostics panel (triple-tap a menu's title: here the start screen's) shows a
  // table of the layouts tried, with the one picked ticked, and measures again when the
  // window changes size
  await ev(`(() => { const title = document.querySelector('#screen-start .menu-title');
    for (let i = 0; i < 3; i++) title.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })); })()`);
  const diag = () => ev(`document.getElementById('diagnostics') ? document.getElementById('diagnostics').textContent : ''`);
  const d1 = await diag();
  ok('diagnostics: table of the layouts tried, one picked', /shape +size +where +playfield/.test(d1) && (d1.match(/✓/g) || []).length === 1, d1.split('\n').filter((l) => /✓/.test(l)).join(''));
  await send('Emulation.setDeviceMetricsOverride', { width: 443, height: 746, deviceScaleFactor: 2.4375, mobile: true });
  await sleep(800);
  const d2 = await diag();
  ok('diagnostics: measured again after a resize', /page +443x746/.test(d2) && d2.includes('3:4  ') && (d2.match(/✓/g) || []).length === 1,
    d2.split('\n').filter((l) => /page +|✓/.test(l)).join(' | '));
  // Its own Buttons and Shape buttons change the layout (the panel covers the pause menu's)
  for (let i = 0; i < 2; i++) await ev(`[...document.querySelectorAll('#diagnostics button')].find((b) => b.textContent.startsWith('Shape')).click()`);
  await sleep(300);
  const d3 = await diag();
  ok('diagnostics: its Shape button changes the layout, and the table follows',
    d3.includes('Shape: wide') && await ev('!window.__asteroidsGameInstance.rotated') && /4:3 .*✓/.test(d3), d3.split('\n').filter((l) => /✓/.test(l)).join(''));
  await ev(`window.__asteroidsGameInstance.setLayoutChoice('viewShape', 'auto')`);
  // Small buttons in two rows are pills too, like the large ones (here on the outer screen)
  await ev(`window.__asteroidsGameInstance.setLayoutChoice('buttonSize', 'small')`);
  await sleep(300);
  const sp = await ev(`(() => { const t = document.getElementById('touch-controls'), b = (id) => document.getElementById(id).getBoundingClientRect();
    return { rows: t.classList.contains('two-row') && t.classList.contains('small'), shapes: ['btn-touch-left', 'btn-touch-fire'].map((id) => +(b(id).width / b(id).height).toFixed(2)) }; })()`);
  ok('small buttons in two rows are pills', sp.rows && sp.shapes.every((r) => r > 1.4), JSON.stringify(sp));
  // Large means the large buttons on any screen, even a narrow one (once, below 640 px
  // wide, the "large" buttons were the small size)
  await ev(`window.__asteroidsGameInstance.setLayoutChoice('buttonSize', 'large')`);
  await sleep(300);
  const lg = await ev(`[innerWidth, ...['btn-touch-left', 'btn-touch-fire'].map((id) => Math.round(document.getElementById(id).getBoundingClientRect().height))]`);
  ok('Buttons: Large on a narrow screen: the large buttons', lg[0] < 640 && lg[1] === 72 && lg[2] === 80, JSON.stringify(lg));
  await ev(`window.__asteroidsGameInstance.setLayoutChoice('buttonSize', 'auto')`);
  await ev(`document.getElementById('diagnostics').remove()`);
  await send('Emulation.setSafeAreaInsetsOverride', { insets: { top: 0, left: 0, right: 0, bottom: 0 } });

  // The touch buttons follow the playfield when the layout changes without a window
  // resize event (as when entering fullscreen on some phones): here the footer grows
  // taller, then back
  await send('Emulation.setDeviceMetricsOverride', { width: 883, height: 852, deviceScaleFactor: 2.4375, mobile: true });
  await send('Page.navigate', { url: `${base}/asteroids.html` });
  await sleep(2500);
  for (const [step, pad] of [['footer grows', '80px'], ['footer shrinks back', '']]) {
    const gap = await ev(`new Promise((done) => {
      document.querySelector('footer').style.paddingBottom = '${pad}';
      setTimeout(() => done(document.getElementById('touch-controls').getBoundingClientRect().top -
        document.getElementById('game-frame').getBoundingClientRect().bottom), 300);
    })`);
    ok(`layout change without a resize event (${step}): touch buttons stay just under the playfield`, gap >= 0 && gap <= 12, `${Math.round(gap)} px gap`);
  }

  // Game over with initials being typed: a real click on a button below the box works
  // (leaving the box mustn't move the buttons between the press and the release)
  await send('Emulation.setDeviceMetricsOverride', { width: 1000, height: 800, deviceScaleFactor: 1, mobile: false });
  await send('Page.navigate', { url: `${base}/asteroids.html` });
  await sleep(2500);
  for (const [btn, what, check] of [
    ['btn-game-over-scores', 'Scores opens the Hall of Fame', "!document.getElementById('screen-scores').classList.contains('hidden')"],
    ['btn-play-again', 'Play Again starts a game', "window.__asteroidsGameInstance.state === 'PLAYING'"]]) {
    await ev(`(() => { const g = window.__asteroidsGameInstance; document.getElementById('screen-scores').classList.add('hidden');
      localStorage.removeItem('asteroids_leaderboard'); g.startGame(); g.ufo = null; g.ufoSpawnTimer = 1e9; g.lives = 1;
      g.score = 12340; g.lastExtraLifeScore = 12340; g.onShipDeath();
      for (let t = 0; t < 3.2 && g.state === 'PLAYING'; t += 0.05) g.update(0.05);
      const i = document.getElementById('initials-input'); i.focus(); i.value = 'QQ'; })()`);
    await sleep(200);
    const [x, y] = await ev(`(() => { const r = document.getElementById('${btn}').getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()`);
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', buttons: 1, clickCount: 1 });
    await sleep(60);
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', buttons: 0, clickCount: 1 });
    await sleep(300);
    const r = await ev(`({ worked: ${check}, saved: JSON.parse(localStorage.getItem('asteroids_leaderboard')).some((e) => e.name === 'QQ') })`);
    ok(`typing initials, then clicking: ${what}`, r.worked);
    ok(`typing initials, then clicking ${btn.replace('btn-', '')}: the initials are saved`, r.saved);
  }
  await ev(`localStorage.removeItem('asteroids_leaderboard'); localStorage.removeItem('asteroids_initials'); window.__asteroidsGameInstance.togglePause()`);

  // Phone outside fullscreen, with a 32 px gesture-bar strip at the bottom: the touch
  // buttons stay clear of it, and only the footer line uses it
  await send('Emulation.setDeviceMetricsOverride', { width: 852, height: 718, deviceScaleFactor: 2.4375, mobile: true });
  await send('Emulation.setSafeAreaInsetsOverride', { insets: { top: 0, left: 0, right: 0, bottom: 32 } });
  await send('Page.navigate', { url: `${base}/asteroids.html` });
  await sleep(2500);
  const g = await ev(`(() => {
    const tc = document.getElementById('touch-controls').getBoundingClientRect(), frame = document.getElementById('game-frame').getBoundingClientRect();
    return { clear: innerHeight - tc.bottom, frameH: frame.height, fits: document.documentElement.scrollHeight <= innerHeight + 1 };
  })()`);
  ok('gesture strip: touch buttons stay clear of it', g.clear >= 32, `${Math.round(g.clear)} px above the bottom`);
  ok('gesture strip: page still fits', g.fits);
  ok('gesture strip: playfield uses the freed height', g.frameH >= 530, `${Math.round(g.frameH)} px tall`);
  await send('Emulation.setSafeAreaInsetsOverride', { insets: { top: 0, left: 0, right: 0, bottom: 0 } });

  // The layout depends only on the window, not on the one before it: going fullscreen
  // and back on the outer screen (369x621 -> 369x800 -> 369x621) once came back 4:3 with
  // large buttons, because the large buttons from fullscreen were still on when it
  // measured the upright playfield
  const layout = `(() => { const g = window.__asteroidsGameInstance, t = document.getElementById('touch-controls');
    return JSON.stringify({ upright: g.rotated, buttons: t.className.match(/two-row|small|sides|pill/g), w: Math.round(document.getElementById('game-frame').getBoundingClientRect().width) }); })()`;
  await send('Emulation.setDeviceMetricsOverride', { width: 369, height: 621, deviceScaleFactor: 2.925, mobile: true });
  await send('Page.navigate', { url: `${base}/asteroids.html` });
  await sleep(2500);
  const before = await ev(layout);
  await send('Emulation.setDeviceMetricsOverride', { width: 369, height: 800, deviceScaleFactor: 2.925, mobile: true });
  await sleep(400);
  await send('Emulation.setDeviceMetricsOverride', { width: 369, height: 621, deviceScaleFactor: 2.925, mobile: true });
  await sleep(400);
  const after = await ev(layout);
  ok('outer screen: same layout after going taller and back', before === after, `${before} -> ${after}`);

  // A gesture strip the browser reports but that's below the page, not on it (Chrome on
  // the unfolded screen with the camera cutout at the bottom: the page ends at 795 of
  // 852 px and a 56 px strip is reported) is left out once a tap has shown where the
  // page is on the screen; turned round, the page reaches the bottom and the 32 px strip
  // is kept. The touch buttons go down to the bottom of the page where the strip's below
  // it, and stay above the strip where it's on the page. (Headless Chromium gives taps no screen offset, so a tap is stood in for by
  // pageTopMeasured() with the phone's 162 px, and Chrome's window is made to fill the
  // screen, as on the phone.)
  const asOnPhone = `(() => { const keep = {};
    for (const p of ['outerWidth', 'outerHeight']) keep[p] = Object.getOwnPropertyDescriptor(window, p);
    Object.defineProperty(window, 'outerWidth', { value: screen.width, configurable: true });
    Object.defineProperty(window, 'outerHeight', { value: screen.height, configurable: true });
    window.__restoreOuter = () => { for (const p of ['outerWidth', 'outerHeight']) { if (keep[p]) Object.defineProperty(window, p, keep[p]); else delete window[p]; } };
    const g = window.__asteroidsGameInstance; g.pageTops = {}; localStorage.removeItem('asteroids_page_tops'); })()`;
  const done = `(() => { const g = window.__asteroidsGameInstance; window.__restoreOuter(); g.pageTops = {}; localStorage.removeItem('asteroids_page_tops'); g.resize(); })()`;
  const stripAfterTap = (top) => ev(`(() => { const g = window.__asteroidsGameInstance, before = g.gestureStrip();
    g.pageTopMeasured(${top}); g.resize();
    const r = (id) => document.getElementById(id).getBoundingClientRect(), t = document.getElementById('touch-controls');
    const lowest = t.classList.contains('sides') ? Math.max(r('btn-touch-hyperspace').bottom, r('btn-touch-pause').bottom) : t.getBoundingClientRect().bottom;
    return { before, strip: g.gestureStrip(), clear: Math.round(innerHeight - lowest), used: g.tapsPlacePage() }; })()`);
  const phone = async (h, inset, outer = true) => {
    await send('Emulation.setDeviceMetricsOverride', { width: 883, height: h, screenWidth: 883, screenHeight: 852, deviceScaleFactor: 2.4375, mobile: true });
    await send('Emulation.setSafeAreaInsetsOverride', { insets: { top: 0, left: 0, right: 0, bottom: inset } });
    await sleep(600);
    if (outer) await ev(asOnPhone);
  };
  for (const [h, inset, want] of [[633, 56, 0], [689, 32, 32]]) {
    await phone(h, inset);
    const gs = await stripAfterTap(162);
    ok(`gesture strip ${inset} px reported, page ${h} px tall from 162 px down: ${want ? 'kept' : 'left out'}`,
      gs.used && gs.before === inset && gs.strip === want && (want ? gs.clear >= want - 1 : gs.clear < 1), JSON.stringify(gs));
    await ev(done);
  }
  // All or none: a page reaching a little way into the strip keeps all of it
  await phone(650, 56);
  let gs = await stripAfterTap(162);
  ok('a page reaching a little way into the strip keeps all of it', gs.strip === 56, JSON.stringify(gs));
  await ev(done);
  // A measurement is kept for its setup, and for next time: after a reload it's used
  // before any tap
  await phone(633, 56);
  await stripAfterTap(162);
  await send('Page.navigate', { url: `${base}/asteroids.html` });
  await sleep(2500);
  await ev(asOnPhone.replace("g.pageTops = {}; localStorage.removeItem('asteroids_page_tops');", ''));
  ok("a measurement is kept for the setup, and for next time", await ev(`(() => { const g = window.__asteroidsGameInstance;
    return Object.keys(g.pageTops).length === 1 && g.gestureStrip() === 0; })()`));
  // The diagnostics panel's Reset taps forgets them, saved ones too
  await ev(done);
  await ev(asOnPhone);
  await ev(`window.__asteroidsGameInstance.pageTopMeasured(162)`);
  ok("diagnostics: Reset taps forgets the page's measured place", await ev(`(() => { const g = window.__asteroidsGameInstance;
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyD', key: 'D', ctrlKey: true, shiftKey: true }));
    const before = g.gestureStrip();
    [...document.querySelectorAll('#diagnostics button')].find((b) => b.textContent === 'Reset taps').click();
    const r = before === 0 && g.gestureStrip() === 56 && !Object.keys(g.pageTops).length && !localStorage.getItem('asteroids_page_tops');
    document.getElementById('diagnostics').remove(); return r; })()`));
  await ev(done);
  // Not used: when Chrome's window doesn't fill the screen (split screen), when the
  // screen and page units differ (Chrome stuck at a larger display scale: window 883
  // wide, page 735), in fullscreen, or while initials are being typed
  await phone(633, 56, false);
  ok('a window smaller than the screen: the reported strip is kept', await ev(`(() => { const g = window.__asteroidsGameInstance;
    g.pageTops = { [g.screenKey()]: 162 }; const r = !g.tapsPlacePage() && g.gestureStrip() === 56; g.pageTops = {}; return r; })()`));
  await ev(asOnPhone);
  ok('screen and page units differ: the reported strip is kept', await ev(`(() => { const g = window.__asteroidsGameInstance;
    Object.defineProperty(window, 'outerWidth', { value: innerWidth + 148, configurable: true });
    g.pageTops = { [g.screenKey()]: 162 }; const r = !g.tapsPlacePage() && g.gestureStrip() === 56; g.pageTops = {}; return r; })()`));
  await ev(done);
  // No measuring while initials are typed: a real tap (from the browser, not the page's
  // own script, which the game ignores) is measured, but not with the initials box up
  await ev(asOnPhone);
  await ev(`(() => { const g = window.__asteroidsGameInstance; window.__measured = 0;
    window.__realMeasured = g.pageTopMeasured; g.pageTopMeasured = () => { window.__measured++; }; })()`);
  const realTap = async () => {
    await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 5, y: 5 }] });
    await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await sleep(100);
  };
  const realClick = async () => {
    for (const type of ['mousePressed', 'mouseReleased']) await send('Input.dispatchMouseEvent', { type, x: 5, y: 5, button: 'left', buttons: type === 'mousePressed' ? 1 : 0, clickCount: 1 });
    await sleep(100);
  };
  await realClick();
  const measuredClick = await ev('window.__measured');
  await realTap();
  const measuredOnMenu = await ev('window.__measured') - measuredClick;
  await ev(`document.getElementById('initials-entry').classList.remove('hidden')`);
  await realTap();
  const measuredTyping = await ev('window.__measured') - measuredOnMenu - measuredClick;
  await ev(`(() => { document.getElementById('initials-entry').classList.add('hidden');
    window.__asteroidsGameInstance.pageTopMeasured = window.__realMeasured; })()`);
  await ev(done);
  ok('a touch is measured, but not a mouse click, and not while initials are typed', measuredClick === 0 && measuredOnMenu === 1 && measuredTyping === 0,
    JSON.stringify({ measuredClick, measuredOnMenu, measuredTyping }));
  await send('Emulation.setSafeAreaInsetsOverride', { insets: { top: 0, left: 0, right: 0, bottom: 0 } });

  // Fullscreen on the outer screen, with a camera cutout reported as a 75 px safe area at
  // the top: the playfield starts below it
  await send('Emulation.setDeviceMetricsOverride', { width: 443, height: 961, deviceScaleFactor: 2.4375, mobile: true });
  await send('Emulation.setSafeAreaInsetsOverride', { insets: { top: 75, left: 0, right: 0, bottom: 0 } });
  await send('Page.navigate', { url: `${base}/asteroids.html` });
  await sleep(2500);
  const hd = await ev(`({ frameTop: document.getElementById('game-frame').getBoundingClientRect().top - 2 })`);
  ok('camera cutout: the playfield is below it', hd.frameTop >= 75, JSON.stringify(hd));
  await send('Emulation.setSafeAreaInsetsOverride', { insets: { top: 0, left: 0, right: 0, bottom: 0 } });

  // The quick settings buttons (fullscreen, sound, palette) go next to the game: their
  // column beside it, 8 px from the playfield's outline, or out at the page's edge,
  // QUICK_BESIDE (8 px) or more outside the right side column of touch buttons; their
  // row above the playfield, 8 px from its outline, or at the page's top right; or over
  // the playfield's corner where there's no room. The right side column stays
  // QUICK_CLEAR (24 px) below them where it's under them, and the WAVE count moves out of
  // their way. At the sides the row is preferred where it costs the buttons nothing and
  // the column would be out at the edge, right beside them.
  const quickAt = () => ev(`(() => {
    const r = (e) => e.getBoundingClientRect(), qe = document.getElementById('quick-settings'), q = r(qe), f = r(document.getElementById('game-frame'));
    const t = document.getElementById('touch-controls'), sides = t.classList.contains('sides'), rh = sides ? r(t.lastElementChild) : null;
    const frame = { left: f.left - 2, top: f.top - 2, right: f.right + 2, bottom: f.bottom + 2 };
    const g = window.__asteroidsGameInstance;
    return { sides, row: qe.classList.contains('row'), q: { left: q.left, top: q.top, right: q.right, bottom: q.bottom }, frame,
      column: rh && { left: rh.left, top: rh.top, right: rh.right }, onScreen: q.top >= 0 && q.right <= innerWidth,
      overFrame: q.left < frame.right && q.bottom > frame.top && q.top < frame.bottom && q.right > frame.left,
      waveLeft: g.hudRightInset || 0, waveDown: g.hudTopInset || 0 }; })()`);
  const near = (a, b) => Math.abs(a - b) < 1.5;
  const quickCases = [
    ['unfolded screen in Chrome (883x689, 32 px strip): a column beside the playfield', 883, 689, 2.4375, 32,
      (k) => !k.sides && !k.row && near(k.q.left, k.frame.right + 8) && near(k.q.top, k.frame.top) && !k.overFrame && !k.waveLeft],
    ['outer screen in fullscreen (443x960): a row above the playfield', 443, 960, 2.4375, 0,
      (k) => !k.sides && k.row && near(k.q.bottom, k.frame.top - 8) && near(k.q.right, k.frame.right) && !k.overFrame && !k.waveDown],
    ['outer screen in Chrome (443x746): a row over the playfield\'s corner, WAVE below it', 443, 746, 2.4375, 0,
      (k) => !k.sides && k.row && k.overFrame && k.waveDown > 0 && !k.waveLeft],
    ['short window with room beside the buttons (886x278): a column at the page\'s edge, 8 px or more outside them (a row would cost them)', 886, 278, 2.4375, 0,
      (k) => k.sides && !k.row && k.q.left >= k.column.right + 8 - 0.5 && k.column.top < k.q.bottom && near(k.q.top, k.frame.top)],
    ['same, with gestures (886x278): a row at the top right, lined up with the right side column, the column 24 px below it', 886, 278, 2.4375, 0,
      (k) => k.sides && k.row && near(k.q.right, k.column.right) && k.column.top >= k.q.bottom + 24 - 0.5 && !k.overFrame, 'gestures'],
    ['laptop (1280x800): a column beside the playfield, the right side column 24 px or more below it', 1280, 800, 1, 0,
      (k) => k.sides && !k.row && near(k.q.left, k.frame.right + 8) && near(k.q.top, k.frame.top) && k.column.top >= k.q.bottom + 24 - 0.5 && !k.overFrame],
    ['short window (790x411): a row, the right side column 24 px below it', 790, 411, 2.625, 0,
      (k) => k.sides && k.row && k.column.top >= k.q.bottom + 24 - 0.5 && near(k.q.right, k.column.right)],
  ];
  for (const [name, w, h, dpr, strip, want, controls = 'buttons'] of quickCases) {
    await ev(`window.__asteroidsGameInstance.setControls('${controls}', false)`);
    await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: dpr, mobile: true });
    await send('Emulation.setSafeAreaInsetsOverride', { insets: { top: 0, left: 0, right: 0, bottom: strip } });
    await sleep(600);
    const k = await quickAt();
    ok(`quick settings: ${name}`, k.onScreen && want(k), JSON.stringify(k));
  }
  await ev(`window.__asteroidsGameInstance.setControls('buttons', false)`);
  await send('Emulation.setSafeAreaInsetsOverride', { insets: { top: 0, left: 0, right: 0, bottom: 0 } });

  // The same window gets the same layout whatever size it was before (the last size's
  // pills and spacing are put back first: with 1280x800's wider spacing, 790x411 once
  // got the small buttons)
  const look = `(() => { const g = window.__asteroidsGameInstance, t = document.getElementById('touch-controls'), f = document.getElementById('game-frame').getBoundingClientRect();
    return JSON.stringify({ sides: g.atSides, small: g.smallButtons, row: g.quickRow, pill: t.style.getPropertyValue('--pill'), gap: g.buttonGap, frame: Math.round(f.width) }); })()`;
  const looks = [];
  for (const [w, h, dpr] of [[1280, 800, 1], [443, 746, 2.4375]]) {
    await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: dpr, mobile: true });
    await sleep(600);
    await send('Emulation.setDeviceMetricsOverride', { width: 790, height: 411, deviceScaleFactor: 2.625, mobile: true });
    await sleep(600);
    looks.push(await ev(look));
  }
  ok('790x411: the same layout after 1280x800 as after 443x746', looks[0] === looks[1], looks.join(' vs '));

  // With the buttons at the sides on a phone held upright (Place: Sides), the playfield
  // is short and the quick settings go down to its top: the right column stays below
  // them, whatever the controls
  const game = 'window.__asteroidsGameInstance';
  const overlaps = `(() => { const rect = (e) => e.getBoundingClientRect();
    const quick = [...document.querySelectorAll('#quick-settings .quick-btn')].filter((e) => e.offsetHeight).map(rect);
    return [...document.querySelectorAll('#touch-controls button')].filter((e) => e.offsetHeight && getComputedStyle(e).visibility !== 'hidden')
      .filter((e) => { const r = rect(e); return quick.some((q) => Math.min(q.right, r.right) > Math.max(q.left, r.left) && Math.min(q.bottom, r.bottom) > Math.max(q.top, r.top)); })
      .map((e) => e.id); })()`;
  await send('Emulation.setDeviceMetricsOverride', { width: 360, height: 740, deviceScaleFactor: 3, mobile: true });
  await ev(`${game}.setLayoutChoice('buttonPlace', 'sides')`);
  for (const mode of ['buttons', 'gestures', 'aim']) {
    await ev(`${game}.setControls('${mode}', false)`);
    await sleep(300);
    const hit = await ev(overlaps);
    ok(`Place: Sides, 360x740 (${mode}): no touch button over the quick settings`, (await ev(`${game}.atSides`)) && hit.length === 0, hit.join());
  }
  // A window too small for any layout leaves the page as it was (not half laid out)
  const sideTops = `JSON.stringify([...document.querySelectorAll('#touch-controls > div')].map((h) => [h.style.left, h.style.top]).concat([${game}.atSides]))`;
  const laidOut = await ev(sideTops);
  await send('Emulation.setDeviceMetricsOverride', { width: 120, height: 90, deviceScaleFactor: 1, mobile: true });
  await sleep(400);
  ok('too small for any layout: the page stays as it was', (await ev(sideTops)) === laidOut, `${await ev(sideTops)} vs ${laidOut}`);
  await ev(`${game}.setLayoutChoice('buttonPlace', 'auto'); ${game}.setControls('buttons', false)`);
  return out;
}
