// textures.js — all wall/floor/sky art is generated procedurally at load time
// into Uint32Array pixel buffers (0xAABBGGRR), chunky 64x64, 1993-style.
'use strict';
(function () {
  var TS = 64; // texture size
  var px = G.px, clamp = G.clamp;

  function mkTex() { return { w: TS, h: TS, data: new Uint32Array(TS * TS) }; }

  // --- tiny value-noise helper (tileable when period divides size) ---------
  function noiseGrid(rand, period) {
    var g = [];
    for (var i = 0; i < period * period; i++) g.push(rand());
    return function (x, y) { // bilinear sample, tiles at `period`
      var fx = (x % period + period) % period, fy = (y % period + period) % period;
      var x0 = fx | 0, y0 = fy | 0, x1 = (x0 + 1) % period, y1 = (y0 + 1) % period;
      var tx = fx - x0, ty = fy - y0;
      var a = g[y0 * period + x0], b = g[y0 * period + x1];
      var c = g[y1 * period + x0], d = g[y1 * period + x1];
      return (a + (b - a) * tx) * (1 - ty) + (c + (d - c) * tx) * ty;
    };
  }

  function fill(t, fn) { // fn(x,y) -> packed pixel
    for (var y = 0; y < TS; y++) for (var x = 0; x < TS; x++) t.data[y * TS + x] = fn(x, y);
  }
  function set(t, x, y, p) { if (x >= 0 && y >= 0 && x < TS && y < TS) t.data[y * TS + x] = p; }
  function rect(t, x, y, w, h, p) { for (var j = 0; j < h; j++) for (var i = 0; i < w; i++) set(t, x + i, y + j, p); }

  // ======================= TECH BASE SET ===================================
  // Rough industrial metal, dark greenish-gray, rivets and grime.
  function techBase(seed, ribbed) {
    var t = mkTex(), rand = G.rng(seed);
    var n1 = noiseGrid(G.rng(seed + 1), 8), n2 = noiseGrid(G.rng(seed + 2), 16);
    fill(t, function (x, y) {
      var v = 0.55 + n1(x / 8, y / 8) * 0.25 + n2(x / 4, y / 4) * 0.2;
      // panel seams every 16px (or vertical ribs every 8)
      var seam = ribbed ? (x % 8 === 0 || x % 8 === 7)
                        : (x % 16 === 0 || y % 16 === 0);
      if (seam) v *= 0.45;
      else if (ribbed ? (x % 8 === 1) : (x % 16 === 1 || y % 16 === 1)) v *= 1.3; // highlight edge
      // grime streaks running down from seams
      if (!ribbed && (x % 16 === 2 || x % 16 === 15) && n2(x, y / 3) > 0.55) v *= 0.6;
      var r = 46 * v + 8, g = 58 * v + 10, b = 50 * v + 8;
      return px(r, g, b);
    });
    // rivets at panel corners
    if (!ribbed) {
      for (var ry = 4; ry < TS; ry += 16) for (var rx = 4; rx < TS; rx += 16) {
        var jx = rx + ((rand() * 2) | 0), jy = ry + ((rand() * 2) | 0);
        set(t, jx, jy, px(110, 120, 108)); set(t, jx + 1, jy, px(78, 86, 76));
        set(t, jx, jy + 1, px(52, 58, 50)); set(t, jx + 1, jy + 1, px(30, 34, 30));
      }
    }
    return t;
  }

  // Computer/vent wall: dark panel with a grille and blinking light strip.
  function techComputer(seed) {
    var t = techBase(seed, false), rand = G.rng(seed + 9);
    rect(t, 8, 10, 48, 20, px(14, 18, 16));       // recessed screen bay
    rect(t, 8, 10, 48, 1, px(4, 6, 5)); rect(t, 8, 29, 48, 1, px(70, 80, 72));
    for (var y = 13; y < 27; y += 3)              // horizontal grille slats
      rect(t, 10, y, 44, 1, px(38, 48, 42));
    for (var i = 0; i < 10; i++) {                 // little status lights
      var lx = 10 + i * 4.4 | 0, on = rand() > 0.4;
      set(t, lx, 34, on ? (rand() > 0.5 ? px(90, 220, 90) : px(230, 200, 60)) : px(30, 30, 30));
    }
    rect(t, 8, 40, 48, 16, px(20, 24, 22));       // vent below
    for (var vy = 42; vy < 55; vy += 3) rect(t, 10, vy, 44, 1, px(8, 10, 9));
    return t;
  }

  // Hazard stripe wall: base metal with diagonal yellow/black band.
  function techHazard(seed) {
    var t = techBase(seed, false);
    for (var y = 24; y < 40; y++) for (var x = 0; x < TS; x++) {
      var band = ((x + y) >> 2) % 2 === 0;
      set(t, x, y, band ? px(170, 140, 30) : px(24, 22, 16));
    }
    rect(t, 0, 23, TS, 1, px(10, 12, 10)); rect(t, 0, 40, TS, 1, px(10, 12, 10));
    return t;
  }

  // ======================= HELL / ORGANIC SET ==============================
  // Cracked rock/flesh hybrid, red-black, glowing veins.
  function hellRock(seed) {
    var t = mkTex();
    var n1 = noiseGrid(G.rng(seed), 8), n2 = noiseGrid(G.rng(seed + 1), 16), n3 = noiseGrid(G.rng(seed + 2), 32);
    fill(t, function (x, y) {
      var v = 0.35 + n1(x / 8, y / 8) * 0.4 + n2(x / 4, y / 4) * 0.25;
      // cracks: thin dark lines where noise crosses a threshold
      var c = n3(x / 2, y / 2);
      var crack = Math.abs(c - 0.5) < 0.02;
      if (crack) v *= 0.25;
      var r = 95 * v + 22, g = 26 * v + 6, b = 22 * v + 6;
      // ember glow deep inside some cracks
      if (crack && n1(x / 5, y / 5) > 0.6) { r = 200; g = 70; b = 10; }
      return px(r, g, b);
    });
    return t;
  }

  function hellFlesh(seed) {
    var t = mkTex();
    var n1 = noiseGrid(G.rng(seed), 8), n2 = noiseGrid(G.rng(seed + 1), 16);
    fill(t, function (x, y) {
      var v = 0.4 + n1(x / 6, y / 9) * 0.4 + n2(x / 3, y / 3) * 0.2;
      var r = 120 * v + 30, g = 30 * v + 8, b = 34 * v + 10;
      // pulsing veins: bright sinuous lines (sin path + noise wobble)
      var vein = Math.abs(((x + Math.sin(y * 0.35 + n1(0, y / 8) * 6) * 5) % 21) - 10) < 1.2;
      if (vein) { r = 235; g = 60 + n2(x, y) * 60; b = 30; }
      return px(r, g, b);
    });
    return t;
  }

  // Bone/skull relief wall.
  function hellBone(seed) {
    var t = hellRock(seed);
    var rand = G.rng(seed + 7);
    for (var sy = 0; sy < 2; sy++) for (var sx = 0; sx < 2; sx++) {
      var cx = 16 + sx * 32 + (rand() * 4 - 2 | 0), cy = 18 + sy * 32 + (rand() * 4 - 2 | 0);
      for (var y = -7; y <= 8; y++) for (var x = -6; x <= 6; x++) {
        var inSkull = (x * x) / 36 + (y * y) / 49 < 1;
        var jaw = y > 3 && Math.abs(x) < 4;
        if (inSkull || jaw) {
          var v = 0.75 - y * 0.02 + (rand() - 0.5) * 0.1;
          set(t, cx + x, cy + y, px(190 * v, 175 * v, 150 * v));
        }
      }
      // eye sockets glow
      set(t, cx - 3, cy - 1, px(255, 60, 20)); set(t, cx - 2, cy - 1, px(120, 20, 10));
      set(t, cx + 3, cy - 1, px(255, 60, 20)); set(t, cx + 2, cy - 1, px(120, 20, 10));
      rect(t, cx - 1, cy + 2, 3, 2, px(40, 20, 14)); // nose hole
      for (var tx = -3; tx <= 3; tx += 2) set(t, cx + tx, cy + 6, px(60, 40, 30)); // teeth gaps
    }
    return t;
  }

  // ======================= DOORS ===========================================
  function doorTech(seed, stripe) { // stripe: null | [r,g,b] for keyed doors
    var t = mkTex(), n = noiseGrid(G.rng(seed), 8);
    fill(t, function (x, y) {
      var v = 0.5 + n(x / 6, y / 6) * 0.25;
      if (x < 2 || x > 61) v *= 0.3;                 // frame edges
      if (Math.abs(x - 32) < 1) v *= 0.35;           // center split
      if (y % 22 === 4) v *= 1.25;                   // horizontal brace highlight
      if (y % 22 === 5) v *= 0.5;
      var r = 60 * v + 12, g = 64 * v + 12, b = 58 * v + 12;
      return px(r, g, b);
    });
    rect(t, 26, 30, 4, 4, px(120, 125, 115)); rect(t, 34, 30, 4, 4, px(120, 125, 115)); // handles
    if (stripe) {
      for (var y = 8; y < 16; y++) for (var x = 4; x < 60; x++) {
        if (x === 31 || x === 32) continue;
        var bright = (y === 10 || y === 11) ? 1 : 0.55;
        set(t, x, y, px(stripe[0] * bright, stripe[1] * bright, stripe[2] * bright));
      }
      // matching indicator lamps low on the door
      rect(t, 8, 48, 3, 3, px(stripe[0], stripe[1], stripe[2]));
      rect(t, 53, 48, 3, 3, px(stripe[0], stripe[1], stripe[2]));
    }
    return t;
  }

  function doorHell(seed) {
    var t = hellFlesh(seed);
    // a sphincter-like dark seam down the middle with bone frame
    for (var y = 0; y < TS; y++) {
      var w = 2 + Math.sin(y * 0.2) * 1.5;
      for (var x = 32 - w; x <= 32 + w; x++) set(t, x | 0, y, px(30, 8, 8));
      set(t, 0, y, px(150, 135, 110)); set(t, 1, y, px(100, 90, 74));
      set(t, 62, y, px(100, 90, 74)); set(t, 63, y, px(150, 135, 110));
    }
    return t;
  }

  function exitDoor(seed) {
    var t = doorTech(seed, null);
    // big glowing EXIT chevrons
    for (var i = 0; i < 3; i++) {
      var ox = 14 + i * 14;
      for (var s = 0; s < 8; s++) {
        set(t, ox + s, 24 + s, px(90, 230, 120)); set(t, ox + s + 1, 24 + s, px(40, 120, 60));
        set(t, ox + s, 40 - s, px(90, 230, 120)); set(t, ox + s + 1, 40 - s, px(40, 120, 60));
      }
    }
    return t;
  }

  // ======================= FLOORS / CEILINGS ===============================
  function flatTex(seed, base, varAmt, opts) {
    var t = mkTex(), n1 = noiseGrid(G.rng(seed), 8), n2 = noiseGrid(G.rng(seed + 1), 16);
    opts = opts || {};
    fill(t, function (x, y) {
      var v = 1 - varAmt / 2 + (n1(x / 8, y / 8) * 0.6 + n2(x / 4, y / 4) * 0.4) * varAmt;
      if (opts.grid && (x % 16 === 0 || y % 16 === 0)) v *= 0.55;
      var r = base[0] * v, g = base[1] * v, b = base[2] * v;
      if (opts.glow) { // lava-style hot cells where noise is high
        var h = n2(x / 5, y / 5);
        if (h > 0.62) { var k = (h - 0.62) / 0.38; r = G.lerp(r, 255, k); g = G.lerp(g, 190, k * 0.9); b = G.lerp(b, 40, k * 0.5); }
      }
      return px(clamp(r, 0, 255), clamp(g, 0, 255), clamp(b, 0, 255));
    });
    return t;
  }

  // ======================= SKYBOX ==========================================
  // Dark painterly low-res sky with a hellish-industrial skyline silhouette.
  // Tiles seamlessly in X (all features use periodic functions of the angle).
  function makeSky() {
    var W = 1024, H = 420, data = new Uint32Array(W * H);
    var rand = G.rng(777);
    // horizon glow gradient: deep charcoal-violet up top -> smoldering red
    for (var y = 0; y < H; y++) {
      var f = y / H;
      var r = G.lerp(16, 96, f * f), g = G.lerp(10, 26, f * f), b = G.lerp(22, 20, f);
      for (var x = 0; x < W; x++) {
        // banded dithering keeps it low-fi
        var d = ((x * 7 + y * 13) % 17) / 17 * 8 - 4;
        data[y * W + x] = px(clamp(r + d, 0, 255), clamp(g + d * 0.4, 0, 255), clamp(b + d * 0.3, 0, 255));
      }
    }
    // dim smeared clouds (periodic in x)
    for (var i = 0; i < 2600; i++) {
      var a = rand() * Math.PI * 2, cy = rand() * H * 0.7;
      var cx = (a / (Math.PI * 2)) * W | 0;
      var len = 6 + rand() * 26, bright = rand() * 14;
      for (var l = 0; l < len; l++) {
        var xx = (cx + l) % W, idx = (cy | 0) * W + xx, p = data[idx];
        data[idx] = px(clamp((p & 255) + bright, 0, 255), clamp(((p >> 8) & 255) + bright * 0.3, 0, 255), (p >> 16) & 255);
      }
    }
    // skyline silhouette: jagged towers + chimneys, drawn from a periodic
    // height function so the wrap at x=0 is seamless
    var heights = new Float32Array(W);
    for (var x2 = 0; x2 < W; x2++) {
      var a2 = x2 / W * Math.PI * 2;
      heights[x2] = 70 + Math.sin(a2 * 3) * 22 + Math.sin(a2 * 7 + 1.3) * 14 + Math.sin(a2 * 17 + 4.1) * 8;
    }
    // quantize into blocky tower tops
    for (var x3 = 0; x3 < W; x3 += 16) {
      var hh = heights[x3] | 0;
      for (var k = 0; k < 16; k++) heights[(x3 + k) % W] = hh;
    }
    for (var x4 = 0; x4 < W; x4++) {
      var top = H - heights[x4];
      for (var y4 = top; y4 < H; y4++) {
        var depth = (y4 - top) / 60;
        data[y4 * W + x4] = px(10 + depth * 8, 6 + depth * 3, 8 + depth * 3);
      }
      // occasional glowing furnace windows
      if (rand() < 0.06) {
        var wy = top + 6 + rand() * (heights[x4] - 14);
        if (wy < H - 2) data[(wy | 0) * W + x4] = rand() > 0.5 ? px(255, 120, 30) : px(255, 200, 80);
      }
    }
    // ember specks rising above the skyline
    for (var e = 0; e < 130; e++) {
      var ex = rand() * W | 0, ey = H - 60 - rand() * 200 | 0;
      data[ey * W + ex] = px(200 + rand() * 55, 80 + rand() * 60, 20);
    }
    return { w: W, h: H, data: data };
  }

  // ======================= REGISTRY ========================================
  G.initTextures = function () {
    var T = G.tex = {};
    T.walls = [];               // indexed by wall id
    T.walls[1] = techBase(101, false);   // tech panel
    T.walls[2] = techBase(202, true);    // tech ribbed
    T.walls[3] = techComputer(303);      // tech computer/vent
    T.walls[4] = techHazard(404);        // hazard stripes
    T.walls[5] = hellRock(505);          // hell cracked rock
    T.walls[6] = hellFlesh(606);         // hell flesh + veins
    T.walls[7] = hellBone(707);          // hell bone/skull relief
    T.walls[8] = hellRock(808);          // hell rock variant
    T.walls[9] = doorTech(909, null);            // plain tech door
    T.walls[10] = doorHell(1010);                // hell door
    T.walls[11] = doorTech(1111, [235, 40, 40]); // red-locked
    T.walls[12] = doorTech(1212, [50, 110, 255]);// blue-locked
    T.walls[13] = doorTech(1313, [240, 210, 40]);// yellow-locked
    T.walls[14] = exitDoor(1414);                // exit door

    // floor/ceiling flats, indexed by floor-type id (see map.js)
    T.floors = [];
    T.floors[0] = flatTex(11, [52, 60, 54], 0.5, { grid: true });   // tech deck
    T.floors[1] = flatTex(22, [60, 22, 18], 0.7, {});               // hell rock
    T.floors[2] = flatTex(33, [200, 60, 10], 0.9, { glow: true });  // lava
    T.floors[3] = flatTex(44, [40, 90, 30], 0.8, { glow: false });  // toxic sludge
    T.floors[4] = flatTex(55, [40, 120, 70], 0.4, { grid: true });  // exit pad
    T.floors[5] = flatTex(66, [58, 52, 44], 0.6, {});               // outdoor dirt
    T.floors[6] = flatTex(77, [48, 18, 14], 0.7, {});               // hell open floor

    T.ceils = [];
    T.ceils[0] = flatTex(88, [34, 40, 38], 0.5, { grid: true });    // tech ceiling
    T.ceils[1] = flatTex(99, [36, 14, 12], 0.7, {});                // hell cavern roof

    T.sky = makeSky();
  };
})();
