// util.js — shared namespace, seeded RNG, math helpers.
// Everything hangs off the single global `G` so the game runs from file://
// with plain <script> tags and no build step.
'use strict';
var G = window.G = {};

// Mulberry32 — tiny seeded PRNG so all procedural art is deterministic.
G.rng = function (seed) {
  var a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    var t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

G.clamp = function (v, lo, hi) { return v < lo ? lo : (v > hi ? hi : v); };
G.lerp = function (a, b, t) { return a + (b - a) * t; };
G.dist2 = function (ax, ay, bx, by) { var dx = bx - ax, dy = by - ay; return dx * dx + dy * dy; };
G.dist = function (ax, ay, bx, by) { return Math.sqrt(G.dist2(ax, ay, bx, by)); };

// Normalize an angle to (-PI, PI].
G.angDiff = function (a, b) {
  var d = a - b;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
};

// Pack RGB(A) into the little-endian 0xAABBGGRR format used by ImageData
// when viewed through a Uint32Array.
G.px = function (r, g, b, a) {
  if (a === undefined) a = 255;
  return ((a << 24) | (b << 16) | (g << 8) | r) >>> 0;
};

// Scale the RGB channels of a packed pixel by s (0..1), keeping alpha.
G.shadePx = function (p, s) {
  var r = (p & 255) * s, g = ((p >> 8) & 255) * s, b = ((p >> 16) & 255) * s;
  return ((p & 0xFF000000) | (b << 16) | (g << 8) | r) >>> 0;
};

// Like shadePx but safe for s > 1 (brightening): clamps each channel.
G.shadePxC = function (p, s) {
  var r = Math.min(255, (p & 255) * s), g = Math.min(255, ((p >> 8) & 255) * s), b = Math.min(255, ((p >> 16) & 255) * s);
  return ((p & 0xFF000000) | (b << 16) | (g << 8) | r) >>> 0;
};

G.mkCanvas = function (w, h) {
  var c = document.createElement('canvas');
  c.width = w; c.height = h;
  return c;
};

// Small helper for one-shot timers stored on objects.
G.now = function () { return performance.now() / 1000; };
