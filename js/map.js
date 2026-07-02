// map.js — level data + tile queries. The level is hand-designed but built
// with carve/place helpers on a 64x64 grid instead of ASCII art, so geometry
// is exact. Wall ids map to G.tex.walls; floor ids to G.tex.floors.
//
// Wall ids: 1 tech panel, 2 tech rib, 3 computer, 4 hazard,
//           5 hell rock, 6 flesh, 7 bone, 8 hell rock B,
//           9 tech door, 10 hell door, 11 red door, 12 blue door,
//           13 yellow door, 14 exit door.
// Floor ids: 0 tech, 1 hell, 2 lava, 3 toxic, 4 exit pad,
//            5 outdoor (sky), 6 hell open (sky).
'use strict';
(function () {
  var W = 64, H = 64;

  var FLOOR_INFO = {
    0: { zone: 'tech', sky: false, dmg: 0 },
    1: { zone: 'hell', sky: false, dmg: 0 },
    2: { zone: 'hell', sky: false, dmg: 12 },  // lava
    3: { zone: 'tech', sky: false, dmg: 5 },   // toxic sludge
    4: { zone: 'hell', sky: false, dmg: 0 },   // exit pad
    5: { zone: 'tech', sky: true, dmg: 0 },    // outdoor courtyard
    6: { zone: 'hell', sky: true, dmg: 0 }     // hell open cavern
  };

  G.buildMap = function () {
    var walls = new Uint8Array(W * H);
    var floors = new Uint8Array(W * H);
    walls.fill(1); // start fully solid tech metal

    var doors = {};      // "x,y" -> door object
    var pushwalls = {};  // "x,y" -> pushwall object
    var pickups = [];
    var decors = [];
    var enemySpawns = [];
    var playerStart = { x: 4.5, y: 5.5, ang: 0 };

    function idx(x, y) { return y * W + x; }

    // carve a rectangular room: interior open with given floor, and any
    // still-solid cell in the surrounding ring is painted wallTex
    function room(x0, y0, x1, y1, floorId, wallTex) {
      for (var y = y0; y <= y1; y++) for (var x = x0; x <= x1; x++) {
        walls[idx(x, y)] = 0; floors[idx(x, y)] = floorId;
      }
      for (var y2 = y0 - 1; y2 <= y1 + 1; y2++) for (var x2 = x0 - 1; x2 <= x1 + 1; x2++) {
        if (x2 < 0 || y2 < 0 || x2 >= W || y2 >= H) continue;
        if (walls[idx(x2, y2)]) walls[idx(x2, y2)] = wallTex;
      }
    }
    function solid(x0, y0, x1, y1, wallTex) { // re-fill a block (crates etc.)
      for (var y = y0; y <= y1; y++) for (var x = x0; x <= x1; x++) walls[idx(x, y)] = wallTex;
    }
    function paintFloor(x0, y0, x1, y1, floorId) {
      for (var y = y0; y <= y1; y++) for (var x = x0; x <= x1; x++)
        if (!walls[idx(x, y)]) floors[idx(x, y)] = floorId;
    }
    function door(x, y, tex, key) {
      walls[idx(x, y)] = tex;
      // axis: 'x' means the door slab faces east/west (passage runs along X)
      var axis = (walls[idx(x, y - 1)] && walls[idx(x, y + 1)]) ? 'x' : 'y';
      doors[x + ',' + y] = { x: x, y: y, tex: tex, key: key || null, axis: axis, open: 0, state: 'closed', timer: 0 };
    }
    function push(x, y, tex, dx, dy) {
      walls[idx(x, y)] = tex;
      pushwalls[x + ',' + y] = { x: x, y: y, tex: tex, dx: dx, dy: dy, steps: 2, active: false, timer: 0, found: false };
    }
    function item(x, y, type) { pickups.push({ type: type, x: x + 0.5, y: y + 0.5 }); }
    function decor(x, y, kind, blocking) { decors.push({ x: x + 0.5, y: y + 0.5, kind: kind, solid: !!blocking }); }
    function foe(x, y, type) { enemySpawns.push({ x: x + 0.5, y: y + 0.5, type: type }); }

    // ================= TECH BASE =========================================
    room(2, 2, 10, 8, 0, 2);            // 1. start room
    playerStart = { x: 4.5, y: 5.5, ang: 0 };
    item(8, 3, 'medS');

    room(11, 5, 16, 5, 0, 1);           // 2. corridor A (1 wide)
    door(13, 5, 9);
    room(12, 1, 16, 3, 0, 1);           // 3. SECRET 1 (behind pushwall)
    push(14, 4, 1, 0, -1);              //    pushes north into the room
    item(13, 2, 'rockets'); item(15, 2, 'armS'); item(12, 2, 'cells');

    room(17, 2, 26, 9, 0, 1);           // 4. storage bay
    solid(19, 4, 20, 5, 4);             //    crates
    solid(23, 7, 24, 7, 1);
    foe(22, 4, 'rust'); foe(19, 8, 'rust');
    item(25, 3, 'bullets'); item(18, 3, 'shells'); item(25, 8, 'medS');

    room(28, 2, 29, 20, 0, 2);          // 5. junction corridor (N-S spine)
    door(27, 6, 9);                     //    to storage
    item(28, 19, 'bullets');

    room(31, 2, 40, 8, 0, 3);           // 6. computer lab
    door(30, 4, 9);
    foe(35, 4, 'watcher'); foe(38, 6, 'watcher');
    item(36, 5, 'w3'); item(33, 3, 'cells'); item(39, 3, 'cells');

    room(17, 12, 26, 18, 0, 1);         // 7. barracks
    door(27, 15, 9);
    foe(19, 14, 'rust'); foe(24, 16, 'rust'); foe(21, 17, 'rust');
    item(18, 17, 'shells'); item(21, 15, 'w4'); item(25, 13, 'medS');

    room(31, 12, 46, 28, 0, 1);         // 8. atrium (big arena)
    door(30, 16, 9);
    decor(34, 16, 'pillar', true); decor(40, 16, 'pillar', true);
    decor(34, 24, 'pillar', true); decor(40, 24, 'pillar', true);
    foe(33, 20, 'rust'); foe(38, 15, 'watcher'); foe(42, 22, 'watcher');
    foe(44, 17, 'rust'); foe(36, 26, 'rust'); foe(44, 26, 'rust');
    item(32, 27, 'medS'); item(45, 13, 'bullets'); item(31, 13, 'shells');
    item(45, 27, 'keyBlue');

    door(47, 20, 12, 'blue');           // blue door -> warehouse
    room(48, 12, 62, 28, 0, 1);         // 9. warehouse (tight aisles)
    solid(50, 15, 56, 16, 1);
    solid(52, 20, 59, 21, 1);
    solid(50, 24, 55, 25, 1);
    foe(57, 22, 'bulwark'); foe(51, 18, 'rust'); foe(60, 14, 'watcher');
    item(61, 27, 'armS'); item(49, 27, 'bullets'); item(60, 13, 'shells'); item(49, 13, 'medS');

    room(52, 30, 56, 32, 0, 1);         // 10. SECRET 2 (south of warehouse)
    push(54, 29, 1, 0, 1);              //     pushes south
    item(53, 31, 'medL'); item(55, 31, 'rockets'); item(52, 31, 'cells');

    room(44, 2, 61, 10, 5, 1);          // 11. courtyard (open sky)
    door(52, 11, 9);
    foe(50, 6, 'bulwark'); foe(46, 4, 'watcher'); foe(57, 8, 'watcher'); foe(45, 8, 'rust');
    item(58, 4, 'keyRed'); item(59, 3, 'armL'); item(60, 9, 'medS'); item(45, 3, 'shells');

    door(36, 29, 11, 'red');            // red door -> transition
    room(33, 30, 40, 37, 0, 4);         // 12. transition hall (hazard walls)
    paintFloor(33, 33, 40, 34, 3);      //     toxic sludge channel
    foe(35, 32, 'rust'); foe(38, 35, 'rust');
    item(34, 31, 'medS'); item(39, 31, 'armS'); item(36, 36, 'w5');

    // ================= HELL ZONE =========================================
    door(36, 38, 10);                   // hell door -> caverns
    room(28, 39, 46, 48, 1, 5);         // 13. cavern entry
    paintFloor(30, 42, 32, 44, 2);      //     lava pockets
    paintFloor(41, 40, 44, 42, 2);
    paintFloor(38, 46, 40, 47, 2);
    foe(32, 41, 'gnasher'); foe(42, 46, 'gnasher'); foe(45, 44, 'cultist'); foe(30, 46, 'cultist');
    item(29, 40, 'shells'); item(45, 47, 'medS'); item(29, 47, 'cells');
    decor(36, 42, 'gore'); decor(33, 46, 'torch');

    door(27, 44, 10);                   // hell door -> warrens
    room(8, 40, 26, 50, 1, 6);          // 14. flesh warrens (maze)
    solid(12, 43, 19, 43, 6); walls[idx(16, 43)] = 0; floors[idx(16, 43)] = 1;
    solid(14, 46, 23, 46, 6); walls[idx(18, 46)] = 0; floors[idx(18, 46)] = 1;
    foe(20, 42, 'cultist'); foe(11, 44, 'gnasher'); foe(13, 48, 'cultist'); foe(24, 47, 'gnasher');
    item(9, 41, 'cells'); item(25, 41, 'medS'); item(9, 49, 'shells');
    decor(20, 44, 'gore'); decor(10, 47, 'torch');

    door(12, 51, 10);                   // hell door -> key chamber
    room(9, 52, 15, 56, 1, 7);          // 15. yellow key chamber (ambush)
    item(12, 54, 'keyYellow'); item(10, 55, 'medL');
    foe(10, 53, 'gnasher'); foe(14, 55, 'gnasher'); foe(14, 53, 'cultist');
    decor(9, 52, 'torch');

    room(17, 52, 20, 55, 1, 7);         // 16. SECRET 3 (east of chamber)
    push(16, 54, 7, 1, 0);              //     pushes east
    item(18, 53, 'medL'); item(19, 54, 'rockets'); item(19, 52, 'cells'); item(17, 53, 'armS');

    door(38, 49, 10);                   // hell door -> gallery
    room(30, 50, 52, 60, 6, 7);         // 17. lava gallery (open sky)
    paintFloor(33, 52, 40, 54, 2);
    paintFloor(36, 57, 46, 59, 2);
    paintFloor(43, 52, 49, 53, 2);
    foe(35, 51, 'cultist'); foe(31, 56, 'gnasher'); foe(47, 55, 'cultist'); foe(50, 55, 'bulwark');
    item(31, 51, 'medS'); item(45, 51, 'cells'); item(47, 59, 'shells');
    item(38, 58, 'rockets'); item(35, 53, 'medL'); // rewards inside the lava
    decor(32, 51, 'torch'); decor(50, 58, 'torch'); decor(42, 55, 'gore');

    door(53, 55, 13, 'yellow');         // yellow door -> boss arena
    room(54, 46, 62, 61, 6, 7);         // 18. boss arena
    foe(58, 52, 'boss');
    decor(55, 47, 'torch'); decor(61, 47, 'torch'); decor(55, 60, 'torch'); decor(61, 60, 'torch');
    decor(57, 50, 'gore');
    item(55, 50, 'medS'); item(61, 50, 'rockets'); item(55, 58, 'medL'); item(61, 58, 'rockets');

    room(57, 42, 61, 44, 1, 5);         // 19. exit room
    door(59, 45, 14);                   //     exit door (sealed until boss dies)
    paintFloor(59, 43, 59, 43, 4);      //     exit pad

    // ---------------- assemble ------------------------------------------
    var secretsTotal = 0;
    for (var k in pushwalls) secretsTotal++;

    G.map = {
      W: W, H: H, walls: walls, floors: floors,
      doors: doors, pushwalls: pushwalls,
      pickups: pickups, decors: decors, enemySpawns: enemySpawns,
      playerStart: playerStart,
      secretsTotal: secretsTotal,
      floorInfo: FLOOR_INFO,

      wallAt: function (x, y) {
        if (x < 0 || y < 0 || x >= W || y >= H) return 1;
        return walls[y * W + x];
      },
      floorAt: function (x, y) {
        if (x < 0 || y < 0 || x >= W || y >= H) return 0;
        return floors[y * W + x];
      },
      doorAt: function (x, y) { return doors[x + ',' + y] || null; },
      pushAt: function (x, y) { var p = pushwalls[x + ',' + y]; return (p && !p.done) ? p : null; },

      // movement blocking test for a tile
      blocked: function (x, y) {
        x |= 0; y |= 0;
        var w = this.wallAt(x, y);
        if (!w) return false;
        var d = this.doorAt(x, y);
        if (d) return d.open < 0.8;
        return true;
      }
    };
  };

  // ---------------- door + pushwall simulation -----------------------------
  G.updateDoors = function (dt) {
    var m = G.map, pl = G.player;
    for (var k in m.doors) {
      var d = m.doors[k];
      if (d.state === 'opening') {
        d.open += dt * 1.6;
        if (d.open >= 1) { d.open = 1; d.state = 'open'; d.timer = 4; }
      } else if (d.state === 'open') {
        d.timer -= dt;
        // don't close on top of the player (or hold if an enemy is in it)
        var occupied = pl && (pl.x | 0) === d.x && (pl.y | 0) === d.y;
        if (!occupied && G.enemies) {
          for (var i = 0; i < G.enemies.length; i++) {
            var e = G.enemies[i];
            if (e.hp > 0 && (e.x | 0) === d.x && (e.y | 0) === d.y) { occupied = true; break; }
          }
        }
        if (d.timer <= 0 && !occupied && d.tex !== 14) {
          d.state = 'closing';
          G.audio.at('doorClose', d.x + 0.5, d.y + 0.5, 0.8);
        }
      } else if (d.state === 'closing') {
        d.open -= dt * 1.6;
        if (d.open <= 0) { d.open = 0; d.state = 'closed'; }
      }
    }
    // pushwalls step one tile at a time with a rumble
    for (var pk in m.pushwalls) {
      var p = m.pushwalls[pk];
      if (!p.active || p.done) continue;
      p.timer -= dt;
      if (p.timer <= 0) {
        var nx = p.x + p.dx, ny = p.y + p.dy;
        var canMove = p.steps > 0 && !m.wallAt(nx, ny) && !m.doorAt(nx, ny);
        // also refuse to crush the player or enemies
        if (canMove && G.player && (G.player.x | 0) === nx && (G.player.y | 0) === ny) canMove = false;
        if (canMove) {
          m.walls[p.y * m.W + p.x] = 0;
          m.floors[p.y * m.W + p.x] = m.floors[ny * m.W + nx];
          m.walls[ny * m.W + nx] = p.tex;
          p.x = nx; p.y = ny; p.steps--;
          p.timer = 0.45;
          G.audio.at('pushwall', nx + 0.5, ny + 0.5, 0.9);
        } else {
          p.active = false; p.done = true;
        }
      }
    }
  };

  // "use" (E/Space): try doors, pushwalls, exit in front of the player
  G.useAction = function () {
    var pl = G.player, m = G.map;
    for (var step = 0.6; step <= 1.6; step += 0.5) {
      var tx = (pl.x + pl.dirX * step) | 0, ty = (pl.y + pl.dirY * step) | 0;
      var d = m.doorAt(tx, ty);
      if (d) {
        if (d.tex === 14) { // exit door: sealed until the boss is dead
          if (!G.bossDead) { G.hud.msg('The exit is sealed by the Furnace King\'s will.'); G.audio.sfx('doorLocked'); return; }
          if (d.state === 'closed') { d.state = 'opening'; G.audio.sfx('exitSwitch'); G.audio.at('doorOpen', tx, ty); }
          return;
        }
        if (d.key && !pl.keys[d.key]) {
          G.hud.msg('You need the ' + d.key.toUpperCase() + ' keycard.');
          G.audio.sfx('doorLocked');
          return;
        }
        if (d.state === 'closed' || d.state === 'closing') {
          d.state = 'opening';
          G.audio.at(d.tex === 10 ? 'hellDoor' : 'doorOpen', tx + 0.5, ty + 0.5);
        } else if (d.state === 'open') {
          d.state = 'closing'; G.audio.at('doorClose', tx + 0.5, ty + 0.5);
        }
        return;
      }
      var p = m.pushAt(tx, ty);
      if (p && !p.active) {
        p.active = true; p.timer = 0.1;
        if (!p.found) {
          p.found = true;
          G.stats.secrets++;
          G.hud.msg('You found a secret area!');
          G.audio.sfx('secret');
        }
        return;
      }
      if (m.wallAt(tx, ty)) return; // hit a plain wall — nothing to use
    }
  };

  // dynamic pickup spawn (enemy drops)
  G.spawnPickup = function (type, x, y) {
    G.map.pickups.push({ type: type, x: x, y: y });
  };
})();
