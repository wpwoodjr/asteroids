// Gravity on or off, with separate scores: games with gravity have their own Hall of
// Fame list (with its own made-up scores to beat), high score and best game. Gravity is
// set on the start screen, between games; so is Practice, whose games aren't kept.
window.addEventListener('load', () => setTimeout(() => {
  const g = window.__asteroidsGameInstance, out = [];
  const ok = (n, c, x = '') => out.push(`${c ? 'PASS' : 'FAIL'} ${n}${x ? ' — ' + x : ''}`);
  const keys = ['asteroids_leaderboard', 'asteroids_high_score', 'asteroids_leaderboard_gravity', 'asteroids_high_score_gravity',
    'asteroids_initials', 'asteroids_replay_last', 'asteroids_replay_best', 'asteroids_replay_best_gravity', 'asteroids_settings'];
  const kept = Object.fromEntries(keys.map((k) => [k, localStorage.getItem(k)]));
  const board = (key) => JSON.parse(localStorage.getItem(key) || 'null');
  const text = (selector) => document.querySelector(selector).textContent.trim();
  // Play a game that ends with the given score (on whatever gravity is set)
  const finish = (score) => {
    g.startGame(); g.ufo = null; g.ufoSpawnTimer = 1e9; g.lives = 1;
    g.score = score; g.lastExtraLifeScore = score;
    g.onShipDeath();
    for (let t = 0; t < 3.2 && g.state === 'PLAYING'; t += 0.05) g.update(0.05);
  };
  try {
    for (const k of keys) localStorage.removeItem(k);
    g.highScores = [loadHighScore(0), loadHighScore(1)];
    g.bestGames = [null, null]; g.lastGame = null;
    g.setGravityLevel(0, false);

    // Where gravity is set: on the start screen only (Settings, opened from the quick
    // settings gear or the pause menu, has the rest); the start and game over screens say
    // whether it's on
    ok('the Gravity and Practice buttons are on the start screen only',
      [...document.querySelectorAll('[data-gravity-toggle], [data-practice-toggle]')].map((b) => b.id).join() === 'btn-start-gravity,btn-start-practice');
    ok('Settings opens from the quick settings and the pause menu, not the start or game over screens',
      ['#quick-settings', '#screen-pause'].every((s) => document.querySelector(`${s} [data-settings]`)) &&
      !['#screen-start', '#screen-game-over'].some((s) => document.querySelector(`${s} [data-settings]`)));
    ok('the start and game over screens say whether gravity is on',
      ['#screen-start', '#screen-game-over'].every((s) => document.querySelector(`${s} [data-gravity-status]`)));
    g.state = 'START';
    document.getElementById('btn-start-gravity').click();
    const statuses = () => [...document.querySelectorAll('[data-gravity-status]')].map((s) => s.textContent);
    ok('Gravity: On, everywhere it shows', g.gravityLevel === 1 && g.gravityMode && statuses().every((s) => s === 'ON'), statuses().join());
    ok('with its own high score (the gravity list starts at 9,250)', text('#start-high-score') === '9,250' && g.highScore === 9250);
    document.getElementById('btn-start-gravity').click();
    ok('and back to Off, the high score without gravity', g.gravityLevel === 0 && statuses().every((s) => s === 'OFF') &&
      text('#start-high-score') === '15,420');

    // A game with gravity goes on the gravity list only
    g.setGravityLevel(1, false);
    finish(4000);
    const withGravity = board('asteroids_leaderboard_gravity');
    ok('a game with gravity goes on the gravity list', withGravity && withGravity.some((e) => e.score === 4000 && e.name === 'YOU'),
      withGravity && withGravity.map((e) => e.score).join());
    ok('and not on the list without gravity', board('asteroids_leaderboard') === null);
    ok('its best game is kept with gravity', g.bestGames[1] && g.bestGames[1].score === 4000 && !g.bestGames[0] &&
      loadReplay(REPLAY_KEYS.bestGravity).score === 4000 && !loadReplay(REPLAY_KEYS.best));
    // Gravity can't be changed on the game over screen (nor during a game)
    for (const state of ['GAMEOVER', 'PLAYING', 'PAUSED']) {
      const was = g.state;
      g.state = state; g.toggleGravity(); g.togglePractice(); g.state = was;
      ok(`Gravity and Practice can't be changed but on the start screen (${state.toLowerCase()})`, g.gravityLevel === 1 && !g.practiceOn);
    }
    // Initials go on the list the game went on, even after gravity is changed (as on the
    // start screen)
    g.setGravityLevel(0, false);
    const input = document.getElementById('initials-input');
    input.value = 'GRV';
    g.commitInitials();
    ok('initials saved on the gravity list', board('asteroids_leaderboard_gravity').some((e) => e.score === 4000 && e.name === 'GRV') &&
      board('asteroids_leaderboard') === null && g.bestGames[1].name === 'GRV');

    // A higher score without gravity: its own high score; the gravity one stays
    finish(16000);
    ok('a game without gravity goes on its own list', board('asteroids_leaderboard')[0].score === 16000 &&
      !board('asteroids_leaderboard_gravity').some((e) => e.score === 16000));
    ok('separate high scores', g.highScores[0] === 16000 && g.highScores[1] === 9250, JSON.stringify(g.highScores));
    ok('separate best games', g.bestGames[0].score === 16000 && g.bestGames[1].score === 4000);
    const bestShown = () => text('#btn-replay-best [data-replay-score]');
    const offBest = bestShown();
    g.setGravityLevel(1, false); // (as on the start screen)
    ok('the Best Game button shows the best game for the gravity chosen', offBest.endsWith('16,000') && bestShown() === 'GRV 4,000',
      `${offBest} / ${bestShown()}`);

    // Switching gravity on the start screen doesn't move it, though there's a best game
    // to watch for only one of the settings (its button keeps its place, blank)
    g.bestGames = [null, g.bestGames[1]];
    g.state = 'START';
    document.getElementById('screen-game-over').classList.add('hidden');
    document.getElementById('screen-start').classList.remove('hidden');
    const menuTop = () => document.querySelector('#screen-start .overlay-fit').offsetTop;
    const startBest = document.getElementById('btn-start-replay-best');
    const tops = [], shown = [];
    for (let i = 0; i < 2; i++) {
      g.toggleGravity();
      tops.push(menuTop()); shown.push(getComputedStyle(startBest).visibility === 'visible' && !startBest.classList.contains('hidden'));
    }
    // (gravity was on: off, then on again)
    ok("switching gravity doesn't move the start screen", tops[0] === tops[1] && shown.join() === 'false,true', JSON.stringify({ tops, shown, gravity: g.gravityLevel }));
    document.getElementById('screen-start').classList.add('hidden');
    document.getElementById('screen-game-over').classList.remove('hidden');
    g.state = 'GAMEOVER';
    g.setGravityLevel(1, false);

    // The Hall of Fame: a tab for each list, opening on the one for the gravity set
    const names = () => [...document.querySelectorAll('#leaderboard-list > div')].map((r) => r.children[1].textContent);
    const scores = () => [...document.querySelectorAll('#leaderboard-list > div')].map((r) => r.children[3].textContent);
    const pressed = () => [...document.querySelectorAll('[data-scores-tab]')].map((t) => t.getAttribute('aria-pressed'));
    document.getElementById('btn-game-over-scores').click();
    ok('Hall of Fame opens on the gravity list (gravity on)', pressed().join() === 'false,true' && names()[0] === 'PLN' && names().includes('GRV'),
      names().join());
    document.querySelector('[data-scores-tab="0"]').click();
    ok('its other tab shows the list without gravity', pressed().join() === 'true,false' && scores()[0] === '16,000' && !scores().includes('4,000'),
      scores().join());
    // Reset clears only the list showing
    g.resetScores();
    ok('Reset clears only the list showing', board('asteroids_leaderboard') === null && board('asteroids_leaderboard_gravity').length === 10 &&
      g.highScores[0] === 15420 && g.highScores[1] === 9250 && !g.bestGames[0] && g.bestGames[1], JSON.stringify(g.highScores));
    document.getElementById('btn-scores-ok').click();
    g.setGravityLevel(0, false); // (as on the start screen)
    document.getElementById('btn-game-over-scores').click();
    ok('with gravity off it opens on the list without gravity', pressed().join() === 'true,false');
    document.getElementById('btn-scores-ok').click();

    // Practice (the start screen): the ship can't be lost, a crash into the planet costs
    // no ship, and nothing is kept (no recording, so no score or replay)
    g.setGravityLevel(0, false);
    const savedNow = () => JSON.stringify([board('asteroids_leaderboard'), board('asteroids_leaderboard_gravity'), g.highScores, g.bestGames.map((b) => b && b.score)]);
    let before = savedNow();
    g.state = 'START';
    document.getElementById('btn-start-practice').click();
    ok("the start screen's Practice button: On", g.practiceOn && text('[data-practice-status]') === 'ON');
    document.getElementById('btn-start-gravity').click();
    g.startGame(); g.ufo = null; g.ufoSpawnTimer = 1e9;
    ok('a practice game: PRACTICE, the ship unhittable, not recorded', g.practice && g.ship.invulnerable === Infinity && !g.recording);
    g.asteroids = []; g.ship.x = g.planet.x; g.ship.y = g.planet.y;
    g.update(0.02);
    ok('in practice, a crash into the planet costs no ship', g.ship.deadTimer > 0 && g.lives === 3, `${g.lives} ships`);
    g.togglePause();
    document.getElementById('btn-pause-start-screen').click();
    ok('Start Screen ends it: nothing saved', g.state === 'START' && !g.practice && savedNow() === before);
    document.getElementById('btn-start-gravity').click();
    document.getElementById('btn-start-practice').click();
    finish(70000);
    ok('with Practice off, games count again', board('asteroids_leaderboard').some((e) => e.score === 70000) && g.lastGame.score === 70000);

    // The pause menu's Start Screen: the game is dropped (no score saved, nor its
    // recording), back to the start screen
    before = savedNow();
    // (the last game is still the 70,000 one; starting a game saved its initials)
    g.startGame(); g.score = 95000; g.togglePause();
    document.getElementById('btn-pause-start-screen').click();
    const left = { state: g.state, ship: !!g.ship, recording: !!g.recording, start: !document.getElementById('screen-start').classList.contains('hidden'),
      pause: !document.getElementById('screen-pause').classList.contains('hidden'), saved: savedNow() === before, last: g.lastGame.score === 70000 };
    ok('Start Screen (pause menu): back to the start screen, the game dropped', left.state === 'START' && !left.ship && !left.recording &&
      left.start && !left.pause && left.saved && left.last, JSON.stringify(left));
    // ...and from the game over screen, keeping that game (to set Gravity or Practice
    // for the next)
    finish(1000);
    document.getElementById('btn-game-over-start-screen').click();
    ok('Start Screen (game over): back to the start screen, the game kept', g.state === 'START' && g.lastGame.score === 1000 &&
      !document.getElementById('screen-start').classList.contains('hidden') && document.getElementById('screen-game-over').classList.contains('hidden'));
    g.state = 'GAMEOVER';
  } catch (e) { out.push('ERROR ' + e.stack); }
  for (const k of keys) {
    if (kept[k] === null) localStorage.removeItem(k);
    else localStorage.setItem(k, kept[k]);
  }
  window.__testResults = out;
  window.__testDone = true;
}, 300));
