// One running labyrinth: who is in it, what they know, doors and friendly scares.
import {
  CELL, JUMP_MAX, RUN, PICKUP_DIST, DOOR_DIST, NAME_A, NAME_B, COLORS, EMOTES, SCARE_LEVELS, SEEN, FROM_PARCHMENT,
} from './game.js';
import { DIRS, World, cellCentre, cellOf, parchmentCells, toB64 } from './world.js';

const DOOR_OPEN_MS = 20_000;
const SCARE_GAP = { cozy: [70, 120], spooky: [45, 85], extra: [25, 50] }; // seconds
export const SCARE_KINDS = {
  cozy: ['peek', 'dance', 'runner'],
  spooky: ['peek', 'dance', 'runner', 'tiptoe', 'boo'],
  extra: ['peek', 'runner', 'tiptoe', 'boo', 'boo'],
};

const pick = (a) => a[Math.floor(Math.random() * a.length)];
const between = ([lo, hi]) => lo + Math.random() * (hi - lo);
const isIndex = (v, list) => Number.isInteger(v) && v >= 0 && v < list.length;

export const cleanLook = (l) => ({
  a: isIndex(l?.a, NAME_A) ? l.a : 0,
  b: isIndex(l?.b, NAME_B) ? l.b : 0,
  c: isIndex(l?.c, COLORS) ? l.c : 0,
});
const cleanScare = (s) => (SCARE_LEVELS.includes(s) ? s : 'cozy');

export class Room {
  constructor(code, layout, store, { scareScale = 1 } = {}) {
    this.code = code;
    this.world = World.deserialize(layout);
    this.layout = layout;
    this.store = store;
    this.scareScale = scareScale;
    this.players = new Map(); // id -> player
    this.doorTimers = new Map(); // door id -> time it may shut
    this.others = new Map(); // friends whose own browser runs their half of the game (artifact version only)
    this.spookId = 0;
  }

  newPlayer(look, keyHash) {
    const entry = this.store.countPlayers(this.code) % this.world.entries.length;
    const e = this.world.entries[entry];
    const open = DIRS.find((d) => !this.world.hasWall(e.x, e.z, d.bit));
    // Two explorers in one labyrinth never share a name, nor a suit colour while there are enough.
    const l = cleanLook(look), others = this.store.looks(this.code);
    for (let i = 0; i < NAME_B.length && others.some((o) => o.a === l.a && o.b === l.b); i++) l.b = (l.b + 1) % NAME_B.length;
    for (let i = 0; i < COLORS.length && others.some((o) => o.c === l.c); i++) l.c = (l.c + 1) % COLORS.length;
    const p = {
      look: l, entry,
      x: cellCentre(e.x), z: cellCentre(e.z), yaw: Math.atan2(-open.dx, -open.dz), // face an open way
      known: new Uint8Array(this.world.size ** 2), found: new Set(), doors: new Set(),
    };
    p.id = this.store.addPlayer(this.code, keyHash, p);
    return p;
  }

  // Add a connected explorer. `send` delivers a message to their browser.
  enter(p, send, scare) {
    Object.assign(p, {
      send, scare: cleanScare(scare), moving: false, y: 0, budget: 6, movedAt: Date.now(),
      dirty: true, corrected: 0, emoted: 0, steps: 0, nextScare: Date.now() + 40_000 * this.scareScale,
    });
    // A door may have shut since the last visit, but nobody can be inside a wall:
    // positions are always inside a cell, and secret doors open from the inside.
    this.players.set(p.id, p);
    send({
      t: 'welcome', code: this.code, world: this.layout, open: [...this.world.openDoors],
      you: {
        id: p.id, look: p.look, x: p.x, z: p.z, yaw: p.yaw, entry: p.entry,
        known: toB64(p.known), found: [...p.found], doors: [...p.doors], scare: p.scare,
      },
      players: [...this.players.values()].filter((q) => q !== p).map((q) => this.publicInfo(q)),
    });
    this.broadcast({ t: 'joined', player: this.publicInfo(p) }, p);
    this.arrive(p);
  }

  leave(p) {
    if (this.players.get(p.id) !== p) return;
    this.players.delete(p.id);
    this.store.savePlayer(p);
    this.broadcast({ t: 'left', id: p.id });
  }

  publicInfo(p) { return { id: p.id, look: p.look, x: p.x, z: p.z, yaw: p.yaw, moving: p.moving }; }

  broadcast(msg, except) {
    for (const p of this.players.values()) if (p !== except) p.send(msg);
  }

  handle(p, m) {
    switch (m.t) {
      case 'move': return this.move(p, m);
      case 'open': return this.open(p, m.door);
      case 'emote': return this.emote(p, m.e);
      case 'scare': p.scare = cleanScare(m.level); return undefined;
      default: return undefined;
    }
  }

  move(p, { x, z, yaw, moving, y = 0 }) {
    if (![x, z, yaw].every(Number.isFinite)) return;
    const now = Date.now();
    // Speed allowance, generous enough for a network hiccup.
    p.budget = Math.min(20, p.budget + ((now - p.movedAt) / 1000) * RUN * 1.25);
    p.movedAt = now;
    const from = [cellOf(p.x), cellOf(p.z)], to = [cellOf(x), cellOf(z)];
    const dist = Math.hypot(x - p.x, z - p.z);
    if (dist > p.budget || !this.world.canStep(...from, ...to)) {
      if (now - p.corrected > 200) {
        p.corrected = now;
        p.send({ t: 'pos', x: p.x, z: p.z });
      }
      return;
    }
    p.budget -= dist;
    p.x = x; p.z = z; p.yaw = yaw % (Math.PI * 2); p.moving = !!moving;
    p.y = Math.max(0, Math.min(JUMP_MAX, Number(y) || 0)); // only so that friends see the jump
    p.dirty = true;
    if (from[0] !== to[0] || from[1] !== to[1]) { p.steps++; this.arrive(p); }
    this.pickUp(p);
  }

  // Everything that happens on entering a cell: the map reveals itself.
  arrive(p) {
    const cx = cellOf(p.x), cz = cellOf(p.z);
    this.reveal(p, this.world.visibleFrom(cx, cz), SEEN);
    for (const d of this.world.doors) {
      if (Math.abs(d.x - cx) <= 1 && Math.abs(d.z - cz) <= 1 && this.world.sees(cx, cz, d.x, d.z)) this.noticeDoor(p, d);
    }
  }

  reveal(p, cells, level) {
    const fresh = cells.filter((i) => p.known[i] < level);
    if (!fresh.length) return;
    for (const i of fresh) p.known[i] = level;
    p.dirty = true;
    p.send({ t: 'known', level, cells: fresh });
  }

  noticeDoor(p, d) {
    if (p.doors.has(d.id)) return;
    p.doors.add(d.id);
    p.dirty = true;
    p.send({ t: 'noticed', door: d.id });
  }

  // Every explorer finds their own copy, so nobody can empty the labyrinth for the others.
  pickUp(p) {
    const cx = cellOf(p.x), cz = cellOf(p.z);
    for (const it of this.world.items) {
      if (it.x !== cx || it.z !== cz || p.found.has(it.id)) continue;
      if (Math.hypot(cellCentre(it.x) - p.x, cellCentre(it.z) - p.z) > PICKUP_DIST) continue;
      p.found.add(it.id);
      p.dirty = true;
      p.send({ t: 'found', item: it.id });
      if (it.kind === 'parchment') {
        this.reveal(p, parchmentCells(this.world, it), FROM_PARCHMENT);
        for (const d of this.world.doors) {
          if (Math.hypot(d.x - it.tx, d.z - it.tz) <= 4) this.noticeDoor(p, d);
        }
      }
      if (it.kind === 'teddy') this.broadcast({ t: 'cheer', id: p.id, item: it.id }, p);
    }
  }

  holdsKey(p, shape) {
    return this.world.items.some((i) => i.kind === 'key' && i.shape === shape && p.found.has(i.id));
  }

  open(p, id) {
    const d = this.world.doors.find((q) => q.id === id);
    if (!d || this.world.openDoors.has(id)) return;
    const [mx, mz] = doorCentre(d);
    if (Math.hypot(mx - p.x, mz - p.z) > DOOR_DIST + 1) return;
    // No key needed from the inside: nobody can ever get locked in.
    const inside = this.world.roomOf.get(this.world.idx(cellOf(p.x), cellOf(p.z))) === d.id;
    if (!inside && !this.holdsKey(p, d.shape)) { p.send({ t: 'locked', door: id }); return; }
    this.swing(id, Date.now() + DOOR_OPEN_MS);
  }

  // Keep a door open until a time, opening it first if need be.
  swing(id, until) {
    this.doorTimers.set(id, until);
    if (this.world.openDoors.has(id)) return;
    this.world.openDoors.add(id);
    this.broadcast({ t: 'door', id, open: true });
    for (const q of this.players.values()) this.arrive(q);
  }

  emote(p, e) {
    if (!isIndex(e, EMOTES) || Date.now() - p.emoted < 1200) return;
    p.emoted = Date.now();
    this.broadcast({ t: 'emote', id: p.id, e, x: p.x, z: p.z });
  }

  // Called ten times a second.
  tick(now = Date.now()) {
    if (this.players.size > 1) {
      const all = [...this.players.values()].map((p) => [p.id, +p.x.toFixed(2), +p.z.toFixed(2), +p.yaw.toFixed(2), p.moving ? 1 : 0, +p.y.toFixed(2)]);
      this.broadcast({ t: 'at', p: all });
    }
    for (const [id, at] of this.doorTimers) {
      if (now < at) continue;
      const [mx, mz] = doorCentre(this.world.doors[id]);
      if ([...this.players.values(), ...this.others.values()].some((p) => Math.hypot(p.x - mx, p.z - mz) < 3)) continue; // never shut on anyone
      this.doorTimers.delete(id);
      this.world.openDoors.delete(id);
      this.broadcast({ t: 'door', id, open: false });
    }
    for (const p of this.players.values()) {
      if (now < p.nextScare || p.steps < 6) continue;
      this.spook(p);
      p.nextScare = now + between(SCARE_GAP[p.scare]) * 1000 * this.scareScale;
      p.steps = 0; // only explorers who keep moving get surprises
    }
  }

  // A friendly scare. It is only ever a picture and a sound: nothing here can touch
  // a position, an item or the map, so an encounter cannot cost a child anything.
  spook(p, kind = pick(SCARE_KINDS[p.scare])) {
    const w = this.world;
    const cx = cellOf(p.x), cz = cellOf(p.z);
    const walk = (dir, max) => {
      const cells = [];
      let x = cx, z = cz;
      while (cells.length < max && !w.hasWall(x, z, dir.bit)) { x += dir.dx; z += dir.dz; cells.push([x, z]); }
      return cells;
    };
    // Directions sorted from "in front of the player" to "behind".
    const ahead = [...DIRS].sort((a, b) => facing(b, p.yaw) - facing(a, p.yaw));
    const lines = ahead.map((d) => walk(d, 5));
    let path;
    if (kind === 'tiptoe') {
      const behind = lines[3];
      if (!behind.length) kind = 'peek'; else path = [behind[Math.min(1, behind.length - 1)]];
    }
    if (!path) {
      const line = lines.find((l) => l.length >= 2) ?? lines.find((l) => l.length);
      if (!line) return null;
      if (kind === 'boo') path = [line[0]];
      else path = [line[Math.min(kind === 'runner' ? 1 : 3, line.length - 1)]];
      if (kind === 'runner') path = this.runAway(path[0], [cx, cz]);
    }
    const msg = { t: 'spook', id: ++this.spookId, kind, path, for: p.id };
    // Friends close by see it too.
    for (const q of this.players.values()) {
      if (q === p || Math.hypot(q.x - p.x, q.z - p.z) < 10 * CELL) q.send(msg);
    }
    return msg;
  }

  // A route that always leads away from the player: runners flee, they never chase.
  runAway(start, from) {
    const path = [start];
    let prev = from;
    while (path.length < 8) {
      const [x, z] = path.at(-1);
      const options = DIRS.filter((d) => !this.world.hasWall(x, z, d.bit) && !(x + d.dx === prev[0] && z + d.dz === prev[1]))
        .map((d) => [x + d.dx, z + d.dz])
        .filter((c) => Math.hypot(c[0] - from[0], c[1] - from[1]) > Math.hypot(x - from[0], z - from[1]));
      if (!options.length) break;
      prev = path.at(-1);
      path.push(pick(options));
    }
    return path;
  }

  save() {
    for (const p of this.players.values()) {
      if (!p.dirty) continue;
      this.store.savePlayer(p);
      p.dirty = false;
    }
  }
}

const facing = (d, yaw) => -Math.sin(yaw) * d.dx - Math.cos(yaw) * d.dz;

function doorCentre(d) {
  const dir = DIRS.find((q) => q.bit === d.dir);
  return [cellCentre(d.x) + (dir.dx * CELL) / 2, cellCentre(d.z) + (dir.dz * CELL) / 2];
}
