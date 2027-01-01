// The map only ever draws cells the server says this explorer knows.
import { CELL, COLORS, SEEN, UNKNOWN } from '../shared/game.js';
import { DIRS } from '../shared/world.js';
import { isCleared } from '../shared/courses.js';
import { isSolved } from '../shared/gates.js';
import { WAY_ICONS, knowsWay } from '../shared/waypoints.js';
import { drawShape } from './shapes.js';

const PX = 12; // pixels per cell on the hidden full-size map
const SEEN_FILL = ['#e3c95c', '#7fd1d8', '#f2a7c3', '#93c572', '#9aa5c9'];
const PARCHMENT_FILL = ['#8f7f3c', '#4f8187', '#966779', '#5c7a48', '#5f6680'];

export class MiniMap {
  constructor(world, known) {
    this.world = world;
    this.known = known;
    this.sheet = document.createElement('canvas');
    this.sheet.width = this.sheet.height = world.size * PX;
    this.g = this.sheet.getContext('2d');
    this.seenCount = 0;
    this.total = world.size ** 2;
    for (let i = 0; i < known.length; i++) if (known[i] !== UNKNOWN) this.paint(i);
  }

  learn(cells, level) {
    for (const i of cells) this.known[i] = level;
    for (const i of cells) this.paint(i, false);
    this.recount();
  }

  recount() { this.seenCount = this.known.reduce((n, v) => n + (v === SEEN), 0); }

  paint(i) {
    const { world: w, g } = this;
    const x = i % w.size, z = (i / w.size) | 0;
    g.fillStyle = (this.known[i] === SEEN ? SEEN_FILL : PARCHMENT_FILL)[w.zones[i]];
    g.fillRect(x * PX, z * PX, PX, PX);
    // Walls straight from the stored layout: doors look like walls until noticed.
    g.fillStyle = '#2f2610';
    for (const d of DIRS) {
      if (!(w.cells[i] & d.bit)) continue;
      const vx = d.dx > 0 ? PX - 2 : 0, vz = d.dz > 0 ? PX - 2 : 0;
      g.fillRect(x * PX + vx, z * PX + vz, d.dx ? 2 : PX, d.dz ? 2 : PX);
    }
  }

  // Draw the part of the map around (cx, cz) metres; `cells` is the visible width.
  draw(canvas, state, cx, cz, cells, { round = false } = {}) {
    this.taps = []; // where the found waypoints are on this canvas
    const c = canvas.getContext('2d'), size = canvas.width, h = canvas.height;
    const s = size / cells; // screen pixels per cell
    const at = (x, z) => [size / 2 + ((x - cx) / CELL) * s, h / 2 + ((z - cz) / CELL) * s];
    c.fillStyle = '#241d0b';
    c.fillRect(0, 0, size, h);
    c.imageSmoothingEnabled = s < PX;
    const [ox, oy] = at(0, 0);
    c.drawImage(this.sheet, ox, oy, this.world.size * s, this.world.size * s);

    const mid = (v) => (v + 0.5) * CELL;
    const r = Math.max(5, Math.min(11, s * 0.42));
    for (const it of this.world.items) {
      if (state.found.has(it.id) || this.known[this.world.idx(it.x, it.z)] === UNKNOWN) continue;
      const [x, y] = at(mid(it.x), mid(it.z));
      if (it.kind === 'key') drawShape(c, it.shape, x, y, r);
      else {
        c.fillStyle = it.kind === 'parchment' ? '#fffbe6' : '#a0622d';
        c.strokeStyle = '#1d1808'; c.lineWidth = 1.5;
        c.beginPath();
        if (it.kind === 'parchment') c.rect(x - r * 0.6, y - r * 0.8, r * 1.2, r * 1.6); else c.arc(x, y, r * 0.8, 0, 7);
        c.fill(); c.stroke();
      }
    }
    for (const d of this.world.doors) {
      if (!state.doors.has(d.id)) continue;
      const dir = DIRS.find((q) => q.bit === d.dir);
      const [x, y] = at(mid(d.x) + dir.dx * CELL / 2, mid(d.z) + dir.dz * CELL / 2);
      c.fillStyle = '#d9480f';
      c.fillRect(x - r * 1.25, y - r * 1.25, r * 2.5, r * 2.5);
      drawShape(c, d.shape, x, y, r * 0.95);
    }

    for (const g of this.world.gates) {
      if (this.known[this.world.idx(g.x, g.z)] === UNKNOWN) continue;
      const dir = DIRS.find((q) => q.bit === g.dir);
      const [x, y] = at(mid(g.x) + dir.dx * CELL / 2, mid(g.z) + dir.dz * CELL / 2);
      if (x < -20 || y < -20 || x > size + 20 || y > h + 20) continue;
      const won = isSolved(state.found, g.id);
      c.fillStyle = won ? '#2b8a3e' : g.kind === 'team' ? '#0b7285' : '#7048e8';
      c.beginPath(); c.arc(x, y, r * 1.35, 0, 7); c.fill();
      c.lineWidth = 2; c.strokeStyle = '#fff'; c.stroke();
      c.font = `bold ${r * 1.6}px sans-serif`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillStyle = '#fff';
      c.fillText(won ? '✓' : g.kind === 'team' ? '👣' : '♪', x, y + 1);
      c.textBaseline = 'alphabetic';
    }

    for (const p of this.world.portals) {
      if (this.known[this.world.idx(p.x, p.z)] === UNKNOWN) continue;
      const dir = DIRS.find((q) => q.bit === p.dir);
      const [x, y] = at(mid(p.x) + dir.dx * CELL / 2, mid(p.z) + dir.dz * CELL / 2);
      if (x < -20 || y < -20 || x > size + 20 || y > h + 20) continue;
      c.fillStyle = isCleared(state.found, p.course) ? '#2b8a3e' : '#1c7ed6';
      c.beginPath(); c.roundRect(x - r * 1.35, y - r * 1.35, r * 2.7, r * 2.7, r * 0.5); c.fill();
      c.lineWidth = 2; c.strokeStyle = '#fff'; c.stroke();
      c.lineWidth = r * 0.3; c.beginPath(); // waves
      for (const o of [-0.45, 0.45]) for (let k = 0; k <= 12; k++) c[k ? 'lineTo' : 'moveTo'](x - r + (k / 6) * r, y + o * r + Math.sin(k * 1.05) * r * 0.25);
      c.stroke();
    }

    // Waypoints. On the big map they are as large as a thumb needs.
    for (const q of this.world.waypoints) {
      const mine = knowsWay(state.found, q.id);
      if (!mine && this.known[this.world.idx(q.x, q.z)] === UNKNOWN) continue;
      const [x, y] = at(mid(q.x), mid(q.z)), R = !mine ? r * 1.2 : round ? 17 : 19;
      if (x < -R || y < -R || x > size + R || y > h + R) continue;
      c.beginPath(); c.arc(x, y, R, 0, 7);
      c.fillStyle = mine ? '#fffbe6' : 'rgb(29 24 8 / .55)'; c.fill();
      c.lineWidth = mine ? 4 : 2; c.strokeStyle = mine ? '#12b886' : '#adb5bd'; c.stroke();
      c.font = `${mine ? R * 1.25 : R * 1.5}px sans-serif`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillStyle = mine ? '#000' : '#fff';
      c.fillText(mine ? WAY_ICONS[q.id] : '?', x, y + 1);
      c.textBaseline = 'alphabetic';
      if (mine) this.taps.push({ id: q.id, x, y });
    }

    const now = performance.now();
    for (const p of state.players.values()) {
      const cell = this.world.idx(Math.floor(p.x / CELL), Math.floor(p.z / CELL));
      const calling = p.callUntil > now;
      if (this.known[cell] !== SEEN && !calling) continue; // friends appear where you have been too
      let [x, y] = at(p.x, p.z);
      if (calling) { // "Over here!": point the way from the edge of the map
        const dx = x - size / 2, dy = y - h / 2, far = Math.hypot(dx, dy), lim = Math.min(size, h) / 2 - 16;
        if (far > lim) { x = size / 2 + (dx / far) * lim; y = h / 2 + (dy / far) * lim; }
        c.strokeStyle = '#fff'; c.lineWidth = 3;
        c.beginPath(); c.arc(x, y, 10 + ((now / 60) % 12), 0, 7); c.stroke();
      }
      c.fillStyle = COLORS[p.look.c]; c.strokeStyle = '#000'; c.lineWidth = 2.5;
      c.beginPath(); c.arc(x, y, 8, 0, 7); c.fill(); c.stroke();
    }

    const [x, y] = at(state.me.x, state.me.z);
    c.save();
    c.translate(x, y); c.rotate(-state.me.yaw);
    c.beginPath(); c.moveTo(0, -14); c.lineTo(10, 11); c.lineTo(0, 5); c.lineTo(-10, 11); c.closePath();
    c.fillStyle = '#d9480f'; c.strokeStyle = '#fff'; c.lineWidth = 3; c.stroke(); c.fill();
    c.restore();
    if (round) { // the way north, on the rim
      c.fillStyle = '#fff'; c.font = 'bold 26px sans-serif'; c.textAlign = 'center';
      c.strokeStyle = '#1d1808'; c.lineWidth = 5; c.strokeText('N', size / 2, 30); c.fillText('N', size / 2, 30);
    }
  }

  // The found waypoint under a finger, if any.
  tapped(x, y) {
    const far = (o) => Math.hypot(o.x - x, o.y - y);
    const best = this.taps.reduce((a, b) => (a && far(a) <= far(b) ? a : b), null);
    return best && far(best) < 40 ? best.id : null;
  }

  // Everything explored so far, as large as fits.
  drawAll(canvas, state) {
    const w = this.world.size;
    let x0 = w, z0 = w, x1 = 0, z1 = 0;
    this.known.forEach((v, i) => {
      if (v === UNKNOWN) return;
      const x = i % w, z = (i / w) | 0;
      x0 = Math.min(x0, x); x1 = Math.max(x1, x + 1); z0 = Math.min(z0, z); z1 = Math.max(z1, z + 1);
    });
    const ratio = canvas.width / canvas.height;
    const room = (px) => px / (px - 48); // so that no picture is cut off at the edge
    const cells = Math.max(20 * ratio, (x1 - x0 + 1) * room(canvas.width), (z1 - z0 + 1) * ratio * room(canvas.height));
    this.draw(canvas, state, ((x0 + x1) / 2) * CELL, ((z0 + z1) / 2) * CELL, cells);
  }
}
