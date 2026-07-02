// player.js — input, movement with wall-sliding collision, head-bob,
// health/armor, hazard floors, and pickup collection.
'use strict';
(function () {
  var RADIUS = 0.3;          // collision radius in tiles
  var WALK = 3.4, RUN = 5.2; // tiles/second
  var MOUSE_SENS = 0.0022;

  G.initPlayer = function () {
    var st = G.map.playerStart;
    G.player = {
      x: st.x, y: st.y,
      // direction + camera plane (plane is the "right" vector, |plane|=tan(fov/2))
      dirX: Math.cos(st.ang), dirY: Math.sin(st.ang),
      planeX: -Math.sin(st.ang) * 0.66, planeY: Math.cos(st.ang) * 0.66,
      pitch: 0,               // vertical look shear, in internal pixels
      hp: 100, armor: 0,
      keys: { red: false, blue: false, yellow: false },
      weapons: [false, true, true, false, false, false], // slots 1..5; start: melee+pistol
      ammo: { bullets: 48, shells: 0, cells: 0, rockets: 0 },
      curWeapon: 2,
      bob: 0, bobPhase: 0,    // head-bob
      moving: 0,              // speed fraction for weapon sway
      stepTimer: 0,
      hazardTick: 0,
      damageFlash: 0, pickupFlash: 0,
      dead: false, deathLerp: 0
    };
    G.keysDown = {};
  };

  // ---------------- input ---------------------------------------------------
  G.bindInput = function (canvas) {
    document.addEventListener('keydown', function (e) {
      G.keysDown[e.code] = true;
      if (G.state === 'playing') {
        if (e.code >= 'Digit1' && e.code <= 'Digit5') G.weapons.select(+e.code.slice(5));
        if (e.code === 'KeyE' || e.code === 'Space') G.useAction();
        if (e.code === 'KeyM' || e.code === 'Tab') { G.hud.minimap = !G.hud.minimap; e.preventDefault(); }
      }
      if (e.code === 'Escape') G.onEscape && G.onEscape();
      if (e.code === 'Enter') G.onEnter && G.onEnter();
      if (e.code === 'Space' && G.state !== 'playing') G.onEnter && G.onEnter();
      if (e.code === 'Tab') e.preventDefault();
    });
    document.addEventListener('keyup', function (e) { G.keysDown[e.code] = false; });

    canvas.addEventListener('mousedown', function (e) {
      if (G.state === 'playing') {
        if (document.pointerLockElement !== canvas) canvas.requestPointerLock();
        else if (e.button === 0) G.weapons.triggerDown = true;
      }
    });
    document.addEventListener('mouseup', function (e) {
      if (e.button === 0) G.weapons.triggerDown = false;
    });
    document.addEventListener('mousemove', function (e) {
      if (G.state !== 'playing' || document.pointerLockElement !== canvas) return;
      var pl = G.player;
      if (pl.dead) return;
      // plane is the screen-right vector, so positive rotation = turn right
      var rot = e.movementX * MOUSE_SENS;
      var cos = Math.cos(rot), sin = Math.sin(rot);
      var dx = pl.dirX, px = pl.planeX;
      pl.dirX = dx * cos - pl.dirY * sin; pl.dirY = dx * sin + pl.dirY * cos;
      pl.planeX = px * cos - pl.planeY * sin; pl.planeY = px * sin + pl.planeY * cos;
      pl.pitch = G.clamp(pl.pitch - e.movementY * 0.35, -160, 160);
    });
    // wheel cycles weapons
    canvas.addEventListener('wheel', function (e) {
      if (G.state === 'playing') { G.weapons.cycle(e.deltaY > 0 ? 1 : -1); e.preventDefault(); }
    }, { passive: false });
  };

  // ---------------- movement -----------------------------------------------
  // Try to move to (nx,ny); slide along walls by resolving X and Y separately.
  function tryMove(pl, nx, ny) {
    var m = G.map;
    function free(x, y) {
      // check the 4 corners of the player's bounding square
      if (m.blocked(x - RADIUS, y - RADIUS) || m.blocked(x + RADIUS, y - RADIUS) ||
          m.blocked(x - RADIUS, y + RADIUS) || m.blocked(x + RADIUS, y + RADIUS)) return false;
      // blocking decor
      for (var i = 0; i < m.decors.length; i++) {
        var d = m.decors[i];
        if (d.solid && G.dist2(x, y, d.x, d.y) < 0.45 * 0.45) return false;
      }
      // living enemies block
      for (var j = 0; j < G.enemies.length; j++) {
        var e = G.enemies[j];
        if (e.hp > 0 && G.dist2(x, y, e.x, e.y) < 0.55 * 0.55) return false;
      }
      return true;
    }
    if (free(nx, pl.y)) pl.x = nx;
    if (free(pl.x, ny)) pl.y = ny;
  }

  G.updatePlayer = function (dt) {
    var pl = G.player, k = G.keysDown;

    if (pl.dead) { // sink the camera to the floor
      pl.deathLerp = Math.min(1, pl.deathLerp + dt * 1.5);
      pl.pitch = G.lerp(pl.pitch, -40, dt * 2);
      pl.damageFlash = Math.max(pl.damageFlash - dt, 0.35); // hold red veil
      return;
    }

    var speed = (k.ShiftLeft || k.ShiftRight) ? RUN : WALK;
    var fx = 0, fy = 0;
    if (k.KeyW || k.ArrowUp) { fx += pl.dirX; fy += pl.dirY; }
    if (k.KeyS || k.ArrowDown) { fx -= pl.dirX; fy -= pl.dirY; }
    if (k.KeyA) { fx -= pl.planeX / 0.66; fy -= pl.planeY / 0.66; }
    if (k.KeyD) { fx += pl.planeX / 0.66; fy += pl.planeY / 0.66; }
    if (k.ArrowLeft || k.ArrowRight) { // keyboard turn fallback
      var rot = (k.ArrowLeft ? -1 : 1) * dt * 2.6;
      var cos = Math.cos(rot), sin = Math.sin(rot);
      var dx0 = pl.dirX, px0 = pl.planeX;
      pl.dirX = dx0 * cos - pl.dirY * sin; pl.dirY = dx0 * sin + pl.dirY * cos;
      pl.planeX = px0 * cos - pl.planeY * sin; pl.planeY = px0 * sin + pl.planeY * cos;
    }

    var len = Math.sqrt(fx * fx + fy * fy);
    pl.moving = 0;
    if (len > 0.001) {
      fx /= len; fy /= len;
      tryMove(pl, pl.x + fx * speed * dt, pl.y + fy * speed * dt);
      pl.moving = speed / RUN;
      // head-bob + footsteps
      pl.bobPhase += dt * speed * 1.9;
      pl.bob = Math.sin(pl.bobPhase) * 5 * pl.moving;
      pl.stepTimer -= dt;
      if (pl.stepTimer <= 0) {
        pl.stepTimer = 2.4 / speed;
        G.audio.sfx('step', 0.7);
      }
    } else {
      pl.bob = G.lerp(pl.bob, 0, dt * 8);
    }

    // hazard floors tick damage twice a second
    var fi = G.map.floorInfo[G.map.floorAt(pl.x | 0, pl.y | 0)];
    if (fi.dmg > 0) {
      pl.hazardTick -= dt;
      if (pl.hazardTick <= 0) {
        pl.hazardTick = 0.5;
        G.damagePlayer(fi.dmg * 0.5, null, true);
        G.audio.sfx('sizzle', 0.8);
      }
    }

    // pickups
    var list = G.map.pickups;
    for (var i = list.length - 1; i >= 0; i--) {
      var it = list[i];
      if (G.dist2(pl.x, pl.y, it.x, it.y) > 0.5 * 0.5) continue;
      if (applyPickup(pl, it.type)) list.splice(i, 1);
    }

    pl.damageFlash = Math.max(0, pl.damageFlash - dt * 2.2);
    pl.pickupFlash = Math.max(0, pl.pickupFlash - dt * 3);
  };

  // ---------------- damage --------------------------------------------------
  // Armor soaks 40% of incoming damage until it runs out.
  G.damagePlayer = function (amount, srcXY, noFlashSound) {
    var pl = G.player;
    if (pl.dead || G.state !== 'playing') return;
    var soaked = Math.min(pl.armor, amount * 0.4);
    pl.armor = Math.max(0, pl.armor - Math.ceil(soaked));
    pl.hp -= Math.max(1, Math.round(amount - soaked));
    pl.damageFlash = Math.min(1, pl.damageFlash + amount / 40 + 0.25);
    if (!noFlashSound) G.audio.sfx('hurt');
    if (pl.hp <= 0) {
      pl.hp = 0; pl.dead = true;
      G.audio.sfx('playerDie');
      G.onPlayerDeath && G.onPlayerDeath();
    }
  };

  // ---------------- pickups -------------------------------------------------
  var AMMO_MAX = { bullets: 200, shells: 60, cells: 240, rockets: 40 };
  var AMMO_GIVE = { bullets: 16, shells: 6, cells: 30, rockets: 3 };
  var WEAPON_SLOT = { w3: 3, w4: 4, w5: 5 };
  var WEAPON_AMMO = { 3: 'cells', 4: 'shells', 5: 'rockets' };

  function applyPickup(pl, type) {
    var took = false, msg = null;
    if (type === 'medS' || type === 'medL') {
      var heal = type === 'medS' ? 15 : 40;
      if (pl.hp < 100) { pl.hp = Math.min(100, pl.hp + heal); took = true; msg = type === 'medS' ? 'Picked up a field kit.' : 'Picked up a trauma kit!'; }
    } else if (type === 'armS' || type === 'armL') {
      var val = type === 'armS' ? 50 : 100;
      if (pl.armor < val) { pl.armor = val; took = true; msg = type === 'armS' ? 'Picked up a kevlar vest.' : 'Picked up composite plate armor!'; }
    } else if (AMMO_GIVE[type]) {
      if (pl.ammo[type] < AMMO_MAX[type]) {
        pl.ammo[type] = Math.min(AMMO_MAX[type], pl.ammo[type] + AMMO_GIVE[type]);
        took = true; msg = 'Picked up ' + { bullets: 'a bullet clip', shells: 'a box of shells', cells: 'an energy cell', rockets: 'rockets' }[type] + '.';
      }
    } else if (type === 'keyRed' || type === 'keyBlue' || type === 'keyYellow') {
      var col = type.slice(3).toLowerCase();
      pl.keys[col] = true; took = true; msg = 'Picked up the ' + col.toUpperCase() + ' keycard!';
      G.audio.sfx('pickupKey');
    } else if (WEAPON_SLOT[type]) {
      var slot = WEAPON_SLOT[type];
      var pool = WEAPON_AMMO[slot];
      if (!pl.weapons[slot]) {
        pl.weapons[slot] = true;
        pl.ammo[pool] = Math.min(AMMO_MAX[pool], pl.ammo[pool] + AMMO_GIVE[pool] * 2);
        G.weapons.select(slot);
        took = true; msg = 'You got the ' + G.weapons.defs[slot].name + '!';
        G.audio.sfx('pickupWeapon');
      } else if (pl.ammo[pool] < AMMO_MAX[pool]) {
        pl.ammo[pool] = Math.min(AMMO_MAX[pool], pl.ammo[pool] + AMMO_GIVE[pool]);
        took = true; msg = 'Picked up ammo.';
      }
    }
    if (took) {
      pl.pickupFlash = 0.5;
      if (msg) G.hud.msg(msg);
      if (type === 'medL' || type === 'armL') G.audio.sfx('pickupBig');
      else if (!/^key/.test(type) && !WEAPON_SLOT[type]) G.audio.sfx('pickup');
    }
    return took;
  }

  // sprite lookup for pickups (used by renderer)
  G.pickupSprite = function (type) {
    var S = G.sprites.pickups;
    return S[type] || S.medS;
  };
})();
