// renderer.js — the raycasting engine.
//
//  * Walls: one DDA ray per screen column (Lodev-style). Sliding doors are
//    thin walls at the cell mid-plane; the open fraction shifts the texture
//    and lets rays (and later the player) pass through the gap.
//  * Floors/ceilings: per-row "floor casting" — for each screen row below or
//    above the horizon we know the world-space distance, walk across the row
//    sampling the per-tile flat texture. Sky tiles sample the skybox instead.
//  * Sprites: gathered, sorted back-to-front by camera depth, drawn column
//    by column against the wall z-buffer for correct occlusion.
//  * Performance: everything writes into a Uint32 pixel buffer; internal
//    resolution steps down when the frame budget is exceeded and back up
//    when there is headroom.
'use strict';
(function () {
  var R = G.renderer = {};
  var BASE_W = 640, BASE_H = 336; // 640x336 scales exactly 1.5x to the 960x504 view
  var RES_STEPS = [640, 520, 420, 320];
  var FOG = 15;          // distance where fog bottoms out
  var FOG_MIN = 0.06;

  var W, H, buf, img, u32, zbuf, bufCanvas, bufCtx, skyCols;
  var resIndex = 0, emaFrame = 12, resCooldown = 0;

  R.init = function () {
    bufCanvas = G.mkCanvas(BASE_W, BASE_H);
    bufCtx = bufCanvas.getContext('2d');
    setRes(0);
  };

  function setRes(i) {
    resIndex = i;
    W = RES_STEPS[i]; H = BASE_H;
    bufCanvas.width = W; bufCanvas.height = H;
    img = bufCtx.createImageData(W, H);
    u32 = new Uint32Array(img.data.buffer);
    zbuf = new Float32Array(W);
    skyCols = new Int32Array(W);
  }

  // graceful degradation: EMA of frame time nudges resolution up/down
  R.tunePerf = function (frameMs) {
    emaFrame = emaFrame * 0.95 + frameMs * 0.05;
    resCooldown -= frameMs;
    if (resCooldown > 0) return;
    if (emaFrame > 17 && resIndex < RES_STEPS.length - 1) { setRes(resIndex + 1); resCooldown = 1500; }
    else if (emaFrame < 11 && resIndex > 0) { setRes(resIndex - 1); resCooldown = 2500; }
  };

  R.render = function (time) {
    var pl = G.player, m = G.map, tex = G.tex;
    var posX = pl.x, posY = pl.y;
    var dirX = pl.dirX, dirY = pl.dirY, planeX = pl.planeX, planeY = pl.planeY;
    var horizon = (H / 2 + pl.pitch + pl.bob) | 0;
    horizon = G.clamp(horizon, 40, H - 40);
    var camH = 0.5 - pl.deathLerp * 0.32;             // camera sinks on death
    var lavaPulse = 0.85 + 0.15 * Math.sin(time * 3); // lava glow throb

    // ---------- per-column sky texture x (angle-based, wraps seamlessly) ---
    var sky = tex.sky;
    for (var sx = 0; sx < W; sx++) {
      var cx = 2 * sx / W - 1;
      var ang = Math.atan2(dirY + planeY * cx, dirX + planeX * cx);
      skyCols[sx] = ((ang / (Math.PI * 2) + 1) * sky.w | 0) % sky.w;
    }

    // ---------- flats: ceilings above horizon, floors below -----------------
    var floors = m.floors, mw = m.W;
    var rdx0 = dirX - planeX, rdy0 = dirY - planeY;
    var rdx1 = dirX + planeX, rdy1 = dirY + planeY;
    for (var y = 0; y < H; y++) {
      var isFloor = y > horizon;
      var p = isFloor ? (y - horizon) : (horizon - y);
      if (p === 0) p = 1;
      var rowDist = (isFloor ? camH : (1 - camH)) * H / p;
      var shade = G.clamp(1 - rowDist / FOG, FOG_MIN, 1);
      var fx = posX + rowDist * rdx0, fy = posY + rowDist * rdy0;
      var stepX = rowDist * (rdx1 - rdx0) / W, stepY = rowDist * (rdy1 - rdy0) / W;
      var rowOff = y * W;
      var skyRow = G.clamp(y - horizon + sky.h, 0, sky.h - 1) * sky.w;
      for (var x = 0; x < W; x++) {
        var tx = fx | 0, ty = fy | 0;
        var ft = (tx >= 0 && ty >= 0 && tx < mw && ty < mw) ? floors[ty * mw + tx] : 0;
        var pxl;
        if (!isFloor && G.map.floorInfo[ft].sky) {
          pxl = sky.data[skyRow + skyCols[x]];            // open sky
        } else {
          var t = isFloor ? tex.floors[ft] : tex.ceils[G.map.floorInfo[ft].zone === 'hell' ? 1 : 0];
          var u = (fx * 64) & 63, v = (fy * 64) & 63;
          pxl = t.data[v * 64 + u];
          var s = shade;
          if (ft === 2 && isFloor) s = Math.min(1, shade + 0.45) * lavaPulse; // lava self-glow
          pxl = G.shadePx(pxl, s);
        }
        u32[rowOff + x] = pxl;
        fx += stepX; fy += stepY;
      }
    }

    // ---------- walls: DDA per column ---------------------------------------
    for (var col = 0; col < W; col++) {
      var camX = 2 * col / W - 1;
      var rayDx = dirX + planeX * camX, rayDy = dirY + planeY * camX;
      var mapX = posX | 0, mapY = posY | 0;
      var ddx = Math.abs(1 / (rayDx || 1e-9)), ddy = Math.abs(1 / (rayDy || 1e-9));
      var stpX = rayDx < 0 ? -1 : 1, stpY = rayDy < 0 ? -1 : 1;
      var sideX = rayDx < 0 ? (posX - mapX) * ddx : (mapX + 1 - posX) * ddx;
      var sideY = rayDy < 0 ? (posY - mapY) * ddy : (mapY + 1 - posY) * ddy;
      var side = 0, perp = 0, texId = 0, wallX = 0, hit = false;

      for (var it = 0; it < 96 && !hit; it++) {
        if (sideX < sideY) { sideX += ddx; mapX += stpX; side = 0; }
        else { sideY += ddy; mapY += stpY; side = 1; }
        var w = m.wallAt(mapX, mapY);
        if (!w) continue;
        var door = m.doorAt(mapX, mapY);
        if (door) {
          // door slab sits at the cell mid-plane along the entry axis
          if (side === 0) {
            var dMid = sideX - ddx * 0.5;
            if (dMid >= sideY) continue;                  // exits cell first
            var hy = posY + dMid * rayDy, frac0 = hy - Math.floor(hy);
            if (frac0 > 1 - door.open) continue;          // through the gap
            perp = dMid; wallX = frac0 + door.open; texId = door.tex; hit = true;
          } else {
            var dMid2 = sideY - ddy * 0.5;
            if (dMid2 >= sideX) continue;
            var hx = posX + dMid2 * rayDx, frac1 = hx - Math.floor(hx);
            if (frac1 > 1 - door.open) continue;
            perp = dMid2; wallX = frac1 + door.open; texId = door.tex; hit = true;
          }
        } else {
          if (side === 0) { perp = sideX - ddx; wallX = posY + perp * rayDy; }
          else { perp = sideY - ddy; wallX = posX + perp * rayDx; }
          wallX -= Math.floor(wallX);
          texId = w; hit = true;
        }
      }
      if (!hit) { zbuf[col] = 999; continue; }
      zbuf[col] = perp;

      var t2 = tex.walls[texId];
      var texX = (wallX * 64) | 0;
      if ((side === 0 && rayDx > 0) || (side === 1 && rayDy < 0)) texX = 63 - texX; // unmirror
      var lineH = (H / perp) | 0;
      var y0 = horizon - lineH * (1 - camH) | 0;
      var y1 = horizon + lineH * camH | 0;
      var dStart = Math.max(0, y0), dEnd = Math.min(H - 1, y1);
      var texStep = 64 / (y1 - y0 + 1);
      var texPos = (dStart - y0) * texStep;
      // fog + classic N/S vs E/W face shading
      var sh = G.clamp(1 - perp / FOG, FOG_MIN, 1) * (side === 1 ? 0.75 : 1);
      var colOff = texX;
      for (var yy = dStart; yy <= dEnd; yy++) {
        var ty2 = texPos & 63; texPos += texStep;
        u32[yy * W + col] = G.shadePx(t2.data[ty2 * 64 + colOff], sh);
      }
    }

    // ---------- sprites: gather, sort far-to-near, draw with z-test ---------
    var list = [];
    var invDet = 1 / (planeX * dirY - dirX * planeY);
    function push(x2, y2, spr, hFrac, zOff, shadeMul) {
      var rx = x2 - posX, ry = y2 - posY;
      var tX = invDet * (dirY * rx - dirX * ry);
      var tY = invDet * (-planeY * rx + planeX * ry);
      if (tY < 0.08) return;
      list.push({ tX: tX, tY: tY, spr: spr, hFrac: hFrac, zOff: zOff || 0, sm: shadeMul || 1 });
    }

    var i, e;
    for (i = 0; i < m.pickups.length; i++) {
      var pk = m.pickups[i], ps = G.pickupSprite(pk.type);
      push(pk.x, pk.y, ps, 0.28, 0.02 + Math.sin(time * 2.5 + i) * 0.02, 1);
    }
    for (i = 0; i < m.decors.length; i++) {
      var dc = m.decors[i], dspr = G.sprites.decor[dc.kind];
      push(dc.x, dc.y, dspr, dc.kind === 'gore' ? 0.12 : (dc.kind === 'torch' ? 0.75 : 0.9), 0, dc.kind === 'torch' ? 1.6 : 1);
    }
    for (i = 0; i < G.enemies.length; i++) {
      e = G.enemies[i];
      var pack = e.spr, hF = e.def.sprH, sprD;
      if (e.state === 'dead') {
        if (e.deadT < 0.45) { sprD = pack.base; hF = e.def.sprH * G.lerp(1, 0.3, e.deadT / 0.45); }
        else { sprD = pack.corpse; hF = e.def.sprH * 0.28; }
      } else {
        sprD = e.painT > 0 ? pack.pain : pack.base;
        // 2-frame walk wobble: squash slightly on a timer while moving
        if (e.state === 'chase' && (time * 5 + i) % 1 > 0.5) hF *= 0.94;
      }
      push(e.x, e.y, sprD, hF, (e.def.fly && e.state !== 'dead') ? 0.28 : 0, 1);
    }
    for (i = 0; i < G.projectiles.length; i++) {
      var pr = G.projectiles[i];
      push(pr.x, pr.y, pr.spr, pr.scale * 0.5, 0.32, 2); // glowing: ignore fog
    }
    for (i = 0; i < G.effects.length; i++) {
      var fx2 = G.effects[i];
      var stage = Math.min(2, fx2.t / 0.15 | 0);
      push(fx2.x, fx2.y, G.sprites.boom[stage], 0.55 + stage * 0.15, 0.2, 2.2);
    }

    list.sort(function (a, b) { return b.tY - a.tY; });

    for (i = 0; i < list.length; i++) {
      var s2 = list[i], spr = s2.spr;
      var sprH2 = H * s2.hFrac / s2.tY;
      var sprW = sprH2 * (spr.w / spr.h);
      var scrX = (W / 2) * (1 + s2.tX / s2.tY);
      var bottom = horizon + (camH * H - s2.zOff * H) / s2.tY;
      var top = bottom - sprH2;
      var x0 = Math.max(0, scrX - sprW / 2 | 0), x1 = Math.min(W - 1, scrX + sprW / 2 | 0);
      var yA = Math.max(0, top | 0), yB = Math.min(H - 1, bottom | 0);
      if (x1 < x0 || yB < yA) continue;
      var shS = Math.min(1.4, G.clamp(1 - s2.tY / FOG, FOG_MIN, 1) * s2.sm);
      for (var xx = x0; xx <= x1; xx++) {
        if (s2.tY >= zbuf[xx]) continue;                  // wall in front
        var u2 = ((xx - (scrX - sprW / 2)) / sprW * spr.w) | 0;
        if (u2 < 0 || u2 >= spr.w) continue;
        for (var yy2 = yA; yy2 <= yB; yy2++) {
          var v2 = ((yy2 - top) / sprH2 * spr.h) | 0;
          var p2 = spr.data[v2 * spr.w + u2];
          if (!(p2 >>> 24)) continue;                     // transparent
          u32[yy2 * W + xx] = shS === 1 ? p2 : G.shadePxC(p2, shS);
        }
      }
    }

    bufCtx.putImageData(img, 0, 0);
    return bufCanvas;
  };
})();
