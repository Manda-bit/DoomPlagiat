// main.js — boot, game-state machine (menu / controls / playing / paused /
// dead / intermission), fixed canvas presentation, and the frame loop.
'use strict';
(function () {
  var CANVAS_W = 960, CANVAS_H = 600;
  var canvas, ctx;
  var menuIndex = 0;
  var zoneTimer = 0;
  var lastTime = 0, gameTime = 0;

  G.state = 'menu';

  window.addEventListener('load', function () {
    canvas = document.getElementById('game');
    canvas.width = CANVAS_W; canvas.height = CANVAS_H;
    ctx = canvas.getContext('2d');
    ctx.imageSmoothingEnabled = false;

    G.initTextures();
    G.initSprites();
    G.renderer.init();
    G.buildMap();      // needed for menu backdrop + so G.map always exists
    G.initPlayer();
    G.initEnemies();
    G.weapons.reset();
    G.bindInput(canvas);
    bindMenuInput();

    // losing pointer lock during play = pause (this is how ESC lands)
    document.addEventListener('pointerlockchange', function () {
      if (document.pointerLockElement !== canvas && G.state === 'playing') {
        G.state = 'paused'; menuIndex = 0;
      }
    });

    canvas.addEventListener('click', function () {
      G.audio.init(); // audio contexts need a user gesture
      if (G.state === 'menu') menuAction('main', menuIndex);
    });

    requestAnimationFrame(frame);
  });

  // ---------------- game flow ----------------------------------------------
  function newGame() {
    G.buildMap();
    G.initPlayer();
    G.initEnemies();
    G.weapons.reset();
    G.hud.reset();
    gameTime = 0;
    G.audio.init();
    G.audio.setZone('tech');
    G.state = 'playing';
    canvas.requestPointerLock && canvas.requestPointerLock();
    G.hud.msg('Find the exit. Keycards open matching doors.');
  }

  function levelComplete() {
    G.state = 'intermission';
    G.audio.sfx('exitSwitch');
    G.audio.stopAmbient();
    document.exitPointerLock && document.exitPointerLock();
  }

  G.onPlayerDeath = function () {
    // brief delay so the camera-sink death animation plays before the prompt
    setTimeout(function () { if (G.player.dead && G.state === 'playing') G.state = 'dead'; }, 1200);
  };

  // ---------------- menu handling -------------------------------------------
  function bindMenuInput() {
    document.addEventListener('keydown', function (e) {
      var st = G.state;
      if (st === 'menu' || st === 'paused') {
        var items = 3;
        if (e.code === 'KeyW' || e.code === 'ArrowUp') { menuIndex = (menuIndex + items - 1) % items; G.audio.sfx('click'); }
        if (e.code === 'KeyS' || e.code === 'ArrowDown') { menuIndex = (menuIndex + 1) % items; G.audio.sfx('click'); }
      }
    });
  }

  function menuAction(kind, i) {
    if (kind === 'main') {
      if (i === 0) newGame();
      else if (i === 1) { G.state = 'controls'; }
      else if (i === 2) {
        var el = document.documentElement;
        if (!document.fullscreenElement) (el.requestFullscreen && el.requestFullscreen());
        else document.exitFullscreen && document.exitFullscreen();
      }
    } else if (kind === 'pause') {
      if (i === 0) { G.state = 'playing'; canvas.requestPointerLock && canvas.requestPointerLock(); }
      else if (i === 1) newGame();
      else if (i === 2) { G.state = 'menu'; menuIndex = 0; G.audio.stopAmbient(); }
    }
  }

  G.onEscape = function () {
    if (G.state === 'playing') { G.state = 'paused'; menuIndex = 0; document.exitPointerLock && document.exitPointerLock(); }
    else if (G.state === 'paused') { G.state = 'playing'; canvas.requestPointerLock && canvas.requestPointerLock(); }
    else if (G.state === 'controls') G.state = 'menu';
  };

  G.onEnter = function () {
    G.audio.init();
    var st = G.state;
    if (st === 'menu') menuAction('main', menuIndex);
    else if (st === 'paused') menuAction('pause', menuIndex);
    else if (st === 'controls') G.state = 'menu';
    else if (st === 'dead') newGame();
    else if (st === 'intermission') { G.state = 'menu'; menuIndex = 0; }
  };

  // ---------------- frame loop ----------------------------------------------
  function frame(now) {
    requestAnimationFrame(frame);
    var t0 = performance.now();
    var dt = Math.min(0.05, (now - lastTime) / 1000 || 0.016);
    lastTime = now;

    var st = G.state;
    if (st === 'playing') {
      gameTime += dt;
      G.stats.time = gameTime;
      G.updatePlayer(dt);
      G.weapons.update(dt);
      G.updateEnemies(dt);
      G.updateDoors(dt);

      // ambient follows the zone under the player's feet
      zoneTimer -= dt;
      if (zoneTimer <= 0) {
        zoneTimer = 0.5;
        var fi = G.map.floorInfo[G.map.floorAt(G.player.x | 0, G.player.y | 0)];
        G.audio.setZone(fi.zone);
        if (fi === G.map.floorInfo[4] || G.map.floorAt(G.player.x | 0, G.player.y | 0) === 4) levelComplete();
      }
    }

    // ---- draw ----
    if (st === 'playing' || st === 'dead') {
      var viewH = CANVAS_H - G.hud.barH;
      var buf = G.renderer.render(now / 1000);
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(buf, 0, 0, buf.width, buf.height, 0, 0, CANVAS_W, viewH);
      G.weapons.render(ctx, CANVAS_W, viewH);
      G.hud.render(ctx, CANVAS_W, CANVAS_H, dt, now / 1000);
      if (st === 'dead') G.hud.renderMenu(ctx, CANVAS_W, CANVAS_H, 'dead', 0, now / 1000);
    } else if (st === 'paused') {
      G.hud.renderMenu(ctx, CANVAS_W, CANVAS_H, 'pause', menuIndex, now / 1000);
    } else if (st === 'menu') {
      G.hud.renderMenu(ctx, CANVAS_W, CANVAS_H, 'main', menuIndex, now / 1000);
    } else if (st === 'controls') {
      G.hud.renderMenu(ctx, CANVAS_W, CANVAS_H, 'controls', 0, now / 1000);
    } else if (st === 'intermission') {
      G.hud.renderMenu(ctx, CANVAS_W, CANVAS_H, 'intermission', 0, now / 1000);
    }

    if (st === 'playing') G.renderer.tunePerf(performance.now() - t0);
  }
})();
