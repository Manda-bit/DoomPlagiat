// enemies.js — AI state machine: idle/patrol -> alert on line-of-sight or
// noise -> chase -> attack, with pain stagger, death + drops, and a
// three-phase boss. Movement uses the same slide-collision as the player.
'use strict';
(function () {
  // type definitions ---------------------------------------------------------
  var TYPES = {
    rust:    { hp: 30,  speed: 1.5, radius: 0.35, kind: 'melee',  range: 1.0, dmg: 12, rate: 1.0,
               sight: 10, pain: 0.65, growl: 'rustGrowl',  drop: [['bullets', 0.3]], sprH: 0.9 },
    watcher: { hp: 40,  speed: 2.2, radius: 0.3,  kind: 'bolt',   rangeMin: 2.5, range: 9, dmg: 10, rate: 1.7,
               sight: 12, pain: 0.5, growl: 'watcherAlert', drop: [['cells', 0.25]], sprH: 0.62, fly: true },
    gnasher: { hp: 45,  speed: 3.6, radius: 0.35, kind: 'melee',  range: 1.1, dmg: 16, rate: 0.9,
               sight: 11, pain: 0.4, growl: 'gnasherSnarl', drop: [['medS', 0.2]], sprH: 0.55 },
    cultist: { hp: 60,  speed: 1.7, radius: 0.35, kind: 'fireball', rangeMin: 3, range: 11, dmg: 16, rate: 2.1,
               sight: 13, pain: 0.45, growl: 'cultistChant', drop: [['shells', 0.3]], sprH: 0.95 },
    bulwark: { hp: 140, speed: 1.1, radius: 0.4,  kind: 'burst',  rangeMin: 2, range: 12, dmg: 7, rate: 2.3,
               sight: 12, pain: 0.25, growl: 'bulwarkHorn', drop: [['bullets', 0.5], ['shells', 0.4]], sprH: 0.95 },
    boss:    { hp: 900, speed: 1.4, radius: 0.6,  kind: 'boss',   range: 30, dmg: 18, rate: 2.2,
               sight: 30, pain: 0.08, growl: 'bossRoar', drop: [], sprH: 1.35 }
  };
  G.enemyTypes = TYPES;

  G.initEnemies = function () {
    G.enemies = [];
    G.bossDead = false;
    G.map.enemySpawns.forEach(function (sp) {
      var t = TYPES[sp.type];
      G.enemies.push({
        type: sp.type, def: t,
        x: sp.x, y: sp.y, hp: t.hp, radius: t.radius,
        state: 'idle', stateT: 0,
        attackCd: Math.random(), painT: 0, deadT: 0, flash: 0,
        wanderT: Math.random() * 3, wx: 0, wy: 0,
        avoidT: 0, avx: 0, avy: 0,
        burst: 0, phase: 1, summons: 0, charging: 0,
        spr: G.sprites.enemies[sp.type === 'boss' ? 'boss' : sp.type]
      });
    });
    G.stats = { kills: 0, killsTotal: G.enemies.length, secrets: 0, secretsTotal: G.map.secretsTotal, time: 0 };
  };

  // ---------------- shared helpers ------------------------------------------
  function los(e, px, py) {
    var dx = px - e.x, dy = py - e.y, d = Math.sqrt(dx * dx + dy * dy);
    if (d < 0.001) return true;
    return G.rayDist(e.x, e.y, dx / d, dy / d, d) >= d - 0.05;
  }

  function moveEnemy(e, dx, dy, dt) {
    var m = G.map, sp = e.def.speed * (e.type === 'boss' && e.charging > 0 ? 3.2 : (e.type === 'boss' && e.phase > 1 ? 1.6 : 1));
    var nx = e.x + dx * sp * dt, ny = e.y + dy * sp * dt;
    function free(x, y) {
      var r = e.radius;
      if (m.blocked(x - r, y - r) || m.blocked(x + r, y - r) || m.blocked(x - r, y + r) || m.blocked(x + r, y + r)) return false;
      // don't walk into lava (unless flying)
      if (!e.def.fly) {
        var fi = m.floorInfo[m.floorAt(x | 0, y | 0)];
        if (fi.dmg > 0) return false;
      }
      for (var i = 0; i < m.decors.length; i++) {
        var dc = m.decors[i];
        if (dc.solid && G.dist2(x, y, dc.x, dc.y) < 0.5 * 0.5) return false;
      }
      for (var j = 0; j < G.enemies.length; j++) {
        var o = G.enemies[j];
        if (o !== e && o.hp > 0 && G.dist2(x, y, o.x, o.y) < (e.radius + o.radius) * (e.radius + o.radius)) return false;
      }
      if (G.dist2(x, y, G.player.x, G.player.y) < (e.radius + 0.3) * (e.radius + 0.3)) return false;
      return true;
    }
    var moved = false;
    if (free(nx, e.y)) { e.x = nx; moved = true; }
    if (free(e.x, ny)) { e.y = ny; moved = true; }
    return moved;
  }

  // noise alert — gunfire wakes idle enemies (walls muffle unless very close)
  G.alertEnemies = function (x, y, radius) {
    G.enemies.forEach(function (e) {
      if (e.hp <= 0 || e.state !== 'idle') return;
      var d = G.dist(x, y, e.x, e.y);
      if (d < radius && (d < 4 || los(e, x, y))) wake(e);
    });
  };

  function wake(e) {
    if (e.state !== 'idle') return;
    e.state = 'chase'; e.stateT = 0;
    G.audio.at(e.def.growl, e.x, e.y, 1.1);
    if (e.type === 'boss') G.hud.msg('THE FURNACE KING AWAKENS.');
  }

  // ---------------- damage / death ------------------------------------------
  G.hurtEnemy = function (e, dmg, src) {
    if (e.hp <= 0) return;
    e.hp -= dmg;
    wake(e);
    if (e.hp <= 0) { die(e); return; }
    // boss phase transitions
    if (e.type === 'boss') {
      var newPhase = e.hp > e.def.hp * 0.66 ? 1 : (e.hp > e.def.hp * 0.33 ? 2 : 3);
      if (newPhase !== e.phase) {
        e.phase = newPhase;
        G.audio.at('bossRoar', e.x, e.y, 1.3);
        G.hud.msg(newPhase === 2 ? 'The Furnace King burns hotter!' : 'The Furnace King is enraged!');
      }
    }
    if (Math.random() < e.def.pain) {
      e.state = 'pain'; e.painT = 0.35;
    } else {
      e.painT = Math.max(e.painT, 0.12); // brief red flash even without stagger
    }
    G.audio.at('enemyPain', e.x, e.y, 0.8);
  };

  function die(e) {
    e.hp = 0; e.state = 'dead'; e.deadT = 0;
    G.stats.kills++;
    G.audio.at(e.type === 'boss' ? 'bossRoar' : 'enemyDie', e.x, e.y, 1.1);
    // occasional drops
    e.def.drop.forEach(function (d) {
      if (Math.random() < d[1]) {
        var a = Math.random() * Math.PI * 2;
        var dx = e.x + Math.cos(a) * 0.3, dy = e.y + Math.sin(a) * 0.3;
        if (!G.map.blocked(dx, dy)) G.spawnPickup(d[0], dx, dy);
      }
    });
    if (e.type === 'boss') {
      G.bossDead = true;
      G.hud.msg('THE FURNACE KING HAS FALLEN. The exit is open!');
      G.audio.sfx('secret');
    }
  }

  // ---------------- attacks --------------------------------------------------
  function attack(e, pl, dist) {
    var t = e.def;
    e.attackCd = t.rate * (0.85 + Math.random() * 0.3);
    e.flash = 0.15;
    if (t.kind === 'melee') {
      if (dist < t.range + 0.3) {
        G.damagePlayer(t.dmg * (0.7 + Math.random() * 0.6), e);
        G.audio.at('meleeHit', e.x, e.y, 0.9);
      }
    } else if (t.kind === 'bolt') {
      G.audio.at('boltFire', e.x, e.y);
      G.spawnEnemyProjectile(e.x, e.y, pl.x, pl.y, 7.5, t.dmg, 'bolt');
    } else if (t.kind === 'fireball') {
      G.audio.at('fireballCast', e.x, e.y);
      G.spawnEnemyProjectile(e.x, e.y, pl.x, pl.y, 6.5, t.dmg, 'fireball');
    } else if (t.kind === 'burst') {
      e.burst = 3; // handled over the next frames
    }
  }

  // bulwark burst: 3 hitscan shots, accuracy falls with distance
  function burstShot(e, pl, dist) {
    G.audio.at('bulwarkShot', e.x, e.y);
    e.flash = 0.08;
    if (los(e, pl.x, pl.y) && Math.random() < G.clamp(1 - dist / 15, 0.2, 0.9))
      G.damagePlayer(e.def.dmg * (0.7 + Math.random() * 0.6), e);
  }

  function bossAttack(e, pl) {
    var n = e.phase === 1 ? 3 : 5;
    var spread = e.phase === 1 ? 0.18 : 0.26;
    G.audio.at('fireballCast', e.x, e.y, 1.2);
    for (var i = 0; i < n; i++) {
      var a = (i - (n - 1) / 2) * spread;
      var dx = pl.x - e.x, dy = pl.y - e.y, d = Math.sqrt(dx * dx + dy * dy) || 1;
      var cos = Math.cos(a), sin = Math.sin(a);
      var tx = e.x + (dx * cos - dy * sin), ty = e.y + (dx * sin + dy * cos);
      G.spawnEnemyProjectile(e.x, e.y, tx, ty, 7, 14, 'fireball');
    }
    // phase 2+: summon a pair of gnashers (limited)
    if (e.phase >= 2 && e.summons < 3 && Math.random() < 0.4) {
      e.summons++;
      G.audio.at('gnasherSnarl', e.x, e.y, 1.2);
      for (var s = 0; s < 2; s++) {
        var sx = e.x + (Math.random() * 4 - 2), sy = e.y + (Math.random() * 4 - 2);
        if (G.map.blocked(sx, sy)) continue;
        var g = TYPES.gnasher;
        G.enemies.push({
          type: 'gnasher', def: g, x: sx, y: sy, hp: g.hp, radius: g.radius,
          state: 'chase', stateT: 0, attackCd: 1, painT: 0, deadT: 0, flash: 0,
          wanderT: 0, wx: 0, wy: 0, avoidT: 0, avx: 0, avy: 0,
          burst: 0, phase: 1, summons: 0, charging: 0,
          spr: G.sprites.enemies.gnasher
        });
        G.stats.killsTotal++;
      }
    }
    // phase 3: occasionally charge the player
    if (e.phase === 3 && Math.random() < 0.5) { e.charging = 1.2; }
  }

  // ---------------- per-frame update ----------------------------------------
  G.updateEnemies = function (dt) {
    var pl = G.player;
    for (var i = 0; i < G.enemies.length; i++) {
      var e = G.enemies[i], t = e.def;
      if (e.state === 'dead') { e.deadT += dt; continue; }
      e.stateT += dt;
      e.painT -= dt; e.flash -= dt; e.attackCd -= dt;

      var dx = pl.x - e.x, dy = pl.y - e.y;
      var dist = Math.sqrt(dx * dx + dy * dy);
      var ndx = dx / (dist || 1), ndy = dy / (dist || 1);

      if (e.state === 'idle') {
        // spot the player on line of sight
        if (dist < t.sight && !pl.dead && los(e, pl.x, pl.y)) { wake(e); continue; }
        // lazy patrol: occasionally shuffle a short distance
        e.wanderT -= dt;
        if (e.wanderT <= 0) {
          e.wanderT = 2 + Math.random() * 3;
          var a = Math.random() * Math.PI * 2;
          e.wx = Math.cos(a); e.wy = Math.sin(a);
          if (Math.random() < 0.5) { e.wx = 0; e.wy = 0; }
        }
        if (e.wx || e.wy) moveEnemy(e, e.wx * 0.4, e.wy * 0.4, dt);
        continue;
      }

      if (e.state === 'pain') {
        if (e.painT <= 0) e.state = 'chase';
        continue;
      }

      if (pl.dead) { e.state = 'idle'; continue; }

      // --- chase / attack ---
      var seen = los(e, pl.x, pl.y);

      // bulwark's burst continues on a fixed cadence
      if (e.burst > 0) {
        if (!e.burstT || e.burstT <= 0) { burstShot(e, pl, dist); e.burst--; e.burstT = 0.16; }
        else e.burstT -= dt;
      }

      if (e.type === 'boss') {
        if (e.charging > 0) {
          e.charging -= dt;
          moveEnemy(e, ndx, ndy, dt);
          if (dist < 1.4) { // trample on contact, then the charge ends
            G.damagePlayer(25, e); e.charging = 0; e.attackCd = t.rate;
            G.audio.at('meleeHit', e.x, e.y, 1.2);
          }
        } else {
          if (dist > 3) moveEnemy(e, ndx, ndy, dt);
          if (e.attackCd <= 0 && seen) { e.attackCd = t.rate * (e.phase === 3 ? 0.7 : 1); e.flash = 0.2; bossAttack(e, pl); }
        }
        continue;
      }

      var wantAttack = false;
      if (t.kind === 'melee') wantAttack = dist < t.range;
      else wantAttack = seen && dist < t.range && dist > (t.rangeMin || 0);

      if (wantAttack && e.attackCd <= 0) { attack(e, pl, dist); continue; }

      // movement intent: melee close in; ranged keep a preferred band
      var mx = ndx, my = ndy;
      if (t.kind !== 'melee') {
        if (dist < (t.rangeMin || 0) + 0.5) { mx = -ndx; my = -ndy; }      // back off
        else if (seen && dist < t.range * 0.8) {                            // strafe
          var side = (i % 2 === 0) ? 1 : -1;
          mx = -ndy * side; my = ndx * side;
        }
      }
      // simple obstacle avoidance: if stuck, try a perpendicular detour
      if (e.avoidT > 0) { e.avoidT -= dt; mx = e.avx; my = e.avy; }
      if (!moveEnemy(e, mx, my, dt) && e.avoidT <= 0) {
        var sgn = Math.random() < 0.5 ? 1 : -1;
        e.avx = -ndy * sgn; e.avy = ndx * sgn; e.avoidT = 0.4 + Math.random() * 0.4;
      }
      // lost the player for a long while -> go back to idle
      if (!seen && dist > t.sight * 1.5 && e.stateT > 6) { e.state = 'idle'; e.stateT = 0; }
    }
  };
})();
