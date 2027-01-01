// Every sound is synthesised here, so there are no audio files to load or license.
let ctx = null, master = null, volume = 0.6;

export function startAudio() {
  if (ctx) { ctx.resume(); return; } // always called from a tap, as Safari requires
  ctx = new AudioContext();
  // A compressor as a safety net: no sound can ever be painfully loud on headphones.
  const limiter = ctx.createDynamicsCompressor();
  limiter.threshold.value = -16;
  limiter.ratio.value = 20;
  limiter.attack.value = 0.002;
  master = ctx.createGain();
  master.gain.value = volume;
  master.connect(limiter).connect(ctx.destination);
  hum();
}
export function setVolume(v) { volume = v; if (master) master.gain.setTargetAtTime(v, ctx.currentTime, 0.05); }
export function pauseAudio() { ctx?.suspend(); }

function hum() {
  // The famous buzz of the fluorescent lights, kept very low.
  for (const [f, type, g] of [[100, 'sawtooth', 0.012], [200, 'square', 0.004], [50, 'sine', 0.03]]) {
    const o = ctx.createOscillator(), a = ctx.createGain();
    o.type = type; o.frequency.value = f; a.gain.value = g;
    o.connect(a).connect(master); o.start();
  }
}

// One note gliding from f0 to f1.
function note(f0, f1, dur, { type = 'sine', gain = 0.2, at = 0, pan = 0 } = {}) {
  if (!ctx) return;
  const t = ctx.currentTime + at;
  const o = ctx.createOscillator(), a = ctx.createGain(), p = ctx.createStereoPanner();
  o.type = type;
  o.frequency.setValueAtTime(f0, t);
  o.frequency.exponentialRampToValueAtTime(f1, t + dur);
  a.gain.setValueAtTime(0, t);
  a.gain.linearRampToValueAtTime(gain, t + 0.015);
  a.gain.exponentialRampToValueAtTime(0.0008, t + dur);
  p.pan.value = pan;
  o.connect(a).connect(p).connect(master);
  o.start(t); o.stop(t + dur + 0.02);
}

let noiseBuffer = null;
function noise(dur, { freq = 800, q = 1, gain = 0.2, at = 0, pan = 0, to = freq } = {}) {
  if (!ctx) return;
  if (!noiseBuffer) {
    noiseBuffer = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = noiseBuffer.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  const t = ctx.currentTime + at;
  const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), a = ctx.createGain(), p = ctx.createStereoPanner();
  s.buffer = noiseBuffer;
  f.type = 'bandpass'; f.Q.value = q;
  f.frequency.setValueAtTime(freq, t);
  f.frequency.exponentialRampToValueAtTime(to, t + dur);
  a.gain.setValueAtTime(gain, t);
  a.gain.exponentialRampToValueAtTime(0.0008, t + dur);
  p.pan.value = pan;
  s.connect(f).connect(a).connect(p).connect(master);
  s.start(t); s.stop(t + dur);
}

export const sounds = {
  step: () => noise(0.09, { freq: 260 + Math.random() * 80, gain: 0.1 }),
  jump: () => note(260, 520, 0.16, { type: 'triangle', gain: 0.12 }),
  found: () => [523, 659, 784, 1047].forEach((f, i) => note(f, f, 0.3, { type: 'triangle', at: i * 0.09 })),
  parchment: () => { noise(0.5, { freq: 3000, to: 1200, gain: 0.12 }); [440, 554, 659].forEach((f, i) => note(f, f, 0.4, { at: 0.2 + i * 0.12 })); },
  teddy: () => [523, 523, 659, 784, 659, 784, 1047].forEach((f, i) => note(f, f, 0.32, { type: 'triangle', at: i * 0.12 })),
  door: () => { noise(1.4, { freq: 140, to: 70, gain: 0.5 }); note(330, 494, 0.5, { at: 0.9 }); },
  locked: () => { note(180, 150, 0.15, { type: 'square', gain: 0.07 }); note(150, 120, 0.2, { type: 'square', gain: 0.07, at: 0.16 }); },
  pad: (i) => { const f = [523, 392, 659, 330][i]; note(f, f, 0.42, { type: 'triangle', gain: 0.24 }); note(f * 2, f * 2, 0.3, { gain: 0.06 }); },
  splash: () => { noise(0.55, { freq: 900, to: 260, gain: 0.5, q: 0.6 }); [0.12, 0.26, 0.38, 0.52].forEach((at, i) => note(260 + i * 90, 520 + i * 120, 0.1, { at, gain: 0.1 })); },
  boing: () => { note(160, 620, 0.3, { type: 'triangle', gain: 0.24 }); note(640, 420, 0.22, { type: 'triangle', gain: 0.1, at: 0.26 }); },
  bubble: () => { for (let i = 0; i < 7; i++) note(330 + i * 60, 520 + i * 80, 0.12, { at: i * 0.16, gain: 0.09 }); },
  oops: () => { note(300, 240, 0.18, { type: 'triangle', gain: 0.14 }); note(240, 200, 0.22, { type: 'triangle', gain: 0.12, at: 0.17 }); },
  zone: () => [392, 587].forEach((f, i) => note(f, f, 0.9, { at: i * 0.2, gain: 0.12 })),
  emote: () => note(600, 900, 0.14, { type: 'triangle', gain: 0.12 }),
  giggle: (pan = 0) => { for (let i = 0; i < 6; i++) note(720 - i * 35 + Math.random() * 60, 560 - i * 30, 0.1, { type: 'triangle', at: i * 0.12, pan, gain: 0.16 }); },
  // Startling through suddenness and pitch, not through volume: about as loud as finding a key.
  sting: (pan = 0) => {
    [[880, 610], [932, 640], [1319, 880]].forEach(([a, b]) => note(a, b, 0.6, { type: 'sawtooth', gain: 0.085, pan }));
    note(120, 42, 0.45, { gain: 0.35 });
    noise(0.3, { freq: 2400, to: 700, gain: 0.22, pan });
  },
  bang: (pan = 0) => { noise(0.16, { freq: 420, to: 160, gain: 0.55, q: 0.7, pan }); note(150, 55, 0.18, { gain: 0.3, pan }); },
  slam: (pan = 0) => { noise(0.12, { freq: 300, to: 140, gain: 0.4, q: 0.7, pan }); },
  knock: (pan = 0) => [0, 0.22, 0.44].forEach((at) => { noise(0.07, { freq: 330, gain: 0.45, at, pan }); note(190, 120, 0.08, { gain: 0.2, at, pan }); }),
  creak: (pan = 0) => { note(310, 520, 0.4, { type: 'sawtooth', gain: 0.04, pan }); note(520, 420, 0.2, { type: 'sawtooth', gain: 0.03, at: 0.4, pan }); },
  zip: (pan = 0) => noise(0.22, { freq: 900, to: 3200, gain: 0.14, q: 3, pan }),
  plop: (pan = 0) => note(330 + Math.random() * 200, 130, 0.09, { gain: 0.08, pan }),
  snicker: (pan = 0) => { for (let i = 0; i < 5; i++) note(240 - i * 14, 170 - i * 10, 0.11, { type: 'sawtooth', at: i * 0.14, gain: 0.08, pan }); },
  growl: (pan = 0) => { for (let i = 0; i < 9; i++) note(74 - i * 2, 58, 0.16, { type: 'sawtooth', at: i * 0.1, gain: 0.1, pan }); },
  patter: (pan = 0) => { for (let i = 0; i < 10; i++) noise(0.05, { freq: 420, gain: 0.3, at: i * 0.075, pan }); },
  hello: (pan = 0) => { note(400, 620, 0.16, { type: 'triangle', pan }); note(620, 480, 0.25, { type: 'triangle', at: 0.18, pan }); },
  tiptoe: () => { for (let i = 0; i < 5; i++) noise(0.08, { freq: 200, gain: 0.3, at: i * 0.42, pan: i % 2 ? 0.4 : -0.4 }); },
  squeak: (pan = 0) => { for (let i = 0; i < 9; i++) note(1100, 1700, 0.07, { at: i * 0.16, gain: 0.09, pan }); },
  pop: (pan = 0) => { noise(0.12, { freq: 1800, gain: 0.3, pan }); note(900, 1800, 0.18, { at: 0.03, gain: 0.12, pan }); },
  party: (pan = 0) => [330, 392, 494, 392, 330, 392, 587, 494].forEach((f, i) => note(f, f, 0.16, { type: 'square', gain: 0.05, at: i * 0.17, pan })),
  whoosh: () => noise(1.1, { freq: 300, to: 1400, gain: 0.16, q: 2 }),
};
