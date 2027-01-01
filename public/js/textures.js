// Wallpapers, floors and ceiling, painted on canvases at start-up.
import * as THREE from 'three';
import { drawShape } from './shapes.js';

function canvasTexture(w, h, paint) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  paint(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

function speckle(g, w, h, amount, n = 9000) {
  for (let i = 0; i < n; i++) {
    g.fillStyle = `rgba(${Math.random() < 0.5 ? '0,0,0' : '255,255,255'},${Math.random() * amount})`;
    g.fillRect(Math.random() * w, Math.random() * h, 2, 2);
  }
}

const skirting = (g, w, h, colour) => { g.fillStyle = colour; g.fillRect(0, h - 26, w, 26); g.fillStyle = 'rgba(0,0,0,.25)'; g.fillRect(0, h - 28, w, 3); };

// Each wall texture covers one cell: 4 m wide, 3 m high.
const WALLS = [
  (g, w, h) => { // Yellow Halls: the classic
    g.fillStyle = '#dcc25a'; g.fillRect(0, 0, w, h);
    g.lineWidth = 5; g.strokeStyle = 'rgba(150,118,30,.33)';
    for (let x = 0; x < w; x += 64) for (let y = -32; y < h; y += 42) { g.beginPath(); g.moveTo(x + 10, y + 30); g.lineTo(x + 32, y + 8); g.lineTo(x + 54, y + 30); g.stroke(); }
    speckle(g, w, h, 0.05); skirting(g, w, h, '#b3963a');
  },
  (g, w, h) => { // Pool Rooms
    g.fillStyle = '#e6f5f4'; g.fillRect(0, 0, w, h);
    for (let x = 0; x < w; x += 32) for (let y = 0; y < h; y += 32) { g.fillStyle = `hsl(${178 + Math.random() * 14} 42% ${(y > h * 0.62 ? 62 : 86) + Math.random() * 5}%)`; g.fillRect(x + 1, y + 1, 30, 30); }
  },
  (g, w, h) => { // Party Rooms
    g.fillStyle = '#f4b8cd'; g.fillRect(0, 0, w, h);
    const c = ['#e8590c', '#f59f00', '#1c7ed6', '#2f9e44', '#fff'];
    for (let y = 28, k = 0; y < h - 30; y += 48, k++) for (let x = (k % 2) * 32 + 16; x < w; x += 64) { g.fillStyle = c[(k * 2 + (x >> 6)) % 5]; g.beginPath(); g.arc(x, y, 8, 0, 7); g.fill(); }
    speckle(g, w, h, 0.03); skirting(g, w, h, '#fff1f6');
  },
  (g, w, h) => { // Indoor Garden
    g.fillStyle = '#4e7a3a'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 2600; i++) {
      g.fillStyle = `hsl(${92 + Math.random() * 34} 42% ${24 + Math.random() * 28}%)`;
      g.beginPath(); g.ellipse(Math.random() * w, Math.random() * h, 11, 5, Math.random() * 3, 0, 7); g.fill();
    }
    for (let i = 0; i < 16; i++) { g.fillStyle = ['#fff', '#ffd8e8', '#ffe066'][i % 3]; g.beginPath(); g.arc(20 + Math.random() * (w - 40), 20 + Math.random() * (h - 40), 6, 0, 7); g.fill(); }
  },
  (g, w, h) => { // Night Office
    g.fillStyle = '#7c88b5'; g.fillRect(0, 0, w, h);
    g.fillStyle = 'rgba(40,48,90,.28)'; for (let x = 0; x < w; x += 32) g.fillRect(x, 0, 14, h);
    g.fillStyle = '#e9ecf8'; for (let i = 0; i < 26; i++) g.fillRect((i * 97) % w, (i * 53) % (h - 60), 3, 3);
    speckle(g, w, h, 0.04); skirting(g, w, h, '#4c5685');
  },
];

const carpet = (base) => (g, w, h) => { g.fillStyle = base; g.fillRect(0, 0, w, h); speckle(g, w, h, 0.12, 26000); };
const FLOORS = [
  carpet('#a8904a'),
  (g, w, h) => { g.fillStyle = '#9fd0d2'; g.fillRect(0, 0, w, h); for (let x = 0; x < w; x += 64) for (let y = 0; y < h; y += 64) { g.fillStyle = `hsl(184 38% ${72 + Math.random() * 6}%)`; g.fillRect(x + 1, y + 1, 62, 62); } },
  (g, w, h) => { for (let x = 0; x < 4; x++) for (let y = 0; y < 4; y++) { g.fillStyle = (x + y) % 2 ? '#fff0f3' : '#d6708f'; g.fillRect((x * w) / 4, (y * h) / 4, w / 4, h / 4); } speckle(g, w, h, 0.05); },
  carpet('#5f8f43'),
  carpet('#454d78'),
];

export const wallTextures = () => WALLS.map((p) => canvasTexture(512, 384, p));
export const floorTextures = () => FLOORS.map((p) => canvasTexture(512, 512, p));
export const ceilingTexture = () => canvasTexture(512, 512, (g, w, h) => {
  g.fillStyle = '#e8e2cc'; g.fillRect(0, 0, w, h);
  speckle(g, w, h, 0.14, 12000);
  g.strokeStyle = '#a59f8a'; g.lineWidth = 6;
  for (let i = 0; i <= 4; i++) { g.strokeRect((i * w) / 4, -5, 0.01, h + 10); g.strokeRect(-5, (i * h) / 4, w + 10, 0.01); }
});

// The same wallpaper as the wall around it, with a faint shape to spot.
export const secretDoorTexture = (zone, shape) => canvasTexture(512, 384, (g, w, h) => {
  WALLS[zone](g, w, h);
  g.globalAlpha = 0.5;
  drawShape(g, shape, w / 2, h * 0.47, 62, 'rgba(255,255,255,.35)', '#2f2610');
  g.strokeStyle = 'rgba(47,38,16,.7)'; g.lineWidth = 3; g.strokeRect(w * 0.24, 40, w * 0.52, h - 40);
});

// Puzzle and team doors say with a picture what they want.
export const gateTexture = (kind) => canvasTexture(512, 384, (g, w, h) => {
  const team = kind === 'team';
  g.fillStyle = team ? '#0b7285' : '#6741d9'; g.fillRect(0, 0, w, h);
  g.strokeStyle = '#ffe066'; g.lineWidth = 16; g.strokeRect(8, 8, w - 16, h - 8);
  g.fillStyle = 'rgba(255,255,255,.14)';
  for (let x = 40; x < w; x += 72) g.fillRect(x, 16, 24, h);
  if (team) {
    g.fillStyle = '#fff';
    g.font = '150px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText('🧍', w * 0.3, h * 0.42); g.fillText('🏃', w * 0.7, h * 0.42);
    g.font = '80px sans-serif'; g.fillText('👣', w * 0.3, h * 0.78);
  } else {
    for (let i = 0; i < 4; i++) {
      const x = w / 2 + (i % 2 ? 70 : -70), y = h * 0.45 + (i > 1 ? 70 : -70);
      g.fillStyle = '#fff'; g.beginPath(); g.roundRect(x - 60, y - 60, 120, 120, 20); g.fill();
      drawShape(g, i, x, y, 40);
    }
  }
});

// The pictures on the walls that lead to the jumping courses.
const COURSE_ICONS = ['🪨', '🛶', '🍰', '🍄', '💡', '🧹'];
export const portalTexture = (course) => canvasTexture(384, 384, (g, w, h) => {
  const sky = g.createLinearGradient(0, 0, 0, h);
  sky.addColorStop(0, '#fff3bf'); sky.addColorStop(0.55, '#a5d8ff'); sky.addColorStop(1, '#1c7ed6');
  g.fillStyle = sky; g.fillRect(0, 0, w, h);
  g.fillStyle = '#000'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.font = '150px sans-serif'; g.fillText(COURSE_ICONS[course], w * 0.5, h * 0.36);
  for (let k = 0; k < 3; k++) {
    g.fillStyle = ['#4dabf7', '#228be6', '#1864ab'][k];
    g.beginPath(); g.moveTo(0, h);
    for (let x = 0; x <= w; x += 8) g.lineTo(x, h * (0.66 + k * 0.1) + Math.sin(x / 26 + k * 2) * 11);
    g.lineTo(w, h); g.fill();
  }
  g.fillStyle = '#dee2e6';
  for (const [x, y] of [[0.2, 0.8], [0.5, 0.74], [0.8, 0.8]]) { g.beginPath(); g.ellipse(w * x, h * y, 42, 16, 0, 0, 7); g.fill(); }
  // The jump from one stone to the next.
  g.strokeStyle = '#fff'; g.lineWidth = 7; g.setLineDash([12, 12]);
  for (const x of [0.2, 0.5]) { g.beginPath(); g.ellipse(w * (x + 0.15), h * 0.77, w * 0.14, h * 0.15, 0, Math.PI, Math.PI * 2); g.stroke(); }
  g.setLineDash([]); g.strokeStyle = '#ffd43b'; g.lineWidth = 22; g.strokeRect(0, 0, w, h);
});

export const waterTexture = () => canvasTexture(512, 512, (g, w, h) => {
  g.fillStyle = '#35b5cf'; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 90; i++) {
    const x = Math.random() * w, y = Math.random() * h, r = 16 + Math.random() * 40;
    g.strokeStyle = `rgba(255,255,255,${0.12 + Math.random() * 0.25})`; g.lineWidth = 2 + Math.random() * 3;
    for (const [ox, oy] of [[0, 0], [w, 0], [-w, 0], [0, h], [0, -h]]) { g.beginPath(); g.ellipse(x + ox, y + oy, r, r * 0.45, 0, 0.3, 2.6); g.stroke(); }
  }
});

export function labelTexture(draw, w, h) {
  const t = canvasTexture(w, h, draw);
  t.anisotropy = 1;
  return t;
}
