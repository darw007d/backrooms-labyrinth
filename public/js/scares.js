// Friendly scares. The server picks the kind and the place (shared/room.js, "stage"), always somewhere the
// explorer cannot see yet. This file waits for the right moment and acts it out, at the level this explorer
// chose, even when the surprise was meant for a friend. Nothing here ever touches a player: whatever jumps
// out stops short, holds a face, and is gone.
import * as THREE from 'three';
import { CELL, WALL_H } from '../shared/game.js';
import { DIRS, cellCentre } from '../shared/world.js';
import { sounds } from './audio.js';
import { WIN } from './props.js';

const TINTS = ['#ffffff', '#ffc9de', '#bfe9ff', '#d6ffc2', '#ffe0a8'];
const TOYS = ['#ff6b6b', '#ffd43b', '#4dabf7', '#69db7c', '#da77f2'];
const ease = (v) => { const u = Math.max(0, Math.min(1, v)); return u * u * (3 - 2 * u); };
const snap = (v) => 1 - (1 - Math.max(0, Math.min(1, v))) ** 3; // starts at full speed
const mix = (a, b, f) => a + (b - a) * f;
// What a cozy explorer sees when a friend gets a real fright.
const GENTLE = { drop: 'rain', corner: 'peek', behind: 'peek', blackout: 'dance', dash: 'runner', eyes: null };
const WAIT = 8; // seconds before a surprise that nobody walks into gives up

// `target` is whoever it is meant for: { x, z, yaw }, always up to date. `onFright` is called at a real jump scare.
export function playScare(view, me, target, msg, getLevel, onFright = () => {}) {
  const cozy = getLevel() === 'cozy', extra = getLevel() === 'extra';
  const kind = cozy && msg.kind in GENTLE ? GENTLE[msg.kind] : msg.kind;
  if (!kind) return;
  const world = view.world;
  const [cx, cz] = msg.path[0].map(cellCentre);
  const mine = target === me;

  const from = (o, p) => Math.hypot(o.x - p.x, o.z - p.z);
  const pan = (p) => {
    const a = Math.atan2(-(p.x - me.x), -(p.z - me.z)) - me.yaw;
    return Math.max(-0.8, Math.min(0.8, -Math.sin(a) * 0.8));
  };
  const near = (p) => from(me, p) < 9 * CELL;
  const say = (sound, p) => { if (near(p)) sounds[sound](pan(p)); };
  const facing = (p, to = target) => Math.atan2(to.x - p.x, to.z - p.z);
  // How straight someone looks at a point: 1 is dead ahead, -1 is right behind them.
  const sight = (o, p) => {
    const dx = p.x - o.x, dz = p.z - o.z, d = Math.hypot(dx, dz) || 1;
    return (-Math.sin(o.yaw) * dx - Math.cos(o.yaw) * dz) / d;
  };
  const fright = (p) => {
    if (from(me, p) > 2.5 * CELL) { say('snicker', p); return; }
    sounds.sting(pan(p));
    view.jolt(extra ? 1 : 0.7);
    if (mine) onFright();
  };
  // A free place in front of someone, `d` metres away or as far as the walls allow.
  const inFront = (o, d) => {
    const c = [Math.floor(o.x / CELL), Math.floor(o.z / CELL)];
    for (let r = d; r > 0.9; r -= 0.2) {
      const x = o.x - Math.sin(o.yaw) * r, z = o.z - Math.cos(o.yaw) * r;
      if (!world.canStep(...c, Math.floor(x / CELL), Math.floor(z / CELL))) continue;
      const [fx, fz] = world.collide(x, z, 0.45);
      if (Math.hypot(fx - x, fz - z) < 0.3) return { x: fx, z: fz };
    }
    return null;
  };

  const props = [];
  const put = (o) => { props.push(o); view.scene.add(o); return o; };
  const clear = () => { for (const o of props) view.drop(o); return false; };
  // Wait, out of sight, until `ready`; then act every frame until `act` returns false.
  const when = (ready, begin, act) => {
    let t0 = null;
    view.addEffect((age, dt) => {
      if (t0 === null) {
        if (age > WAIT) return false;
        if (!ready(age)) return true;
        t0 = age;
        if (begin() === false) return clear();
      }
      return act(age - t0, dt) || clear();
    });
  };
  const once = {};
  const first = (name, f) => { if (!once[name]) { once[name] = true; f(); } };

  const acts = {
    // Shutters that were not there a moment ago fly open, and something leans out.
    window() {
      const dir = DIRS.find((d) => d.bit === msg.side);
      const at = { x: cx + dir.dx * (CELL / 2 - 0.11), z: cz + dir.dz * (CELL / 2 - 0.11) };
      const turn = Math.atan2(-dir.dx, -dir.dz);
      // Now and then it knocks first, or opens on nothing but two eyes.
      const knock = !cozy && msg.id % 4 === 1, wait = !cozy && msg.id % 4 === 3 ? 1.3 : 0;
      const open = knock ? 1 : 0, out = open + wait + (cozy ? 0.5 : 0.04);
      let w, m, eyes, shut = Infinity;
      when(() => from(target, at) < 2.3 || (from(target, at) < 3.7 && sight(target, at) > 0.45), () => {
        w = put(view.props.window.clone());
        w.position.set(at.x, WIN.y, at.z);
        w.rotation.y = turn;
        // The thing inside only shows through the opening, and may spread out in front of it.
        const right = new THREE.Vector3(Math.cos(turn), 0, -Math.sin(turn)), mid = new THREE.Vector3(at.x, WIN.y, at.z);
        const edge = (n, d) => new THREE.Plane().setFromNormalAndCoplanarPoint(
          n.clone().add(new THREE.Vector3(-dir.dx, 0, -dir.dz).multiplyScalar(0.6)).normalize(), mid.clone().addScaledVector(n, -d));
        m = put(cozy ? view.addMonster(TINTS[msg.id % TINTS.length]) : view.addLurker());
        view.clip(m, [edge(right, WIN.w / 2), edge(right.clone().negate(), WIN.w / 2), edge(new THREE.Vector3(0, 1, 0), WIN.h / 2)]);
        m.visible = false;
        eyes = put(view.props.eyes.clone());
        eyes.position.set(at.x - dir.dx * 0.02, WIN.y + 0.2, at.z - dir.dz * 0.02);
        eyes.rotation.y = turn;
        eyes.visible = false;
        if (knock) say('knock', at);
      }, (t) => {
        const o = cozy ? ease((t - open) / 0.5) : snap((t - open) / 0.13);
        if (t > open) first('open', () => { say(cozy ? 'creak' : 'bang', at); eyes.visible = wait > 0; });
        if (t > out && shut === Infinity) {
          first('out', () => {
            m.visible = true;
            eyes.visible = false;
            if (cozy) { say('hello', at); view.confetti(at.x - dir.dx * 0.4, WIN.y, at.z - dir.dz * 0.4); } else fright(at);
          });
          if (t > out + (cozy ? 3.2 : 1.5)) { shut = t; say(cozy ? 'giggle' : 'snicker', at); }
        }
        // Lean out, but never closer than arm's length.
        const room = Math.abs((target.x - at.x) * dir.dx + (target.z - at.z) * dir.dz);
        const reach = Math.max(-0.5, Math.min(cozy ? 0.05 : 0.8, room - 1.4));
        const lean = mix(-1.1, reach, (cozy ? ease : snap)((t - out) / (cozy ? 0.4 : 0.14)) * (1 - ease((t - shut) / 0.3)));
        const wobble = cozy ? Math.sin(t * 6) * 0.15 : Math.sin(t * 34) * 0.07;
        m.position.set(at.x - dir.dx * lean, WIN.y - m.userData.face, at.z - dir.dz * lean);
        m.rotation.set(0, turn + wobble, cozy ? Math.sin(t * 5) * 0.1 : wobble * 0.6);
        const s = o * (1 - snap((t - shut - 0.3) / 0.12));
        w.getObjectByName('left').rotation.y = -s * 2.7;
        w.getObjectByName('right').rotation.y = s * 2.7;
        if (t > shut + 0.36) first('shut', () => { m.visible = false; say('slam', at); });
        w.scale.setScalar(Math.min(1, Math.max(0.01, snap(t / 0.06) - ease((t - shut - 0.8) / 0.25))));
        return t < shut + 1.1;
      });
    },

    // A hole in the ceiling, and a spider or worse hanging in your face.
    drop() {
      const spider = msg.id % 2 === 0;
      let at, m, hole, up = Infinity;
      when(() => from(target, { x: cx, z: cz }) < 2.2, () => {
        at = inFront(target, extra ? 1.7 : 2);
        if (!at) return false;
        hole = put(view.props.hole.clone());
        hole.position.set(at.x, WALL_H - 0.07, at.z);
        m = put(spider ? view.props.spider.clone() : view.addLurker());
        say('zip', at);
        return true;
      }, (t) => {
        if (t > 0.13) first('boo', () => fright(at));
        if (up === Infinity && (t > 2.1 || (t > 0.5 && from(target, at) < 1))) { up = t; say('zip', at); }
        // Falls fast and bounces on its thread.
        const fall = t < 0.15 ? 1 - (t / 0.15) ** 2 : -0.16 * Math.exp(-(t - 0.15) * 3.5) * Math.sin((t - 0.15) * 15);
        const hang = mix(spider ? 1.45 : 1.42 + m.userData.face, WALL_H + (spider ? 0.9 : 2.2), Math.max(fall, ease((t - up) / 0.3)));
        m.position.set(at.x, hang, at.z);
        m.rotation.set(0, facing(at), spider ? Math.sin(t * 5) * 0.12 : Math.PI + Math.sin(t * 30) * 0.05);
        if (spider) for (const l of m.children) if (l.name === 'leg') l.rotation.z = Math.sin(t * 26 + l.id) * 0.16;
        hole.scale.setScalar(Math.max(0.01, Math.min(1, t / 0.05) - ease((t - up - 0.3) / 0.25)));
        return t < up + 0.6;
      });
    },

    // Somebody was waiting round the corner.
    corner() {
      const [sx, sz] = msg.path[1].map(cellCentre);
      const dx = (sx - cx) / CELL, dz = (sz - cz) / CELL;
      let m, a, b;
      when(() => from(target, { x: cx, z: cz }) < 1.9, () => {
        m = put(view.addLurker());
        a = { x: cx + dx * 3, z: cz + dz * 3 };
        b = { x: cx + dx * 0.85, z: cz + dz * 0.85 };
        // Stop short of whoever is hugging that side.
        const gap = from(target, b);
        if (gap < 1.5) { b.x += dx * (1.5 - gap); b.z += dz * (1.5 - gap); }
        m.position.set(a.x, 0, a.z);
      }, (t) => {
        if (t > 0.08) first('boo', () => fright(b));
        if (t > 1.5) first('off', () => say('snicker', b));
        const f = snap(t / 0.2) - ease((t - 1.5) / 0.35);
        m.position.set(mix(a.x, b.x, f), Math.sin(Math.min(1, t / 0.2) * Math.PI) * 0.35, mix(a.z, b.z, f));
        m.scale.setScalar(1 + (extra ? 0.2 : 0.1) * snap(t / 0.2));
        m.rotation.set(0, facing(m.position) + Math.sin(t * 32) * 0.06, Math.sin(t * 27) * 0.05);
        return t < 1.85;
      });
    },

    // Footsteps behind you. Do you dare to turn round?
    behind() {
      const yaw0 = target.yaw;
      let m = null, at = null, seen = 0;
      const step = () => { if (from(me, target) < 2 * CELL) sounds.tiptoe(); };
      when(() => true, step, (t) => {
        if (t > 3.4) first('again', step);
        if (!m) {
          const turned = Math.cos(target.yaw - yaw0) < -0.35;
          if (t > 0.8 && turned && (at = inFront(target, extra ? 1.7 : 2.1))) {
            seen = t;
            m = put(view.addLurker());
            fright(at);
          }
          return t < 7;
        }
        const u = t - seen;
        m.position.set(at.x, 0, at.z);
        m.scale.setScalar(mix(0.8, extra ? 1.2 : 1.1, snap(u / 0.1)));
        m.rotation.set(0, facing(at) + Math.sin(u * 32) * 0.07, 0);
        if (u < 1.1) return true;
        view.puff(at.x, 1.1, at.z);
        say('snicker', at);
        return false;
      });
    },

    // The lights sink (one smooth fade, never a flash). Something is there. Then they come back, and it is not.
    blackout() {
      const dim = view.uniforms.uDim;
      const affects = from(me, { x: cx, z: cz }) < 5 * CELL;
      const boo = 2 + (msg.id * 0.37) % 1.6; // nobody can count along
      let m, at;
      when(() => true, () => say('whoosh', { x: cx, z: cz }), (t) => {
        if (affects) dim.value = 1 - 0.93 * ease(t / 1.2) + 0.93 * ease((t - boo - 1) / 0.9);
        if (t > boo && !m && !once.none) {
          at = inFront(target, extra ? 1.5 : 1.8);
          if (at) { m = put(view.addLurker()); fright(at); } else once.none = true;
        }
        if (m) {
          const u = t - boo;
          m.position.set(at.x, 0, at.z);
          m.scale.setScalar(mix(0.7, 1.15, snap(u / 0.1)));
          m.rotation.set(0, facing(at) + Math.sin(u * 34) * 0.07, Math.sin(u * 21) * 0.05);
          m.visible = u < 1.05;
          if (u > 1.05) first('gone', () => say('snicker', at));
        }
        if (t < boo + 2) return true;
        if (affects) dim.value = 1;
        return false;
      });
    },

    // Eyeballs from the ceiling. For cozy explorers: bouncy balls.
    rain() {
      const drops = [];
      let at;
      when(() => from(target, { x: cx, z: cz }) < 2.4, () => {
        at = inFront(target, 2);
        if (!at) return false;
        const hole = put(view.props.hole.clone());
        hole.position.set(at.x, WALL_H - 0.07, at.z);
        for (let i = 0; i < 16; i++) {
          const o = put(cozy ? view.toy(TOYS[i % TOYS.length]) : view.props.eye.clone());
          const a = i * 2.4, s = 0.35 + (i % 5) * 0.18;
          o.position.set(at.x + Math.cos(a) * 0.25, WALL_H + 0.3 + i * 0.22, at.z + Math.sin(a) * 0.25);
          drops.push({ o, vx: Math.cos(a) * s, vy: 0, vz: Math.sin(a) * s });
        }
        say(cozy ? 'pop' : 'bang', at);
        if (!cozy && from(me, at) < 2.5 * CELL) view.jolt(0.5);
        return true;
      }, (t, dt) => {
        for (const d of drops) {
          const p = d.o.position;
          d.vy -= 11 * dt;
          p.y += d.vy * dt;
          if (p.y < 0.15) { p.y = 0.15; if (d.vy < -1.2) say('plop', at); d.vy *= -0.55; }
          if (p.y < WALL_H) [p.x, p.z] = world.collide(p.x + d.vx * dt, p.z + d.vz * dt, 0.16);
          // Every eye keeps staring at you.
          d.o.rotation.set(-Math.atan2(1.5 - p.y, from(target, p)), facing(p), 0);
          d.o.visible = p.y < WALL_H;
          d.o.scale.setScalar(Math.max(0.01, 1 - ease((t - 4.5) / 0.5)));
        }
        return t < 5;
      });
    },

    // Something long and dark shoots across the corridor ahead.
    dash() {
      const pts = msg.path.map(([x, z]) => ({ x: cellCentre(x), z: cellCentre(z) }));
      let m;
      when((age) => age > 0.25 && sight(target, pts[1]) > 0.7, () => { m = put(view.addLurker()); say('patter', pts[1]); }, (t) => {
        const f = t / 0.85;
        m.position.set(mix(pts[0].x, pts[2].x, f), Math.abs(Math.sin(t * 22)) * 0.12, mix(pts[0].z, pts[2].z, f));
        m.rotation.set(0.35, Math.atan2(pts[2].x - pts[0].x, pts[2].z - pts[0].z), Math.sin(t * 22) * 0.1);
        return f < 1;
      });
    },

    // Two eyes at the far end. They blink, and then there is nobody.
    eyes() {
      const at = { x: cx, z: cz };
      const e = view.props.eyes.clone();
      when(() => sight(target, at) > 0.8, () => { put(e); e.position.set(cx, 1.75, cz); say('growl', at); }, (t) => {
        e.rotation.y = facing(at);
        const shut = Math.max(ease(1 - Math.abs(t - 1.4) / 0.12), ease((t - 3) / 0.12));
        e.scale.set(1.5, Math.max(0.01, 1.5 * Math.min(1, t * 4) * (1 - shut)), 1.5);
        return t < 3.2 && from(target, at) > 1.6 * CELL;
      });
    },

    // Pops out of the floor right in front, giggles, and ducks away when you come close.
    peek() {
      const m = view.addMonster(TINTS[msg.id % TINTS.length]);
      let duck = 5;
      when(() => true, () => { put(m); m.position.set(cx, -2, cz); }, (t) => {
        first('hi', () => { say('pop', m.position); say('giggle', m.position); });
        if (from(target, m.position) < 2.2 && duck > t && t > 0.6) duck = t;
        m.rotation.y = facing(m.position) + Math.sin(t * 6) * 0.15;
        m.position.y = -1.9 + 1.9 * snap(t * 3) - 2 * ease((t - duck) * 3);
        return t < duck + 0.4 || bye(m);
      });
    },
    dance() {
      const m = view.addMonster(TINTS[msg.id % TINTS.length]);
      when(() => true, () => { put(m); m.position.set(cx, -2, cz); }, (t) => {
        first('party', () => { say('hello', m.position); say('party', m.position); });
        m.position.y = -1.9 + 1.9 * ease(t * 1.5) + Math.abs(Math.sin(t * 6)) * 0.22;
        m.rotation.set(0, facing(m.position) + Math.sin(t * 3) * 0.9, Math.sin(t * 6) * 0.16);
        return t < 6 || bye(m);
      });
    },
    // Bumps into you by surprise and runs away, squeaking.
    runner() {
      const m = view.addMonster(TINTS[msg.id % TINTS.length]);
      const pts = msg.path.map(([a, b]) => [cellCentre(a), cellCentre(b)]);
      when(() => true, () => { put(m); m.position.set(cx, -2, cz); }, (t) => {
        first('squeak', () => say('squeak', m.position));
        const run = Math.max(0, t - 0.6) * 1.9;
        const i = Math.min(Math.floor(run), pts.length - 1), j = Math.min(i + 1, pts.length - 1), f = i === j ? 0 : run - i;
        m.position.set(mix(pts[i][0], pts[j][0], f), -1.9 + 1.9 * ease(t * 4) + Math.abs(Math.sin(t * 13)) * 0.16, mix(pts[i][1], pts[j][1], f));
        m.rotation.y = t < 0.6 || i === j ? facing(m.position) : Math.atan2(pts[j][0] - pts[i][0], pts[j][1] - pts[i][1]);
        m.rotation.z = Math.sin(t * 13) * 0.14;
        return run < pts.length - 0.6 || bye(m);
      });
    },
  };
  const bye = (m) => { view.confetti(m.position.x, 1, m.position.z); say('pop', m.position); return false; };
  acts[kind]?.();
}
