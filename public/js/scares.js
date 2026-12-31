// Friendly scares. The server picks the moment and the place; this file acts it out,
// always at the level this explorer chose, even when the surprise was meant for a friend.
import { CELL } from '../shared/game.js';
import { cellCentre } from '../shared/world.js';
import { sounds } from './audio.js';

const TINTS = ['#ffffff', '#ffc9de', '#bfe9ff', '#d6ffc2', '#ffe0a8'];
const ease = (v) => { const u = Math.max(0, Math.min(1, v)); return u * u * (3 - 2 * u); };

export function playScare(view, me, msg, getLevel) {
  const cozy = getLevel() === 'cozy';
  // A friend's jump scare is only a hello for a cozy explorer.
  const kind = cozy && (msg.kind === 'boo' || msg.kind === 'tiptoe') ? 'dance' : msg.kind;
  const [cx, cz] = msg.path[0];
  const x = cellCentre(cx), z = cellCentre(cz);
  const dist = () => Math.hypot(me.x - m.position.x, me.z - m.position.z);
  const pan = () => {
    const a = Math.atan2(-(m.position.x - me.x), -(m.position.z - me.z)) - me.yaw;
    return Math.max(-0.8, Math.min(0.8, -Math.sin(a) * 0.8));
  };
  const near = () => dist() < 9 * CELL;
  const face = () => Math.atan2(me.x - m.position.x, me.z - m.position.z);
  const looking = () => {
    const dx = m.position.x - me.x, dz = m.position.z - me.z, d = Math.hypot(dx, dz) || 1;
    return (-Math.sin(me.yaw) * dx - Math.cos(me.yaw) * dz) / d > 0.75;
  };

  const m = view.addMonster(TINTS[msg.id % TINTS.length]);
  m.position.set(x, -2, z);
  const vanish = (loud = true) => {
    view.confetti(m.position.x, 1, m.position.z);
    if (loud && near()) sounds.pop(pan());
    view.scene.remove(m);
    return false;
  };
  const once = {};
  const first = (name, f) => { if (!once[name]) { once[name] = true; if (near()) f(); } };

  if (kind === 'peek') {
    // Rises out of the floor, giggles, and ducks away when you come close.
    let duckAt = 6;
    view.addEffect((t) => {
      first('giggle', () => sounds.giggle(pan()));
      if (dist() < 3.2 && duckAt > t) duckAt = t;
      m.rotation.y = face() + Math.sin(t * 6) * 0.15;
      m.position.y = -1.9 + 1.9 * ease(t * 2.2) - 2 * ease((t - duckAt) * 3);
      if (t < duckAt + 0.4) return true;
      return vanish();
    });
  } else if (kind === 'dance') {
    view.addEffect((t) => {
      first('party', () => { sounds.hello(pan()); sounds.party(pan()); });
      m.position.y = -1.9 + 1.9 * ease(t * 1.5) + Math.abs(Math.sin(t * 6)) * 0.22;
      m.rotation.set(0, face() + Math.sin(t * 3) * 0.9, Math.sin(t * 6) * 0.16);
      if (t < 7) return true;
      return vanish();
    });
  } else if (kind === 'runner') {
    // Bumps into you by surprise and runs away, squeaking.
    const pts = msg.path.map(([a, b]) => [cellCentre(a), cellCentre(b)]);
    view.addEffect((t) => {
      first('squeak', () => sounds.squeak(pan()));
      const run = Math.max(0, t - 0.7) * 1.9;
      const i = Math.min(Math.floor(run), pts.length - 1), j = Math.min(i + 1, pts.length - 1), f = run - Math.floor(run);
      m.position.x = pts[i][0] + (pts[j][0] - pts[i][0]) * (i === j ? 0 : f);
      m.position.z = pts[i][1] + (pts[j][1] - pts[i][1]) * (i === j ? 0 : f);
      m.position.y = -1.9 + 1.9 * ease(t * 4) + Math.abs(Math.sin(t * 13)) * 0.16;
      m.rotation.y = t < 0.7 || i === j ? face() : Math.atan2(pts[j][0] - pts[i][0], pts[j][1] - pts[i][1]);
      m.rotation.z = Math.sin(t * 13) * 0.14;
      if (run < pts.length - 1 + 0.4) return true;
      return vanish();
    });
  } else if (kind === 'tiptoe') {
    // Footsteps behind you. Turn round, and somebody is very embarrassed.
    let seenAt = Infinity;
    view.addEffect((t) => {
      first('steps', () => sounds.tiptoe());
      m.position.y = 0;
      m.rotation.y = face();
      m.rotation.z = Math.sin(t * 7) * 0.1;
      if (t > 1 && looking() && seenAt === Infinity) { seenAt = t; if (near()) sounds.squeak(0); }
      if (t > seenAt) m.position.y = Math.abs(Math.sin((t - seenAt) * 9)) * 0.25;
      if (t < Math.min(seenAt + 1.3, 9)) return true;
      return vanish(seenAt !== Infinity);
    });
  } else {
    // The lights sink slowly (one smooth fade, never a strobe), and then: BOO!
    const dim = view.uniforms.uDim;
    const affects = dist() < 5 * CELL;
    view.addEffect((t) => {
      first('whoosh', () => sounds.whoosh());
      if (affects) dim.value = 1 - 0.82 * ease(t / 1.3) + 0.82 * ease((t - 1.9) / 0.9);
      const up = (t - 1.9) * 5;
      m.position.y = -1.9 + 1.9 * ease(up);
      m.scale.setScalar(1 + 0.25 * Math.sin(Math.min(1, Math.max(0, up / 2)) * Math.PI));
      m.rotation.y = face();
      if (t > 1.9) first('boo', () => sounds.boo());
      if (t > 2.9) { first('giggle', () => sounds.giggle(pan())); m.rotation.z = Math.sin(t * 14) * 0.08; }
      if (t < 4.4) return true;
      if (affects) dim.value = 1;
      return vanish();
    });
  }
}
