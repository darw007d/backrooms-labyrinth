// The labyrinth: generation, (de)serialisation and grid queries.
// Runs unchanged in Node and in the browser.
import { CELL, WALL_T, PILLAR, SHAPES, TEDDY_NAMES } from './game.js';
import { placePortals } from './courses.js';
import { placeWaypoints } from './waypoints.js';
import { placeGates } from './gates.js';

export const N = 1, E = 2, S = 4, W = 8;
export const PILLAR_BIT = 16; // pillar on this cell's south-east corner
export const LIGHT_BIT = 32; // working ceiling light above this cell
const PROP_SHIFT = 6; // two bits: 0 none, 1 plant, 2 chair, 3 cone

export const DIRS = [
  { bit: N, dx: 0, dz: -1, opp: S },
  { bit: E, dx: 1, dz: 0, opp: W },
  { bit: S, dx: 0, dz: 1, opp: N },
  { bit: W, dx: -1, dz: 0, opp: E },
];

export function rng(seed) {
  let a = seed >>> 0;
  const next = () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    next,
    int: (n) => Math.floor(next() * n),
    range: (lo, hi) => lo + Math.floor(next() * (hi - lo + 1)),
    pick: (arr) => arr[Math.floor(next() * arr.length)],
    chance: (p) => next() < p,
  };
}

const toB64 = (bytes) => {
  let s = '';
  for (let i = 0; i < bytes.length; i += 4096) s += String.fromCharCode(...bytes.subarray(i, i + 4096));
  return btoa(s);
};
const fromB64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
export { toB64, fromB64 };

export class World {
  constructor({ size, cells, zones, entries, rooms, doors, items }) {
    Object.assign(this, { size, cells, zones, entries, rooms, doors, items });
    this.openDoors = new Set();
    this.doorAt = new Map(); // "cell:bit" -> door, registered from both sides
    for (const d of doors) {
      const dir = DIRS.find((q) => q.bit === d.dir);
      this.doorAt.set(`${this.idx(d.x, d.z)}:${d.dir}`, d);
      this.doorAt.set(`${this.idx(d.x + dir.dx, d.z + dir.dz)}:${dir.opp}`, d);
    }
    this.setGates([]);
    this.setPortals([]);
    this.waypoints = [];
    this.roomOf = new Map();
    for (const r of rooms) {
      for (let z = r.z; z < r.z + r.h; z++) for (let x = r.x; x < r.x + r.w; x++) this.roomOf.set(this.idx(x, z), r.id);
    }
  }

  // Puzzle and team doors (gates.js).
  setGates(gates) {
    this.gates = gates;
    this.openGates = new Set();
    this.gateAt = new Map(); // "cell:bit" -> gate, from both sides
    for (const g of gates) {
      this.gateAt.set(`${this.idx(g.x, g.z)}:${g.dir}`, g);
      this.gateAt.set(`${this.idx(g.bx, g.bz)}:${DIRS.find((q) => q.bit === g.dir).opp}`, g);
    }
  }

  // Pictures that lead to the jumping courses (courses.js).
  setPortals(portals) {
    this.portals = portals;
    this.portalAt = new Map(portals.map((p) => [`${this.idx(p.x, p.z)}:${p.dir}`, p]));
  }

  idx(x, z) { return z * this.size + x; }
  inside(x, z) { return x >= 0 && z >= 0 && x < this.size && z < this.size; }
  prop(i) { return this.cells[i] >> PROP_SHIFT; }

  hasWall(x, z, bit) {
    const i = this.idx(x, z);
    if (!(this.cells[i] & bit)) return false;
    const door = this.doorAt.get(`${i}:${bit}`);
    if (door) return !this.openDoors.has(door.id);
    if (!this.openGates.size) return true;
    const gate = this.gateAt.get(`${i}:${bit}`);
    return !(gate && this.openGates.has(gate.id));
  }

  // Can you step from a cell to one of its 8 neighbours (or stay)?
  canStep(x0, z0, x1, z1) {
    if (!this.inside(x1, z1)) return false;
    const dx = x1 - x0, dz = z1 - z0;
    if (Math.abs(dx) > 1 || Math.abs(dz) > 1) return false;
    const bx = dx > 0 ? E : W, bz = dz > 0 ? S : N;
    if (!dx && !dz) return true;
    if (!dz) return !this.hasWall(x0, z0, bx);
    if (!dx) return !this.hasWall(x0, z0, bz);
    return (!this.hasWall(x0, z0, bx) && !this.hasWall(x1, z0, bz))
      || (!this.hasWall(x0, z0, bz) && !this.hasWall(x0, z1, bx));
  }

  // Straight line of sight between two cell centres.
  sees(x0, z0, x1, z1) {
    const steps = Math.max(Math.abs(x1 - x0), Math.abs(z1 - z0)) * 4;
    let cx = x0, cz = z0;
    for (let i = 1; i <= steps; i++) {
      const nx = Math.round(x0 + ((x1 - x0) * i) / steps);
      const nz = Math.round(z0 + ((z1 - z0) * i) / steps);
      if (!this.canStep(cx, cz, nx, nz)) return false;
      cx = nx; cz = nz;
    }
    return true;
  }

  visibleFrom(x, z, radius = 5) {
    const out = [];
    for (let dz = -radius; dz <= radius; dz++) {
      for (let dx = -radius; dx <= radius; dx++) {
        if (dx * dx + dz * dz > radius * radius + 1 || !this.inside(x + dx, z + dz)) continue;
        if (this.sees(x, z, x + dx, z + dz)) out.push(this.idx(x + dx, z + dz));
      }
    }
    return out;
  }

  // Breadth-first walking distances from a cell. -1 means unreachable.
  distances(x, z) {
    const dist = new Int32Array(this.size * this.size).fill(-1);
    const queue = [this.idx(x, z)];
    dist[queue[0]] = 0;
    for (let q = 0; q < queue.length; q++) {
      const i = queue[q], cx = i % this.size, cz = (i / this.size) | 0;
      for (const d of DIRS) {
        if (this.hasWall(cx, cz, d.bit)) continue;
        const j = this.idx(cx + d.dx, cz + d.dz);
        if (dist[j] === -1) { dist[j] = dist[i] + 1; queue.push(j); }
      }
    }
    return dist;
  }

  // Push a circle out of nearby walls and pillars. Returns the corrected [x, z] in metres.
  collide(px, pz, r) {
    const cx = Math.floor(px / CELL), cz = Math.floor(pz / CELL);
    const h = WALL_T / 2;
    const boxes = [];
    for (let z = cz - 1; z <= cz + 1; z++) {
      for (let x = cx - 1; x <= cx + 1; x++) {
        if (!this.inside(x, z)) continue;
        const X = x * CELL, Z = z * CELL;
        if (this.hasWall(x, z, N)) boxes.push([X - h, Z - h, X + CELL + h, Z + h]);
        if (this.hasWall(x, z, W)) boxes.push([X - h, Z - h, X + h, Z + CELL + h]);
        if (this.hasWall(x, z, S)) boxes.push([X - h, Z + CELL - h, X + CELL + h, Z + CELL + h]);
        if (this.hasWall(x, z, E)) boxes.push([X + CELL - h, Z - h, X + CELL + h, Z + CELL + h]);
        if (this.cells[this.idx(x, z)] & PILLAR_BIT) {
          const p = PILLAR / 2;
          boxes.push([X + CELL - p, Z + CELL - p, X + CELL + p, Z + CELL + p]);
        }
      }
    }
    for (let pass = 0; pass < 2; pass++) {
      for (const [x0, z0, x1, z1] of boxes) {
        const nx = Math.max(x0, Math.min(px, x1)), nz = Math.max(z0, Math.min(pz, z1));
        const dx = px - nx, dz = pz - nz, d2 = dx * dx + dz * dz;
        if (d2 >= r * r || d2 === 0) continue;
        const d = Math.sqrt(d2);
        px = nx + (dx / d) * r;
        pz = nz + (dz / d) * r;
      }
    }
    return [px, pz];
  }

  serialize() {
    return {
      size: this.size, cells: toB64(this.cells), zones: toB64(this.zones),
      entries: this.entries, rooms: this.rooms, doors: this.doors, items: this.items,
    };
  }

  static deserialize(o) {
    const w = new World({ ...o, cells: fromB64(o.cells), zones: fromB64(o.zones) });
    w.setGates(placeGates(w));
    w.setPortals(placePortals(w));
    w.waypoints = placeWaypoints(w);
    return w;
  }
}

export const cellCentre = (c) => (c + 0.5) * CELL;
export const cellOf = (m) => Math.floor(m / CELL);

const ENTRY_COUNT = 8;
const ROOM = 3; // secret rooms are ROOM x ROOM cells

export function generateWorld(seed, size = 120) {
  if (size < 60) throw new Error('A labyrinth needs at least 60 x 60 cells');
  const R = rng(seed);
  const total = size * size;
  const cells = new Uint8Array(total).fill(N | E | S | W);
  const idx = (x, z) => z * size + x;
  const inside = (x, z) => x >= 0 && z >= 0 && x < size && z < size;
  const knock = (x, z, d) => {
    cells[idx(x, z)] &= ~d.bit;
    cells[idx(x + d.dx, z + d.dz)] &= ~d.opp;
  };

  // --- Entry points: a big ring, in order, so that friends who join one after
  // the other start apart but in neighbouring parts of the labyrinth.
  const entries = [];
  const spin = R.next() * Math.PI * 2;
  for (let i = 0; i < ENTRY_COUNT; i++) {
    const a = spin + (i / ENTRY_COUNT) * Math.PI * 2;
    const r = size * (0.3 + R.next() * 0.08);
    entries.push({ x: Math.round(size / 2 + Math.cos(a) * r), z: Math.round(size / 2 + Math.sin(a) * r) });
  }

  // --- Secret rooms: sealed boxes, one near every entry, the rest anywhere.
  // They never touch each other or the border, so what is left stays connected.
  const rooms = [];
  const roomFits = (x, z) => x >= 2 && z >= 2 && x + ROOM <= size - 2 && z + ROOM <= size - 2
    && rooms.every((r) => Math.abs(r.x - x) >= ROOM + 3 || Math.abs(r.z - z) >= ROOM + 3)
    && entries.every((e) => Math.abs(e.x - x - 1) > 4 || Math.abs(e.z - z - 1) > 4);
  const addRoom = (x, z) => rooms.push({ id: rooms.length, x, z, w: ROOM, h: ROOM });
  for (const e of entries) {
    for (let tries = 0; tries < 500; tries++) {
      const a = R.next() * Math.PI * 2, r = 7 + R.next() * 5;
      const x = Math.round(e.x + Math.cos(a) * r), z = Math.round(e.z + Math.sin(a) * r);
      if (roomFits(x, z)) { addRoom(x, z); break; }
    }
  }
  const roomTarget = Math.min(TEDDY_NAMES.length, ENTRY_COUNT + Math.round(total / 900));
  for (let tries = 0; tries < 5000 && rooms.length < roomTarget; tries++) {
    const x = R.int(size), z = R.int(size);
    if (roomFits(x, z)) addRoom(x, z);
  }
  const blocked = new Uint8Array(total);
  for (const r of rooms) {
    for (let z = r.z; z < r.z + r.h; z++) {
      for (let x = r.x; x < r.x + r.w; x++) {
        blocked[idx(x, z)] = 1;
        if (x + 1 < r.x + r.w) knock(x, z, DIRS[1]);
        if (z + 1 < r.z + r.h) knock(x, z, DIRS[2]);
      }
    }
  }

  // --- Corridors: a growing-tree maze through everything that is not a secret room.
  const visited = Uint8Array.from(blocked);
  const active = [idx(entries[0].x, entries[0].z)];
  visited[active[0]] = 1;
  while (active.length) {
    const k = R.chance(0.8) ? active.length - 1 : R.int(active.length);
    const x = active[k] % size, z = (active[k] / size) | 0;
    const options = DIRS.filter((d) => inside(x + d.dx, z + d.dz) && !visited[idx(x + d.dx, z + d.dz)]);
    if (!options.length) { active.splice(k, 1); continue; }
    const d = R.pick(options);
    knock(x, z, d);
    visited[idx(x + d.dx, z + d.dz)] = 1;
    active.push(idx(x + d.dx, z + d.dz));
  }

  // --- Fewer dead ends, so that the place loops back on itself.
  for (let z = 0; z < size; z++) {
    for (let x = 0; x < size; x++) {
      if (blocked[idx(x, z)]) continue;
      const walls = DIRS.filter((d) => cells[idx(x, z)] & d.bit);
      if (walls.length < 3 || !R.chance(0.7)) continue;
      const options = walls.filter((d) => inside(x + d.dx, z + d.dz) && !blocked[idx(x + d.dx, z + d.dz)]);
      if (options.length) knock(x, z, R.pick(options));
    }
  }

  // --- Open halls with pillars: the Backrooms look.
  for (let i = 0; i < total / 130; i++) {
    const w = R.range(2, 6), h = R.range(2, 6);
    const x0 = R.int(size - w), z0 = R.int(size - h);
    let free = true;
    for (let z = z0; z < z0 + h; z++) for (let x = x0; x < x0 + w; x++) if (blocked[idx(x, z)]) free = false;
    if (!free) continue;
    for (let z = z0; z < z0 + h; z++) {
      for (let x = x0; x < x0 + w; x++) {
        if (x + 1 < x0 + w) knock(x, z, DIRS[1]);
        if (z + 1 < z0 + h) knock(x, z, DIRS[2]);
        if (x + 1 < x0 + w && z + 1 < z0 + h && R.chance(0.45)) cells[idx(x, z)] |= PILLAR_BIT;
      }
    }
  }

  // --- Themed districts, which double as landmarks.
  const zones = new Uint8Array(total);
  const sites = [];
  for (let i = 0; i < 20; i++) sites.push({ x: R.int(size), z: R.int(size), t: i % 5 });
  for (let z = 0; z < size; z++) {
    for (let x = 0; x < size; x++) {
      let best = Infinity;
      for (const s of sites) {
        const d = (s.x - x) ** 2 + (s.z - z) ** 2;
        if (d < best) { best = d; zones[idx(x, z)] = s.t; }
      }
    }
  }

  // --- Ceiling lights (some broken) and props.
  for (let i = 0; i < total; i++) {
    const x = i % size, z = (i / size) | 0;
    if (blocked[i] || (x % 2 === 0 && z % 2 === 0 && !R.chance(zones[i] === 4 ? 0.4 : 0.12))) cells[i] |= LIGHT_BIT;
    if (!blocked[i] && R.chance(0.06)) cells[i] |= R.range(1, 3) << PROP_SHIFT;
  }

  // --- Secret doors.
  const doors = rooms.map((r) => {
    const d = R.pick(DIRS); // the room is never at the border, so every side has a neighbour
    const mid = (ROOM - 1) / 2;
    const x = r.x + mid + d.dx * mid, z = r.z + mid + d.dz * mid;
    // (x, z, dir) describes the door from the corridor side.
    return { id: r.id, x: x + d.dx, z: z + d.dz, dir: d.opp, shape: r.id % SHAPES.length };
  });

  const world = new World({ size, cells, zones, entries, rooms, doors, items: [] });

  // --- Discoveries.
  const taken = new Set(entries.map((e) => idx(e.x, e.z)));
  const place = (item, i) => {
    taken.add(i);
    world.items.push({ id: world.items.length, ...item, x: i % size, z: (i / size) | 0 });
  };
  const freeCells = [];
  for (let i = 0; i < total; i++) if (!blocked[i]) freeCells.push(i);

  for (const r of rooms) place({ kind: 'teddy', name: r.id }, idx(r.x + 1, r.z + 1));

  // Close to every entry: a parchment showing the nearest secret door, and its key.
  // A new player gets to see how the whole loop works in the first few minutes.
  for (const e of entries) {
    const dist = world.distances(e.x, e.z);
    const door = doors.reduce((a, b) => (dist[idx(b.x, b.z)] < dist[idx(a.x, a.z)] ? b : a));
    const within = (lo, hi) => R.pick(freeCells.filter((i) => dist[i] >= lo && dist[i] <= hi && !taken.has(i)));
    place({ kind: 'parchment', tx: door.x, tz: door.z }, within(3, 6));
    place({ kind: 'key', shape: door.shape }, within(7, 13));
  }

  // Everywhere else: spread out by rejecting cells close to an existing item.
  const spread = (make, count, gap) => {
    for (let n = 0; n < count; n++) {
      for (let tries = 0; tries < 60; tries++) {
        const i = R.pick(freeCells), x = i % size, z = (i / size) | 0;
        if (taken.has(i)) continue;
        if (tries < 40 && world.items.some((o) => Math.abs(o.x - x) < gap && Math.abs(o.z - z) < gap)) continue;
        place(make(n, x, z), i);
        break;
      }
    }
  };
  spread((n) => ({ kind: 'key', shape: n % SHAPES.length }), Math.round(total / 450), 6);
  spread((n, x, z) => {
    // Point at a secret door or a key that is neither here nor at the other end of the world.
    const targets = [...doors, ...world.items.filter((i) => i.kind === 'key')]
      .filter((t) => { const d = Math.hypot(t.x - x, t.z - z); return d > 9 && d < 30; });
    const t = targets.length ? R.pick(targets) : { x: R.int(size), z: R.int(size) };
    return { kind: 'parchment', tx: t.x, tz: t.z };
  }, Math.round(total / 180), 5);

  return world;
}

// The small section a parchment draws on the map.
export function parchmentCells(world, item, radius = 4) {
  const out = [];
  for (let z = item.tz - radius; z <= item.tz + radius; z++) {
    for (let x = item.tx - radius; x <= item.tx + radius; x++) {
      if (world.inside(x, z) && (x - item.tx) ** 2 + (z - item.tz) ** 2 <= radius * radius + 2) out.push(world.idx(x, z));
    }
  }
  return out;
}
