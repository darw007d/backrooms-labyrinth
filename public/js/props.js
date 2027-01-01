// What the scares are made of. Built once: showing a new kind of thing for the first time
// can make a tablet stutter, and a surprise that stutters is no surprise.
import * as THREE from 'three';
import { WALL_H } from '../shared/game.js';

const WIN = { w: 1.15, h: 1.25, y: 1.6 };

const lit = (color, glow = 0.25) => new THREE.MeshLambertMaterial({ color, emissive: color, emissiveIntensity: glow });
const box = (w, h, d, mat, x = 0, y = 0, z = 0) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); m.position.set(x, y, z); return m; };
const ball = (r, mat, x = 0, y = 0, z = 0) => { const m = new THREE.Mesh(new THREE.SphereGeometry(r, 14, 10), mat); m.position.set(x, y, z); return m; };

export function makeProps() {
  const black = new THREE.MeshBasicMaterial({ color: '#050308' });
  const white = lit('#ffffff', 0.7), ink = new THREE.MeshBasicMaterial({ color: '#000000' });
  const wood = lit('#6b3f1d'), frame = lit('#3b2110');

  // A window with two shutters, facing +z, with the dark behind it.
  const window = new THREE.Group();
  const pane = new THREE.Mesh(new THREE.PlaneGeometry(WIN.w, WIN.h), black);
  window.add(pane,
    box(WIN.w + 0.24, 0.12, 0.12, frame, 0, WIN.h / 2 + 0.06), box(WIN.w + 0.34, 0.12, 0.2, frame, 0, -WIN.h / 2 - 0.06),
    box(0.12, WIN.h, 0.12, frame, -WIN.w / 2 - 0.06), box(0.12, WIN.h, 0.12, frame, WIN.w / 2 + 0.06));
  for (const s of [-1, 1]) {
    const hinge = new THREE.Group();
    hinge.name = s < 0 ? 'left' : 'right';
    hinge.position.set((s * WIN.w) / 2, 0, 0.07);
    hinge.add(box(WIN.w / 2, WIN.h, 0.05, wood, (-s * WIN.w) / 4), box(WIN.w / 2 - 0.1, 0.09, 0.08, frame, (-s * WIN.w) / 4, 0.35), box(WIN.w / 2 - 0.1, 0.09, 0.08, frame, (-s * WIN.w) / 4, -0.35));
    window.add(hinge);
  }

  // A big hairy spider on a thread, with far too many teeth. Its face looks along +z.
  const fur = lit('#2a1633', 0.35), leg = lit('#3d2149', 0.35);
  const spider = new THREE.Group();
  spider.add(ball(0.36, fur), ball(0.42, fur, 0, 0.1, -0.5));
  for (const s of [-1, 1]) {
    spider.add(ball(0.15, white, s * 0.15, 0.13, 0.26), ball(0.06, ink, s * 0.14, 0.12, 0.39), ball(0.07, white, s * 0.32, 0.25, 0.14), ball(0.03, ink, s * 0.34, 0.26, 0.2));
    for (let i = 0; i < 4; i++) {
      const l = new THREE.Group();
      l.name = 'leg';
      l.rotation.y = s * (0.75 - i * 0.5);
      const thigh = box(0.62, 0.07, 0.07, leg, s * 0.5, 0.16); thigh.rotation.z = s * 0.55;
      const shin = box(0.75, 0.05, 0.05, leg, s * 0.93, 0.02); shin.rotation.z = -s * 1.05;
      l.add(thigh, shin);
      spider.add(l);
    }
  }
  spider.add(new THREE.Mesh(new THREE.SphereGeometry(0.25, 14, 8, 0, Math.PI * 2, Math.PI * 0.5, Math.PI * 0.5).scale(1, 0.75, 0.5).translate(0, -0.03, 0.22), ink));
  for (let i = -2; i <= 2; i++) {
    const tooth = new THREE.Mesh(new THREE.ConeGeometry(0.045, 0.13, 5).rotateX(Math.PI), white);
    tooth.position.set(i * 0.085, -0.08, 0.355 - Math.abs(i) * 0.03);
    spider.add(tooth);
  }
  spider.add(box(0.015, WALL_H, 0.015, white, 0, WALL_H / 2 + 0.2, -0.2));

  const hole = new THREE.Mesh(new THREE.CircleGeometry(0.75, 20).rotateX(Math.PI / 2), black);

  // An eyeball that looks along +z.
  const eye = new THREE.Group();
  eye.add(ball(0.15, white), ball(0.085, lit('#3bc45b', 0.5), 0, 0, 0.085), ball(0.05, ink, 0, 0, 0.13));
  const toy = ball(0.15, lit('#ffffff', 0.35));

  // Two eyes in the dark. No light reaches them and no fog hides them.
  const glow = new THREE.MeshBasicMaterial({ color: '#ffe14d', fog: false });
  const eyes = new THREE.Group();
  for (const s of [-1, 1]) eyes.add(ball(0.1, glow, s * 0.17), ball(0.035, ink, s * 0.16, 0, 0.09));

  return { window, spider, hole, eye, toy, eyes };
}

export { WIN };
