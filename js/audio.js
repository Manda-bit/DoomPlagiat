// audio.js — Web Audio synthesis. No samples: every effect is built from
// oscillators and filtered noise at call time. Ambient zone loops are
// persistent node graphs crossfaded by gain.
'use strict';
(function () {
  var A = G.audio = { ctx: null, muted: false };
  var master, sfxBus, ambBus, noiseBuf;
  var amb = {}; // zone name -> gain node

  A.init = function () {
    if (A.ctx) { if (A.ctx.state === 'suspended') A.ctx.resume(); return; }
    var Ctor = window.AudioContext || window.webkitAudioContext;
    if (!Ctor) return; // no Web Audio: play silently
    var ctx;
    try { ctx = A.ctx = new Ctor(); } catch (err) { A.ctx = null; return; }
    master = ctx.createGain(); master.gain.value = 0.5; master.connect(ctx.destination);
    sfxBus = ctx.createGain(); sfxBus.connect(master);
    ambBus = ctx.createGain(); ambBus.gain.value = 0.6; ambBus.connect(master);

    // shared 2s noise buffer
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    var d = noiseBuf.getChannelData(0);
    for (var i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;

    buildAmbient();
  };

  // ---------------- low-level voices ---------------------------------------
  function env(node, t0, vol, a, dur, rel) {
    var g = A.ctx.createGain();
    g.gain.setValueAtTime(0, t0);
    g.gain.linearRampToValueAtTime(vol, t0 + a);
    g.gain.setValueAtTime(vol, t0 + Math.max(a, dur - rel));
    g.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
    node.connect(g);
    return g;
  }

  // frequency-swept oscillator voice
  function osc(type, f0, f1, dur, vol, dest, pan) {
    var ctx = A.ctx, t0 = ctx.currentTime;
    var o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(Math.max(1, f0), t0);
    o.frequency.exponentialRampToValueAtTime(Math.max(1, f1), t0 + dur);
    var g = env(o, t0, vol, 0.005, dur, dur * 0.6);
    connect(g, dest, pan);
    o.start(t0); o.stop(t0 + dur + 0.05);
  }

  // filtered noise burst
  function noise(dur, vol, type, f0, f1, q, dest, pan) {
    var ctx = A.ctx, t0 = ctx.currentTime;
    var src = ctx.createBufferSource();
    src.buffer = noiseBuf; src.loop = true;
    src.playbackRate.value = 0.7 + Math.random() * 0.6;
    var f = ctx.createBiquadFilter();
    f.type = type; f.Q.value = q || 1;
    f.frequency.setValueAtTime(f0, t0);
    f.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t0 + dur);
    src.connect(f);
    var g = env(f, t0, vol, 0.003, dur, dur * 0.5);
    connect(g, dest, pan);
    src.start(t0); src.stop(t0 + dur + 0.05);
  }

  function connect(node, dest, pan) {
    if (pan !== undefined && A.ctx.createStereoPanner) {
      var p = A.ctx.createStereoPanner();
      p.pan.value = G.clamp(pan, -1, 1);
      node.connect(p); p.connect(dest || sfxBus);
    } else node.connect(dest || sfxBus);
  }

  // ---------------- sfx catalog --------------------------------------------
  // Each entry receives (vol, pan) already attenuated for distance.
  var SFX = {
    // weapons
    swing: function (v, p) { noise(0.18, v * 0.5, 'bandpass', 1400, 300, 2, 0, p); },
    meleeHit: function (v, p) { noise(0.1, v, 'lowpass', 900, 200, 1, 0, p); osc('sine', 160, 60, 0.12, v * 0.7, 0, p); },
    pistol: function (v, p) { noise(0.13, v, 'lowpass', 2600, 400, 1, 0, p); osc('square', 900, 120, 0.06, v * 0.35, 0, p); },
    stinger: function (v, p) { osc('sawtooth', 1400, 180, 0.09, v * 0.5, 0, p); noise(0.05, v * 0.4, 'highpass', 3000, 5000, 1, 0, p); },
    shotgun: function (v, p) { noise(0.35, v, 'lowpass', 1800, 150, 1, 0, p); osc('sine', 130, 35, 0.3, v * 0.8, 0, p); },
    pump: function (v, p) { noise(0.06, v * 0.6, 'bandpass', 800, 500, 3, 0, p); setTimeout(function () { noise(0.06, v * 0.6, 'bandpass', 600, 900, 3, 0, p); }, 110); },
    rocketFire: function (v, p) { noise(0.5, v * 0.8, 'lowpass', 900, 3000, 1, 0, p); osc('sine', 90, 50, 0.3, v * 0.7, 0, p); },
    explosion: function (v, p) { noise(0.7, v, 'lowpass', 1400, 60, 1, 0, p); osc('sine', 90, 25, 0.65, v, 0, p); noise(0.25, v * 0.6, 'highpass', 2000, 800, 1, 0, p); },
    click: function (v, p) { noise(0.025, v * 0.7, 'highpass', 2500, 3000, 2, 0, p); },
    // world
    doorOpen: function (v, p) { osc('sawtooth', 70, 110, 0.5, v * 0.35, 0, p); noise(0.5, v * 0.25, 'bandpass', 300, 700, 2, 0, p); },
    doorClose: function (v, p) { osc('sawtooth', 110, 65, 0.45, v * 0.35, 0, p); setTimeout(function () { noise(0.08, v * 0.8, 'lowpass', 500, 120, 1, 0, p); }, 380); },
    doorLocked: function (v, p) { osc('square', 220, 220, 0.08, v * 0.4, 0, p); setTimeout(function () { osc('square', 160, 160, 0.12, v * 0.4, 0, p); }, 110); },
    hellDoor: function (v, p) { noise(0.7, v * 0.5, 'bandpass', 200, 90, 3, 0, p); osc('sawtooth', 55, 85, 0.7, v * 0.3, 0, p); },
    pushwall: function (v, p) { noise(0.9, v * 0.7, 'lowpass', 300, 100, 1, 0, p); osc('sine', 55, 40, 0.9, v * 0.5, 0, p); },
    secret: function (v) { [440, 554, 659, 880].forEach(function (f, i) { setTimeout(function () { osc('square', f, f, 0.12, v * 0.3); }, i * 90); }); },
    exitSwitch: function (v) { osc('square', 300, 150, 0.1, v * 0.5); setTimeout(function () { osc('square', 150, 80, 0.2, v * 0.5); }, 120); },
    // pickups
    pickup: function (v) { osc('square', 660, 660, 0.05, v * 0.3); setTimeout(function () { osc('square', 990, 990, 0.07, v * 0.3); }, 60); },
    pickupKey: function (v) { [523, 659, 784, 1047].forEach(function (f, i) { setTimeout(function () { osc('triangle', f, f, 0.1, v * 0.35); }, i * 70); }); },
    pickupWeapon: function (v) { osc('sawtooth', 110, 110, 0.35, v * 0.3); osc('sawtooth', 165, 165, 0.35, v * 0.3); osc('square', 220, 440, 0.2, v * 0.2); },
    pickupBig: function (v) { [392, 523, 659, 784, 1047].forEach(function (f, i) { setTimeout(function () { osc('triangle', f, f, 0.12, v * 0.35); }, i * 60); }); },
    // player
    hurt: function (v) { osc('sawtooth', 150, 85, 0.18, v * 0.5); noise(0.12, v * 0.4, 'bandpass', 500, 250, 2); },
    playerDie: function (v) { osc('sawtooth', 140, 40, 1.1, v * 0.6); noise(0.9, v * 0.4, 'lowpass', 600, 100, 1); },
    step: function (v) { noise(0.045, v * 0.25, 'lowpass', 400 + Math.random() * 150, 150, 1); },
    sizzle: function (v) { noise(0.15, v * 0.6, 'highpass', 1500, 3500, 1); osc('sawtooth', 90, 70, 0.1, v * 0.3); },
    // enemies: alert growl / pain / death per type
    rustGrowl: function (v, p) { osc('sawtooth', 75, 52, 0.6, v * 0.45, 0, p); noise(0.5, v * 0.2, 'bandpass', 250, 130, 2, 0, p); },
    watcherAlert: function (v, p) { osc('square', 800, 1600, 0.12, v * 0.3, 0, p); setTimeout(function () { osc('square', 1600, 700, 0.12, v * 0.3, 0, p); }, 130); },
    gnasherSnarl: function (v, p) { osc('sawtooth', 200, 110, 0.22, v * 0.5, 0, p); noise(0.2, v * 0.45, 'bandpass', 900, 350, 2, 0, p); },
    cultistChant: function (v, p) { osc('triangle', 220, 190, 0.4, v * 0.3, 0, p); noise(0.4, v * 0.25, 'highpass', 3000, 2000, 1, 0, p); },
    bulwarkHorn: function (v, p) { osc('sawtooth', 95, 95, 0.4, v * 0.4, 0, p); osc('sawtooth', 142, 142, 0.4, v * 0.3, 0, p); },
    bossRoar: function (v, p) { osc('sawtooth', 65, 38, 1.2, v * 0.7, 0, p); osc('sawtooth', 98, 55, 1.2, v * 0.5, 0, p); noise(1.0, v * 0.5, 'bandpass', 400, 120, 2, 0, p); },
    enemyPain: function (v, p) { osc('sawtooth', 260, 140, 0.1, v * 0.4, 0, p); },
    enemyDie: function (v, p) { osc('sawtooth', 190, 45, 0.5, v * 0.5, 0, p); noise(0.35, v * 0.4, 'lowpass', 800, 150, 1, 0, p); },
    fireballCast: function (v, p) { noise(0.25, v * 0.5, 'bandpass', 600, 1800, 2, 0, p); osc('sine', 300, 500, 0.2, v * 0.25, 0, p); },
    boltFire: function (v, p) { osc('square', 1100, 300, 0.1, v * 0.35, 0, p); },
    bulwarkShot: function (v, p) { noise(0.1, v * 0.8, 'lowpass', 2200, 350, 1, 0, p); }
  };

  // play a UI/player-local sound at full volume
  A.sfx = function (name, vol) {
    if (!A.ctx || A.muted || !SFX[name]) return;
    SFX[name](vol === undefined ? 1 : vol, 0);
  };

  // play a positional sound: volume falls off with distance, panned by angle
  A.at = function (name, x, y, baseVol) {
    if (!A.ctx || A.muted || !SFX[name] || !G.player) return;
    var pl = G.player;
    var d = G.dist(pl.x, pl.y, x, y);
    var vol = (baseVol === undefined ? 1 : baseVol) * G.clamp(1 - d / 22, 0, 1);
    if (vol <= 0.01) return;
    // pan: project direction to sound onto the camera-right vector
    var dx = x - pl.x, dy = y - pl.y, len = Math.sqrt(dx * dx + dy * dy) || 1;
    var pan = (dx / len) * pl.planeX + (dy / len) * pl.planeY; // planeX/Y is the right vector
    SFX[name](vol, G.clamp(pan * 1.4, -1, 1));
  };

  // ---------------- ambient zone loops -------------------------------------
  function buildAmbient() {
    var ctx = A.ctx;
    function zoneGain() {
      var g = ctx.createGain(); g.gain.value = 0; g.connect(ambBus); return g;
    }
    // TECH: machine-room hum — detuned saws through a dark lowpass + slow throb
    (function () {
      var g = amb.tech = zoneGain();
      var f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 220; f.connect(g);
      [55, 55.6, 110.3].forEach(function (fr, i) {
        var o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = fr;
        var og = ctx.createGain(); og.gain.value = i === 2 ? 0.05 : 0.14;
        o.connect(og); og.connect(f); o.start();
      });
      var lfo = ctx.createOscillator(); lfo.frequency.value = 0.13;
      var lg = ctx.createGain(); lg.gain.value = 60;
      lfo.connect(lg); lg.connect(f.frequency); lfo.start();
      // faint air hiss
      var n = ctx.createBufferSource(); n.buffer = noiseBuf; n.loop = true;
      var nf = ctx.createBiquadFilter(); nf.type = 'bandpass'; nf.frequency.value = 900; nf.Q.value = 0.6;
      var ng = ctx.createGain(); ng.gain.value = 0.015;
      n.connect(nf); nf.connect(ng); ng.connect(g); n.start();
    })();
    // HELL: abyssal drone — deep sine + dissonant pair + howling wind
    (function () {
      var g = amb.hell = zoneGain();
      var o1 = ctx.createOscillator(); o1.type = 'sine'; o1.frequency.value = 41;
      var g1 = ctx.createGain(); g1.gain.value = 0.22; o1.connect(g1); g1.connect(g); o1.start();
      [98, 103.8].forEach(function (fr) { // minor-second rub
        var o = ctx.createOscillator(); o.type = 'triangle'; o.frequency.value = fr;
        var og = ctx.createGain(); og.gain.value = 0.05; o.connect(og); og.connect(g); o.start();
      });
      var n = ctx.createBufferSource(); n.buffer = noiseBuf; n.loop = true; n.playbackRate.value = 0.4;
      var nf = ctx.createBiquadFilter(); nf.type = 'bandpass'; nf.frequency.value = 300; nf.Q.value = 1.5;
      var ng = ctx.createGain(); ng.gain.value = 0.06;
      var lfo = ctx.createOscillator(); lfo.frequency.value = 0.07;
      var lg = ctx.createGain(); lg.gain.value = 180;
      lfo.connect(lg); lg.connect(nf.frequency); lfo.start();
      n.connect(nf); nf.connect(ng); ng.connect(g); n.start();
    })();
  }

  var curZone = null;
  A.setZone = function (zone) { // 'tech' | 'hell' | null — crossfade 2s
    if (!A.ctx || zone === curZone) return;
    curZone = zone;
    var t = A.ctx.currentTime;
    for (var k in amb) amb[k].gain.setTargetAtTime(k === zone ? 0.5 : 0, t, 1.0);
  };
  A.stopAmbient = function () {
    curZone = null;
    if (!A.ctx) return;
    for (var k in amb) amb[k].gain.setTargetAtTime(0, A.ctx.currentTime, 0.3);
  };
})();
