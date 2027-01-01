// Jumping courses: halls full of water with things to jump on, behind wave pictures on the walls.
//
// A course is a place of its own, outside the labyrinth. Whoever goes in stays at the picture as far as the
// labyrinth and every save are concerned, so a course cannot block a way, move a wall or lose anybody.
// Like the gates, the pictures are not stored but worked out from the walls, so that labyrinths saved earlier
// have them too. Do not change placePortals in a way that moves them.
//
// Each browser plays its own run: two friends see each other, but nobody can sink the stone another stands on.
import { GRAVITY, JUMP_SPEED } from './game.js';
import { DIRS, rng } from './world.js';

export const COURSE_COUNT = 6;
export const PORTAL_COUNT = 18;
export const PORTAL_DIST = 3.2;
export const HALL = 11; // metres from the middle of a hall to its side walls
export const WATER = -1.1;

// Kept in an explorer's list of finds, between the solved gates and the worn hat.
const DONE = 25_000;
export const hasDone = (found, course, level) => found.has(DONE + course * 3 + level);
export const markDone = (found, course, level) => found.add(DONE + course * 3 + level);
export const isCleared = (found, course) => [0, 1, 2].some((l) => hasDone(found, course, l));
export const courseHat = (course) => 100 + course; // the gates' hats are 0 to 31
export const isCourseHat = (id) => Number.isInteger(id) && id >= 100 && id < 100 + COURSE_COUNT;

// --- The six courses -------------------------------------------------------------
//
// Kinds: island and rock stand still, raft floats about, pad sinks a moment after you step on it, spring throws
// you up, block comes and goes, beam is long and narrow. `y` is the top. Discs have r, boxes hx and hz.
// The way goes towards -z, and the order of the list is the order of the way.

function build(list) {
  const out = [];
  for (const [kind, o] of list) {
    const p = { kind, r: 0, y: 0, x: 0, ...o };
    if (kind === 'beam' || kind === 'block') { p.hx ??= kind === 'beam' ? 0.45 : 1.15; p.hz ??= kind === 'beam' ? 3 : 1.15; }
    const reach = p.hz ?? p.r, last = out.at(-1);
    if (last) {
      // `gap`: metres of water to jump over.
      const d = p.gap + reach + (last.hz ?? last.r), dx = p.x - last.x;
      p.z = last.z - Math.sqrt(Math.max(1, d * d - dx * dx));
    } else p.z = 0;
    p.i = out.length;
    out.push(p);
  }
  out.at(-1).goal = true;
  return out;
}
const island = (gap, x = 0, o = {}) => ['island', { gap, x, r: 3, ...o }];
const rock = (gap, x, o = {}) => ['rock', { gap, x, r: 1.15, ...o }];
const raft = (gap, x, move, o = {}) => ['raft', { gap, x, r: 1.5, move, ...o }];
const pad = (gap, x, o = {}) => ['pad', { gap, x, r: 1.2, ...o }];
const spring = (gap, x, o = {}) => ['spring', { gap, x, r: 1.3, boost: 8.8, ...o }];
const block = (gap, x, phase, o = {}) => ['block', { gap, x, phase, period: 4, ...o }];
const beam = (gap, x, o = {}) => ['beam', { gap, x, ...o }];
const spin = (speed, arm = 2.3) => ({ r: 3.6, sweep: { speed, arm } });

export const COURSES = [
  { zone: 1, parts: build([ // Stepping stones
    island(0), rock(1, 0), rock(1.2, 1.6), rock(1.3, 0), rock(1.4, -1.8), rock(1.5, -0.4, { y: 0.3 }), island(1.4, 1),
    rock(1.6, 3), rock(1.7, 1.2), rock(1.7, -0.8, { y: 0.35 }), beam(1.3, -1.2, { y: 0.35 }), rock(1.5, -1.2),
    rock(1.8, -3.2), rock(1.9, -1.2), rock(2, 1.2, { r: 1 }), rock(2.1, 0, { r: 1 }), island(1.8, 0, { r: 3.6 })]) },
  { zone: 3, parts: build([ // Floating logs and turning rafts
    island(0), rock(1.1, 0), raft(1.2, 0, { dx: 2.2, period: 7 }), rock(1.3, 0), raft(1.3, 1, { dz: 0.8, dx: 1.6, period: 6 }),
    raft(1.6, 0, { dx: -2.4, period: 7 }), island(1.5, 0), raft(1.7, 0, { dx: 3, period: 7 }), raft(1.7, 0, { dx: -3, period: 7 }),
    rock(1.6, 0), raft(1.4, 0, { ring: 1.7, period: 8 }, { y: 0.1 }), rock(1.7, 0), raft(1.6, 0, { dy: 1.1, period: 5 }, { y: 1.1 }),
    rock(1.6, 0, { y: 1.6 }), raft(1.7, 0, { dx: 3, period: 6 }, { y: 1.2, r: 1.3 }), island(1.6, 0, { r: 3.6 })]) },
  { zone: 2, parts: build([ // Sinking cakes
    island(0), pad(1.1, 0), rock(1.1, 0), pad(1.3, 1.4), pad(1.3, -0.2), rock(1.3, -1.6), pad(1.5, 0), pad(1.5, 1.7), pad(1.5, 0.2), island(1.4, 0),
    pad(1.6, -1.8), pad(1.7, 0, { y: 0.3 }), pad(1.6, 1.8, { y: 0.6 }), rock(1.5, 0.4, { y: 0.8 }), pad(1.8, -1.4, { y: 0.6 }), pad(1.8, 0.4, { y: 0.4 }),
    pad(1.9, 2), pad(1.8, 0.2), island(1.7, 0, { r: 3.6 })]) },
  { zone: 3, parts: build([ // Bouncy mushrooms, up and up, and a big jump down
    island(0), spring(1.2, 0), rock(1.4, 0, { y: 1.5, r: 1.5 }), spring(1.2, 1.4, { y: 1.3 }), rock(1.4, 0, { y: 3, r: 1.5 }), rock(1.4, -1.8, { y: 3.3 }),
    island(1.4, 0, { y: 3.2, r: 2.6 }), spring(1.3, 0, { y: 3 }), spring(1.7, -1.6, { y: 3.8 }), rock(1.6, 0, { y: 5.4, r: 1.5 }),
    beam(1.1, 0, { y: 5.4, hx: 0.5 }), spring(1.3, 0, { y: 5.2 }), rock(1.6, 1.4, { y: 7, r: 1.6 }), rock(1.3, 0, { y: 5, r: 1.8 }), rock(1.3, -1, { y: 2.8, r: 1.9 }),
    island(1.4, 0, { r: 4 })]) },
  { zone: 4, parts: build([ // Lights that come and go
    island(0), block(1, 0, 0), rock(1, 0), block(1.2, 1, 0), block(1.2, -0.4, 0.5), rock(1.2, 0), block(1.3, -1.6, 0), block(1.3, 0, 0.5), block(1.3, 1.6, 0),
    island(1.3, 0), beam(1.2, 1), block(1.3, 0, 0, { y: 0.3 }), block(1.4, -1.6, 0.5, { y: 0.6 }), rock(1.3, -0.4, { y: 0.8 }), block(1.5, 1.2, 0, { y: 0.8 }),
    block(1.5, -0.6, 0.5, { y: 0.6 }), block(1.5, 1, 0, { y: 0.4 }), island(1.5, 0, { r: 3.6 })]) },
  { zone: 0, parts: build([ // A bit of everything, and turning brooms to jump over
    island(0), rock(1.3, 1), pad(1.4, -0.6), raft(1.4, 0, { dx: 2.2, period: 7 }), island(1.4, 0, spin(0.9)), rock(1.5, 0), block(1.4, 1.2, 0), block(1.4, -0.4, 0.5),
    island(1.3, 0), spring(1.3, 0), rock(1.6, 0, { y: 1.8, r: 1.5 }), beam(1.2, 0, { y: 1.8 }), raft(1.5, 0, { dx: 2.6, period: 7 }, { y: 1.5 }),
    pad(1.5, 1.4, { y: 1.2 }), pad(1.6, -0.4, { y: 0.8 }), rock(1.4, 0, { y: 0.4 }), island(1.4, 0, spin(1.2)), rock(1.7, 1.6), spring(1.5, 0), island(1.8, 0, { y: 1.2, r: 3.6 })]) },
];
export const lengthOf = (c) => -COURSES[c].parts.at(-1).z;

// --- What a level of help does -----------------------------------------------------
// aim: a jump flies to the next thing to stand on, and nobody walks off an edge by accident.
const HELP = [
  { aim: true, pace: 0.7, jump: 5.6, grow: 0.4, late: 0.25, sink: 2, duty: 0.8, back: ['island', 'rock', 'raft', 'beam'], offer: 2 },
  { aim: false, pace: 0.85, jump: 5.4, grow: 0.35, late: 0.18, sink: 1.5, duty: 0.7, back: ['island', 'rock', 'beam'], offer: 2 },
  { aim: false, pace: 1, jump: JUMP_SPEED, grow: 0.2, late: 0.1, sink: 0.9, duty: 0.6, back: ['island'], offer: 4 },
];
const STEP = 0.35; // metres one can walk up without jumping
const SINK_BACK = 3; // seconds until a sunken pad is up again
const FLIGHT = 9; // metres a second, at most, for a jump that aims

const reachOf = (p) => p.hz ? Math.max(p.hx, p.hz) : p.r;

// One explorer's run through a course. Everything about it is here, without any graphics, so that tests can play it.
export class Run {
  constructor(course, level = 0, at = 0) {
    this.course = course;
    this.parts = COURSES[course].parts;
    this.level = level;
    this.t = 0; // the course's own clock: it stands still while the player has paused
    this.sunk = new Map(); // pad -> when it was stepped on
    this.falls = 0;
    this.far = at;
    this.events = [];
    this.place(at);
  }

  get help() { return HELP[this.level]; }

  // Where a part is at time t: [x, top, z].
  at(p, t = this.t) {
    let { x, y, z } = p;
    const m = p.move;
    if (m) {
      const a = (t / m.period) * Math.PI * 2;
      if (m.ring) { x += Math.cos(a) * m.ring; z += Math.sin(a) * m.ring; } else {
        x += Math.sin(a) * (m.dx ?? 0); y += Math.sin(a) * (m.dy ?? 0); z += Math.sin(a) * (m.dz ?? 0);
      }
    }
    return [x, y - this.sinking(p, t), z];
  }

  sinking(p, t = this.t) {
    const since = this.sunk.get(p.i);
    if (since === undefined) return 0;
    const wet = (t - since) / this.help.pace - this.help.sink;
    return wet < 0 ? 0 : Math.min(2.2, wet * 1.6);
  }

  // Blocks are there for a part of every round. Returns 0 (gone), 1 (there) or 2 (about to go).
  there(p, t = this.t) {
    if (p.kind !== 'block') return 1;
    const f = (t / p.period + p.phase) % 1, { duty } = this.help;
    return f > duty ? 0 : f > duty - 0.15 ? 2 : 1;
  }

  // How far outside the edge of a part a point is; negative inside.
  outside(p, x, z, t = this.t) {
    const [X, , Z] = this.at(p, t);
    if (!p.hz) return Math.hypot(x - X, z - Z) - p.r;
    const dx = Math.abs(x - X) - p.hx, dz = Math.abs(z - Z) - p.hz;
    return dx > 0 && dz > 0 ? Math.hypot(dx, dz) : Math.max(dx, dz);
  }

  // The angle of a turning broom.
  broom(p, t = this.t) { return t * p.sweep.speed; }

  // Stand in the middle of a part (beside the turning broom's post), looking along the way.
  place(i) {
    const p = this.parts[i], [x, y, z] = this.at(p);
    this.sunk.delete(i);
    Object.assign(this, { x, y, z: z + (p.r > 2.5 ? p.r * 0.72 : 0), vy: 0, on: i, last: i, base: i, left: 0, pressed: 9, target: null, knocked: 0, wet: 0, ride: null });
    const n = this.parts[i + 1] ?? p, [nx, , nz] = this.at(n);
    this.face = n === p ? 0 : Math.atan2(-(nx - this.x), -(nz - this.z));
  }

  jump() { this.pressed = 0; }

  // A friendly bubble carries you to the next safe place, for whoever is stuck.
  get stuck() { return this.falls >= this.help.offer && !this.ride; }
  bubble() {
    let to = this.base + 1;
    while (!['island', 'rock'].includes(this.parts[to].kind)) to++;
    this.ride = { from: [this.x, Math.max(this.y, 0), this.z], to, age: 0 };
    this.on = -1; this.wet = 0; this.falls = 0;
  }

  // The thing a jump towards (dx, dz) would reach, for the level that aims.
  aim(dx, dz, up = this.help.jump) {
    let best = null, score = Infinity;
    for (const p of this.parts) {
      if (p.i === this.on || Math.abs(p.i - this.last) > 2) continue;
      const fl = this.flight(p, up);
      if (!fl) continue;
      const along = (fl.dx * dx + fl.dz * dz) / (Math.hypot(fl.dx, fl.dz) || 1);
      if (along < 0.55) continue;
      const s = Math.hypot(fl.dx, fl.dz) * (1.6 - along) + (p.i > this.last ? 0 : 1);
      if (s < score) { score = s; best = p; }
    }
    return best;
  }

  // Can a jump with upward speed `up` get to part p? Where it would land, and how long it takes.
  flight(p, up) {
    const top = this.at(p)[1];
    const d = up * up - 2 * GRAVITY * (top - this.y);
    if (d < 0) return null;
    const time = (up + Math.sqrt(d)) / GRAVITY, t = this.t + time * this.help.pace;
    if (!this.there(p, t)) return null;
    const [X, , Z] = this.at(p, t);
    // To the nearest point well inside it.
    let gx = X, gz = Z;
    if (p.hz) gz = Math.max(Z - p.hz + 0.6, Math.min(Z + p.hz - 0.6, this.z));
    else if (p.r > 1.6) {
      const far = Math.hypot(this.x - X, this.z - Z) || 1, k = Math.min(1, (p.r - 1) / far);
      gx = X + (this.x - X) * k; gz = Z + (this.z - Z) * k;
    }
    const dx = gx - this.x, dz = gz - this.z;
    return Math.hypot(dx, dz) / time > FLIGHT ? null : { dx, dz, time };
  }

  // (vx, vz): where the player wants to go, in metres a second.
  step(dt, vx, vz) {
    for (let left = dt; left > 1e-6; left -= 1 / 60) this.small(Math.min(left, 1 / 60), vx, vz);
  }

  small(dt, vx, vz) {
    const { help } = this;
    const before = this.on >= 0 ? this.at(this.parts[this.on]) : null;
    this.t += dt * help.pace;
    this.pressed += dt;
    if (this.ride) { this.float(dt); return; }
    if (this.wet) {
      this.wet += dt;
      this.y = Math.max(WATER - 1, this.y - dt * 1.5);
      if (this.wet > 0.9) { this.place(this.base); this.events.push('back'); }
      return;
    }
    for (const [i, since] of this.sunk) if ((this.t - since) / help.pace > help.sink + SINK_BACK && i !== this.on) this.sunk.delete(i);

    let on = this.on >= 0 ? this.parts[this.on] : null;
    if (on) { // carried along
      const now = this.at(on);
      this.x += now[0] - before[0]; this.y = now[1]; this.z += now[2] - before[2];
      if (!this.there(on) || this.sinking(on) > 1.3) { this.on = -1; on = null; this.left = 9; }
    } else this.left += dt;

    // Jump, also just after an edge or just before landing.
    if (this.pressed < 0.16 && (on || (this.left < help.late && this.vy <= 0)) && !this.knocked) this.leap(help.jump, vx, vz);

    if (this.knocked > 0) { this.knocked = Math.max(0, this.knocked - dt); [vx, vz] = this.push; }
    const air = this.on < 0;
    if (air && this.target !== null && !this.knocked) {
      // Steer so that the jump ends in the right place, wherever that has floated to. Pulling back hard cancels it.
      const p = this.parts[this.target], f = this.flight(p, this.vy);
      if (f && f.time > 0.02) { const k = Math.min(1, FLIGHT / (Math.hypot(f.dx, f.dz) / f.time || 1)); vx = (f.dx / f.time) * k; vz = (f.dz / f.time) * k; }
    }
    let x = this.x + vx * dt, z = this.z + vz * dt;
    if (!air && !this.knocked) {
      const p = this.parts[this.on];
      if (this.outside(p, x, z) > 0.1) {
        // Onto something that touches it, or off the edge.
        const next = this.parts.find((q) => q !== p && this.there(q) && this.outside(q, x, z) <= 0.1 && Math.abs(this.at(q)[1] - this.y) <= STEP);
        if (next) this.land(next);
        else if (help.aim) { if (this.outside(p, x, this.z) <= 0.1) z = this.z; else if (this.outside(p, this.x, z) <= 0.1) x = this.x; else { x = this.x; z = this.z; } }
        else if (this.outside(p, x, z) > help.grow) { this.on = -1; this.left = 0; this.vy = 0; }
      }
    }
    this.x = Math.max(-HALL + 0.5, Math.min(HALL - 0.5, x));
    this.z = z;

    if (this.on < 0) {
      const was = this.y;
      this.y += this.vy * dt; this.vy -= GRAVITY * dt;
      for (const p of this.parts) {
        if (!this.there(p)) continue;
        const top = this.at(p)[1], out = this.outside(p, this.x, this.z);
        if (this.vy <= 0 && was >= top - 0.12 && this.y <= top && out <= help.grow) { this.land(p); if (this.on < 0) this.leap(p.boost, vx, vz); break; }
        // Bump into its side rather than see it from inside.
        if (out < 0.3 && this.y < top - STEP && this.y + 1.6 > top - 0.5 && this.target !== p.i) {
          const [X, , Z] = this.at(p), d = Math.hypot(this.x - X, this.z - Z) || 1;
          this.x += ((this.x - X) / d) * (0.3 - out); this.z += ((this.z - Z) / d) * (0.3 - out);
        }
      }
      if (this.y < WATER) { this.wet = dt; this.falls++; this.target = null; this.knocked = 0; this.events.push('splash'); }
    }
    this.brush(dt);
  }

  // A turning broom sweeps away whoever does not jump over it.
  brush() {
    const p = this.parts[this.on < 0 ? this.last : this.on];
    if (!p.sweep || this.knocked || this.wet) return;
    const [X, Y, Z] = this.at(p), a = this.broom(p), dx = this.x - X, dz = this.z - Z;
    if (this.y - Y > 0.45) return;
    const along = dx * Math.cos(a) + dz * Math.sin(a), off = -dx * Math.sin(a) + dz * Math.cos(a);
    if (Math.abs(along) > p.sweep.arm + 0.2 || Math.abs(off) > 0.4) return;
    const d = Math.hypot(dx, dz) || 1, turn = Math.sign(along) * Math.sign(p.sweep.speed);
    const hard = this.help.aim ? 2 : 4.5;
    this.push = [-Math.sin(a) * turn * 2 + (dx / d) * hard, Math.cos(a) * turn * 2 + (dz / d) * hard];
    this.knocked = 0.55; this.on = -1; this.left = 9; this.vy = 4; this.target = null;
    this.falls++; // the bubble is also for whoever cannot get past it
    this.events.push('swept');
  }

  leap(up, vx, vz) {
    const len = Math.hypot(vx, vz);
    const [dx, dz] = len > 0.3 ? [vx / len, vz / len] : [-Math.sin(this.face), -Math.cos(this.face)];
    if (this.help.aim) {
      const from = this.on >= 0 ? this.on : this.last, big = reachOf(this.parts[from]) > 2;
      // Nothing in reach: hop on the spot, except on an island, where there is room to run.
      this.target = this.aim(dx, dz, up)?.i ?? (big ? null : from);
      if (this.target === null && len > 0.3 && this.outside(this.parts[from], this.x + dx * 3, this.z + dz * 3) > -0.3) this.target = from;
    }
    this.vy = up; this.on = -1; this.left = 9; this.pressed = 9;
    this.events.push(up > 7 ? 'boing' : 'jump');
  }

  land(p) {
    this.y = this.at(p)[1];
    this.vy = 0; this.on = p.i; this.last = p.i; this.target = null; this.knocked = 0;
    if (p.kind === 'pad' && !this.sunk.has(p.i)) { this.sunk.set(p.i, this.t); this.events.push('creak'); }
    if (this.help.back.includes(p.kind) && p.i !== this.base) { if (p.i > this.far) { this.far = p.i; this.falls = 0; } this.base = p.i; }
    if (p.boost) this.on = -1; // thrown up again at once
    if (p.goal && !this.finished) { this.finished = true; this.events.push('finish'); }
  }

  float(dt) {
    const r = this.ride, [x, y, z] = this.at(this.parts[r.to]);
    r.age += dt;
    const k = Math.min(1, r.age / 2.6), e = k * k * (3 - 2 * k);
    this.x = r.from[0] + (x - r.from[0]) * e;
    this.z = r.from[2] + (z - r.from[2]) * e;
    this.y = r.from[1] + (y - r.from[1]) * e + Math.sin(k * Math.PI) * 1.6;
    if (k === 1) { this.place(r.to); this.land(this.parts[r.to]); this.events.push('pop'); }
  }

  // For friends' screens: where I am, measured from the thing I am on, so that their clock does not matter.
  where() {
    const [x, y, z] = this.at(this.parts[this.last]), r = (v) => Math.round(v * 100) / 100;
    return [this.course, this.last, r(this.x - x), r(this.y - y), r(this.z - z)];
  }
}

// What a friend's page says about where they are on a course; null for anything odd.
export function cleanWhere(w) {
  if (!Array.isArray(w) || w.length !== 5 || !w.every(Number.isFinite)) return null;
  const [c, i, x, y, z] = w;
  if (!COURSES[c]?.parts[i]) return null;
  const lim = (v) => Math.max(-20, Math.min(20, v));
  return [c, i, lim(x), lim(y), lim(z)];
}

// --- The pictures on the walls -------------------------------------------------------

export function placePortals(w) {
  let seed = 2166136261;
  for (const c of w.cells) seed = Math.imul(seed ^ c, 16777619);
  const R = rng(seed ^ 0x5ea);
  const busy = new Set([...w.items.map((o) => w.idx(o.x, o.z)), ...w.entries.map((o) => w.idx(o.x, o.z)), ...w.roomOf.keys()]);
  for (const d of w.doors) for (const q of [...DIRS, { dx: 0, dz: 0 }]) busy.add(w.idx(d.x + q.dx, d.z + q.dz));
  for (const g of w.gates) for (const [x, z] of [[g.x, g.z], [g.bx, g.bz], [g.px, g.pz]]) busy.add(w.idx(x, z));
  const wall = (i, d) => (w.cells[i] & d.bit) !== 0;
  const step = (i, d) => i + d.dx + d.dz * w.size;

  // Walls at the end of a straight corridor, so that the picture can be seen coming.
  const spots = [];
  for (let i = 0; i < w.size ** 2; i++) {
    if (busy.has(i)) continue;
    for (const d of DIRS) {
      if (!wall(i, d)) continue;
      const back = DIRS.find((q) => q.bit === d.opp);
      let n = 0;
      for (let c = i; n < 4 && !wall(c, back); n++) c = step(c, back);
      if (n >= 3) spots.push({ i, x: i % w.size, z: Math.floor(i / w.size), dir: d.bit });
    }
  }
  for (let k = spots.length - 1; k > 0; k--) { const j = R.int(k + 1); [spots[k], spots[j]] = [spots[j], spots[k]]; }

  const out = [];
  const far = (s, gap) => out.every((o) => Math.hypot(o.x - s.x, o.z - s.z) >= gap);
  const take = (s) => out.push({ id: out.length, x: s.x, z: s.z, dir: s.dir, course: out.length % COURSE_COUNT });
  for (const e of w.entries) {
    const dist = w.distances(e.x, e.z); // everything is shut when a labyrinth is opened
    const s = spots.filter((q) => dist[q.i] >= 3 && far(q, 6)).sort((a, b) => dist[a.i] - dist[b.i])[0];
    if (s) take(s);
  }
  for (const gap of [18, 8]) for (const s of spots) if (out.length < PORTAL_COUNT && far(s, gap)) take(s);
  return out;
}
