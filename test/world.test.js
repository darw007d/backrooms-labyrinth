import test from 'node:test';
import assert from 'node:assert/strict';
import { generateWorld, World, DIRS, parchmentCells } from '../shared/world.js';

for (const seed of [1, 2, 3, 77, 123456, 4294967295]) {
  test(`labyrinth ${seed} is fair and fully explorable`, () => {
    const w = generateWorld(seed);
    assert.equal(w.size, 120);
    assert.equal(w.entries.length, 8);
    assert.equal(w.rooms.length, 24);

    // Walls agree from both sides, and the border is closed.
    for (let z = 0; z < w.size; z++) {
      for (let x = 0; x < w.size; x++) {
        for (const d of DIRS) {
          if (!w.inside(x + d.dx, z + d.dz)) assert.ok(w.hasWall(x, z, d.bit));
          else assert.equal(w.hasWall(x, z, d.bit), w.hasWall(x + d.dx, z + d.dz, d.opp));
        }
      }
    }

    // With the doors shut, exactly the secret rooms are out of reach.
    const shut = w.distances(w.entries[0].x, w.entries[0].z);
    shut.forEach((d, i) => assert.equal(d === -1, w.roomOf.has(i)));
    // Everything needed to open the doors is outside them.
    for (const it of w.items) assert.equal(shut[w.idx(it.x, it.z)] === -1, it.kind === 'teddy');
    for (const d of w.doors) assert.ok(w.items.some((i) => i.kind === 'key' && i.shape === d.shape));

    // Close to each entry: a parchment that shows a secret door, and the key for it.
    for (const e of w.entries) {
      const dist = w.distances(e.x, e.z);
      const near = (i, max) => dist[w.idx(i.x, i.z)] >= 0 && dist[w.idx(i.x, i.z)] <= max;
      assert.ok(w.items.some((p) => p.kind === 'parchment' && near(p, 6)
        && w.doors.some((d) => d.x === p.tx && d.z === p.tz
          && w.items.some((k) => k.kind === 'key' && k.shape === d.shape && near(k, 13)))));
    }

    // With every door open, every cell can be reached.
    w.doors.forEach((d) => w.openDoors.add(d.id));
    assert.ok(w.distances(w.entries[0].x, w.entries[0].z).every((d) => d >= 0));
  });
}

test('same seed gives the same labyrinth, and saving keeps it intact', () => {
  const a = generateWorld(9);
  assert.deepEqual(a.serialize(), generateWorld(9).serialize());
  const b = World.deserialize(JSON.parse(JSON.stringify(a.serialize())));
  assert.deepEqual(b.serialize(), a.serialize());
  assert.deepEqual(b.distances(5, 5), a.distances(5, 5));
});

test('sight and parchments cover small sections only', () => {
  const w = generateWorld(5);
  const e = w.entries[0];
  const seen = w.visibleFrom(e.x, e.z);
  assert.ok(seen.length > 1 && seen.length < 100);
  assert.ok(seen.every((i) => !w.roomOf.has(i)), 'cannot see through a shut secret door');
  const p = w.items.find((i) => i.kind === 'parchment');
  assert.ok(parchmentCells(w, p).length < 0.01 * w.size * w.size);
});

test('walking into a wall never goes through it', () => {
  const w = generateWorld(3);
  const e = w.entries[0];
  let x = e.x * 4 + 2, z = e.z * 4 + 2, seed = 1;
  let cell = [e.x, e.z];
  for (let i = 0; i < 20000; i++) {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff;
    const a = ((i >> 5) * 2.399) + (seed % 100) / 200;
    [x, z] = w.collide(x + Math.cos(a) * 0.3, z + Math.sin(a) * 0.3, 0.35);
    const next = [Math.floor(x / 4), Math.floor(z / 4)];
    assert.ok(w.canStep(...cell, ...next), `step ${i}: ${cell} -> ${next}`);
    cell = next;
  }
});
