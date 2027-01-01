// The rules of the game, played by bots that walk the labyrinth cell by cell.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Store } from '../server/store.js';
import { Room, SCARE_KINDS } from '../shared/room.js';
import { World, generateWorld, cellCentre, cellOf, DIRS } from '../shared/world.js';
import { COURSES, courseHat, hasDone } from '../shared/courses.js';
import { knowsWay } from '../shared/waypoints.js';
import { hasHat, isSolved } from '../shared/gates.js';
import { SEEN, FROM_PARCHMENT } from '../shared/game.js';

function setup(seed = 11) {
  const store = new Store(':memory:');
  store.addWorld('T', generateWorld(seed).serialize());
  const room = new Room('T', store.getWorld('T'), store);
  let n = 0;
  const join = (scare = 'spooky') => {
    const p = room.newPlayer({ a: 1, b: 2, c: 3 }, `hash${n++}`);
    p.inbox = [];
    room.enter(p, (m) => p.inbox.push(m), scare);
    return p;
  };
  return { store, room, join };
}

function step(room, p, x, z) {
  p.budget = 20;
  room.move(p, { x: cellCentre(x), z: cellCentre(z), yaw: 0, moving: true });
}

function walkTo(room, p, tx, tz) {
  const w = room.world;
  const dist = w.distances(tx, tz);
  let x = cellOf(p.x), z = cellOf(p.z);
  assert.ok(dist[w.idx(x, z)] >= 0, 'target is reachable');
  while (x !== tx || z !== tz) {
    const d = DIRS.find((q) => !w.hasWall(x, z, q.bit) && dist[w.idx(x + q.dx, z + q.dz)] === dist[w.idx(x, z)] - 1);
    x += d.dx; z += d.dz;
    step(room, p, x, z);
    assert.deepEqual([cellOf(p.x), cellOf(p.z)], [x, z]);
  }
}

const got = (p, t) => p.inbox.filter((m) => m.t === t);

test('explorers start at different entry points and only know what they saw', () => {
  const { room, join } = setup();
  const all = Array.from({ length: 8 }, () => join());
  assert.equal(new Set(all.map((p) => `${p.x},${p.z}`)).size, 8);
  assert.equal(new Set(all.map((p) => `${p.look.a},${p.look.b}`)).size, 8, 'everyone has their own name');
  assert.equal(new Set(all.map((p) => p.look.c)).size, 8, 'and colour');
  const count = (p) => p.known.filter((v) => v === SEEN).length;
  const [a, b] = all;
  const before = count(a), other = count(b);
  assert.ok(before > 0 && before < 100);
  const it = room.world.items.find((i) => i.kind === 'key');
  walkTo(room, a, it.x, it.z);
  assert.ok(count(a) > before, 'the map grows while walking');
  assert.equal(count(b), other, "a friend's walk does not reveal my map");
});

test('parchment, key, secret door, teddy: the whole loop', () => {
  const { room, join } = setup();
  const a = join(), b = join();
  const w = room.world;
  const dist = w.distances(cellOf(a.x), cellOf(a.z));
  const near = (list) => list.reduce((p, q) => (dist[w.idx(q.x, q.z)] < dist[w.idx(p.x, p.z)] ? q : p));
  const door = near(w.doors);

  // Without a key the door stays shut.
  walkTo(room, a, door.x, door.z);
  a.found.clear();
  room.handle(a, { t: 'open', door: door.id });
  assert.equal(got(a, 'locked').length, 1);
  assert.equal(w.openDoors.size, 0);

  const parchment = w.items.find((i) => i.kind === 'parchment' && i.tx === door.x && i.tz === door.z);
  a.known.fill(0);
  walkTo(room, a, parchment.x, parchment.z);
  assert.ok(a.found.has(parchment.id));
  assert.ok(a.known.some((v) => v === FROM_PARCHMENT));
  assert.ok(a.doors.has(door.id));

  const key = near(w.items.filter((i) => i.kind === 'key' && i.shape === door.shape));
  walkTo(room, a, key.x, key.z);
  assert.ok(a.found.has(key.id));
  assert.ok(!b.found.has(key.id), 'friends still find their own copy');

  // Too far away, then close enough.
  room.handle(a, { t: 'open', door: door.id });
  if (Math.hypot(key.x - door.x, key.z - door.z) > 2) assert.equal(w.openDoors.size, 0);
  walkTo(room, a, door.x, door.z);
  room.handle(a, { t: 'open', door: door.id });
  assert.ok(w.openDoors.has(door.id));
  assert.equal(got(b, 'door').length, 1, 'the door opens for everyone');

  const teddy = w.items.find((i) => i.kind === 'teddy' && i.name === door.id);
  walkTo(room, a, teddy.x, teddy.z);
  assert.ok(a.found.has(teddy.id));
  assert.equal(got(b, 'cheer').length, 1);

  // The door shuts behind a, who can still get out without any key.
  room.tick(Date.now() + 60_000);
  assert.ok(!w.openDoors.has(door.id));
  a.found.clear();
  const dir = DIRS.find((d) => d.bit === door.dir);
  walkTo(room, a, door.x + dir.dx, door.z + dir.dz);
  room.handle(a, { t: 'open', door: door.id });
  assert.ok(w.openDoors.has(door.id), 'nobody can be locked in');
  walkTo(room, a, door.x, door.z);
  room.tick(Date.now() + 60_000);
  assert.ok(w.openDoors.has(door.id), 'a door never shuts on someone standing in it');
});

test('walls, teleports and nonsense are refused', () => {
  const { room, join } = setup();
  const a = join();
  const at = [a.x, a.z];
  const cx = cellOf(a.x), cz = cellOf(a.z);
  for (const d of DIRS) if (room.world.hasWall(cx, cz, d.bit)) step(room, a, cx + d.dx, cz + d.dz);
  step(room, a, cx + 5, cz);
  step(room, a, -1, -1);
  a.budget = 0;
  room.move(a, { x: a.x + 1.9, z: a.z, yaw: 0 });
  for (const m of [{ t: 'move' }, { t: 'move', x: 'a', z: null, yaw: {} }, { t: 'open', door: 'x' }, { t: 'emote', e: 99 }, { t: 'emote', e: '<b>' }, { t: 'scare', level: 7 }, {}]) room.handle(a, m);
  assert.deepEqual([a.x, a.z], at);
  assert.equal(got(a, 'emote').length, 0);
  assert.equal(a.scare, 'cozy');
});

test('friendly scares never change anything about an explorer, and always start out of sight', () => {
  const { room, join } = setup();
  const a = join('extra'), w = room.world;
  const state = () => JSON.stringify([a.x, a.z, a.yaw, a.budget, a.known.join(''), [...a.found], [...a.doors]]);
  const happened = new Set();
  for (let i = 0; i < w.cells.length; i += 7) {
    const cx = i % w.size, cz = Math.floor(i / w.size);
    Object.assign(a, { x: cellCentre(cx), z: cellCentre(cz) });
    const before = state();
    for (const kind of new Set(Object.values(SCARE_KINDS).flat())) {
      for (const dir of DIRS) {
        const m = room.spook(a, kind, dir);
        if (!m) continue;
        happened.add(kind);
        for (const [x, z] of m.path) assert.ok(w.inside(x, z));
        const [x, z] = m.path[0], back = DIRS.find((d) => d.bit === dir.opp);
        if (kind === 'window') {
          assert.ok(w.hasWall(x, z, m.side) && !w.doorAt.has(`${w.idx(x, z)}:${m.side}`), 'a window needs a plain wall');
        } else assert.ok(x !== cx || z !== cz, 'never on top of anyone');
        if (kind === 'corner') assert.ok(!w.sees(cx, cz, ...m.path[1]), 'hidden behind the corner');
        if (kind === 'behind') assert.deepEqual([x, z], [cx + back.dx, cz + back.dz]);
        if (kind === 'runner') assert.ok(m.path.every((c, k) => !k || Math.hypot(c[0] - cx, c[1] - cz) > Math.hypot(m.path[k - 1][0] - cx, m.path[k - 1][1] - cz)), 'only ever runs away');
      }
    }
    assert.equal(state(), before);
  }
  assert.deepEqual([...happened].sort(), [...new Set(Object.values(SCARE_KINDS).flat())].sort());
});

test('surprises come often, at uneven moments, and do not repeat', () => {
  for (const [level, least, most] of [['cozy', 18, 90], ['spooky', 40, 100], ['extra', 60, 180]]) {
    const { room, join } = setup();
    const p = join(level);
    p.inbox = [];
    // An hour of walking, a new cell every 1.2 seconds.
    const start = Date.now(), scares = [];
    let at = [cellOf(p.x), cellOf(p.z)], dir = null;
    for (let s = 0; s < 3600; s += 1.2) {
      const ways = DIRS.filter((d) => !room.world.hasWall(...at, d.bit));
      const on = ways.filter((d) => d.opp !== dir?.bit);
      const pickFrom = dir && ways.includes(dir) && Math.random() < 0.8 ? [dir] : on.length ? on : ways;
      dir = pickFrom[Math.floor(Math.random() * pickFrom.length)];
      at = [at[0] + dir.dx, at[1] + dir.dz];
      Object.assign(p, { x: cellCentre(at[0]), z: cellCentre(at[1]) });
      p.steps++;
      const now = start + s * 1000, before = p.inbox.length;
      room.lurk(p, dir.dx, dir.dz, now);
      room.tick(now);
      for (const m of p.inbox.slice(before)) if (m.t === 'spook') scares.push({ ...m, s });
    }
    assert.ok(scares.length >= least && scares.length <= most, `${level}: ${scares.length} an hour`);
    assert.ok(scares[0].s > 11, 'never right at the start');
    assert.ok(scares.every((m, i) => !i || m.kind !== scares[i - 1].kind));
    assert.ok(scares.every((m) => SCARE_KINDS[level].includes(m.kind)));
  }
});

// --- Puzzle and team doors ---

const put = (p, x, z) => Object.assign(p, { x: cellCentre(x), z: cellCentre(z) });

test('gates only ever add ways: shut they are the old walls, and both sides connect without them', () => {
  for (const seed of [3, 11, 29]) {
    const layout = generateWorld(seed).serialize(), before = JSON.stringify(layout);
    const w = World.deserialize(layout), again = World.deserialize(JSON.parse(before));
    assert.deepEqual(w.gates, again.gates, 'a saved labyrinth always gets the same gates');
    assert.equal(JSON.stringify(w.serialize()), before, 'nothing about the saved layout changes');
    assert.ok(w.gates.length >= 24);
    const dist = w.distances(w.entries[0].x, w.entries[0].z);
    for (const g of w.gates) {
      assert.ok(w.hasWall(g.x, g.z, g.dir));
      for (const [x, z] of [[g.x, g.z], [g.bx, g.bz], [g.px, g.pz]]) assert.ok(dist[w.idx(x, z)] >= 0, 'can be walked to with every gate shut');
      assert.ok(w.canStep(g.x, g.z, g.px, g.pz));
      w.openGates.add(g.id);
      assert.ok(w.canStep(g.x, g.z, g.bx, g.bz) && w.canStep(g.bx, g.bz, g.x, g.z));
      w.openGates.clear();
    }
  }
});

test('a puzzle door opens for everyone near, and the hat is only for those who won', () => {
  const { room, join, store } = setup();
  const a = join(), b = join(), far = join();
  const g = room.world.gates.find((q) => q.kind === 'puzzle');
  put(a, g.bx, g.bz); room.pickUp(a);
  assert.equal(got(a, 'gothat').length, 0, 'the long way round finds no hat');
  put(a, g.px, g.pz); put(b, g.x, g.z);
  room.handle(b, { t: 'pull', gate: g.id });
  room.handle(far, { t: 'solve', gate: g.id });
  assert.ok(!room.world.openGates.has(g.id));
  room.handle(b, { t: 'solve', gate: g.id });
  assert.ok(room.world.openGates.has(g.id));
  assert.equal(got(a, 'solved').length, 1, 'the friend next to it wins too');
  assert.equal(got(far, 'solved').length, 0);
  put(a, g.bx, g.bz); room.pickUp(a);
  assert.deepEqual(got(a, 'gothat'), [{ t: 'gothat', hat: g.id }]);
  assert.equal(got(b, 'hat')[0].hat, g.id);
  room.handle(b, { t: 'hat', hat: g.id });
  assert.equal(room.publicInfo(b).hat, -1, 'nobody wears a hat they have not found');
  room.save();
  assert.ok(isSolved(store.getPlayer('T', 'hash0').found, g.id));
  assert.equal(room.publicInfo(store.getPlayer('T', 'hash0')).hat, g.id);
  // It shuts later, never on anyone, and the handle inside always works.
  room.tick(Date.now() + 21_000);
  assert.ok(!room.world.openGates.has(g.id));
  far.found.clear(); put(far, g.bx, g.bz);
  room.handle(far, { t: 'pull', gate: g.id });
  assert.ok(room.world.openGates.has(g.id), 'nobody is locked in');
});

test('a team door: one holds, one goes; alone, a helper comes; nobody is left behind', () => {
  const { room, join } = setup();
  const a = join(), b = join();
  const g = room.world.gates.find((q) => q.kind === 'team'), open = () => room.world.openGates.has(g.id);
  const t0 = Date.now();
  put(b, g.x, g.z);
  room.tick(t0);
  assert.ok(!open());
  room.handle(b, { t: 'solve', gate: g.id });
  assert.ok(!open(), 'a team door has no puzzle');
  put(a, g.px, g.pz); room.tick(t0 + 100);
  assert.ok(open());
  assert.equal(got(a, 'solved').length, 0, 'not won by standing there');
  put(b, g.bx, g.bz); room.tick(t0 + 200);
  assert.equal(got(a, 'solved').length + got(b, 'solved').length, 2, 'both win');
  // The holder disconnects: it shuts, and b opens it from inside.
  room.leave(a); room.tick(t0 + 300);
  assert.ok(!open());
  room.handle(b, { t: 'pull', gate: g.id });
  assert.ok(open());
  room.leave(b);

  const alone = join();
  room.gateUntil.clear();
  put(alone, g.px, g.pz);
  room.tick(t0 + 1000); room.tick(t0 + 5900);
  assert.equal(got(alone, 'helper').length, 0);
  room.tick(t0 + 6100);
  assert.equal(got(alone, 'helper').length, 1);
  put(alone, g.x, g.z); room.tick(t0 + 9000);
  assert.ok(open(), 'the helper keeps holding');
  put(alone, g.bx, g.bz); room.tick(t0 + 9100);
  assert.equal(got(alone, 'solved').length, 1);
  put(alone, g.x, g.z); room.tick(t0 + 22_000);
  assert.ok(!open());
});

test('a jumping course: in at the picture, out at the same place, and the hat only at the end', () => {
  const { room, store, join } = setup();
  const p = join(), friend = join(), w = room.world, q = w.portals[0];
  room.handle(p, { t: 'dive', portal: q.id });
  assert.equal(p.course, null, 'not from far away');
  walkTo(room, p, q.x, q.z);
  room.handle(p, { t: 'dive', portal: q.id });
  assert.deepEqual(got(p, 'dive').at(-1), { t: 'dive', portal: q.id });
  const at = [p.x, p.z];
  room.handle(p, { t: 'finish', level: 0 });
  assert.equal(got(p, 'cleared').length, 0, 'not from the start');
  for (const bad of [null, [q.course, 99, 0, 0, 0], [(q.course + 1) % 6, 1, 0, 0, 0], [q.course, 1, NaN, 0, 0], 'x']) room.handle(p, { t: 'hop', w: bad, yaw: 0 });
  assert.deepEqual(p.course, [q.course, 0, 0, 0, 0]);
  room.handle(p, { t: 'hop', w: [q.course, 3, 0.5, 1, 0], yaw: 1, moving: true });
  room.handle(p, { t: 'move', x: p.x + 1, z: p.z, yaw: 0 });
  assert.deepEqual([p.x, p.z], at, 'the labyrinth keeps the place');
  room.tick();
  assert.deepEqual(got(friend, 'at').at(-1).p.find((e) => e[0] === p.id)[6], [q.course, 3, 0.5, 1, 0]);
  room.handle(p, { t: 'hop', w: [q.course, COURSES[q.course].parts.length - 1, 0, 0, 0], yaw: 0 });
  room.handle(p, { t: 'finish', level: 0 });
  room.handle(p, { t: 'finish', level: 0 });
  room.handle(p, { t: 'finish', level: 2 });
  assert.deepEqual(got(p, 'cleared').map((m) => [m.level, m.first]), [[0, true], [2, false]]);
  assert.ok(hasHat(p.found, courseHat(q.course)) && hasDone(p.found, q.course, 2));
  assert.equal(got(friend, 'hat').at(-1).hat, courseHat(q.course));
  // Gone in the middle of it: back at the picture next time, with everything.
  room.leave(p);
  const saved = store.getPlayer('T', 'hash0');
  assert.deepEqual([saved.x, saved.z], at);
  assert.ok(hasHat(saved.found, courseHat(q.course)));
});

test('waypoints: found by walking there, and only then a place to teleport to', () => {
  const { room, store, join } = setup();
  const p = join(), w = room.world;
  assert.equal(w.waypoints.length, 24);
  assert.ok(knowsWay(p.found, p.entry), 'the way in is known from the start');
  const near = w.distances(w.entries[p.entry].x, w.entries[p.entry].z), id = w.waypoints.slice(8).sort((a, b) => near[w.idx(a.x, a.z)] - near[w.idx(b.x, b.z)])[0].id, q = w.waypoints[id];
  const from = [p.x, p.z];
  for (const bad of [id, -1, 99, null, 'x']) room.handle(p, { t: 'warp', way: bad });
  assert.deepEqual([p.x, p.z], from, 'not before it is found');
  walkTo(room, p, q.x, q.z);
  assert.ok(got(p, 'way').some((m) => m.way === id));
  room.handle(p, { t: 'warp', way: p.entry });
  assert.deepEqual([cellOf(p.x), cellOf(p.z)], [w.entries[p.entry].x, w.entries[p.entry].z]);
  // A step that was on its way from the old place does not undo it.
  room.handle(p, { t: 'move', x: cellCentre(q.x), z: cellCentre(q.z), yaw: 0 });
  assert.deepEqual([cellOf(p.x), cellOf(p.z)], [w.entries[p.entry].x, w.entries[p.entry].z]);
  assert.ok(got(p, 'pos').length > 0);
  room.handle(p, { t: 'warp', way: id });
  assert.deepEqual([cellOf(p.x), cellOf(p.z)], [q.x, q.z]);
  room.leave(p);
  assert.ok(knowsWay(store.getPlayer('T', 'hash0').found, id), 'kept');
});

test('waypoints are spread out, stay where they are, and never stand on anything else', () => {
  for (const seed of [1, 5, 11, 2024]) {
    const layout = generateWorld(seed).serialize(), w = World.deserialize(layout);
    assert.deepEqual(w.waypoints, World.deserialize(layout).waypoints);
    const taken = new Set([...w.items, ...w.gates, ...w.portals, ...w.doors, ...w.gates.flatMap((g) => [{ x: g.bx, z: g.bz }, { x: g.px, z: g.pz }])].map((o) => w.idx(o.x, o.z)));
    const dist = w.distances(w.entries[0].x, w.entries[0].z);
    for (const q of w.waypoints) {
      assert.ok(!taken.has(w.idx(q.x, q.z)) && dist[w.idx(q.x, q.z)] >= 0);
      assert.ok(w.waypoints.every((o) => o === q || Math.hypot(o.x - q.x, o.z - q.z) >= 12), 'far apart');
    }
  }
});
