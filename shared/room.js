// One running labyrinth: who is in it, what they know, doors and friendly scares.
import {
  CELL, JUMP_MAX, RUN, PICKUP_DIST, DOOR_DIST, NAME_A, NAME_B, COLORS, EMOTES, SCARE_LEVELS, SEEN, FROM_PARCHMENT, DANCES, PLATE_R,
} from './game.js';
import { gainHat, hasHat, isSolved, markSolved, wear, wornHat } from './gates.js';
import { COURSES, PORTAL_DIST, cleanWhere, courseHat, hasDone, markDone } from './courses.js';
import { WAY_DIST, knowsWay, landing, learnWay } from './waypoints.js';
import { DIRS, World, cellCentre, cellOf, parchmentCells, toB64 } from './world.js';

const DOOR_OPEN_MS = 20_000;
const HELPER_MS = 15_000; // how long the friendly monster stands on a plate
const GATE_NEAR = 16; // metres: whoever is this close when a gate is won has won it too
// Seconds between surprises: a wide range, so that nobody can feel the next one coming.
const SCARE_GAP = { cozy: [40, 95], spooky: [15, 70], extra: [8, 40] };
const SCARE_ENCORE = { cozy: 0, spooky: 0.15, extra: 0.3 }; // the chance that another follows just when it seems over
const FIRST_SCARE = { cozy: 40, spooky: 20, extra: 12 };
// More of the same word means more of the same scare. What each one is: public/js/scares.js.
export const SCARE_KINDS = {
  cozy: ['window', 'rain', 'peek', 'dance', 'runner'],
  spooky: ['window', 'window', 'drop', 'drop', 'corner', 'corner', 'behind', 'blackout', 'rain', 'dash', 'eyes'],
  extra: ['window', 'window', 'drop', 'drop', 'drop', 'corner', 'corner', 'behind', 'behind', 'blackout', 'blackout', 'rain', 'dash', 'eyes'],
};
// These wait in the next cell until the explorer is really there.
const AMBUSH = new Set(['window', 'drop', 'corner', 'rain']);

const pick = (a) => a[Math.floor(Math.random() * a.length)];
const shuffled = (a) => a.map((v) => [Math.random(), v]).sort((q, r) => q[0] - r[0]).map((q) => q[1]);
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
    this.gateUntil = new Map(); // gate id -> open until, after a puzzle, a handle or with a helper
    this.gatesHeld = new Set(); // gates that friends' own rooms hold open (artifact version only)
    this.plateSince = new Map(); // gate id -> since when somebody has been waiting on its plate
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
      send, scare: cleanScare(scare), course: null, moving: false, y: 0, budget: 6, movedAt: Date.now(),
      dirty: true, corrected: 0, emoted: 0, danced: 0, steps: 0,
      nextScare: Date.now() + FIRST_SCARE[cleanScare(scare)] * 1000 * this.scareScale, ambush: null, scaredBy: [], scaredAt: [],
    });
    // A door may have shut since the last visit, but nobody can be inside a wall:
    // positions are always inside a cell, and secret doors open from the inside.
    this.players.set(p.id, p);
    learnWay(p.found, p.entry); // where the explorer came in
    send({
      t: 'welcome', code: this.code, world: this.layout, open: [...this.world.openDoors], gates: [...this.world.openGates],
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

  publicInfo(p) { return { id: p.id, look: p.look, hat: wornHat(p.found), x: p.x, z: p.z, yaw: p.yaw, moving: p.moving, course: p.course }; }

  broadcast(msg, except) {
    for (const p of this.players.values()) if (p !== except) p.send(msg);
  }

  handle(p, m) {
    switch (m.t) {
      case 'move': return this.move(p, m);
      case 'open': return this.open(p, m.door);
      case 'emote': return this.emote(p, m.e);
      case 'scare': p.scare = cleanScare(m.level); p.nextScare = Math.min(p.nextScare, Date.now() + FIRST_SCARE[p.scare] * 1000 * this.scareScale); return undefined;
      case 'solve': return this.pull(p, m.gate, true);
      case 'pull': return this.pull(p, m.gate, false);
      case 'hat': return this.wearHat(p, m.hat);
      case 'warp': return this.warp(p, m.way);
      case 'dive': return this.dive(p, m.portal);
      case 'hop': return this.hop(p, m);
      case 'finish': return this.finish(p, m.level);
      case 'surface': p.course = null; return undefined;
      case 'dance': return this.dance(p, m.d);
      default: return undefined;
    }
  }

  move(p, { x, z, yaw, moving, y = 0 }) {
    if (![x, z, yaw].every(Number.isFinite) || p.course) return;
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
    if (from[0] !== to[0] || from[1] !== to[1]) {
      p.steps++;
      this.arrive(p);
      this.lurk(p, to[0] - from[0], to[1] - from[1]);
    }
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
    for (const q of this.world.waypoints) {
      if (q.x !== cx || q.z !== cz || knowsWay(p.found, q.id)) continue;
      if (Math.hypot(cellCentre(cx) - p.x, cellCentre(cz) - p.z) > WAY_DIST) continue;
      learnWay(p.found, q.id);
      p.dirty = true;
      p.send({ t: 'way', way: q.id });
    }
    for (const g of this.world.gates) {
      if (g.bx !== cx || g.bz !== cz || !isSolved(p.found, g.id) || hasHat(p.found, g.id)) continue;
      if (Math.hypot(cellCentre(cx) - p.x, cellCentre(cz) - p.z) > PICKUP_DIST) continue;
      gainHat(p.found, g.id);
      p.dirty = true;
      p.send({ t: 'gothat', hat: g.id });
      this.broadcast({ t: 'hat', id: p.id, hat: g.id });
    }
  }

  // --- Puzzle and team doors (gates.js) ---

  // Open a gate: from the dead end always, from outside after its puzzle or once won.
  pull(p, id, puzzle) {
    const g = this.world.gates.find((q) => q.id === id);
    if (!g) return;
    const [mx, mz] = doorCentre(g);
    if (Math.hypot(mx - p.x, mz - p.z) > DOOR_DIST + 1) return;
    const inside = cellOf(p.x) === g.bx && cellOf(p.z) === g.bz;
    if (!inside && !isSolved(p.found, id) && !(puzzle && g.kind === 'puzzle')) return;
    this.gateUntil.set(id, Date.now() + DOOR_OPEN_MS);
    this.workGates();
    this.win(g);
  }

  // Whoever is close shares the win, so a younger or slower friend is never left out.
  win(g) {
    const [mx, mz] = doorCentre(g);
    for (const p of this.players.values()) {
      if (isSolved(p.found, g.id) || Math.hypot(mx - p.x, mz - p.z) > GATE_NEAR) continue;
      markSolved(p.found, g.id);
      p.dirty = true;
      p.send({ t: 'solved', gate: g.id });
    }
  }

  // Gates that this room itself holds open, for friends' rooms to follow.
  ownGates(now = Date.now()) { return [...this.gateUntil].filter(([, until]) => until > now).map(([id]) => id); }

  workGates(now = Date.now()) {
    const w = this.world, all = [...this.players.values(), ...this.others.values()];
    for (const g of w.gates) {
      const open = w.openGates.has(g.id);
      let held = false;
      if (g.kind === 'team') {
        const px = cellCentre(g.px), pz = cellCentre(g.pz);
        const on = (p) => Math.hypot(p.x - px, p.z - pz) < PLATE_R;
        held = all.some(on);
        // Nobody around to help, or nobody who gets it? A friendly monster takes over the plate.
        const mine = [...this.players.values()].filter(on);
        if (!mine.length) this.plateSince.delete(g.id);
        else if (!this.plateSince.has(g.id)) this.plateSince.set(g.id, now);
        else if (!(this.gateUntil.get(g.id) > now)) {
          const friend = all.some((p) => !on(p) && Math.hypot(p.x - px, p.z - pz) < 8 * CELL);
          if (now - this.plateSince.get(g.id) > (friend ? 20_000 : 5000)) {
            this.gateUntil.set(g.id, now + HELPER_MS);
            this.plateSince.set(g.id, now + HELPER_MS);
            this.broadcast({ t: 'helper', gate: g.id, ms: HELPER_MS });
          }
        }
      }
      const until = this.gateUntil.get(g.id) ?? 0;
      if (until && until <= now) this.gateUntil.delete(g.id);
      held ||= until > now || this.gatesHeld.has(g.id);
      if (held && !open) {
        w.openGates.add(g.id);
        this.broadcast({ t: 'gate', id: g.id, open: true });
        for (const p of this.players.values()) this.arrive(p);
        if (g.kind === 'puzzle') this.win(g);
      } else if (!held && open) {
        const [mx, mz] = doorCentre(g);
        if (all.some((p) => Math.hypot(p.x - mx, p.z - mz) < 1.2)) continue; // never shut on anyone
        w.openGates.delete(g.id);
        this.broadcast({ t: 'gate', id: g.id, open: false });
      }
      // A team door is won when somebody gets through.
      if (w.openGates.has(g.id) && all.some((p) => cellOf(p.x) === g.bx && cellOf(p.z) === g.bz)) this.win(g);
    }
  }

  // Teleport to a waypoint this explorer has found.
  warp(p, id) {
    const q = this.world.waypoints.find((o) => o.id === id);
    if (!q || p.course || !knowsWay(p.found, id)) return;
    [p.x, p.z] = landing(q);
    p.y = 0; p.moving = false; p.ambush = null; p.steps = 0;
    p.dirty = true;
    p.send({ t: 'warp', way: id, x: p.x, z: p.z });
    this.arrive(p);
  }

  // --- Jumping courses (courses.js) ---
  // The explorer stays at the picture on the wall as far as the labyrinth is concerned.

  dive(p, id) {
    const q = this.world.portals[id];
    if (!q || cellOf(p.x) !== q.x || cellOf(p.z) !== q.z) return;
    const [mx, mz] = doorCentre(q);
    if (Math.hypot(mx - p.x, mz - p.z) > PORTAL_DIST + 1) return;
    p.course = [q.course, 0, 0, 0, 0];
    p.moving = false; p.y = 0; p.ambush = null;
    p.send({ t: 'dive', portal: id });
  }

  hop(p, { w, yaw, moving }) {
    const at = cleanWhere(w);
    if (!p.course || !at || at[0] !== p.course[0] || !Number.isFinite(yaw)) return;
    p.course = at; p.yaw = yaw % (Math.PI * 2); p.moving = !!moving;
  }

  finish(p, level) {
    if (!p.course || ![0, 1, 2].includes(level)) return;
    const [c, i] = p.course;
    if (!COURSES[c].parts[i].goal) return;
    const first = !hasHat(p.found, courseHat(c));
    if (!first && hasDone(p.found, c, level)) return;
    markDone(p.found, c, level);
    p.dirty = true;
    p.send({ t: 'cleared', course: c, level, first });
    if (!first) return;
    gainHat(p.found, courseHat(c));
    p.send({ t: 'gothat', hat: courseHat(c) });
    this.broadcast({ t: 'hat', id: p.id, hat: courseHat(c) });
  }

  wearHat(p, hat) {
    if (hat !== -1 && !hasHat(p.found, hat)) return;
    wear(p.found, hat);
    p.dirty = true;
    this.broadcast({ t: 'hat', id: p.id, hat });
  }

  dance(p, d) {
    if (!isIndex(d, DANCES) || Date.now() - p.danced < 400) return;
    p.danced = Date.now();
    this.broadcast({ t: 'dance', id: p.id, d }, p);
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
      const all = [...this.players.values()].map((p) => [p.id, +p.x.toFixed(2), +p.z.toFixed(2), +p.yaw.toFixed(2), p.moving ? 1 : 0, +p.y.toFixed(2), p.course]);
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
    this.workGates(now);
    // The explorer turned back before the surprise could happen: it comes soon, somewhere else.
    for (const p of this.players.values()) {
      if (p.ambush && now > p.ambush.until) { p.ambush = null; p.nextScare = Math.min(p.nextScare, now + 2000); }
    }
  }

  // Called on every step into a new cell, because surprises are for explorers who keep moving:
  // standing still is always a safe place.
  lurk(p, dx, dz, now = Date.now()) {
    if (p.ambush?.cell === this.world.idx(cellOf(p.x), cellOf(p.z))) p.ambush = null;
    if (now < p.nextScare || p.steps < 3) return;
    const dir = heading(dx, dz);
    const here = [cellOf(p.x), cellOf(p.z)];
    // Never the last two again, and never close to where the last ones happened.
    const kinds = new Set(shuffled(SCARE_KINDS[p.scare]).filter((k) => !p.scaredBy.includes(k)));
    if (p.scaredAt.some(([x, z]) => Math.hypot(x - here[0], z - here[1]) < 3)) return;
    for (const kind of kinds) {
      const msg = this.spook(p, kind, dir);
      if (!msg) continue;
      p.scaredBy = [kind, ...p.scaredBy].slice(0, 2);
      p.scaredAt = [here, ...p.scaredAt].slice(0, 12);
      const encore = kind === 'eyes' || Math.random() < SCARE_ENCORE[p.scare];
      const gap = between(encore ? [4, 9] : SCARE_GAP[p.scare]) * 1000 * this.scareScale;
      p.nextScare = now + gap;
      p.steps = 0;
      if (AMBUSH.has(kind)) p.ambush = { cell: this.world.idx(...msg.path[0]), until: now + 7000 };
      return;
    }
  }

  // A friendly scare. It is only ever a picture and a sound: nothing here can touch
  // a position, an item or the map, so an encounter cannot cost a child anything.
  // Returns null when this is not the place for that kind.
  spook(p, kind, dir = heading(-Math.sin(p.yaw), -Math.cos(p.yaw))) {
    const place = this.stage(kind, cellOf(p.x), cellOf(p.z), dir);
    if (!place) return null;
    const msg = { t: 'spook', id: ++this.spookId, kind, ...place, for: p.id };
    // Friends close by see it too.
    for (const q of this.players.values()) {
      if (q === p || Math.hypot(q.x - p.x, q.z - p.z) < 10 * CELL) q.send(msg);
    }
    return msg;
  }

  // Where it happens, for someone in cell (cx, cz) who walks towards `dir`. Everything starts out of
  // sight: inside a wall, above the ceiling, round a corner, behind their back or in the dark.
  stage(kind, cx, cz, dir) {
    const w = this.world;
    const open = ([x, z], d) => !w.hasWall(x, z, d.bit);
    const go = ([x, z], d) => [x + d.dx, z + d.dz];
    const sides = shuffled(DIRS.filter((d) => d.dx * dir.dx + d.dz * dir.dz === 0));
    const here = [cx, cz];
    const line = [];
    for (let c = here; line.length < 5 && open(c, dir);) { c = go(c, dir); line.push(c); }
    const next = line[0];

    if (kind === 'window') {
      // Straight ahead if there is a wall to walk up to, else on one side. Never in a door.
      const cell = next ?? here;
      const wall = [dir, ...(next ? sides : [])].find((d) => !open(cell, d) && !w.doorAt.has(`${w.idx(...cell)}:${d.bit}`) && !w.gateAt.has(`${w.idx(...cell)}:${d.bit}`)
        && !w.portalAt.has(`${w.idx(...cell)}:${d.bit}`));
      return wall ? { path: [cell], side: wall.bit } : null;
    }
    if (kind === 'behind') {
      const back = DIRS.find((d) => d.bit === dir.opp);
      return open(here, back) ? { path: [go(here, back)] } : null;
    }
    if (!next) return null;
    if (kind === 'corner') {
      const side = sides.find((d) => open(next, d) && !w.sees(cx, cz, ...go(next, d)));
      return side ? { path: [next, go(next, side)] } : null;
    }
    if (kind === 'dash') {
      const cross = line.slice(1, 4).find((c) => sides.every((d) => open(c, d)));
      return cross ? { path: [go(cross, sides[0]), cross, go(cross, sides[1])] } : null;
    }
    if (kind === 'eyes') return line.length >= 4 ? { path: [line.at(-1)] } : null;
    if (kind === 'runner') return { path: this.runAway(next, here) };
    return { path: [next] };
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

// The compass direction closest to (dx, dz).
const heading = (dx, dz) => DIRS.reduce((a, b) => (b.dx * dx + b.dz * dz > a.dx * dx + a.dz * dz ? b : a));

function doorCentre(d) {
  const dir = DIRS.find((q) => q.bit === d.dir);
  return [cellCentre(d.x) + (dir.dx * CELL) / 2, cellCentre(d.z) + (dir.dz * CELL) / 2];
}
