// Bots play every jumping course, on every level of help.
import test from 'node:test';
import assert from 'node:assert/strict';
import { COURSES, COURSE_COUNT, PORTAL_COUNT, Run } from '../shared/courses.js';
import { RUN, WALK } from '../shared/game.js';
import { DIRS, World, generateWorld } from '../shared/world.js';

// Walks to the edge in the direction of the next thing and jumps. `careful` bots wait for the right moment.
function play(course, level, { careful, limit = 400 }) {
  const r = new Run(course, level), dt = 1 / 30;
  let time = 0, falls = 0, bubbles = 0;
  while (!r.finished && time < limit) {
    time += dt;
    if (r.stuck) { r.bubble(); bubbles++; }
    const next = r.parts[Math.min(r.parts.length - 1, r.last + 1)], [nx, ny, nz] = r.at(next, r.t + 0.5);
    const here = r.on >= 0 && r.parts[r.on], beam = here?.hz > 2 && r.z > here.z - here.hz + 0.6; // to the end of a beam first
    const dx = (beam ? here.x : nx) - r.x, dz = nz - r.z, d = Math.hypot(dx, dz) || 1;
    let speed = careful ? RUN : WALK;
    if (r.on >= 0) {
      const edge = r.outside(r.parts[r.on], r.x + (dx / d) * 0.45, r.z + (dz / d) * 0.45) > 0;
      const gap = r.outside(next, r.x, r.z);
      const ready = !careful || (r.there(next, r.t + 0.6 * r.help.pace) === 1 && gap < 3.1 && ny - r.y < 0.75);
      if (edge && ready) r.jump();
      if (edge && !ready) speed = 0;
      if (r.parts[r.on].sweep) { // jump when the broom comes near
        const a = r.broom(r.parts[r.on]), [X, , Z] = r.at(r.parts[r.on]);
        const me = Math.atan2(r.z - Z, r.x - X), off = ((me - a) % Math.PI + Math.PI) % Math.PI;
        const mid = Math.hypot(r.x - X, r.z - Z);
        if (off * mid < 0.9 || (mid < 1.7 && (X - r.x) * dx + (Z - r.z) * dz > 0)) r.jump();
      }
    } else if (careful) {
      // Arrive over the middle as the jump comes down.
      const f = r.flight(next, r.vy);
      speed = f ? Math.min(RUN, Math.hypot(f.dx, f.dz) / f.time) : RUN;
    }
    r.step(dt, (dx / d) * speed, (dz / d) * speed);
    falls += r.events.filter((e) => e === 'splash').length;
    r.events.length = 0;
    assert.ok([r.x, r.y, r.z].every(Number.isFinite));
  }
  return { done: !!r.finished, time: Math.round(time), falls, bubbles, at: r.last };
}

test('every course can be finished without the bubble by someone who jumps well, on every level', (t) => {
  for (let c = 0; c < COURSE_COUNT; c++) for (const level of [0, 1, 2]) {
    const r = play(c, level, { careful: true });
    t.diagnostic(`course ${c} level ${level}: ${JSON.stringify(r)}`);
    assert.ok(r.done, `course ${c} level ${level} at ${r.at}`);
    assert.equal(r.bubbles, 0, `course ${c} level ${level}`);
  }
});

test('on the easy level it is enough to walk forward and press jump', (t) => {
  for (let c = 0; c < COURSE_COUNT; c++) {
    const r = play(c, 0, { careful: false });
    t.diagnostic(`course ${c}: ${JSON.stringify(r)}`);
    assert.ok(r.done, `course ${c} at ${r.at}`);
    assert.ok(r.falls <= 6, `course ${c}: ${r.falls} falls`);
  }
});

test('nobody is ever stuck: falling leads back to safe ground, and the bubble always gets to the end', () => {
  for (let c = 0; c < COURSE_COUNT; c++) {
    const r = new Run(c, 2);
    for (let n = 0; !r.finished && n < 40; n++) { r.bubble(); for (let i = 0; i < 100; i++) r.step(1 / 30, 0, 0); assert.ok(!r.ride); }
    assert.ok(r.finished);
    const f = new Run(c, 1);
    for (let i = 0; i < 400; i++) f.step(1 / 30, 3, 0); // straight off the side, again and again
    assert.ok(f.falls >= 2 && f.stuck);
    for (let i = 0; i < 60; i++) f.step(1 / 30, 0, 0);
    assert.ok(f.on === f.base, 'back on safe ground');
  }
});

test('whoever keeps walking into the turning broom is offered the bubble', () => {
  const r = new Run(5, 0, 4);
  for (let i = 0; i < 900 && !r.stuck; i++) r.step(1 / 30, -Math.sin(r.face) * 3.6, -Math.cos(r.face) * 3.6);
  assert.ok(r.stuck || r.last > 4);
});

test('the pictures hang on walls that were always there, and stay where they are', () => {
  for (const seed of [1, 5, 11, 2024]) {
    const layout = generateWorld(seed).serialize(), w = World.deserialize(layout), again = World.deserialize(layout);
    assert.deepEqual(w.portals, again.portals);
    assert.equal(w.portals.length, PORTAL_COUNT);
    assert.equal(new Set(w.portals.map((p) => p.course)).size, COURSE_COUNT);
    for (const p of w.portals) {
      assert.ok(w.hasWall(p.x, p.z, p.dir));
      const key = `${w.idx(p.x, p.z)}:${p.dir}`;
      assert.ok(!w.gateAt.has(key) && !w.doorAt.has(key));
      assert.ok(DIRS.some((d) => !w.hasWall(p.x, p.z, d.bit)));
    }
    for (const e of w.entries) { const d = w.distances(e.x, e.z); assert.ok(w.portals.some((p) => d[w.idx(p.x, p.z)] <= 30), 'one near every entry'); }
  }
});
assert.ok(COURSES.every((c) => c.parts.length > 12));
