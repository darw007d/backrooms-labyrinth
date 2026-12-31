// Puzzle doors and team doors.
//
// They are not stored: they are worked out from the walls of a labyrinth, so that labyrinths saved before
// this existed have them too. The same walls must therefore always give the same gates. Do not change
// placeGates in a way that moves them, because explorers keep what they opened by gate number.
//
// A gate stands in a wall between two places that are far apart on foot. Shut, it is exactly the wall that
// was always there; open, it is a shortcut to a dead end with a hat in it. So a gate never blocks a way that
// was open before, and nobody can be shut in behind one: there is always the long way round.
import { DIRS, rng } from './world.js';

export const GATE_COUNT = 32;
const FAR = 20; // steps on foot between the two sides, at least

// Kept in an explorer's list of finds, above every item number.
const SOLVED = 20_000, HAT = 10_000, WORN = 30_000;
export const isSolved = (found, id) => found.has(SOLVED + id);
export const hasHat = (found, id) => found.has(HAT + id);
export const markSolved = (found, id) => found.add(SOLVED + id);
export const hatsOf = (found) => [...found].filter((v) => v >= HAT && v < SOLVED).map((v) => v - HAT).sort((a, b) => a - b);
export const wornHat = (found) => { const v = [...found].find((q) => q >= WORN); return v === undefined ? -1 : v - WORN; };
export const wear = (found, id) => {
  for (const v of [...found]) if (v >= WORN) found.delete(v);
  if (id >= 0) found.add(WORN + id);
};
export const gainHat = (found, id) => { found.add(HAT + id); wear(found, id); };

export function placeGates(w) {
  let seed = 2166136261;
  for (const c of w.cells) seed = Math.imul(seed ^ c, 16777619);
  const R = rng(seed);
  const total = w.size ** 2;
  const at = (i) => [i % w.size, Math.floor(i / w.size)];
  const wall = (i, d) => (w.cells[i] & d.bit) !== 0;
  const step = (i, d) => i + d.dx + d.dz * w.size;
  const busy = new Set([...w.items.map((o) => w.idx(o.x, o.z)), ...w.entries.map((o) => w.idx(o.x, o.z)), ...w.roomOf.keys()]);
  for (const d of w.doors) for (const q of [...DIRS, { dx: 0, dz: 0 }]) busy.add(w.idx(d.x + q.dx, d.z + q.dz));

  // Cells within `max` steps, through open ways only.
  const around = (from, max) => {
    const dist = new Map([[from, 0]]);
    for (const [i, n] of dist) {
      if (n === max) continue;
      for (const d of DIRS) if (!wall(i, d) && !dist.has(step(i, d))) dist.set(step(i, d), n + 1);
    }
    return dist;
  };

  // Every dead end with a wall to a place far away.
  const spots = [];
  for (let i = 0; i < total; i++) {
    if (busy.has(i) || DIRS.filter((d) => wall(i, d)).length !== 3) continue;
    const near = around(i, FAR);
    for (const d of DIRS) {
      const [x, z] = at(i);
      if (!wall(i, d) || !w.inside(x + d.dx, z + d.dz)) continue;
      const a = step(i, d);
      if (busy.has(a) || near.has(a)) continue;
      const plates = DIRS.filter((q) => !wall(a, q) && !busy.has(step(a, q))).map((q) => step(a, q));
      if (plates.length) spots.push({ a, b: i, dir: d.opp, plate: plates[0] });
    }
  }
  for (let k = spots.length - 1; k > 0; k--) { const j = R.int(k + 1); [spots[k], spots[j]] = [spots[j], spots[k]]; }

  const gates = [], used = new Set();
  const take = (s, kind) => {
    const [x, z] = at(s.a), [bx, bz] = at(s.b), [px, pz] = at(s.plate);
    for (const i of [s.a, s.b, s.plate]) used.add(i);
    gates.push({ id: gates.length, kind, x, z, dir: s.dir, bx, bz, px, pz });
  };
  const free = (s) => ![s.a, s.b, s.plate].some((i) => used.has(i));
  // One of each kind not far from every entry, then all over the labyrinth.
  for (const e of w.entries) {
    const near = around(w.idx(e.x, e.z), 24);
    for (const kind of ['puzzle', 'team']) {
      const s = spots.filter((q) => free(q) && near.get(q.a) >= 4).sort((p, q) => near.get(p.a) - near.get(q.a))[0];
      if (s) take(s, kind);
    }
  }
  for (const gap of [12, 5]) {
    for (const s of spots) {
      if (gates.length >= GATE_COUNT) break;
      const [x, z] = at(s.a);
      if (free(s) && gates.every((g) => Math.hypot(g.x - x, g.z - z) >= gap)) take(s, gates.length % 2 ? 'team' : 'puzzle');
    }
  }
  return gates;
}
