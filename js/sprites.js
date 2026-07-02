// sprites.js — all sprite art (enemies, pickups, weapons, HUD face) is drawn
// procedurally into small pixel buffers. World sprites stay tiny (~32px) and
// are scaled up by the renderer with nearest-neighbour sampling, which gives
// the chunky 1993 look for free.
'use strict';
(function () {
  var px = G.px;

  // ---------------- painter ------------------------------------------------
  function Painter(w, h) { this.w = w; this.h = h; this.d = new Uint32Array(w * h); }
  Painter.prototype = {
    set: function (x, y, c) {
      x |= 0; y |= 0;
      if (x >= 0 && y >= 0 && x < this.w && y < this.h) this.d[y * this.w + x] = c;
    },
    get: function (x, y) { return this.d[(y | 0) * this.w + (x | 0)] || 0; },
    rect: function (x, y, w, h, c) { for (var j = 0; j < h; j++) for (var i = 0; i < w; i++) this.set(x + i, y + j, c); },
    ell: function (cx, cy, rx, ry, c) {
      for (var y = -ry; y <= ry; y++) for (var x = -rx; x <= rx; x++)
        if ((x * x) / (rx * rx) + (y * y) / (ry * ry) <= 1) this.set(cx + x, cy + y, c);
    },
    line: function (x0, y0, x1, y1, c) {
      var dx = Math.abs(x1 - x0), dy = Math.abs(y1 - y0), n = Math.max(dx, dy) | 0;
      for (var i = 0; i <= n; i++) this.set(x0 + (x1 - x0) * i / (n || 1), y0 + (y1 - y0) * i / (n || 1), c);
    },
    // copy left half mirrored onto the right half — symmetric monsters
    mirror: function () {
      for (var y = 0; y < this.h; y++) for (var x = 0; x < this.w >> 1; x++)
        this.d[y * this.w + (this.w - 1 - x)] = this.d[y * this.w + x];
    },
    // dark outline around every opaque region (classic sprite pop)
    outline: function (c) {
      var src = this.d.slice();
      for (var y = 0; y < this.h; y++) for (var x = 0; x < this.w; x++) {
        if (src[y * this.w + x]) continue;
        var n = (x > 0 && src[y * this.w + x - 1]) || (x < this.w - 1 && src[y * this.w + x + 1]) ||
                (y > 0 && src[(y - 1) * this.w + x]) || (y < this.h - 1 && src[(y + 1) * this.w + x]);
        if (n) this.d[y * this.w + x] = c;
      }
    },
    // simple top-lit vertical shading over opaque pixels
    shade: function (amtTop, amtBot) {
      for (var y = 0; y < this.h; y++) {
        var s = G.lerp(amtTop, amtBot, y / this.h);
        for (var x = 0; x < this.w; x++) {
          var p = this.d[y * this.w + x];
          if (p) this.d[y * this.w + x] = G.shadePx(p, s);
        }
      }
    },
    spr: function () { return { w: this.w, h: this.h, data: this.d }; },
    canvas: function (scale) {
      scale = scale || 1;
      var c = G.mkCanvas(this.w * scale, this.h * scale), ctx = c.getContext('2d');
      var img = ctx.createImageData(this.w, this.h);
      new Uint32Array(img.data.buffer).set(this.d);
      if (scale === 1) { ctx.putImageData(img, 0, 0); return c; }
      var tmp = G.mkCanvas(this.w, this.h);
      tmp.getContext('2d').putImageData(img, 0, 0);
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(tmp, 0, 0, c.width, c.height);
      return c;
    }
  };

  // tint every opaque pixel toward a color — used for pain flashes
  function tint(spr, r, g, b, amt) {
    var out = new Uint32Array(spr.data.length);
    for (var i = 0; i < spr.data.length; i++) {
      var p = spr.data[i];
      if (!p) continue;
      out[i] = px(G.lerp(p & 255, r, amt), G.lerp((p >> 8) & 255, g, amt), G.lerp((p >> 16) & 255, b, amt));
    }
    return { w: spr.w, h: spr.h, data: out };
  }

  // squash sprite to the floor and darken — corpse
  function corpse(spr) {
    var h = Math.max(6, spr.h * 0.28 | 0), out = new Uint32Array(spr.w * h);
    for (var y = 0; y < h; y++) for (var x = 0; x < spr.w; x++) {
      var p = spr.data[((y / h * spr.h) | 0) * spr.w + x];
      if (p) out[y * spr.w + x] = G.shadePx(p, 0.45);
    }
    return { w: spr.w, h: h, data: out };
  }

  // =========================================================================
  // ENEMIES — front-facing, symmetric silhouettes with one readable glow cue
  // =========================================================================

  // Rustshade: shambling corrupted technician. Sagging jumpsuit, grey-green
  // rotted skin, glowing yellow-green eyes.
  function drawRustshade() {
    var p = new Painter(28, 38);
    var suit = px(42, 52, 46), suitD = px(28, 36, 30), skin = px(112, 122, 88), skinD = px(84, 92, 62);
    p.ell(9, 24, 5, 12, suit);                     // torso half (mirrored)
    p.rect(6, 20, 6, 16, suit);
    p.rect(8, 34, 4, 4, suitD);                    // leg
    p.ell(5, 22, 2, 7, suitD);                     // hanging arm
    p.ell(5, 29, 2, 2, skinD);                     // claw hand
    p.set(4, 30, skin); p.set(6, 30, skin);
    p.ell(9, 9, 5, 6, skin);                       // head half
    p.rect(5, 4, 5, 3, skinD);                     // torn scalp
    p.mirror();
    // asymmetry after mirror: hunch + wound
    p.rect(10, 15, 8, 2, suitD);                   // slumped shoulders
    p.rect(16, 22, 4, 5, px(120, 30, 24));         // chest wound
    p.set(17, 23, px(200, 50, 30));
    p.set(6, 9, px(190, 255, 70)); p.set(7, 9, px(120, 190, 40));   // glowing eyes
    p.set(21, 9, px(190, 255, 70)); p.set(20, 9, px(120, 190, 40));
    p.rect(11, 13, 6, 1, px(60, 40, 36));          // slack mouth
    p.shade(1.05, 0.7); p.outline(px(8, 10, 8));
    return p.spr();
  }

  // Optic Watcher: hovering gunmetal orb, one big red lens, antenna.
  function drawWatcher() {
    var p = new Painter(30, 30);
    var m = px(72, 78, 86), mD = px(48, 52, 60);
    p.ell(15, 15, 11, 10, m);
    p.ell(15, 15, 11, 10, m);
    for (var y = 6; y < 26; y += 4) p.rect(5, y, 20, 1, mD); // plating lines
    p.ell(15, 15, 5, 5, px(20, 8, 8));             // lens housing
    p.ell(15, 15, 3, 3, px(230, 30, 20));          // glowing red lens
    p.set(14, 14, px(255, 150, 130));              // specular dot
    p.rect(14, 2, 2, 4, mD); p.set(14, 1, px(230, 60, 40)); // antenna light
    p.rect(9, 24, 3, 3, mD); p.rect(18, 24, 3, 3, mD);      // lower pods
    p.rect(11, 27, 8, 1, px(90, 170, 220));        // hover glow strip
    p.shade(1.1, 0.75); p.outline(px(6, 8, 12));
    return p.spr();
  }

  // Gnasher: low fast flesh-hound. Wide jaw, black dorsal spines, orange eyes.
  function drawGnasher() {
    var p = new Painter(36, 26);
    var flesh = px(140, 40, 30), fleshD = px(96, 26, 20);
    p.ell(18, 14, 14, 8, flesh);                   // body
    p.ell(18, 20, 12, 4, fleshD);                  // belly shadow
    p.rect(6, 18, 3, 7, fleshD); p.rect(27, 18, 3, 7, fleshD); // legs
    p.rect(10, 19, 3, 6, flesh); p.rect(23, 19, 3, 6, flesh);
    p.ell(18, 10, 9, 5, flesh);                    // head (big, front)
    p.rect(10, 12, 16, 4, px(50, 10, 8));          // open maw
    for (var t = 11; t < 26; t += 3) { p.set(t, 12, px(230, 220, 200)); p.set(t + 1, 15, px(230, 220, 200)); } // teeth
    p.set(13, 7, px(255, 140, 20)); p.set(22, 7, px(255, 140, 20));  // glowing eyes
    p.set(14, 7, px(160, 70, 10)); p.set(21, 7, px(160, 70, 10));
    for (var s = 8; s < 30; s += 4) { p.rect(s, 4, 2, 3, px(16, 10, 12)); } // dorsal spines
    p.shade(1.05, 0.75); p.outline(px(12, 4, 4));
    return p.spr();
  }

  // Ashcaller: robed cultist, void face with twin embers, fireball in hand.
  function drawAshcaller() {
    var p = new Painter(28, 40);
    var robe = px(44, 38, 40), robeD = px(28, 24, 26), trim = px(150, 40, 24);
    p.rect(7, 14, 7, 24, robe);                    // robe half
    p.line(7, 14, 4, 38, robeD);
    p.rect(4, 36, 10, 2, robeD);                   // hem
    p.set(9, 20, trim); p.set(9, 24, trim); p.set(9, 28, trim); p.set(9, 32, trim); // trim dots
    p.ell(14, 9, 6, 7, robe);                      // hood half
    p.mirror();
    p.ell(14, 10, 4, 5, px(8, 6, 8));              // void face
    p.set(12, 9, px(255, 120, 30)); p.set(16, 9, px(255, 120, 30)); // ember eyes
    p.set(12, 10, px(140, 50, 10)); p.set(16, 10, px(140, 50, 10));
    // raised right arm holding a fireball (asymmetric)
    p.rect(20, 16, 3, 8, robe); p.rect(21, 13, 3, 4, robe);
    p.ell(23, 11, 3, 3, px(255, 150, 30)); p.ell(23, 11, 1, 1, px(255, 240, 160));
    p.shade(1.0, 0.7); p.outline(px(10, 8, 10));
    return p.spr();
  }

  // Bulwark: heavy armored gunner. Olive plate, cyan visor slit, arm cannon.
  function drawBulwark() {
    var p = new Painter(34, 40);
    var arm = px(86, 92, 62), armD = px(58, 62, 42), armL = px(112, 120, 84);
    p.rect(8, 12, 9, 16, arm);                     // torso half
    p.rect(8, 12, 9, 2, armL);                     // shoulder plate top
    p.ell(6, 15, 4, 5, arm);                       // pauldron
    p.rect(9, 28, 5, 11, armD);                    // leg
    p.rect(8, 37, 7, 2, px(30, 32, 24));           // boot
    p.rect(11, 20, 6, 1, armD); p.rect(11, 24, 6, 1, armD); // plate seams
    p.mirror();
    p.rect(12, 5, 10, 8, arm);                     // helmet block
    p.rect(13, 8, 8, 2, px(40, 220, 230));         // glowing visor slit
    p.rect(12, 5, 10, 1, armL);
    // arm cannon replacing right forearm (asymmetric)
    p.rect(24, 16, 8, 6, px(50, 54, 58));
    p.rect(30, 17, 3, 4, px(24, 26, 28));
    p.set(31, 18, px(255, 180, 60));               // barrel glow
    p.rect(2, 16, 4, 9, arm);                      // left arm
    p.shade(1.05, 0.75); p.outline(px(12, 14, 8));
    return p.spr();
  }

  // FURNACE KING (boss): huge horned demon, black iron plates over
  // magma-cracked flesh, glowing furnace grate in the chest.
  function drawBoss() {
    var p = new Painter(64, 64);
    var flesh = px(96, 30, 20), iron = px(38, 36, 40), ironL = px(66, 62, 68);
    p.ell(31, 34, 17, 20, flesh);                  // massive torso
    p.rect(14, 50, 12, 13, flesh); p.rect(38, 50, 12, 13, flesh); // legs
    p.rect(12, 60, 15, 4, iron); p.rect(37, 60, 15, 4, iron);     // hoof guards
    // magma cracks across the flesh
    p.line(18, 26, 26, 40, px(255, 140, 20)); p.line(44, 24, 38, 42, px(255, 140, 20));
    p.line(24, 46, 34, 52, px(255, 100, 10)); p.line(46, 44, 40, 52, px(255, 100, 10));
    // iron chest plate with furnace grate
    p.rect(22, 28, 20, 16, iron); p.rect(22, 28, 20, 2, ironL);
    for (var gy = 32; gy < 42; gy += 3) p.rect(24, gy, 16, 2, px(255, 120, 10)); // glowing grate
    for (var gx = 26; gx < 40; gx += 4) p.rect(gx, 31, 1, 12, iron);             // grate bars
    // shoulders + arms with claws
    p.ell(11, 24, 7, 8, iron); p.ell(53, 24, 7, 8, iron);
    p.rect(5, 28, 7, 16, flesh); p.rect(52, 28, 7, 16, flesh);
    for (var c = 0; c < 3; c++) { p.line(5 + c * 3, 44, 3 + c * 3, 50, px(220, 210, 190)); p.line(53 + c * 3, 44, 55 + c * 3, 50, px(220, 210, 190)); }
    // head: crowned with horns
    p.ell(31, 14, 8, 8, flesh);
    p.line(24, 8, 18, 1, px(210, 195, 170)); p.line(25, 9, 20, 3, px(160, 145, 120)); // left horn
    p.line(38, 8, 44, 1, px(210, 195, 170)); p.line(37, 9, 42, 3, px(160, 145, 120)); // right horn
    p.line(28, 5, 27, 1, px(190, 175, 150)); p.line(34, 5, 35, 1, px(190, 175, 150)); // crown spikes
    p.rect(26, 12, 3, 2, px(255, 220, 60)); p.rect(35, 12, 3, 2, px(255, 220, 60));   // burning eyes
    p.rect(27, 17, 10, 2, px(30, 8, 6));           // grim mouth
    p.set(27, 16, px(230, 220, 200)); p.set(36, 16, px(230, 220, 200)); // tusks
    p.shade(1.05, 0.7); p.outline(px(10, 6, 6));
    return p.spr();
  }

  // ---------------- projectiles -------------------------------------------
  function drawBolt() { // watcher energy bolt
    var p = new Painter(8, 8);
    p.ell(4, 4, 3, 3, px(220, 60, 40)); p.ell(4, 4, 1, 1, px(255, 220, 200));
    return p.spr();
  }
  function drawFireball() {
    var p = new Painter(10, 10);
    p.ell(5, 5, 4, 4, px(255, 120, 20)); p.ell(5, 5, 2, 2, px(255, 230, 140));
    p.set(1, 2, px(180, 60, 10)); p.set(8, 7, px(180, 60, 10));
    return p.spr();
  }
  function drawRocketProj() {
    var p = new Painter(10, 6);
    p.rect(2, 2, 6, 2, px(120, 124, 130)); p.rect(8, 2, 2, 2, px(200, 60, 30));
    p.rect(0, 2, 2, 2, px(255, 200, 80));
    return p.spr();
  }
  function drawExplosion(stage) { // 3 stages of a blast
    var s = 12 + stage * 10, p = new Painter(s, s), r = s / 2;
    p.ell(r, r, r - 1, r - 1, px(255, 130 - stage * 25, 20));
    p.ell(r, r, (r - 1) * 0.6, (r - 1) * 0.6, px(255, 220 - stage * 40, 120));
    if (stage === 2) p.ell(r, r, r * 0.3, r * 0.3, px(60, 40, 30));
    return p.spr();
  }

  // ---------------- pickups ------------------------------------------------
  function drawMed(large) {
    var s = large ? 14 : 10, p = new Painter(s, s + 2);
    p.rect(0, 2, s, s, px(210, 214, 218));
    p.rect(0, 2, s, 2, px(240, 244, 248));
    p.rect(0, s, s, 2, px(150, 154, 160));
    var c = s >> 1;
    p.rect(c - 1, 4, 2, s - 4, px(40, 180, 70));   // green cross
    p.rect(2, c, s - 4, 2, px(40, 180, 70));
    p.outline(px(20, 24, 26));
    return p.spr();
  }
  function drawArmor(heavy) {
    var p = new Painter(14, 12);
    var col = heavy ? px(70, 110, 220) : px(70, 170, 80);
    var colD = heavy ? px(44, 70, 150) : px(44, 110, 52);
    p.rect(2, 2, 10, 8, col);                      // vest body
    p.rect(2, 2, 3, 3, 0); p.rect(9, 2, 3, 3, 0);  // neck cutout
    p.rect(4, 2, 6, 2, colD);
    p.rect(2, 8, 10, 2, colD);
    p.rect(6, 4, 2, 5, colD);                      // zipper
    p.outline(px(14, 18, 14));
    return p.spr();
  }
  function drawAmmo(kind) {
    var p = new Painter(12, 10);
    if (kind === 'bullets') {
      p.rect(1, 3, 10, 6, px(96, 84, 40));
      p.rect(1, 3, 10, 1, px(130, 116, 60));
      for (var i = 2; i < 10; i += 2) p.rect(i, 1, 1, 3, px(200, 170, 70)); // brass tips
    } else if (kind === 'shells') {
      p.rect(1, 3, 10, 6, px(140, 40, 30));
      p.rect(1, 3, 10, 1, px(180, 60, 40));
      for (var j = 2; j < 10; j += 3) { p.rect(j, 4, 2, 4, px(200, 60, 40)); p.rect(j, 4, 2, 1, px(210, 180, 90)); }
    } else if (kind === 'cells') {
      p.rect(2, 1, 8, 8, px(40, 46, 54));
      p.rect(3, 2, 6, 3, px(60, 220, 230));        // glowing charge window
      p.set(5, 3, px(220, 255, 255));
      p.rect(2, 8, 8, 1, px(24, 28, 32));
    } else { // rockets
      for (var k = 0; k < 3; k++) {
        p.rect(2 + k * 3, 2, 2, 6, px(110, 114, 120));
        p.set(2 + k * 3, 1, px(200, 60, 30)); p.set(3 + k * 3, 1, px(200, 60, 30));
        p.rect(2 + k * 3, 8, 2, 1, px(70, 72, 76));
      }
    }
    p.outline(px(12, 14, 16));
    return p.spr();
  }
  function drawKey(r, g, b) {
    var p = new Painter(10, 12);
    p.rect(2, 1, 6, 10, px(190, 195, 200));        // card
    p.rect(2, 1, 6, 1, px(230, 235, 240));
    p.rect(3, 3, 4, 4, px(r, g, b));               // colored band
    p.set(4, 8, px(60, 64, 70)); p.set(6, 8, px(60, 64, 70)); // chip contacts
    p.outline(px(16, 18, 20));
    return p.spr();
  }

  // ---------------- decor --------------------------------------------------
  function drawPillar() {
    var p = new Painter(14, 40);
    p.rect(3, 2, 8, 36, px(64, 72, 66));
    p.rect(3, 2, 2, 36, px(88, 98, 90));
    p.rect(9, 2, 2, 36, px(40, 46, 42));
    p.rect(1, 0, 12, 3, px(80, 90, 82)); p.rect(1, 37, 12, 3, px(80, 90, 82));
    p.rect(5, 14, 4, 2, px(90, 220, 100));         // status light
    p.outline(px(10, 12, 10));
    return p.spr();
  }
  function drawTorch() {
    var p = new Painter(12, 34);
    p.rect(5, 10, 2, 24, px(70, 50, 40));          // stake
    p.rect(4, 8, 4, 3, px(50, 36, 30));
    p.ell(6, 5, 3, 4, px(255, 140, 20));           // flame
    p.ell(6, 6, 1, 2, px(255, 240, 160));
    p.outline(px(20, 10, 6));
    return p.spr();
  }
  function drawGore() {
    var p = new Painter(18, 8);
    p.ell(9, 5, 8, 3, px(110, 20, 16));
    p.ell(6, 4, 3, 2, px(150, 30, 20));
    p.set(12, 3, px(200, 190, 170)); p.set(13, 3, px(200, 190, 170)); // bone bit
    return p.spr();
  }

  // =========================================================================
  // FIRST-PERSON WEAPON SPRITES — drawn at 96x64 logical pixels, scaled up on
  // screen. Each weapon gets {idle, fire} canvases.
  // =========================================================================
  var GLOVE = px(70, 66, 58), GLOVE_D = px(48, 45, 40);

  function drawBreaker(fire) { // heavy pry-wrench swung from the right
    var p = new Painter(96, 64);
    if (!fire) {
      p.rect(58, 30, 10, 34, px(140, 40, 30));     // handle rising from bottom right
      p.rect(58, 30, 3, 34, px(180, 60, 44));
      p.rect(50, 16, 26, 14, px(150, 46, 34));     // head
      p.rect(50, 16, 26, 3, px(190, 70, 50));
      p.rect(44, 18, 8, 10, px(120, 34, 26));      // jaw
      p.rect(46, 20, 4, 6, 0);                     // jaw gap
      p.ell(63, 52, 9, 8, GLOVE); p.rect(56, 56, 16, 8, GLOVE_D); // fist
    } else {                                        // mid-swing, across screen
      p.rect(20, 34, 44, 8, px(150, 46, 34));
      p.rect(20, 34, 44, 2, px(190, 70, 50));
      p.rect(12, 30, 10, 16, px(120, 34, 26));
      p.rect(14, 34, 5, 8, 0);
      p.ell(66, 44, 9, 8, GLOVE); p.rect(60, 48, 16, 16, GLOVE_D);
      p.line(70, 28, 40, 24, px(220, 220, 230));   // motion streak
      p.line(72, 32, 42, 30, px(160, 160, 175));
    }
    return p;
  }

  function drawVex(fire) { // compact sidearm, centered
    var p = new Painter(96, 64);
    p.rect(41, 30, 14, 20, px(52, 54, 60));        // grip/body
    p.rect(38, 22, 20, 10, px(64, 66, 74));        // slide
    p.rect(38, 22, 20, 2, px(92, 94, 104));
    p.rect(45, 16, 6, 8, px(44, 46, 52));          // barrel top
    p.rect(40, 48, 16, 16, GLOVE);                 // hands
    p.rect(38, 54, 20, 10, GLOVE_D);
    p.set(47, 20, px(230, 60, 40));                // sight dot
    if (fire) {
      p.ell(48, 10, 7, 7, px(255, 200, 80));       // muzzle flash
      p.ell(48, 10, 3, 3, px(255, 250, 200));
      p.line(41, 10, 55, 10, px(255, 230, 120));
      p.line(48, 3, 48, 17, px(255, 230, 120));
    }
    return p;
  }

  function drawStinger(fire) { // rapid-fire energy repeater
    var p = new Painter(96, 64);
    p.rect(34, 30, 30, 16, px(46, 50, 58));        // body
    p.rect(34, 30, 30, 3, px(70, 76, 88));
    p.rect(40, 20, 6, 12, px(38, 42, 48));         // twin barrels
    p.rect(52, 20, 6, 12, px(38, 42, 48));
    p.rect(41, 21, 2, 10, px(24, 26, 30)); p.rect(53, 21, 2, 10, px(24, 26, 30));
    p.rect(44, 36, 10, 6, px(50, 220, 230));       // glowing cell window
    p.set(46, 38, px(220, 255, 255));
    p.rect(36, 46, 24, 18, GLOVE);
    p.rect(34, 54, 28, 10, GLOVE_D);
    if (fire) {
      p.ell(43, 14, 5, 6, px(120, 240, 250)); p.ell(55, 14, 5, 6, px(120, 240, 250));
      p.ell(43, 14, 2, 2, px(240, 255, 255)); p.ell(55, 14, 2, 2, px(240, 255, 255));
    }
    return p;
  }

  function drawDrumfire(fire) { // wide double-bore scattergun
    var p = new Painter(96, 64);
    p.rect(30, 34, 36, 14, px(88, 62, 36));        // wooden stock block
    p.rect(30, 34, 36, 3, px(114, 84, 50));
    p.rect(34, 18, 12, 18, px(58, 60, 66));        // left bore
    p.rect(50, 18, 12, 18, px(58, 60, 66));
    p.ell(40, 18, 5, 3, px(20, 22, 24)); p.ell(56, 18, 5, 3, px(20, 22, 24)); // muzzle holes
    p.rect(34, 18, 2, 18, px(84, 88, 96)); p.rect(50, 18, 2, 18, px(84, 88, 96));
    p.rect(36, 46, 24, 18, GLOVE);
    p.rect(32, 56, 32, 8, GLOVE_D);
    if (fire) {
      p.ell(48, 9, 14, 9, px(255, 170, 50));
      p.ell(48, 9, 7, 5, px(255, 240, 170));
      p.line(30, 9, 66, 9, px(255, 210, 110));
    }
    return p;
  }

  function drawCyclops(fire) { // single-bore rocket tube
    var p = new Painter(96, 64);
    p.rect(32, 26, 32, 26, px(66, 70, 60));        // tube body
    p.rect(32, 26, 32, 4, px(92, 98, 84));
    p.ell(48, 26, 14, 6, px(40, 42, 38));          // bore rim
    p.ell(48, 26, 10, 4, px(14, 14, 14));          // dark bore
    p.rect(36, 40, 6, 4, px(200, 170, 60));        // hazard tag
    p.rect(34, 52, 28, 12, GLOVE);
    p.rect(30, 58, 36, 6, GLOVE_D);
    if (fire) {
      p.ell(48, 14, 16, 11, px(255, 150, 40));
      p.ell(48, 14, 8, 6, px(255, 240, 180));
      p.ell(30, 20, 4, 4, px(120, 110, 100));      // smoke puffs
      p.ell(66, 20, 4, 4, px(120, 110, 100));
    }
    return p;
  }

  // small weapon icons for the HUD / pickups (drawn from the view sprites'
  // key shapes, simplified)
  function weaponIcon(slot) {
    var p = new Painter(16, 10);
    var m = px(150, 155, 165), d = px(90, 94, 102);
    if (slot === 1) { p.rect(2, 4, 12, 2, px(170, 60, 44)); p.rect(1, 2, 3, 6, px(140, 46, 34)); }
    if (slot === 2) { p.rect(3, 3, 9, 3, m); p.rect(9, 6, 3, 3, d); p.rect(2, 3, 3, 2, d); }
    if (slot === 3) { p.rect(2, 4, 11, 3, m); p.rect(11, 3, 4, 2, d); p.rect(4, 7, 3, 2, px(50, 220, 230)); }
    if (slot === 4) { p.rect(2, 4, 12, 2, m); p.rect(2, 6, 12, 2, d); p.rect(11, 3, 4, 5, px(114, 84, 50)); }
    if (slot === 5) { p.rect(1, 3, 13, 4, px(92, 98, 84)); p.ell(2, 5, 2, 2, px(14, 14, 14)); p.rect(12, 2, 2, 6, d); }
    p.outline(px(10, 12, 14));
    return p;
  }

  // =========================================================================
  // HUD FACE — 5 states by health: calm, hurt, bloodied, grimacing, dead
  // =========================================================================
  function drawFace(state) {
    var p = new Painter(26, 30);
    var skin = px(196, 152, 110), skinD = px(158, 118, 84), blood = px(160, 24, 18);
    p.rect(5, 6, 8, 20, skin);                     // face half
    p.rect(5, 24, 8, 3, skinD);                    // jaw shade
    p.rect(4, 2, 9, 5, px(66, 46, 30));            // hair
    p.rect(4, 6, 2, 3, px(66, 46, 30));            // sideburn
    p.mirror();
    p.rect(11, 2, 4, 4, px(66, 46, 30));           // center hair
    p.rect(11, 16, 4, 3, skinD);                   // nose
    var eyeY = 11;
    if (state === 4) {                              // dead: X eyes
      p.line(7, eyeY - 1, 10, eyeY + 1, px(30, 20, 16)); p.line(10, eyeY - 1, 7, eyeY + 1, px(30, 20, 16));
      p.line(16, eyeY - 1, 19, eyeY + 1, px(30, 20, 16)); p.line(19, eyeY - 1, 16, eyeY + 1, px(30, 20, 16));
    } else {
      var squint = state >= 3 ? 0 : 1;
      p.rect(7, eyeY - squint, 4, 1 + squint, px(240, 240, 240));
      p.rect(15, eyeY - squint, 4, 1 + squint, px(240, 240, 240));
      p.set(8 + (state % 2), eyeY, px(30, 40, 60)); p.set(16 + (state % 2), eyeY, px(30, 40, 60));
      if (state >= 2) { p.rect(6, eyeY - 2, 6, 1, px(100, 70, 50)); p.rect(14, eyeY - 2, 6, 1, px(100, 70, 50)); } // furrowed brows
    }
    // mouth by state
    if (state === 0) p.rect(10, 22, 6, 1, px(120, 80, 60));            // calm line
    else if (state === 1) p.rect(10, 22, 6, 2, px(90, 50, 40));        // slight frown
    else if (state === 2) { p.rect(9, 22, 8, 2, px(70, 30, 26)); p.rect(10, 23, 6, 1, px(200, 200, 200)); } // teeth showing
    else if (state === 3) { p.rect(9, 21, 8, 3, px(60, 20, 18)); for (var t = 9; t < 17; t += 2) p.set(t, 22, px(210, 205, 195)); } // full grimace
    else p.rect(10, 22, 6, 2, px(60, 30, 26));                          // dead slack
    // blood overlays scale with damage
    if (state >= 1) { p.line(6, 5, 7, 12, blood); }
    if (state >= 2) { p.line(19, 4, 18, 14, blood); p.rect(12, 18, 2, 3, blood); }
    if (state >= 3) { p.rect(6, 14, 3, 2, blood); p.rect(16, 20, 4, 2, blood); p.line(11, 3, 12, 9, blood); }
    if (state === 4) { p.rect(8, 6, 10, 2, blood); }
    p.outline(px(20, 14, 10));
    return p.canvas(1);
  }

  // ======================= REGISTRY ========================================
  G.initSprites = function () {
    var S = G.sprites = {};

    function pack(base) { return { base: base, pain: tint(base, 255, 80, 60, 0.55), corpse: corpse(base) }; }
    S.enemies = {
      rust: pack(drawRustshade()),
      watcher: pack(drawWatcher()),
      gnasher: pack(drawGnasher()),
      cultist: pack(drawAshcaller()),
      bulwark: pack(drawBulwark()),
      boss: pack(drawBoss())
    };

    S.proj = { bolt: drawBolt(), fireball: drawFireball(), rocket: drawRocketProj() };
    S.boom = [drawExplosion(0), drawExplosion(1), drawExplosion(2)];

    S.pickups = {
      medS: drawMed(false), medL: drawMed(true),
      armS: drawArmor(false), armL: drawArmor(true),
      bullets: drawAmmo('bullets'), shells: drawAmmo('shells'),
      cells: drawAmmo('cells'), rockets: drawAmmo('rockets'),
      keyRed: drawKey(235, 40, 40), keyBlue: drawKey(60, 110, 255), keyYellow: drawKey(240, 210, 40),
      w2: weaponIcon(2).spr(), w3: weaponIcon(3).spr(), w4: weaponIcon(4).spr(), w5: weaponIcon(5).spr()
    };
    S.decor = { pillar: drawPillar(), torch: drawTorch(), gore: drawGore() };

    // weapon view canvases (scaled 1x here; drawn scaled at render time)
    S.weaponView = [null,
      { idle: drawBreaker(false).canvas(1), fire: drawBreaker(true).canvas(1) },
      { idle: drawVex(false).canvas(1), fire: drawVex(true).canvas(1) },
      { idle: drawStinger(false).canvas(1), fire: drawStinger(true).canvas(1) },
      { idle: drawDrumfire(false).canvas(1), fire: drawDrumfire(true).canvas(1) },
      { idle: drawCyclops(false).canvas(1), fire: drawCyclops(true).canvas(1) }
    ];
    S.weaponIcons = [null, weaponIcon(1).canvas(2), weaponIcon(2).canvas(2), weaponIcon(3).canvas(2), weaponIcon(4).canvas(2), weaponIcon(5).canvas(2)];

    S.face = [drawFace(0), drawFace(1), drawFace(2), drawFace(3), drawFace(4)];

    // key icons for HUD (canvas versions)
    function sprCanvas(spr, scale) {
      var pnt = new Painter(spr.w, spr.h); pnt.d.set(spr.data);
      return pnt.canvas(scale);
    }
    S.keyIcons = { red: sprCanvas(S.pickups.keyRed, 2), blue: sprCanvas(S.pickups.keyBlue, 2), yellow: sprCanvas(S.pickups.keyYellow, 2) };
    S.sprCanvas = sprCanvas;
  };
})();
