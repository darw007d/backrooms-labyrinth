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
  zone: () => [392, 587].forEach((f, i) => note(f, f, 0.9, { at: i * 0.2, gain: 0.12 })),
  emote: () => note(600, 900, 0.14, { type: 'triangle', gain: 0.12 }),
  giggle: (pan = 0) => { for (let i = 0; i < 6; i++) note(720 - i * 35 + Math.random() * 60, 560 - i * 30, 0.1, { type: 'triangle', at: i * 0.12, pan, gain: 0.16 }); },
  boo: () => { note(110, 330, 0.5, { type: 'sawtooth', gain: 0.3 }); note(165, 495, 0.5, { type: 'square', gain: 0.12 }); noise(0.4, { freq: 1200, gain: 0.3 }); },
  hello: (pan = 0) => { note(400, 620, 0.16, { type: 'triangle', pan }); note(620, 480, 0.25, { type: 'triangle', at: 0.18, pan }); },
  tiptoe: () => { for (let i = 0; i < 5; i++) noise(0.08, { freq: 200, gain: 0.3, at: i * 0.42, pan: i % 2 ? 0.4 : -0.4 }); },
  squeak: (pan = 0) => { for (let i = 0; i < 9; i++) note(1100, 1700, 0.07, { at: i * 0.16, gain: 0.09, pan }); },
  pop: (pan = 0) => { noise(0.12, { freq: 1800, gain: 0.3, pan }); note(900, 1800, 0.18, { at: 0.03, gain: 0.12, pan }); },
  party: (pan = 0) => [330, 392, 494, 392, 330, 392, 587, 494].forEach((f, i) => note(f, f, 0.16, { type: 'square', gain: 0.05, at: i * 0.17, pan })),
  whoosh: () => noise(1.1, { freq: 300, to: 1400, gain: 0.16, q: 2 }),
};
