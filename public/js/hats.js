// The hats behind the puzzle and team doors: eight kinds in four colours, one for each door of a labyrinth.
// A hat stands on y = 0 and is made for a head about half a metre wide.
import * as THREE from 'three';

const COLORS = [['#ffd43b', '#e03131'], ['#4dabf7', '#ffd43b'], ['#f783ac', '#7950f2'], ['#51cf66', '#ff922b']];
const cache = new Map();

export function makeHat(id) {
  if (!cache.has(id)) cache.set(id, id >= 100 ? special(id - 100) : build(id % 8, ...COLORS[Math.floor(id / 8) % 4]));
  return cache.get(id).clone();
}

// The prizes at the end of the jumping courses, one for each.
function special(course) {
  const g = new THREE.Group();
  const add = (geo, color, x = 0, y = 0, z = 0, glow = 0.25) => {
    const o = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ color, emissive: color, emissiveIntensity: glow }));
    o.position.set(x, y, z);
    g.add(o);
    return o;
  };
  const ball = (r, sx = 1, sy = 1, sz = 1) => new THREE.SphereGeometry(r, 18, 12).scale(sx, sy, sz);
  const disc = (r0, r1, h) => new THREE.CylinderGeometry(r0, r1, h, 24);
  const eyes = (x, y, z, r) => { for (const s of [-1, 1]) { add(ball(r), '#ffffff', s * x, y, z); add(ball(r * 0.55), '#212529', s * x, y, z + r * 0.62, 0); } };
  if (course === 0) { // rubber duck
    add(ball(0.24, 1, 0.75, 1.2), '#ffd43b', 0, 0.14);
    add(ball(0.16), '#ffd43b', 0, 0.38, 0.14);
    add(ball(0.08, 1.2, 0.5, 1.2), '#f76707', 0, 0.36, 0.31);
    add(ball(0.09, 0.9, 1.3, 0.9), '#ffd43b', 0, 0.24, -0.27);
    eyes(0.07, 0.43, 0.27, 0.03);
  } else if (course === 1) { // pirate
    add(disc(0.25, 0.26, 0.2), '#212529', 0, 0.08, 0, 0.1);
    add(new THREE.CylinderGeometry(0.42, 0.42, 0.08, 24, 1, false, -1.1, 2.2).rotateX(-Math.PI / 2).scale(1, 0.95, 1), '#343a40', 0, -0.02, 0.2, 0.15);
    add(ball(0.08, 1, 1, 0.5), '#ffffff', 0, 0.24, 0.26);
    add(new THREE.TorusGeometry(0.255, 0.022, 6, 24).rotateX(Math.PI / 2), '#ffd43b', 0, 0);
  } else if (course === 2) { // cake with candles
    add(disc(0.28, 0.28, 0.16), '#e8b878', 0, 0.08);
    add(disc(0.29, 0.29, 0.07), '#f783ac', 0, 0.19);
    add(disc(0.18, 0.18, 0.14), '#ffffff', 0, 0.28);
    for (let i = 0; i < 3; i++) { const x = Math.sin(i * 2.1) * 0.1, z = Math.cos(i * 2.1) * 0.1; add(disc(0.02, 0.02, 0.16), ['#4dabf7', '#51cf66', '#ff922b'][i], x, 0.42, z); add(ball(0.03, 1, 1.6, 1), '#ffe066', x, 0.54, z, 1); }
  } else if (course === 3) { // mushroom
    add(disc(0.17, 0.2, 0.14), '#fff4e6', 0, 0.06);
    add(new THREE.SphereGeometry(0.38, 22, 10, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.85, 1), '#e03131', 0, 0.12);
    for (let i = 0; i < 6; i++) add(ball(0.06), '#ffffff', Math.sin(i * 1.05) * 0.27, 0.32, Math.cos(i * 1.05) * 0.27);
    add(ball(0.08), '#ffffff', 0, 0.42);
  } else if (course === 4) { // light bulb
    add(disc(0.12, 0.14, 0.14), '#adb5bd', 0, 0.06);
    add(ball(0.24, 1, 1.1, 1), '#fff3a0', 0, 0.34, 0, 0.95);
    for (let i = 0; i < 8; i++) add(new THREE.BoxGeometry(0.03, 0.12, 0.03).translate(0, 0.37, 0).rotateZ(-1.5 + (i * 3) / 7), '#ffd43b', 0, 0.34, 0, 0.8);
  } else { // shark
    add(ball(0.3, 1, 0.62, 1.15), '#748ffc', 0, 0.12);
    add(new THREE.ConeGeometry(0.17, 0.42, 4).scale(0.35, 1, 1), '#5c7cfa', 0, 0.42, -0.06).rotation.x = -0.3;
    for (let i = 0; i < 7; i++) add(new THREE.ConeGeometry(0.035, 0.08, 4).rotateX(Math.PI), '#ffffff', -0.2 + i * 0.067, 0.02, 0.33 - Math.abs(i - 3) * 0.025);
    eyes(0.16, 0.24, 0.22, 0.05);
  }
  return g;
}

function build(kind, main, second) {
  const g = new THREE.Group();
  const mat = (color) => new THREE.MeshLambertMaterial({ color, emissive: color, emissiveIntensity: 0.25, side: THREE.DoubleSide });
  const a = mat(main), b = mat(second);
  const add = (geo, m, x = 0, y = 0, z = 0, rx = 0, rz = 0) => {
    const o = new THREE.Mesh(geo, m);
    o.position.set(x, y, z);
    o.rotation.set(rx, 0, rz);
    g.add(o);
    return o;
  };
  const tube = (top, bottom, h, open = false) => new THREE.CylinderGeometry(top, bottom, h, 20, 1, open);
  const ball = (r) => new THREE.SphereGeometry(r, 14, 10);
  if (kind === 0) { // crown
    add(tube(0.27, 0.24, 0.14, true), a, 0, 0.07);
    for (let i = 0; i < 6; i++) {
      const t = (i / 6) * Math.PI * 2, x = Math.sin(t) * 0.26, z = Math.cos(t) * 0.26;
      add(new THREE.ConeGeometry(0.08, 0.2, 5), a, x, 0.22, z);
      add(ball(0.035), b, x, 0.33, z);
    }
  } else if (kind === 1) { // party hat
    add(new THREE.ConeGeometry(0.21, 0.5, 20), a, 0, 0.25);
    for (const [y, r] of [[0.1, 0.18], [0.25, 0.115]]) add(new THREE.TorusGeometry(r, 0.022, 6, 20), b, 0, y, 0, Math.PI / 2);
    add(ball(0.08), b, 0, 0.52);
  } else if (kind === 2) { // wizard
    add(tube(0.44, 0.44, 0.03), a, 0, 0.02);
    add(new THREE.ConeGeometry(0.25, 0.42, 20), a, 0, 0.22);
    add(new THREE.ConeGeometry(0.115, 0.32, 16), a, 0.06, 0.46, 0, 0, -0.45);
    add(tube(0.235, 0.255, 0.07), b, 0, 0.06);
  } else if (kind === 3) { // top hat
    add(tube(0.4, 0.4, 0.03), a, 0, 0.02);
    add(tube(0.26, 0.23, 0.42), a, 0, 0.23);
    add(tube(0.24, 0.238, 0.09), b, 0, 0.08);
  } else if (kind === 4) { // bunny ears
    for (const s of [-1, 1]) {
      const ear = add(ball(0.1).scale(0.9, 2.9, 0.5), a, s * 0.13, 0.3, 0, 0, -s * 0.18);
      ear.add(new THREE.Mesh(ball(0.06).scale(0.9, 3.4, 0.5).translate(0, 0, 0.045), b));
    }
  } else if (kind === 5) { // propeller cap
    add(new THREE.SphereGeometry(0.27, 18, 10, 0, Math.PI * 2, 0, Math.PI / 2), a, 0, 0.01);
    add(tube(0.2, 0.2, 0.03).scale(1, 1, 1), b, 0, 0.03, 0.2);
    add(tube(0.02, 0.02, 0.12), b, 0, 0.32);
    const p = add(new THREE.BoxGeometry(0.5, 0.02, 0.08), b, 0, 0.38);
    p.name = 'propeller';
  } else if (kind === 6) { // monster horns
    for (const s of [-1, 1]) {
      add(new THREE.ConeGeometry(0.09, 0.26, 10), a, s * 0.2, 0.1, 0, 0, -s * 0.7);
      add(new THREE.ConeGeometry(0.055, 0.2, 10), b, s * 0.315, 0.25, 0, 0, s * 0.1);
    }
  } else { // halo
    add(new THREE.TorusGeometry(0.24, 0.04, 8, 28), a, 0, 0.32, 0, Math.PI / 2);
    for (let i = 0; i < 5; i++) add(ball(0.035), b, Math.sin(i * 1.257) * 0.24, 0.37, Math.cos(i * 1.257) * 0.24);
  }
  return g;
}
