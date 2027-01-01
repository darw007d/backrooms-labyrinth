// Waypoints: glowing circles to find, and then to teleport to from anywhere by tapping them on the map.
//
// Like gates and courses they are worked out from the walls, so that labyrinths saved earlier have them too.
// Do not change placeWaypoints in a way that moves them: explorers keep what they found by number.
// The first ones are the entry points, in order, so everyone knows the one they started from.
import { CELL } from './game.js';
import { DIRS, rng } from './world.js';

// One picture each, for those who don't read yet.
export const WAY_ICONS = ['🚀', '🦖', '🐙', '🍩', '⚽', '🎸', '🌵', '🐧', '🦋', '🍉', '🚂', '⛄', '🌈', '🐝', '🎃', '🦄', '🍕', '🐳', '🔔', '🎲', '🐸', '🌻', '🤖', '🍒'];
export const WAY_DIST = 1.9; // metres: this close and it is found

const FOUND = 24_000; // in an explorer's list of finds, between solved gates and finished courses
export const knowsWay = (found, id) => found.has(FOUND + id);
export const learnWay = (found, id) => found.add(FOUND + id);
export const waysOf = (found) => WAY_ICONS.map((_, i) => i).filter((i) => knowsWay(found, i));

export function placeWaypoints(w) {
  let seed = 2166136261;
  for (const c of w.cells) seed = Math.imul(seed ^ c, 16777619);
  const R = rng(seed ^ 0x3a7);
  const busy = new Set([...w.items.map((o) => w.idx(o.x, o.z)), ...w.roomOf.keys()]);
  for (const d of w.doors) for (const q of [...DIRS, { dx: 0, dz: 0 }]) busy.add(w.idx(d.x + q.dx, d.z + q.dz));
  for (const g of w.gates) for (const [x, z] of [[g.x, g.z], [g.bx, g.bz], [g.px, g.pz]]) busy.add(w.idx(x, z));
  for (const p of w.portals) busy.add(w.idx(p.x, p.z));

  // Where ways meet, so that they are seen from several sides.
  const spots = [];
  for (let i = 0; i < w.size ** 2; i++) {
    if (!busy.has(i) && DIRS.filter((d) => w.cells[i] & d.bit).length <= 1) spots.push({ x: i % w.size, z: Math.floor(i / w.size) });
  }
  const out = w.entries.map((e, id) => ({ id, x: e.x, z: e.z }));
  // Each next one as far as possible from all the others, out of a handful of chances.
  while (out.length < WAY_ICONS.length && spots.length) {
    let best = null, far = 0;
    for (let k = 0; k < 400; k++) {
      const s = spots[R.int(spots.length)], d = Math.min(...out.map((o) => Math.hypot(o.x - s.x, o.z - s.z)));
      if (d > far) { far = d; best = s; }
    }
    if (!best) break;
    out.push({ id: out.length, ...best });
  }
  return out;
}

// Somewhere on the circle, so that friends who arrive together don't stand inside each other.
export const landing = (q) => { const a = Math.random() * 6.3; return [(q.x + 0.5) * CELL + Math.cos(a) * 0.8, (q.z + 0.5) * CELL + Math.sin(a) * 0.8]; };
