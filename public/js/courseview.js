// What a jumping course looks like (shared/courses.js says how it works).
import * as THREE from 'three';
import { WALL_H } from '../shared/game.js';
import { COURSES, HALL, WATER, courseHat, isCleared, lengthOf } from '../shared/courses.js';
import { makeHat } from './hats.js';
import { waterTexture } from './textures.js';

const TALL = WALL_H * 4;
const FOG = ['#9c8c4c', '#8fc9cf', '#c98fa6', '#6f9a63', '#3a4378'];
const TOPS = ['#c9b458', '#eef7f6', '#ffd9e6', '#7cb35a', '#8c9ad0'];
const PAD = ['#ff8fc7', '#ffd43b', '#9775fa'];
let water = null;

export class CourseView {
  constructor(run, found, { walls, floors, ceiling }) {
    const { zone, parts } = COURSES[run.course], len = lengthOf(run.course) + 20;
    this.run = run;
    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.Fog(FOG[zone], 14, 52);
    this.scene.background = new THREE.Color(FOG[zone]);
    const sun = new THREE.DirectionalLight('#ffffff', 1.1);
    sun.position.set(0.5, 1, 0.5);
    this.scene.add(new THREE.HemisphereLight('#fffdf2', '#7fa6ad', 2), sun);
    const lit = (o) => new THREE.MeshLambertMaterial(o);

    // The hall. Wallpaper tiles are 4 by 3 metres.
    const plane = (w, h, map, tw, th, put) => {
      const g = new THREE.PlaneGeometry(w, h), uv = g.attributes.uv;
      for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * (w / tw), uv.getY(i) * (h / th));
      const m = new THREE.Mesh(g, lit({ map }));
      put(m);
      this.scene.add(m);
      return m;
    };
    const mid = -len / 2 + 10, top = WATER + TALL;
    this.south = mid + len / 2;
    this.north = mid - len / 2;
    for (const s of [-1, 1]) {
      plane(len, TALL, walls[zone], 4, 3, (m) => { m.position.set(s * HALL, WATER + TALL / 2, mid); m.rotation.y = -s * Math.PI / 2; });
      plane(HALL * 2, TALL, walls[zone], 4, 3, (m) => { m.position.set(0, WATER + TALL / 2, mid + (s * len) / 2); m.rotation.y = s > 0 ? Math.PI : 0; });
    }
    plane(HALL * 2, len, ceiling, 4, 4, (m) => { m.position.set(0, top, mid); m.rotation.x = Math.PI / 2; });
    water ??= waterTexture();
    this.water = plane(HALL * 2, len, water, 5, 5, (m) => { m.position.set(0, WATER, mid); m.rotation.x = -Math.PI / 2; });
    const lamps = new THREE.InstancedMesh(new THREE.BoxGeometry(2.4, 0.1, 1), new THREE.MeshBasicMaterial({ color: '#fffbe6' }), Math.ceil(len / 8) * 2);
    for (let i = 0; i < lamps.count; i++) lamps.setMatrixAt(i, new THREE.Matrix4().setPosition(i % 2 ? 5 : -5, top - 0.05, 6 - Math.floor(i / 2) * 8));
    this.scene.add(lamps);

    this.meshes = parts.map((p) => { const g = this.part(p, zone, lit, floors); this.scene.add(g); return g; });

    // Under your feet, as you cannot see them; and where the next jump will land.
    const flat = (geo, color, opacity) => {
      const m = new THREE.Mesh(geo.rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }));
      m.renderOrder = 2;
      this.scene.add(m);
      return m;
    };
    this.shadow = flat(new THREE.CircleGeometry(0.33, 20), '#10202a', 0.45);
    this.ring = flat(new THREE.RingGeometry(0.5, 0.72, 28), '#ffffff', 0.9);

    this.bubble = new THREE.Mesh(new THREE.SphereGeometry(1.15, 24, 16), new THREE.MeshPhongMaterial({ color: '#c5f6fa', transparent: true, opacity: 0.35, shininess: 120, depthWrite: false }));
    this.bubble.visible = false;
    this.scene.add(this.bubble);

    const end = parts.at(-1);
    this.prize = makeHat(courseHat(run.course));
    this.prize.scale.setScalar(1.9);
    this.prize.position.set(end.x, end.y + 1.1, end.z - 1.4);
    this.prize.visible = !isCleared(found, run.course);
    this.scene.add(this.prize);
  }

  part(p, zone, lit, floors) {
    const g = new THREE.Group();
    const add = (geo, color, x = 0, y = 0, z = 0, extra = {}) => { const m = new THREE.Mesh(geo, lit({ color, ...extra })); m.position.set(x, y, z); g.add(m); return m; };
    const disc = (r0, r1, h, n = 24) => new THREE.CylinderGeometry(r0, r1, h, n);
    const post = () => { if (p.y > 0.9 && !p.move) add(disc(0.28, 0.4, p.y - WATER, 10), '#8d7b5a', 0, (WATER - p.y) / 2 - 0.3); };
    if (p.kind === 'island') {
      add(disc(p.r, p.r, 0.25, 36), TOPS[zone], 0, -0.13);
      const top = new THREE.CircleGeometry(p.r - 0.15, 36).rotateX(-Math.PI / 2), uv = top.attributes.uv;
      for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * p.r * 0.5, uv.getY(i) * p.r * 0.5);
      add(top, '#ffffff', 0, 0, 0, { map: floors[zone] });
      add(disc(p.r * 0.98, p.r * 1.06, 1.7, 36), '#b8a06a', 0, -1.1);
      post();
      if (p.sweep) {
        add(disc(0.16, 0.2, 0.7, 12), '#e03131', 0, 0.35);
        const arm = new THREE.Group();
        for (const s of [-1, 1]) {
          const bar = new THREE.Mesh(new THREE.BoxGeometry(p.sweep.arm, 0.14, 0.14), lit({ color: '#ffd43b', emissive: '#ffd43b', emissiveIntensity: 0.3 }));
          bar.position.set((s * p.sweep.arm) / 2, 0.34, 0);
          const brush = new THREE.Mesh(new THREE.BoxGeometry(p.sweep.arm - 0.3, 0.24, 0.2), lit({ color: '#e8590c' }));
          brush.position.set((s * p.sweep.arm) / 2, 0.16, 0);
          arm.add(bar, brush);
        }
        g.add(arm);
        g.userData.arm = arm;
      }
      if (p.goal) {
        for (const s of [-1, 1]) add(disc(0.1, 0.1, 3, 10), '#ffffff', s * 1.7, 1.5, -1.9);
        for (let i = 0; i < 10; i++) for (let j = 0; j < 2; j++) add(new THREE.BoxGeometry(0.34, 0.34, 0.08), (i + j) % 2 ? '#212529' : '#ffffff', -1.53 + i * 0.34, 2.6 + j * 0.34, -1.9);
      }
    } else if (p.kind === 'rock') {
      const geo = disc(p.r * 0.94, p.r * 1.25, 1.5, 9).toNonIndexed();
      geo.computeVertexNormals();
      add(geo, zone === 2 ? '#f1e3ea' : '#98a1a8', 0, -0.75).rotation.y = p.i;
      add(disc(p.r * 0.8, p.r * 0.94, 0.06, 9), zone === 2 ? '#ffffff' : '#b9c2c8', 0, 0).rotation.y = p.i;
      post();
    } else if (p.kind === 'raft') {
      add(disc(p.r, p.r, 0.3, 30), '#b5793f', 0, -0.15);
      add(disc(p.r * 0.72, p.r * 0.72, 0.02, 30), '#d99a5b', 0, 0.005);
      add(new THREE.TorusGeometry(p.r, 0.13, 8, 32).rotateX(Math.PI / 2), '#ff922b', 0, -0.12);
    } else if (p.kind === 'pad') {
      add(disc(p.r, p.r * 0.92, 0.5, 28), PAD[p.i % 3], 0, -0.25);
      add(new THREE.TorusGeometry(p.r * 0.94, 0.11, 8, 30).rotateX(Math.PI / 2), '#ffffff', 0, -0.06);
      add(disc(p.r * 0.9, p.r * 0.86, 0.6, 28), '#e8b878', 0, -0.8);
      for (let k = 0; k < 9; k++) add(new THREE.BoxGeometry(0.14, 0.03, 0.05), ['#e03131', '#1c7ed6', '#2f9e44'][k % 3], Math.sin(k * 2.4) * p.r * 0.6, 0.01, Math.cos(k * 1.7) * p.r * 0.6).rotation.y = k;
    } else if (p.kind === 'spring') {
      const cap = add(new THREE.SphereGeometry(p.r, 24, 10, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.42, 1), '#e03131', 0, -p.r * 0.42);
      for (let k = 0; k < 7; k++) {
        const a = k * 1.05, r = k ? p.r * 0.62 : 0, dot = new THREE.Mesh(new THREE.SphereGeometry(0.17, 10, 6).scale(1, 0.3, 1), lit({ color: '#ffffff' }));
        dot.position.set(Math.cos(a) * r, p.r * 0.42 * Math.sqrt(1 - (r / p.r) ** 2), Math.sin(a) * r);
        cap.add(dot);
      }
      add(disc(p.r * 0.3, p.r * 0.42, p.y - WATER, 14), '#fff4e6', 0, (WATER - p.y) / 2 - p.r * 0.4);
      g.userData.cap = cap;
    } else if (p.kind === 'block') {
      const color = p.phase ? '#4dabf7' : '#ffd43b';
      add(new THREE.BoxGeometry(p.hx * 2, 0.45, p.hz * 2), color, 0, -0.225, 0, { emissive: color, emissiveIntensity: 0.5, transparent: true });
      const edge = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(p.hx * 2, 0.45, p.hz * 2)), new THREE.LineBasicMaterial({ color: '#ffffff' }));
      edge.position.y = -0.225;
      g.add(edge);
    } else {
      add(new THREE.BoxGeometry(p.hx * 2, 0.3, p.hz * 2), '#b5793f', 0, -0.15);
      for (let z = -p.hz + 0.5; z < p.hz; z += 1) add(new THREE.BoxGeometry(p.hx * 2 + 0.02, 0.02, 0.06), '#7a4f25', 0, 0.005, z);
      for (const s of [-1, 1]) add(disc(0.14, 0.18, p.y - WATER, 8), '#7a4f25', 0, (WATER - p.y) / 2 - 0.2, s * (p.hz - 0.3));
    }
    return g;
  }

  // How far back from a point the camera can go, looking along (yaw, pitch), before it is in a wall, the water or a stone.
  room([x, y, z], yaw, pitch, most) {
    const flat = Math.cos(pitch), dx = Math.sin(yaw) * flat, dy = -Math.sin(pitch), dz = Math.cos(yaw) * flat;
    const near = this.run.parts.filter((p) => this.run.outside(p, x, z) < most);
    for (let r = 0.8; r < most; r += 0.2) {
      const X = x + dx * r, Y = y + dy * r, Z = z + dz * r;
      if (Math.abs(X) > HALL - 0.4 || Y < WATER + 0.35 || Y > WATER + TALL - 0.5 || Z > this.south - 0.4 || Z < this.north + 0.4) return r - 0.2;
      for (const p of near) {
        const top = this.run.at(p)[1];
        if (this.run.there(p) && Y < top + 0.2 && Y > top - 1.6 && this.run.outside(p, X, Z) < 0.2) return r - 0.2;
      }
    }
    return most;
  }

  // Squash the mushroom that somebody lands on.
  boing() { this.squash = { i: this.run.last, age: 0 }; }

  frame(dt, t, aim) {
    const { run } = this;
    this.water.material.map.offset.set(Math.sin(t * 0.25) * 0.06, t * 0.02);
    for (const p of run.parts) {
      const m = this.meshes[p.i], [x, y, z] = run.at(p);
      m.position.set(x, y + (p.kind === 'raft' ? Math.sin(t * 1.7 + p.i) * 0.02 : 0), z);
      if (p.sweep) m.userData.arm.rotation.y = -run.broom(p);
      if (p.kind === 'block') {
        const s = run.there(p), box = m.children[0];
        box.visible = s > 0;
        box.material.opacity = s === 2 ? 0.45 : 1;
      }
      if (p.kind === 'pad' && run.sunk.has(p.i) && !run.sinking(p)) m.rotation.z = Math.sin(t * 22) * 0.025; else m.rotation.z = 0;
    }
    if (this.squash) {
      const q = this.squash, cap = this.meshes[q.i].userData.cap;
      q.age += dt;
      cap?.scale.set(1, 1 - Math.sin(Math.min(1, q.age / 0.35) * Math.PI) * 0.6, 1);
      if (q.age > 0.35) this.squash = null;
    }
    this.prize.rotation.y = t * 1.4;
    this.prize.position.y = run.parts.at(-1).y + 1.1 + Math.sin(t * 2) * 0.1;

    // The highest thing below.
    let under = null;
    for (const p of run.parts) {
      const top = run.at(p)[1];
      if (run.there(p) && top <= run.y + 0.05 && run.outside(p, run.x, run.z) < 0 && (under === null || top > under)) under = top;
    }
    this.shadow.visible = !run.wet;
    this.shadow.position.set(run.x, (under ?? WATER) + 0.03, run.z);
    this.bubble.visible = !!run.ride;
    this.bubble.position.set(run.x, run.y + 0.85, run.z);
    this.ring.visible = !!aim;
    if (aim) {
      const [x, y, z] = aim;
      this.ring.position.set(x, y + 0.04, z);
      this.ring.scale.setScalar(1 + Math.sin(t * 5) * 0.08);
    }
  }

  dispose() {
    this.scene.traverse((o) => { o.geometry?.dispose(); if (o.isInstancedMesh) o.dispose(); o.material?.dispose?.(); });
  }
}
