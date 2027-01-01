// The first-person view: everything three.js.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { CELL, COLORS, EMOTES, PILLAR, PLATE_R, WALL_H, WALL_T } from '../shared/game.js';
import { CourseView } from './courseview.js';
import { hasHat, isSolved, wornHat } from '../shared/gates.js';
import { playerName, t } from '../shared/lang.js';
import { WAY_ICONS, knowsWay } from '../shared/waypoints.js';
import { DIRS, E, LIGHT_BIT, N, PILLAR_BIT, S, W, cellCentre } from '../shared/world.js';
import { ceilingTexture, floorTextures, gateTexture, labelTexture, portalTexture, secretDoorTexture, wallTextures } from './textures.js';
import { makeHat } from './hats.js';
import { makeProps } from './props.js';
import { SHAPE_COLORS, shapePath } from './shapes.js';

const VIEW = 11; // cells drawn around the player; the fog ends just before
const FOG = ['#6f5f27', '#6fa3a8', '#8f5f72', '#34502a', '#1c2140'];
const HEAD = 1.5; // where a hat sits on an explorer, in metres
const LAMPS = ['#fff6cf', '#eaffff', '#ffe6f0', '#f6ffd9', '#cdd8ff'];

const modelBytes = async (name) => (await fetch(`models/${name}.glb`)).arrayBuffer();

export class View {
  constructor(canvas) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 1.75));
    this.renderer.localClippingEnabled = true;
    this.camera = new THREE.PerspectiveCamera(72, 1, 0.08, 60);
    this.camera.rotation.order = 'YXZ';
    this.models = {};
    // Shared by all surfaces: a light map of the whole labyrinth, and a dimmer for spooky moments.
    this.uniforms = { uLight: { value: null }, uSpan: { value: 1 }, uDim: { value: 1 } };
    this.walls = wallTextures();
    this.floors = floorTextures();
    this.ceiling = ceilingTexture();
    addEventListener('resize', () => this.resize());
    this.resize();
  }

  async load() {
    // Decode textures with <img>: the other way fetches blob: addresses, which an artifact page may not.
    const { createImageBitmap } = self;
    self.createImageBitmap = undefined;
    const loader = new GLTFLoader();
    const get = async (name, height) => {
      const { scene } = await loader.parseAsync(await modelBytes(name), '');
      const box = new THREE.Box3().setFromObject(scene);
      const k = height / (box.max.y - box.min.y);
      const g = new THREE.Group();
      scene.scale.multiplyScalar(k);
      scene.position.set(-((box.min.x + box.max.x) / 2) * k, -box.min.y * k, -((box.min.z + box.max.z) / 2) * k);
      scene.traverse((o) => { if (o.isMesh) o.material = new THREE.MeshLambertMaterial({ map: o.material.map }); });
      g.add(scene);
      this.models[name] = g;
    };
    try {
      await Promise.all([get('monster', 1.7), get('explorer', 1.6), get('teddy', 0.8), get('lurker', 2.1)]);
    } finally { self.createImageBitmap = createImageBitmap; }
  }

  resize() {
    this.renderer.setSize(innerWidth, innerHeight, false);
    this.camera.aspect = innerWidth / innerHeight;
    this.camera.updateProjectionMatrix();
  }

  // --- Building a labyrinth -------------------------------------------------

  setWorld(world, found) {
    this.leaveCourse();
    this.clear();
    this.world = world;
    this.scene = this.maze = new THREE.Scene();
    this.scene.fog = new THREE.Fog(FOG[0], CELL * 2, CELL * (VIEW - 1.5));
    this.scene.background = new THREE.Color(FOG[0]);
    this.hemi = new THREE.HemisphereLight('#fffbe8', '#8a7a50', 2.6);
    this.sun = new THREE.DirectionalLight('#ffffff', 1.1);
    this.sun.position.set(0.4, 1, 0.6);
    this.scene.add(this.hemi, this.sun);
    this.others = new Map();
    this.effects = [];
    this.builtAt = null;
    this.uniforms.uLight.value = this.makeLightMap();
    this.uniforms.uSpan.value = world.size * CELL;

    const area = (2 * VIEW + 1) ** 2;
    const inst = (geo, mat, n) => {
      const m = new THREE.InstancedMesh(geo, mat, n);
      m.frustumCulled = false;
      m.count = 0;
      this.scene.add(m);
      return m;
    };
    const wallGeo = new THREE.BoxGeometry(CELL, WALL_H, WALL_T);
    const floorGeo = new THREE.PlaneGeometry(CELL, CELL).rotateX(-Math.PI / 2);
    this.wallMeshes = this.walls.map((map) => inst(wallGeo, this.surface({ map }), area * 2 + 60));
    this.floorMeshes = this.floors.map((map) => inst(floorGeo, this.surface({ map }), area));
    this.ceilMesh = inst(new THREE.PlaneGeometry(CELL, CELL).rotateX(Math.PI / 2), this.surface({ map: this.ceiling }), area);
    this.postMesh = inst(new THREE.BoxGeometry(WALL_T + 0.02, WALL_H, WALL_T + 0.02), this.surface({ color: '#a8976a' }), area * 2);
    this.pillarMesh = inst(new THREE.BoxGeometry(PILLAR, WALL_H, PILLAR), this.surface({ color: '#cbbd92' }), area);
    this.lampMesh = inst(new THREE.BoxGeometry(1.7, 0.06, 0.8), new THREE.MeshBasicMaterial({ color: '#ffffff', fog: true }), area);
    this.makeFurniture(inst, area);

    this.doorMeshes = new Map();
    for (const d of world.doors) {
      const m = new THREE.Mesh(wallGeo, this.surface({ map: secretDoorTexture(world.zones[world.idx(d.x, d.z)], d.shape) }));
      const dir = DIRS.find((q) => q.bit === d.dir);
      m.position.set(cellCentre(d.x) + dir.dx * CELL / 2, WALL_H / 2, cellCentre(d.z) + dir.dz * CELL / 2);
      if (dir.dx) m.rotation.y = Math.PI / 2;
      m.userData.down = world.openDoors.has(d.id) ? 1 : 0;
      this.scene.add(m);
      this.doorMeshes.set(d.id, m);
    }

    this.makeGates(wallGeo);
    this.makePortals();
    this.makeWaypoints();
    this.lightWays(found);
    this.self = null;
    this.selfie = null;
    this.hatMeshes = new Map();
    for (const g of world.gates) if (isSolved(found, g.id) && !hasHat(found, g.id)) this.showHat(g);

    this.itemMeshes = new Map();
    for (const it of world.items) if (!found.has(it.id)) this.addItem(it);
    this.warmUp();
  }

  makeGates(wallGeo) {
    const w = this.world;
    this.gateMaps ??= { team: gateTexture('team'), puzzle: gateTexture('puzzle') };
    const plateGeo = new THREE.CylinderGeometry(PLATE_R, PLATE_R + 0.08, 0.07, 28), dotGeo = new THREE.CircleGeometry(0.13, 12).rotateX(-Math.PI / 2);
    const dotMat = new THREE.MeshBasicMaterial({ color: '#66d9e8', fog: true });
    const feet = labelTexture((c, W, H) => { c.font = '90px sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('👣', W / 2, H / 2 + 6); }, 128, 128);
    this.gateMeshes = new Map();
    for (const g of w.gates) {
      const dir = DIRS.find((q) => q.bit === g.dir);
      const x = cellCentre(g.x) + dir.dx * CELL / 2, z = cellCentre(g.z) + dir.dz * CELL / 2;
      const door = new THREE.Mesh(wallGeo, new THREE.MeshLambertMaterial({ map: this.gateMaps[g.kind], emissive: '#ffffff', emissiveMap: this.gateMaps[g.kind], emissiveIntensity: 0.35 }));
      door.position.set(x, WALL_H / 2, z);
      if (dir.dx) door.rotation.y = Math.PI / 2;
      door.userData = { down: w.openGates.has(g.id) ? 1 : 0, plate: null };
      this.scene.add(door);
      this.gateMeshes.set(g.id, door);
      if (g.kind !== 'team') continue;
      // The plate, its footprints, and a dotted line that shows which door it belongs to.
      const px = cellCentre(g.px), pz = cellCentre(g.pz), plate = new THREE.Group();
      const disc = new THREE.Mesh(plateGeo, new THREE.MeshLambertMaterial({ color: '#22b8cf', emissive: '#22b8cf', emissiveIntensity: 0.4 }));
      const print = new THREE.Mesh(new THREE.PlaneGeometry(1.3, 1.3).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: feet, transparent: true }));
      print.position.y = 0.045;
      disc.add(print);
      disc.position.set(px, 0.03, pz);
      plate.add(disc);
      const way = [[px, pz], [cellCentre(g.x), cellCentre(g.z)], [x, z]];
      for (let k = 0; k < 2; k++) {
        const len = Math.hypot(way[k + 1][0] - way[k][0], way[k + 1][1] - way[k][1]);
        for (let s = k ? 0.6 : PLATE_R + 0.5; s < len; s += 0.6) {
          const dot = new THREE.Mesh(dotGeo, dotMat);
          dot.position.set(way[k][0] + ((way[k + 1][0] - way[k][0]) * s) / len, 0.015, way[k][1] + ((way[k + 1][1] - way[k][1]) * s) / len);
          plate.add(dot);
        }
      }
      plate.userData = { disc, x: px, z: pz };
      door.userData.plate = plate;
      this.scene.add(plate);
    }
  }

  makePortals() {
    this.portalMaps ??= [0, 1, 2, 3, 4, 5].map(portalTexture);
    const geo = new THREE.PlaneGeometry(2.3, 2.3);
    this.portalMeshes = this.world.portals.map((p) => {
      const map = this.portalMaps[p.course], dir = DIRS.find((q) => q.bit === p.dir);
      const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map, fog: true }));
      const off = CELL / 2 - WALL_T / 2 - 0.02;
      m.position.set(cellCentre(p.x) + dir.dx * off, 1.3, cellCentre(p.z) + dir.dz * off);
      m.rotation.y = Math.atan2(-dir.dx, -dir.dz);
      this.scene.add(m);
      return m;
    });
  }

  // A ring of light on the floor with its picture floating above: green once found.
  makeWaypoints() {
    const ring = new THREE.RingGeometry(0.95, 1.2, 40).rotateX(-Math.PI / 2), disc = new THREE.CircleGeometry(0.95, 32).rotateX(-Math.PI / 2);
    const beam = new THREE.CylinderGeometry(1.08, 1.08, 1.5, 32, 1, true);
    const fade = labelTexture((c, W, H) => { const g = c.createLinearGradient(0, 0, 0, H); g.addColorStop(0, '#000'); g.addColorStop(1, '#fff'); c.fillStyle = g; c.fillRect(0, 0, W, H); }, 4, 64);
    const glow = (color, opacity, more) => new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, ...more });
    this.wayMats = ['#adb5bd', '#20c997'].map((c) => ({ ring: glow(c, 0.9), disc: glow(c, 0.25), beam: glow(c, 0.45, { alphaMap: fade, side: THREE.DoubleSide }) }));
    this.wayMeshes = this.world.waypoints.map((q) => {
      const g = new THREE.Group(), map = labelTexture((c, W, H) => {
        c.fillStyle = '#fffbe6'; c.beginPath(); c.arc(W / 2, H / 2, W / 2 - 4, 0, 7); c.fill();
        c.font = `${W * 0.6}px sans-serif`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillStyle = '#000'; c.fillText(WAY_ICONS[q.id], W / 2, H / 2 + 5);
      }, 128, 128);
      const parts = { ring: new THREE.Mesh(ring), disc: new THREE.Mesh(disc), beam: new THREE.Mesh(beam) };
      parts.ring.position.y = 0.03; parts.disc.position.y = 0.02; parts.beam.position.y = 0.76;
      const icon = new THREE.Sprite(new THREE.SpriteMaterial({ map, depthWrite: false }));
      icon.scale.setScalar(0.72);
      g.add(parts.disc, parts.ring, parts.beam, icon);
      g.position.set(cellCentre(q.x), 0, cellCentre(q.z));
      g.userData = { parts, icon, id: q.id };
      g.visible = false;
      this.scene.add(g);
      return g;
    });
  }

  lightWays(found) {
    for (const { userData: { parts, id } } of this.wayMeshes) {
      const m = this.wayMats[knowsWay(found, id) ? 1 : 0];
      for (const k in parts) parts[k].material = m[k];
    }
  }

  // Courses are seen from behind the explorer, so that jumps are easy to judge. The labyrinth never is.
  enterCourse(run, found, me) {
    this.leaveCourse();
    this.course = new CourseView(run, found, { walls: this.walls, floors: this.floors, ceiling: this.ceiling });
    this.scene = this.course.scene;
    this.self = this.avatar({ look: me.look, hat: wornHat(found) });
    this.scene.add(this.self);
    this.back = null;
    this.renderer.compile(this.scene, this.camera);
  }

  leaveCourse() {
    if (!this.course) return;
    for (const g of this.others.values()) if (g.parent === this.scene) this.maze.add(g);
    this.self.removeFromParent();
    this.self = this.selfie = null;
    this.course.dispose();
    this.course = null;
    this.scene = this.maze;
  }

  // The hat behind a door that has been won.
  showHat(g) {
    if (this.hatMeshes.has(g.id)) return;
    const holder = new THREE.Group(), hat = makeHat(g.id);
    hat.scale.setScalar(1.5);
    const glow = new THREE.Mesh(new THREE.CircleGeometry(0.75, 24).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#ffe066', transparent: true, opacity: 0.4, depthWrite: false }));
    glow.position.y = 0.02;
    holder.add(hat, glow);
    holder.position.set(cellCentre(g.bx), 0, cellCentre(g.bz));
    holder.userData = { spin: hat, lift: 0.95 };
    this.maze.add(holder);
    this.hatMeshes.set(g.id, holder);
  }

  hideHat(id) {
    const h = this.hatMeshes.get(id);
    if (!h) return;
    this.hatMeshes.delete(id);
    this.scene.remove(h);
    this.confetti(h.position.x, 1.1, h.position.z);
  }

  // A friendly monster hops onto the plate and holds the door for someone who is alone.
  helper(g, seconds) {
    const m = this.addMonster('#ffffff'), x = cellCentre(g.px), z = cellCentre(g.pz);
    m.position.set(x, -2, z);
    this.scene.add(m);
    this.addEffect((age) => {
      m.position.y = Math.min(0.06, -1.9 + age * 5) + Math.abs(Math.sin(age * 5)) * 0.25;
      m.rotation.y = Math.atan2(cellCentre(g.x) - x, cellCentre(g.z) - z) + Math.sin(age * 2.5) * 0.4;
      if (age < seconds) return true;
      this.confetti(x, 1, z);
      this.drop(m);
      return false;
    });
  }

  // Free the previous labyrinth's graphics memory. An iPad that sleeps and wakes comes through
  // here every time. Shared textures are simply uploaded again when next used.
  clear() {
    this.scene?.traverse((o) => {
      o.geometry?.dispose();
      if (o.isInstancedMesh) o.dispose();
      if (o.material) { o.material.map?.dispose(); o.material.dispose(); }
    });
    this.uniforms.uLight.value?.dispose();
    this.uniforms.uDim.value = 1;
  }

  // Unlit texture x light map: cheap enough for old laptops, and still full of
  // pools of light and dark corners.
  surface(params) {
    const m = new THREE.MeshBasicMaterial(params);
    m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, this.uniforms);
      s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>
        varying vec3 vAt; varying float vSide;`).replace('#include <project_vertex>', `#include <project_vertex>
        vec4 at4 = vec4(transformed, 1.0); vec3 n3 = normal;
        #ifdef USE_INSTANCING
          at4 = instanceMatrix * at4; n3 = mat3(instanceMatrix) * n3;
        #endif
        vAt = (modelMatrix * at4).xyz; n3 = mat3(modelMatrix) * n3;
        vSide = abs(n3.x) > 0.5 ? 0.86 : 1.0;
        vAt += n3 * 0.25;`);
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
        varying vec3 vAt; varying float vSide;
        uniform sampler2D uLight; uniform float uSpan; uniform float uDim;`).replace('#include <map_fragment>', `#include <map_fragment>
        float lit = texture2D(uLight, vAt.xz / uSpan).r;
        lit *= vSide * mix(0.72, 1.0, smoothstep(0.0, 1.6, vAt.y));
        diffuseColor.rgb *= (0.2 + 1.05 * lit) * uDim;`);
    };
    return m;
  }

  makeLightMap() {
    const w = this.world, res = w.size * 2;
    const light = new Float32Array(res * res);
    const R = 4; // reach of a lamp in half cells
    for (let i = 0; i < w.cells.length; i++) {
      if (!(w.cells[i] & LIGHT_BIT)) continue;
      const cx = i % w.size, cz = (i / w.size) | 0;
      const lx = cx * 2 + 0.5, lz = cz * 2 + 0.5;
      const strength = w.roomOf.has(i) ? 0.3 : 1;
      for (let z = Math.max(0, cz * 2 - R); z < Math.min(res, cz * 2 + R + 2); z++) {
        for (let x = Math.max(0, cx * 2 - R); x < Math.min(res, cx * 2 + R + 2); x++) {
          const d = Math.hypot(x - lx, z - lz) / R;
          if (d < 1) light[z * res + x] += strength * (1 - d * d) ** 2;
        }
      }
    }
    const t = new THREE.DataTexture(Uint8Array.from(light, (v) => Math.min(255, v * 210)), res, res, THREE.RedFormat);
    t.magFilter = t.minFilter = THREE.LinearFilter;
    t.unpackAlignment = 1;
    t.needsUpdate = true;
    return t;
  }

  makeFurniture(inst, area) {
    const mat = (color) => this.surface({ color });
    // Each piece is a few instanced parts sharing one position.
    this.furniture = [
      [ // plant
        [new THREE.CylinderGeometry(0.24, 0.17, 0.4, 10).translate(0, 0.2, 0), mat('#b5562e')],
        [new THREE.ConeGeometry(0.4, 0.95, 7).translate(0, 0.9, 0), mat('#3f8f3f')],
      ],
      [ // chair
        [new THREE.BoxGeometry(0.5, 0.07, 0.5).translate(0, 0.46, 0), mat('#c2410c')],
        [new THREE.BoxGeometry(0.5, 0.55, 0.06).translate(0, 0.78, -0.23), mat('#c2410c')],
        [new THREE.BoxGeometry(0.08, 0.45, 0.4).translate(0.18, 0.22, 0), mat('#3d3d3d')],
        [new THREE.BoxGeometry(0.08, 0.45, 0.4).translate(-0.18, 0.22, 0), mat('#3d3d3d')],
      ],
      [ // traffic cone
        [new THREE.ConeGeometry(0.2, 0.62, 12).translate(0, 0.33, 0), mat('#f76707')],
        [new THREE.BoxGeometry(0.46, 0.05, 0.46).translate(0, 0.03, 0), mat('#f76707')],
        [new THREE.CylinderGeometry(0.105, 0.145, 0.12, 12).translate(0, 0.36, 0), mat('#ffffff')],
      ],
    ].map((parts) => parts.map(([g, m]) => inst(g, m, area)));
  }

  // Fill the instanced meshes with what stands around the player's cell.
  rebuild(cx, cz) {
    const w = this.world, m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), one = new THREE.Vector3(1, 1, 1);
    const turn = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI / 2);
    const flat = new THREE.Quaternion();
    const v = new THREE.Vector3();
    const used = [];
    const put = (mesh, x, y, z, rot = flat) => {
      if (!used.includes(mesh)) { used.push(mesh); mesh.count = 0; }
      if (mesh.count < mesh.instanceMatrix.count) mesh.setMatrixAt(mesh.count++, m4.compose(v.set(x, y, z), rot, one));
    };
    const all = [...this.wallMeshes, ...this.floorMeshes, this.ceilMesh, this.postMesh, this.pillarMesh, this.lampMesh, ...this.furniture.flat()];
    for (const m of all) m.count = 0;
    used.push(...all);

    const wallBit = (x, z, bit) => w.inside(x, z) && (w.cells[w.idx(x, z)] & bit) !== 0;
    for (let z = cz - VIEW; z <= cz + VIEW; z++) {
      for (let x = cx - VIEW; x <= cx + VIEW; x++) {
        if (!w.inside(x, z)) continue;
        const i = w.idx(x, z), c = w.cells[i], zone = w.zones[i];
        const X = x * CELL, Z = z * CELL, mx = X + CELL / 2, mz = Z + CELL / 2;
        put(this.floorMeshes[zone], mx, 0, mz);
        put(this.ceilMesh, mx, WALL_H, mz);
        const solid = (bit) => (c & bit) && !w.doorAt.has(`${i}:${bit}`) && !w.gateAt.has(`${i}:${bit}`);
        if (solid(N)) put(this.wallMeshes[zone], mx, WALL_H / 2, Z);
        if (solid(W)) put(this.wallMeshes[zone], X, WALL_H / 2, mz, turn);
        if (z === w.size - 1 && solid(S)) put(this.wallMeshes[zone], mx, WALL_H / 2, Z + CELL);
        if (x === w.size - 1 && solid(E)) put(this.wallMeshes[zone], X + CELL, WALL_H / 2, mz, turn);
        // Corner post where walls meet, at this cell's north-west corner.
        if ((c & (N | W)) || wallBit(x - 1, z, N) || wallBit(x, z - 1, W)) put(this.postMesh, X, WALL_H / 2, Z);
        if (c & PILLAR_BIT) put(this.pillarMesh, X + CELL, WALL_H / 2, Z + CELL);
        if (c & LIGHT_BIT) put(this.lampMesh, mx, WALL_H - 0.03, mz);
        const prop = w.prop(i);
        if (prop) {
          q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), i);
          for (const part of this.furniture[prop - 1]) put(part, X + 0.8, 0, Z + 0.8, q);
        }
      }
    }
    for (const m of all) m.instanceMatrix.needsUpdate = true;
    this.builtAt = [cx, cz];
  }

  // --- Things ---------------------------------------------------------------

  addItem(it) {
    const g = new THREE.Group();
    if (it.kind === 'key') {
      const s = new THREE.Shape();
      shapePath(s, it.shape, 0, 0, 0.2);
      const mat = new THREE.MeshLambertMaterial({ color: SHAPE_COLORS[it.shape], emissive: SHAPE_COLORS[it.shape], emissiveIntensity: 0.35 });
      const opts = { depth: 0.07, bevelSize: 0.015, bevelThickness: 0.015, bevelSegments: 2 };
      const head = new THREE.Mesh(new THREE.ExtrudeGeometry(s, opts), mat);
      head.rotation.z = Math.PI; // canvas shapes are drawn y-down
      head.position.set(0, 0.32, 0.035);
      head.rotation.y = Math.PI;
      const bar = (w, h, x, y) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.07), mat); b.position.set(x, y, 0); return b; };
      g.add(head, bar(0.07, 0.42, 0, -0.03), bar(0.16, 0.06, 0.08, -0.2), bar(0.12, 0.06, 0.06, -0.09));
    } else if (it.kind === 'parchment') {
      const mat = new THREE.MeshLambertMaterial({ color: '#f4e3b0', emissive: '#f4e3b0', emissiveIntensity: 0.3 });
      const roll = (y) => { const c = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.5, 10), mat); c.rotation.z = Math.PI / 2; c.position.y = y; return c; };
      const map = labelTexture((c, w, h) => {
        c.fillStyle = '#f4e3b0'; c.fillRect(0, 0, w, h);
        c.strokeStyle = '#7a4a1c'; c.lineWidth = 6; c.setLineDash([14, 9]);
        c.beginPath(); c.moveTo(20, 24); c.lineTo(60, 24); c.lineTo(60, 80); c.lineTo(100, 80); c.stroke();
        c.setLineDash([]); c.strokeStyle = '#c92a2a'; c.beginPath(); c.moveTo(92, 92); c.lineTo(112, 112); c.moveTo(112, 92); c.lineTo(92, 112); c.stroke();
      }, 128, 128);
      const sheet = new THREE.Mesh(new THREE.PlaneGeometry(0.44, 0.44), new THREE.MeshLambertMaterial({ map, side: THREE.DoubleSide, emissive: '#fff', emissiveMap: map, emissiveIntensity: 0.3 }));
      g.add(roll(0.24), roll(-0.24), sheet);
    } else {
      g.add(this.models.teddy.clone());
    }
    const glow = new THREE.Mesh(new THREE.CircleGeometry(0.75, 24).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({
      color: it.kind === 'key' ? SHAPE_COLORS[it.shape] : '#fff3bf', transparent: true, opacity: 0.35, depthWrite: false,
    }));
    const holder = new THREE.Group();
    holder.position.set(cellCentre(it.x), 0, cellCentre(it.z));
    glow.position.y = 0.02;
    holder.add(g, glow);
    holder.userData = { spin: g, lift: it.kind === 'teddy' ? 0.25 : 1.05 };
    this.scene.add(holder);
    this.itemMeshes.set(it.id, holder);
  }

  removeItem(it) {
    const h = this.itemMeshes.get(it.id);
    if (!h) return;
    this.itemMeshes.delete(it.id);
    this.scene.remove(h);
    this.confetti(h.position.x, 1.1, h.position.z);
  }

  avatar(p) {
    const g = new THREE.Group(), body = new THREE.Group(), model = this.models.explorer.clone();
    model.rotation.y = Math.PI; // models face +z, yaw 0 looks along -z
    model.traverse((o) => { if (o.isMesh) { o.material = o.material.clone(); o.material.color.set(COLORS[p.look.c]); } });
    body.add(model);
    g.add(body);
    g.userData = { body, phase: 0, bubble: null, hat: null, dance: null };
    this.wear(g, p.hat ?? -1);
    return g;
  }

  wear(g, id) {
    const u = g.userData;
    if (u.hat) u.body.remove(u.hat);
    u.hat = null;
    if (id < 0) return;
    u.hat = makeHat(id);
    u.hat.position.y = HEAD;
    u.hat.rotation.y = Math.PI;
    u.body.add(u.hat);
  }

  startDance(g, d) { if (g) g.userData.dance = { d, age: 0 }; }

  // Bobbing along while walking, or one of four dances.
  animate(g, dt, moving) {
    const u = g.userData, b = u.body;
    b.position.y = b.rotation.x = b.rotation.y = b.rotation.z = 0;
    if (u.hat) { const p = u.hat.getObjectByName('propeller'); if (p) p.rotation.y += dt * 9; }
    if (u.dance) {
      const a = (u.dance.age += dt), left = 3.2 - a;
      if (left <= 0) { u.dance = null; return; }
      const hop = Math.abs(Math.sin(a * 7));
      if (u.dance.d === 0) { b.position.y = hop * 0.45; b.rotation.z = Math.sin(a * 7) * 0.12; }
      if (u.dance.d === 1) { b.rotation.y = a * 9.8; b.position.y = hop * 0.08; }
      if (u.dance.d === 2) { b.rotation.z = Math.sin(a * 9) * 0.3; b.rotation.y = Math.sin(a * 4.5) * 0.7; b.position.y = hop * 0.1; }
      if (u.dance.d === 3) { const f = (a % 1.07) / 1.07; b.rotation.x = -f * Math.PI * 2; b.position.y = Math.sin(f * Math.PI) * 0.9 + 0.8 * Math.sin(f * Math.PI); }
      return;
    }
    if (moving) {
      u.phase += dt * 11;
      b.position.y = Math.abs(Math.sin(u.phase)) * 0.09;
      b.rotation.z = Math.sin(u.phase) * 0.07;
    }
  }

  // Swing the camera round to look at the explorer. Returns false where there is no room for it.
  startSelfie(me, hat) {
    if (this.course) { this.selfie = { r: 2.8, dx: -Math.sin(me.facing), dz: -Math.cos(me.facing) }; return true; }
    const c = [Math.floor(me.x / CELL), Math.floor(me.z / CELL)];
    let best = null;
    for (let k = 0; k < 8; k++) {
      const a = me.yaw + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * (Math.PI / 4), dx = -Math.sin(a), dz = -Math.cos(a);
      let r = 0;
      while (r < 2.6) {
        const x = me.x + dx * (r + 0.1), z = me.z + dz * (r + 0.1), [fx, fz] = this.world.collide(x, z, 0.25);
        if (!this.world.canStep(...c, Math.floor(x / CELL), Math.floor(z / CELL)) || Math.hypot(fx - x, fz - z) > 0.02) break;
        r += 0.1;
      }
      if (!best || r > best.r + 0.3) best = { r, dx, dz };
    }
    return best.r >= 1.2 && this.pose(best, me, hat);
  }

  pose(best, me, hat) {
    this.selfie = best;
    this.self = this.avatar({ look: me.look, hat });
    this.self.position.set(me.x, 0, me.z);
    this.self.rotation.y = Math.atan2(-best.dx, -best.dz);
    this.scene.add(this.self);
    return true;
  }

  stopSelfie() {
    this.selfie = null;
    if (this.course) return; // there the explorer is always on the screen
    this.self?.removeFromParent();
    this.self = null;
  }

  addPlayer(p) {
    const g = this.avatar(p);
    const tag = this.label(playerName(p.look), 0.32);
    tag.position.y = 1.95;
    g.add(tag);
    g.position.set(p.x, 0, p.z);
    g.rotation.y = p.yaw;
    this.scene.add(g);
    this.others.set(p.id, g);
  }

  removePlayer(id) {
    const g = this.others.get(id);
    if (!g) return;
    if (g.parent === this.scene) this.confetti(g.position.x, 1, g.position.z);
    g.removeFromParent();
    this.others.delete(id);
  }

  label(text, height) {
    const px = 64;
    const probe = document.createElement('canvas').getContext('2d');
    const font = `bold ${px * 0.62}px "Trebuchet MS", "Segoe UI", sans-serif`;
    probe.font = font;
    const w = Math.ceil(probe.measureText(text).width) + 40;
    const map = labelTexture((c) => {
      c.fillStyle = 'rgba(29,24,8,.78)'; c.beginPath(); c.roundRect(0, 0, w, px, 18); c.fill();
      c.font = font; c.fillStyle = '#fff'; c.textBaseline = 'middle'; c.textAlign = 'center'; c.fillText(text, w / 2, px / 2 + 2);
    }, w, px);
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map, depthWrite: false }));
    s.scale.set((height * w) / px, height, 1);
    return s;
  }

  bubble(id, e) {
    const g = this.others.get(id);
    if (!g) return;
    if (g.userData.bubble) g.remove(g.userData.bubble);
    const b = this.label(`${EMOTES[e].icon} ${t().emotes[e]}`, 0.42);
    b.position.y = 2.38;
    g.userData.bubble = b;
    g.add(b);
    setTimeout(() => { if (g.userData.bubble === b) { g.remove(b); g.userData.bubble = null; } }, 4000);
  }

  // --- Friendly scares --------------------------------------------------------

  // An effect is a function called every frame with its age; it returns false when finished.
  addEffect(update) { this.effects.push({ age: 0, update }); }

  puff(x, y, z) { this.confetti(x, y, z, (c, f) => c.setHSL(0.75, 0.15, 0.08 + f * 0.25)); }

  confetti(x, y, z, paint = (c, f) => c.setHSL(f, 0.9, 0.62)) {
    const n = 46, pos = new Float32Array(n * 3), col = new Float32Array(n * 3), vel = [];
    const c = new THREE.Color();
    for (let i = 0; i < n; i++) {
      pos.set([x, y, z], i * 3);
      paint(c, i / n).toArray(col, i * 3);
      const a = Math.random() * 6.3, s = 0.6 + Math.random() * 2;
      vel.push([Math.cos(a) * s, 1 + Math.random() * 2.4, Math.sin(a) * s]);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    const pts = new THREE.Points(geo, new THREE.PointsMaterial({ size: 0.09, vertexColors: true }));
    pts.frustumCulled = false;
    this.scene.add(pts);
    this.addEffect((age, dt) => {
      for (let i = 0; i < n; i++) {
        vel[i][1] -= 5 * dt;
        for (let k = 0; k < 3; k++) pos[i * 3 + k] += vel[i][k] * dt;
        pos[i * 3 + 1] = Math.max(0.03, pos[i * 3 + 1]);
      }
      geo.attributes.position.needsUpdate = true;
      if (age < 2.2) return true;
      pts.removeFromParent(); geo.dispose(); pts.material.dispose();
      return false;
    });
  }

  // Have the graphics chip prepare everything that will jump out later.
  warmUp() {
    this.props ??= makeProps();
    this.warm = new THREE.Group();
    const clipped = this.addLurker(), silly = this.addMonster('#ffffff');
    const planes = [0, 1, 2].map(() => new THREE.Plane(new THREE.Vector3(0, 1, 0), 0));
    this.clip(clipped, planes);
    this.clip(silly, planes);
    this.warm.add(clipped, silly, this.addLurker(), this.addMonster('#ffffff'), ...Object.values(this.props).map((o) => o.clone()));
    this.warm.traverse((o) => { if (o.material?.map) this.renderer.initTexture(o.material.map); });
    this.scene.add(this.warm);
    this.renderer.compile(this.scene, this.camera);
    this.scene.remove(this.warm); // still referenced, so what was prepared stays ready
  }

  // Take a thing out of the scene and free what was made for it alone.
  drop(o) {
    o.removeFromParent();
    o.traverse((q) => { if (q.userData.own) q.material.dispose(); });
  }

  clip(o, planes) { o.traverse((q) => { if (q.isMesh) q.material.clippingPlanes = planes; }); }

  jolt(v) { if (!matchMedia('(prefers-reduced-motion: reduce)').matches) this.shake = Math.max(this.shake ?? 0, v); }

  addLurker() { return this.creature('lurker', '#ffffff', 0.75, 1.62); }
  addMonster(tint) { return this.creature('monster', tint, 0.55, 1.05); }

  toy(color) {
    const o = this.props.toy.clone();
    o.material = o.material.clone();
    o.material.color.set(color); o.material.emissive.set(color);
    o.userData.own = true;
    return o;
  }

  // `face`: how high its face is, in metres.
  creature(name, tint, glow, face) {
    const m = this.models[name].clone();
    m.userData.face = face;
    m.traverse((o) => {
      if (!o.isMesh) return;
      o.material = o.material.clone();
      o.material.color.set(tint);
      o.material.emissive.set('#ffffff');
      o.material.emissiveMap = o.material.map;
      o.material.emissiveIntensity = glow;
      o.userData.own = true;
    });
    return m;
  }

  // --- Every frame ------------------------------------------------------------

  frame(dt, t, me, players) {
    if (this.course) this.courseFrame(dt, t, me); else this.mazeFrame(dt, t, me, players);
    this.friends(dt, me, players);
    this.effects = this.effects.filter((e) => { e.age += dt; return e.update(e.age, dt); });
    this.renderer.render(this.scene, this.camera);

    // On a slow device, give up some sharpness rather than smoothness.
    this.slow = (this.slow ?? 0) * 0.98 + (dt > 0.024 ? 0.02 : 0);
    if (this.slow > 0.7 && this.renderer.getPixelRatio() > 1) {
      this.renderer.setPixelRatio(Math.max(1, this.renderer.getPixelRatio() - 0.25));
      this.resize();
      this.slow = 0;
    }
  }

  courseFrame(dt, t, me) {
    const { run } = this.course;
    this.course.frame(dt, t, me.aim);
    const { self } = this, { body } = self.userData;
    if (me.moving) self.userData.dance = null;
    self.position.set(run.x, run.y, run.z);
    self.rotation.y += Math.atan2(Math.sin(me.facing - self.rotation.y), Math.cos(me.facing - self.rotation.y)) * (1 - Math.exp(-dt * 14));
    this.animate(self, dt, me.moving && run.on >= 0);
    if (run.wet) { body.rotation.x = -Math.min(1.3, run.wet * 4); body.rotation.y = run.wet * 5; } // flop
    else if (run.knocked) body.rotation.x = run.knocked * 11.4; // one somersault
    else if (run.on < 0 && !run.ride) body.rotation.x = Math.max(-0.25, Math.min(0.25, -run.vy * 0.04));

    if (this.selfie) {
      const { r, dx, dz } = this.selfie;
      this.camera.position.set(run.x + dx * r, run.y + 1.45, run.z + dz * r);
      this.camera.lookAt(run.x, run.y + 1.05, run.z);
      this.back = null;
      return;
    }
    // Behind and above, closer where something is in the way. It follows jumps softly.
    const y = run.y + 1.35;
    this.back ??= { y, r: 4.6 };
    this.back.y += (y - this.back.y) * (1 - Math.exp(-dt * 9));
    const room = this.course.room([run.x, this.back.y, run.z], me.yaw, me.pitch, 4.6);
    this.back.r = Math.min(room, this.back.r + dt * 4);
    const flat = Math.cos(me.pitch) * this.back.r;
    this.camera.position.set(run.x + Math.sin(me.yaw) * flat, this.back.y - Math.sin(me.pitch) * this.back.r, run.z + Math.cos(me.yaw) * flat);
    this.camera.rotation.set(me.pitch, me.yaw, 0);
  }

  mazeFrame(dt, t, me, players) {
    const cx = Math.floor(me.x / CELL), cz = Math.floor(me.z / CELL);
    if (!this.builtAt || this.builtAt[0] !== cx || this.builtAt[1] !== cz) this.rebuild(cx, cz);

    this.camera.position.set(me.x, 1.5 + me.bob + me.y, me.z);
    this.shake = Math.max(0, (this.shake ?? 0) - dt * 2.5);
    this.camera.rotation.set(me.pitch + Math.sin(t * 37) * 0.03 * this.shake, me.yaw, Math.sin(t * 29) * 0.035 * this.shake);

    if (this.selfie) {
      const { r, dx, dz } = this.selfie;
      this.camera.position.set(me.x + dx * r, 1.45, me.z + dz * r);
      this.camera.lookAt(me.x, 1.05, me.z);
      this.animate(this.self, dt, false);
    }

    const zone = this.world.zones[this.world.idx(cx, cz)];
    const dim = this.uniforms.uDim.value;
    const k = 1 - Math.exp(-dt * 1.5);
    this.fogBase ??= new THREE.Color(FOG[zone]);
    this.fogBase.lerp(new THREE.Color(FOG[zone]), k);
    this.scene.fog.color.copy(this.fogBase).multiplyScalar(dim);
    this.scene.background.copy(this.scene.fog.color);
    this.lampMesh.material.color.set(LAMPS[zone]).multiplyScalar(0.25 + 0.75 * dim);
    this.hemi.intensity = 0.7 + 1.9 * dim;
    this.sun.intensity = 1.1 * dim;

    for (const [id, m] of this.doorMeshes) {
      const goal = this.world.openDoors.has(id) ? 1 : 0;
      const u = m.userData;
      u.down += Math.sign(goal - u.down) * Math.min(Math.abs(goal - u.down), dt / 1.2);
      m.position.y = WALL_H / 2 - u.down * (WALL_H + 0.02);
      m.visible = u.down < 1 && Math.abs(m.position.x - me.x) < VIEW * CELL && Math.abs(m.position.z - me.z) < VIEW * CELL;
    }
    for (const [id, m] of this.gateMeshes) {
      const near = Math.abs(m.position.x - me.x) < VIEW * CELL && Math.abs(m.position.z - me.z) < VIEW * CELL;
      const u = m.userData, goal = this.world.openGates.has(id) ? 1 : 0;
      u.down += Math.sign(goal - u.down) * Math.min(Math.abs(goal - u.down), dt / 0.6);
      m.position.y = WALL_H / 2 - u.down * (WALL_H + 0.02);
      m.visible = near && u.down < 1;
      if (!u.plate) continue;
      u.plate.visible = near;
      if (!near) continue;
      const { disc, x, z } = u.plate.userData;
      const on = [me, ...players.values()].some((p) => Math.hypot(p.x - x, p.z - z) < PLATE_R);
      disc.position.y = on ? -0.005 : 0.03;
      disc.material.emissiveIntensity = on ? 1 : 0.35 + Math.sin(t * 3) * 0.15;
    }
    for (const h of [...this.itemMeshes.values(), ...this.hatMeshes.values()]) {
      h.visible = Math.abs(h.position.x - me.x) < VIEW * CELL && Math.abs(h.position.z - me.z) < VIEW * CELL;
      if (!h.visible) continue;
      h.userData.spin.rotation.y = t * 1.3;
      h.userData.spin.position.y = h.userData.lift + Math.sin(t * 2 + h.position.x) * 0.07;
    }
    for (const g of this.wayMeshes) {
      const away = Math.hypot(g.position.x - me.x, g.position.z - me.z), { icon, parts } = g.userData;
      g.visible = away < VIEW * CELL;
      if (!g.visible) continue;
      icon.position.y = 1.75 + Math.sin(t * 1.8 + g.position.x) * 0.08;
      icon.visible = away > 1.3; // not in the face of someone standing in it
      parts.beam.visible = away > 1.2;
    }
    for (const m of this.portalMeshes) m.visible = Math.abs(m.position.x - me.x) < VIEW * CELL && Math.abs(m.position.z - me.z) < VIEW * CELL;
  }

  friends(dt, me, players) {
    const run = this.course?.run;
    for (const p of players.values()) {
      const g = this.others.get(p.id);
      if (!g) continue;
      // Friends on a course are seen by those on the same one.
      const here = run ? p.course?.[0] === run.course : !p.course;
      if (!here) { g.visible = false; continue; }
      if (g.parent !== this.scene) this.scene.add(g);
      let { x, y = 0, z } = p;
      if (run) { const a = run.at(run.parts[p.course[1]]); x = a[0] + p.course[2]; y = a[1] + p.course[3]; z = a[2] + p.course[4]; }
      const s = 1 - Math.exp(-dt * 12);
      if (Math.hypot(x - g.position.x, z - g.position.z) > 6) g.position.set(x, y, z);
      g.position.x += (x - g.position.x) * s;
      g.position.z += (z - g.position.z) * s;
      g.rotation.y += Math.atan2(Math.sin(p.yaw - g.rotation.y), Math.cos(p.yaw - g.rotation.y)) * s;
      const u = g.userData;
      if (p.moving) u.dance = null;
      g.position.y += (y - g.position.y) * s;
      this.animate(g, dt, p.moving);
      const eye = this.camera.position;
      g.visible = Math.hypot(g.position.x - eye.x, g.position.z - eye.z) > 0.55; // never look out from inside a friend
    }
  }
}
