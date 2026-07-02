// hud.js — status bar with face portrait, keys, ammo, boss health bar,
// toggleable minimap, message feed, menus and the end-of-level stats screen.
'use strict';
(function () {
  var HUD = G.hud = { minimap: false, msgs: [] };
  var BAR_H = 96;
  HUD.barH = BAR_H;

  HUD.msg = function (text) {
    HUD.msgs.push({ text: text, t: 3.5 });
    if (HUD.msgs.length > 4) HUD.msgs.shift();
  };
  HUD.reset = function () { HUD.msgs = []; HUD.minimap = false; };

  function font(ctx, size, color) {
    ctx.font = 'bold ' + size + 'px "Courier New", monospace';
    ctx.fillStyle = color;
  }

  // scanline pattern for the retro CRT feel over the 3D view
  var scan = null;
  function scanlines(W, H) {
    if (scan && scan.width === W) return scan;
    scan = G.mkCanvas(W, H);
    var c = scan.getContext('2d');
    c.fillStyle = 'rgba(0,0,0,0.16)';
    for (var y = 0; y < H; y += 3) c.fillRect(0, y, W, 1);
    return scan;
  }

  // ------------------------------------------------------------------------
  HUD.render = function (ctx, W, H, dt, time) {
    var pl = G.player;
    var viewH = H - BAR_H;

    ctx.drawImage(scanlines(W, viewH), 0, 0);

    // damage / pickup flashes over the 3D view
    if (pl.damageFlash > 0) {
      ctx.fillStyle = 'rgba(200,20,10,' + (0.45 * Math.min(1, pl.damageFlash)) + ')';
      ctx.fillRect(0, 0, W, viewH);
    }
    if (pl.pickupFlash > 0) {
      ctx.fillStyle = 'rgba(240,220,90,' + (0.18 * pl.pickupFlash) + ')';
      ctx.fillRect(0, 0, W, viewH);
    }

    // crosshair
    if (!pl.dead) {
      ctx.fillStyle = 'rgba(220,240,220,0.8)';
      ctx.fillRect(W / 2 - 1, viewH / 2 - 1, 3, 3);
    }

    // message feed
    for (var i = 0; i < HUD.msgs.length; i++) {
      var msg = HUD.msgs[i];
      msg.t -= dt;
      font(ctx, 18, 'rgba(230,220,180,' + G.clamp(msg.t, 0, 1) + ')');
      ctx.fillText(msg.text, 14, 26 + i * 22);
    }
    HUD.msgs = HUD.msgs.filter(function (msgItem) { return msgItem.t > 0; });

    // boss health bar (visible while the boss is awake and alive)
    var boss = null;
    for (var b = 0; b < G.enemies.length; b++)
      if (G.enemies[b].type === 'boss' && G.enemies[b].state !== 'idle' && G.enemies[b].hp > 0) boss = G.enemies[b];
    if (boss) {
      var bw = 420, bx = (W - bw) / 2;
      font(ctx, 16, '#d8c090');
      ctx.textAlign = 'center';
      ctx.fillText('THE FURNACE KING', W / 2, 24);
      ctx.textAlign = 'left';
      ctx.fillStyle = '#100808'; ctx.fillRect(bx - 2, 30, bw + 4, 16);
      // three phase segments with dividers
      var frac = boss.hp / boss.def.hp;
      var grad = boss.phase === 1 ? '#c03818' : boss.phase === 2 ? '#e06818' : '#f0a828';
      ctx.fillStyle = grad;
      ctx.fillRect(bx, 32, bw * frac, 12);
      ctx.fillStyle = '#100808';
      ctx.fillRect(bx + bw * 0.333, 30, 2, 16);
      ctx.fillRect(bx + bw * 0.666, 30, 2, 16);
    }

    if (HUD.minimap) drawMinimap(ctx, W);

    drawStatusBar(ctx, W, H, time);
  };

  // ------------------------------------------------------------------------
  function drawStatusBar(ctx, W, H, time) {
    var pl = G.player, y0 = H - BAR_H;
    // metal backdrop
    ctx.fillStyle = '#161a17';
    ctx.fillRect(0, y0, W, BAR_H);
    ctx.fillStyle = '#2c342d';
    ctx.fillRect(0, y0, W, 3);
    ctx.fillStyle = '#0a0c0a';
    ctx.fillRect(0, y0 + 3, W, 1);
    // rivets
    ctx.fillStyle = '#3d463e';
    for (var rx = 12; rx < W; rx += 60) { ctx.fillRect(rx, y0 + 8, 3, 3); ctx.fillRect(rx, H - 10, 3, 3); }

    function panel(x, w) {
      ctx.fillStyle = '#101310'; ctx.fillRect(x, y0 + 14, w, BAR_H - 26);
      ctx.strokeStyle = '#2c342d'; ctx.strokeRect(x + 0.5, y0 + 14.5, w - 1, BAR_H - 27);
    }
    function label(text, x) { font(ctx, 13, '#7d8a7d'); ctx.fillText(text, x, y0 + 30); }

    // HEALTH
    panel(20, 150); label('HEALTH', 32);
    font(ctx, 40, pl.hp > 25 ? '#d8d0b8' : '#e03020');
    ctx.fillText(String(Math.max(0, Math.round(pl.hp))) + '%', 32, y0 + 68);

    // ARMOR
    panel(180, 150); label('ARMOR', 192);
    font(ctx, 40, pl.armor > 0 ? '#8fb890' : '#5a625a');
    ctx.fillText(String(Math.round(pl.armor)) + '%', 192, y0 + 68);

    // FACE (center)
    var faceState = pl.dead ? 4 : (pl.hp >= 75 ? 0 : pl.hp >= 50 ? 1 : pl.hp >= 25 ? 2 : 3);
    var face = G.sprites.face[faceState];
    var fx = W / 2 - 39, fy = y0 + 8;
    ctx.fillStyle = '#101310'; ctx.fillRect(fx - 6, fy - 2, 90, 86);
    ctx.strokeStyle = '#2c342d'; ctx.strokeRect(fx - 5.5, fy - 1.5, 89, 85);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(face, fx, fy, 78, 90 - 10);

    // AMMO + current weapon
    var def = G.weapons.defs[pl.curWeapon];
    panel(560, 190); label('AMMO', 572);
    font(ctx, 40, '#d8d0b8');
    ctx.fillText(def.ammo ? String(pl.ammo[def.ammo]) : '---', 572, y0 + 68);
    var icon = G.sprites.weaponIcons[pl.curWeapon];
    if (icon) ctx.drawImage(icon, 690, y0 + 40, icon.width * 1.6, icon.height * 1.6);
    font(ctx, 11, '#7d8a7d');
    ctx.fillText(def.name.toUpperCase(), 572, y0 + 78);

    // KEYS
    panel(760, 70); label('KEYS', 772);
    var keys = ['red', 'blue', 'yellow'], kicons = G.sprites.keyIcons;
    for (var k = 0; k < 3; k++) {
      if (pl.keys[keys[k]]) ctx.drawImage(kicons[keys[k]], 772 + k * 18, y0 + 40);
      else { ctx.fillStyle = '#1c211c'; ctx.fillRect(772 + k * 18, y0 + 40, 14, 20); }
    }

    // WEAPON slots 1-5
    panel(840, 100); label('ARMS', 852);
    for (var s = 1; s <= 5; s++) {
      var owned = pl.weapons[s];
      font(ctx, 20, s === pl.curWeapon ? '#e8d878' : owned ? '#9aa89a' : '#39413a');
      ctx.fillText(String(s), 852 + (s - 1) * 17, y0 + 64);
    }
  }

  // ------------------------------------------------------------------------
  function drawMinimap(ctx, W) {
    var m = G.map, pl = G.player, sc = 4;
    var mw = m.W * sc, x0 = W - mw - 12, y0 = 12;
    ctx.fillStyle = 'rgba(6,8,6,0.82)';
    ctx.fillRect(x0 - 4, y0 - 4, mw + 8, m.H * sc + 8);
    for (var y = 0; y < m.H; y++) for (var x = 0; x < m.W; x++) {
      var w = m.walls[y * m.W + x];
      if (!w) continue;
      var col;
      if (w >= 11 && w <= 13) col = ['#c03028', '#3860c0', '#c0a828'][w - 11];
      else if (w === 14) col = '#40c060';
      else if (w === 9 || w === 10) col = '#787060';
      else if (w >= 5 && w <= 8 || w === 10) col = '#5a2620';
      else col = '#4a544b';
      ctx.fillStyle = col;
      ctx.fillRect(x0 + x * sc, y0 + y * sc, sc, sc);
    }
    // awake enemies
    ctx.fillStyle = '#d04030';
    for (var i = 0; i < G.enemies.length; i++) {
      var e = G.enemies[i];
      if (e.hp > 0 && e.state !== 'idle')
        ctx.fillRect(x0 + e.x * sc - 1, y0 + e.y * sc - 1, 3, 3);
    }
    // player arrow
    ctx.fillStyle = '#e8e0c0';
    ctx.beginPath();
    var px2 = x0 + pl.x * sc, py2 = y0 + pl.y * sc;
    ctx.arc(px2, py2, 2.5, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#e8e0c0'; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(px2, py2);
    ctx.lineTo(px2 + pl.dirX * 7, py2 + pl.dirY * 7); ctx.stroke();
  }

  // ------------------------------------------------------------------------
  // MENUS — main / controls / pause / death / intermission
  var TITLE = 'DOOM PLAGIAN WKWK';

  function menuBackdrop(ctx, W, H) {
    ctx.fillStyle = '#0a0806';
    ctx.fillRect(0, 0, W, H);
    // sky strip from the generated skybox for atmosphere
    var sky = G.tex.sky;
    var tmp = menuBackdrop.cache;
    if (!tmp) {
      tmp = menuBackdrop.cache = G.mkCanvas(sky.w, sky.h);
      var im = tmp.getContext('2d').createImageData(sky.w, sky.h);
      new Uint32Array(im.data.buffer).set(sky.data);
      tmp.getContext('2d').putImageData(im, 0, 0);
    }
    ctx.imageSmoothingEnabled = false;
    ctx.globalAlpha = 0.55;
    ctx.drawImage(tmp, 0, 0, sky.w, sky.h, 0, 0, W, H * 0.75);
    ctx.globalAlpha = 1;
    ctx.fillStyle = 'rgba(10,8,6,0.35)';
    ctx.fillRect(0, 0, W, H);
  }

  HUD.renderMenu = function (ctx, W, H, kind, index, time) {
    if (kind !== 'dead') menuBackdrop(ctx, W, H); // death screen shows the world behind
    ctx.textAlign = 'center';

    if (kind === 'main' || kind === 'pause') {
      font(ctx, 64, '#c8391f');
      ctx.fillText(TITLE, W / 2 + 3, 143);
      font(ctx, 64, '#e8b048');
      ctx.fillText(TITLE, W / 2, 140);
      font(ctx, 16, '#8a8070');
      ctx.fillText(kind === 'pause' ? '· PAUSED ·' : 'a 1993-style raycasting shooter', W / 2, 175);

      var items = kind === 'main' ? ['NEW GAME', 'CONTROLS', 'FULLSCREEN'] : ['RESUME', 'RESTART LEVEL', 'QUIT TO MENU'];
      for (var i = 0; i < items.length; i++) {
        var sel = i === index;
        font(ctx, 30, sel ? '#e8d878' : '#9a9284');
        ctx.fillText((sel ? '▸ ' : '') + items[i] + (sel ? ' ◂' : ''), W / 2, 280 + i * 52);
      }
      font(ctx, 14, '#6a6458');
      ctx.fillText('W/S or ↑/↓ to select — ENTER to confirm', W / 2, H - 40);
    }

    if (kind === 'controls') {
      font(ctx, 40, '#e8b048');
      ctx.fillText('CONTROLS', W / 2, 100);
      var rows = [
        ['WASD', 'move / strafe'], ['MOUSE', 'look + fire (click to lock pointer)'],
        ['SHIFT', 'run'], ['E / SPACE', 'open doors, push walls, use'],
        ['1 - 5 / WHEEL', 'switch weapon'], ['M / TAB', 'toggle minimap'],
        ['ESC', 'pause'],
        ['', ''],
        ['GOAL', 'find keycards, reach the exit,'], ['', 'slay the Furnace King']
      ];
      for (var r = 0; r < rows.length; r++) {
        ctx.textAlign = 'right';
        font(ctx, 20, '#e8d878'); ctx.fillText(rows[r][0], W / 2 - 20, 160 + r * 34);
        ctx.textAlign = 'left';
        font(ctx, 20, '#b0a894'); ctx.fillText(rows[r][1], W / 2 + 20, 160 + r * 34);
      }
      ctx.textAlign = 'center';
      font(ctx, 16, '#8a8070');
      ctx.fillText('ESC or ENTER to go back', W / 2, H - 50);
    }

    if (kind === 'dead') {
      ctx.fillStyle = 'rgba(90,10,5,0.45)';
      ctx.fillRect(0, 0, W, H);
      font(ctx, 56, '#c8391f');
      ctx.fillText('YOU DIED', W / 2, H / 2 - 30);
      font(ctx, 22, '#d8c8a8');
      ctx.fillText('Press ENTER to try again', W / 2, H / 2 + 30);
    }

    if (kind === 'intermission') {
      var st = G.stats;
      font(ctx, 48, '#e8b048');
      ctx.fillText('LEVEL COMPLETE', W / 2, 130);
      font(ctx, 20, '#8a8070');
      ctx.fillText('THE FOUNDRY — CLEARED', W / 2, 168);
      var mins = (st.time / 60) | 0, secs = (st.time % 60) | 0;
      var rows2 = [
        ['KILLS', Math.round(100 * st.kills / Math.max(1, st.killsTotal)) + '%   (' + st.kills + ' / ' + st.killsTotal + ')'],
        ['SECRETS', Math.round(100 * st.secrets / Math.max(1, st.secretsTotal)) + '%   (' + st.secrets + ' / ' + st.secretsTotal + ')'],
        ['TIME', mins + ':' + (secs < 10 ? '0' : '') + secs]
      ];
      for (var r2 = 0; r2 < rows2.length; r2++) {
        ctx.textAlign = 'right';
        font(ctx, 30, '#c8b090'); ctx.fillText(rows2[r2][0], W / 2 - 30, 260 + r2 * 60);
        ctx.textAlign = 'left';
        font(ctx, 30, '#e8d878'); ctx.fillText(rows2[r2][1], W / 2 + 30, 260 + r2 * 60);
      }
      ctx.textAlign = 'center';
      font(ctx, 20, '#d8c8a8');
      ctx.fillText('Press ENTER for the main menu', W / 2, H - 80);
    }
    ctx.textAlign = 'left';
  };
})();
