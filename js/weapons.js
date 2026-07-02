// weapons.js — the five-weapon arsenal, hitscan + projectile combat,
// explosions with splash/self damage, and first-person view rendering.
'use strict';
(function () {
  var Wp = G.weapons = { triggerDown: false };

  // slot: 1 melee, 2 pistol, 3 rapid energy, 4 spread, 5 explosive
  Wp.defs = [null,
    { name: 'Breaker Bar', ammo: null, dmg: 45, rate: 0.55, kind: 'melee', range: 1.7, sfx: 'swing', kick: 2 },
    { name: 'Vex-9 Sidearm', ammo: 'bullets', dmg: 14, rate: 0.4, kind: 'hitscan', spread: 0.018, pellets: 1, sfx: 'pistol', kick: 4 },
    { name: 'Stinger Repeater', ammo: 'cells', dmg: 9, rate: 0.1, kind: 'hitscan', spread: 0.05, pellets: 1, sfx: 'stinger', kick: 2 },
    { name: 'Drumfire Scattergun', ammo: 'shells', dmg: 9, rate: 1.15, kind: 'hitscan', spread: 0.11, pellets: 7, sfx: 'shotgun', kick: 10, pump: true },
    { name: 'Cyclops Launcher', ammo: 'rockets', dmg: 20, rate: 1.25, kind: 'rocket', sfx: 'rocketFire', kick: 12 }
  ];

  Wp.reset = function () {
    Wp.cooldown = 0; Wp.animTime = 99; Wp.switchTimer = 0; Wp.pending = 0;
    Wp.clickTimer = 0; Wp.kick = 0; Wp.triggerDown = false;
    G.projectiles = []; G.effects = [];
  };

  Wp.select = function (slot) {
    var pl = G.player;
    if (!pl.weapons[slot] || slot === pl.curWeapon || Wp.pending) return;
    Wp.pending = slot;
    Wp.switchTimer = 0.4; // lower for 0.2, raise for 0.2
  };
  Wp.cycle = function (dir) {
    var pl = G.player, s = pl.curWeapon;
    for (var i = 0; i < 5; i++) {
      s = ((s - 1 + dir + 5) % 5) + 1;
      if (pl.weapons[s]) { Wp.select(s); return; }
    }
  };

  // ---------------- ray vs walls (shared with enemy LOS) --------------------
  // DDA through the grid; returns distance to the first blocking cell, or
  // maxDist. Open doors don't block.
  G.rayDist = function (x, y, dx, dy, maxDist) {
    var m = G.map;
    var mapX = x | 0, mapY = y | 0;
    var ddx = Math.abs(1 / (dx || 1e-9)), ddy = Math.abs(1 / (dy || 1e-9));
    var stepX = dx < 0 ? -1 : 1, stepY = dy < 0 ? -1 : 1;
    var sideX = dx < 0 ? (x - mapX) * ddx : (mapX + 1 - x) * ddx;
    var sideY = dy < 0 ? (y - mapY) * ddy : (mapY + 1 - y) * ddy;
    for (var i = 0; i < 128; i++) {
      var dist;
      if (sideX < sideY) { dist = sideX; sideX += ddx; mapX += stepX; }
      else { dist = sideY; sideY += ddy; mapY += stepY; }
      if (dist > maxDist) return maxDist;
      if (m.wallAt(mapX, mapY)) {
        var d = m.doorAt(mapX, mapY);
        if (d && d.open > 0.8) continue;
        return dist;
      }
    }
    return maxDist;
  };

  // ---------------- firing ---------------------------------------------------
  function fire() {
    var pl = G.player, def = Wp.defs[pl.curWeapon];
    if (def.ammo) {
      if (pl.ammo[def.ammo] <= 0) {
        if (Wp.clickTimer <= 0) { G.audio.sfx('click'); Wp.clickTimer = 0.4; }
        return;
      }
      pl.ammo[def.ammo]--;
    }
    Wp.cooldown = def.rate;
    Wp.animTime = 0;
    Wp.kick = def.kick;
    G.audio.sfx(def.sfx);
    if (def.pump) setTimeout(function () { if (G.state === 'playing') G.audio.sfx('pump', 0.7); }, 450);
    G.alertEnemies(pl.x, pl.y, pl.curWeapon === 1 ? 4 : 15); // gunfire wakes the map

    if (def.kind === 'melee') {
      // pick the closest living enemy inside a short frontal cone
      var best = null, bestD = def.range;
      for (var i = 0; i < G.enemies.length; i++) {
        var e = G.enemies[i];
        if (e.hp <= 0) continue;
        var d = G.dist(pl.x, pl.y, e.x, e.y);
        if (d > bestD) continue;
        var dot = ((e.x - pl.x) * pl.dirX + (e.y - pl.y) * pl.dirY) / (d || 1);
        if (dot > 0.55) { best = e; bestD = d; }
      }
      if (best) { G.hurtEnemy(best, def.dmg, pl); G.audio.at('meleeHit', best.x, best.y); }
      return;
    }

    if (def.kind === 'rocket') {
      G.projectiles.push({
        x: pl.x + pl.dirX * 0.5, y: pl.y + pl.dirY * 0.5,
        dx: pl.dirX, dy: pl.dirY, speed: 11,
        spr: G.sprites.proj.rocket, scale: 0.5,
        owner: 'player', dmg: def.dmg, splash: 80, splashR: 2.3, life: 6
      });
      return;
    }

    // hitscan: one ray per pellet with angular spread
    for (var p = 0; p < def.pellets; p++) {
      var a = (Math.random() * 2 - 1) * def.spread;
      var cos = Math.cos(a), sin = Math.sin(a);
      var rx = pl.dirX * cos - pl.dirY * sin, ry = pl.dirX * sin + pl.dirY * cos;
      var wallD = G.rayDist(pl.x, pl.y, rx, ry, 40);
      // nearest enemy close enough to the ray line, in front, before the wall
      var hit = null, hitD = wallD;
      for (var j = 0; j < G.enemies.length; j++) {
        var en = G.enemies[j];
        if (en.hp <= 0) continue;
        var ex = en.x - pl.x, ey = en.y - pl.y;
        var along = ex * rx + ey * ry;             // distance along the ray
        if (along < 0.3 || along > hitD) continue;
        var perp = Math.abs(ex * ry - ey * rx);    // distance from the ray line
        if (perp < en.radius + 0.12) { hit = en; hitD = along; }
      }
      if (hit) G.hurtEnemy(hit, def.dmg, pl);
    }
  }

  // ---------------- projectiles & explosions --------------------------------
  G.spawnEnemyProjectile = function (x, y, tx, ty, speed, dmg, sprName) {
    var dx = tx - x, dy = ty - y, len = Math.sqrt(dx * dx + dy * dy) || 1;
    G.projectiles.push({
      x: x, y: y, dx: dx / len, dy: dy / len, speed: speed,
      spr: G.sprites.proj[sprName], scale: sprName === 'fireball' ? 0.55 : 0.4,
      owner: 'enemy', dmg: dmg, splash: 0, life: 8
    });
  };

  function explode(x, y, base, radius, fromPlayer) {
    G.effects.push({ x: x, y: y, t: 0, kind: 'boom' });
    G.audio.at('explosion', x, y, 1.2);
    // splash with linear falloff — hits enemies AND the shooter
    for (var i = 0; i < G.enemies.length; i++) {
      var e = G.enemies[i];
      if (e.hp <= 0) continue;
      var d = G.dist(x, y, e.x, e.y);
      if (d < radius) G.hurtEnemy(e, base * (1 - d / radius) + 8, fromPlayer ? G.player : null);
    }
    var pd = G.dist(x, y, G.player.x, G.player.y);
    if (pd < radius) G.damagePlayer(base * 0.7 * (1 - pd / radius), null);
  }

  Wp.update = function (dt) {
    var pl = G.player;
    Wp.cooldown -= dt; Wp.clickTimer -= dt;
    Wp.animTime += dt;
    Wp.kick = Math.max(0, Wp.kick - dt * 40);

    // weapon switch: lower, swap, raise
    if (Wp.pending) {
      Wp.switchTimer -= dt;
      if (Wp.switchTimer <= 0.2 && Wp.pending !== pl.curWeapon) pl.curWeapon = Wp.pending;
      if (Wp.switchTimer <= 0) Wp.pending = 0;
    }

    if (!pl.dead && Wp.triggerDown && Wp.cooldown <= 0 && !Wp.pending && G.state === 'playing') fire();

    // projectiles (substepped so fast rockets can't tunnel through walls)
    for (var i = G.projectiles.length - 1; i >= 0; i--) {
      var pr = G.projectiles[i], dead = false;
      pr.life -= dt;
      var steps = Math.ceil(pr.speed * dt / 0.2);
      for (var s = 0; s < steps && !dead; s++) {
        pr.x += pr.dx * pr.speed * dt / steps;
        pr.y += pr.dy * pr.speed * dt / steps;
        if (G.map.blocked(pr.x, pr.y)) { dead = true; break; }
        if (pr.owner === 'player') {
          for (var j = 0; j < G.enemies.length; j++) {
            var e = G.enemies[j];
            if (e.hp > 0 && G.dist2(pr.x, pr.y, e.x, e.y) < (e.radius + 0.15) * (e.radius + 0.15)) {
              G.hurtEnemy(e, pr.dmg, G.player); dead = true; break;
            }
          }
        } else if (G.dist2(pr.x, pr.y, pl.x, pl.y) < 0.35 * 0.35 && !pl.dead) {
          G.damagePlayer(pr.dmg, pr); dead = true;
        }
      }
      if (dead || pr.life <= 0) {
        if (pr.splash) explode(pr.x, pr.y, pr.splash, pr.splashR, pr.owner === 'player');
        G.projectiles.splice(i, 1);
      }
    }

    // explosion effect timers
    for (var f = G.effects.length - 1; f >= 0; f--) {
      G.effects[f].t += dt;
      if (G.effects[f].t > 0.45) G.effects.splice(f, 1);
    }
  };

  // ---------------- first-person view sprite --------------------------------
  Wp.render = function (ctx, W, H) {
    var pl = G.player, def = Wp.defs[pl.curWeapon];
    var view = G.sprites.weaponView[pl.curWeapon];
    if (!view || pl.dead) return;
    var firing = Wp.animTime < (pl.curWeapon === 1 ? 0.22 : 0.1);
    var img = firing ? view.fire : view.idle;

    var scale = (W * 0.46) / img.width;
    var sw = img.width * scale, sh = img.height * scale;
    // idle bob sway + fire kick + switch raise/lower
    var sway = Math.sin(pl.bobPhase) * 10 * pl.moving;
    var lift = Math.abs(Math.cos(pl.bobPhase)) * 8 * pl.moving;
    var drop = 0;
    if (Wp.pending) {
      var t = Wp.switchTimer;
      drop = (t > 0.2 ? (0.4 - t) : t) / 0.2 * sh; // down then up
    }
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(img, (W - sw) / 2 + sway, H - sh + 10 + lift + Wp.kick * 2 + drop, sw, sh);
  };
})();
