// HTTP (the game's files) and WebSocket (the game itself).
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { createHash, randomInt } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import { generateWorld } from '../shared/world.js';
import { Store } from './store.js';
import { Room, cleanLook } from '../shared/room.js';
import { cleanCode, newPlayerKey, newWorldCode } from '../shared/codes.js';

const hashKey = (world, key) => createHash('sha256').update(`${world}:${key}`).digest('hex');

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const MOUNTS = [
  ['/shared/', join(ROOT, 'shared')],
  ['/vendor/three/build/', join(ROOT, 'node_modules/three/build')],
  ['/vendor/three/examples/jsm/', join(ROOT, 'node_modules/three/examples/jsm')],
  ['/', join(ROOT, 'public')],
];
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.glb': 'model/gltf-binary',
  '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
// The page's one inline script is its import map; the policy below allows exactly that text.
const IMPORT_MAP = readFileSync(join(ROOT, 'public/index.html'), 'utf8').match(/<script type="importmap">([^]*?)<\/script>/)[1];
const IMPORT_MAP_HASH = createHash('sha256').update(IMPORT_MAP).digest('base64');
const HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'Cache-Control': 'no-cache',
  // Everything comes from this server: no trackers, fonts or scripts from anywhere else.
  'Content-Security-Policy': `default-src 'self'; script-src 'self' 'sha256-${IMPORT_MAP_HASH}';  img-src 'self' data: blob:; frame-ancestors 'none'`,
};

const zipped = new Map(); // ETag -> compressed file

async function serveFile(req, res) {
  let path;
  try { path = decodeURIComponent(new URL(req.url, 'http://x').pathname); } catch { path = ''; }
  if (path === '/') path = '/index.html';
  const [prefix, dir] = MOUNTS.find(([p]) => path.startsWith(p)) ?? [];
  const file = dir && normalize(join(dir, path.slice(prefix.length)));
  const type = file && TYPES[extname(file)];
  try {
    if (!type || !file.startsWith(dir + sep) || !['GET', 'HEAD'].includes(req.method)) throw new Error('not served');
    const body = await readFile(file);
    const tag = `"${createHash('sha1').update(body).digest('base64url')}"`;
    const headers = { ...HEADERS, 'Content-Type': type, ETag: tag, Vary: 'Accept-Encoding' };
    if (req.headers['if-none-match']?.replace(/^W\//, '') === tag) { res.writeHead(304, headers).end(); return; }
    let out = body;
    if (!type.startsWith('image/png') && /\bgzip\b/.test(req.headers['accept-encoding'] ?? '')) {
      if (!zipped.has(tag)) zipped.set(tag, gzipSync(body));
      out = zipped.get(tag);
      headers['Content-Encoding'] = 'gzip';
    }
    res.writeHead(200, headers).end(req.method === 'HEAD' ? undefined : out);
  } catch {
    res.writeHead(404, { ...HEADERS, 'Content-Type': 'text/plain' }).end('Not found');
  }
}

const sameSite = (req) => {
  if (!req.headers.origin) return true; // not a cross-site browser request
  try { return new URL(req.headers.origin).host === req.headers.host; } catch { return false; }
};

// The list of saved explorers, kept in a cookie that this server sets. Safari on iPad erases
// what a page stores by itself after seven days without a visit, but not cookies like this one.
// Nothing is kept here: the browser gets back exactly the codes it sent.
const SAVES = /^[A-Z]+(-[A-Z]+)*-\d+$/;
function serveSaves(req, res, secure) {
  const headers = { ...HEADERS, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' };
  if (req.method === 'GET') {
    const value = /(?:^|;\s*)saves=([\w-]+)/.exec(req.headers.cookie ?? '')?.[1] ?? '';
    let list = [];
    try { list = JSON.parse(Buffer.from(value, 'base64url')); } catch { /* none yet */ }
    res.writeHead(200, headers).end(JSON.stringify(Array.isArray(list) ? list : []));
    return;
  }
  if (req.method !== 'POST' || !sameSite(req)) { res.writeHead(403, headers).end('[]'); return; }
  let body = '';
  req.setEncoding('utf8');
  req.on('data', (d) => { body += d; if (body.length > 4096) req.destroy(); });
  req.on('end', () => {
    try {
      const list = JSON.parse(body).slice(0, 8).map(({ world, key, look }) => {
        if (!SAVES.test(world) || !SAVES.test(key)) throw new Error('not a code');
        return { world, key, look: cleanLook(look) };
      });
      const value = Buffer.from(JSON.stringify(list)).toString('base64url');
      res.writeHead(204, { ...headers, 'Set-Cookie': `saves=${value}; Path=/saves; Max-Age=34560000; HttpOnly; SameSite=Strict${secure ? '; Secure' : ''}` }).end();
    } catch { res.writeHead(400, headers).end('[]'); }
  });
}

// Counts events per address in a sliding ten-minute window.
class Limiter {
  constructor(max) { this.max = max; this.hits = new Map(); }
  recent(ip) { return (this.hits.get(ip) ?? []).filter((t) => t > Date.now() - 600_000); }
  blocked(ip) { return this.recent(ip).length >= this.max; }
  hit(ip) { this.hits.set(ip, [...this.recent(ip), Date.now()]); }
  sweep() { for (const ip of this.hits.keys()) if (!this.recent(ip).length) this.hits.delete(ip); }
}

export function createApp({
  dbFile = join(ROOT, 'data/labyrinth.db'), maxPlayers = 8, worldSize = 120, trustProxy = false,
  scareScale = 1, wrongCodes = 20, newWorlds = 20,
} = {}) {
  const store = new Store(dbFile);
  const rooms = new Map();
  const guesses = new Limiter(wrongCodes);
  const creations = new Limiter(newWorlds);
  const http = createServer((req, res) => {
    if (req.url === '/saves') serveSaves(req, res, trustProxy && req.headers['x-forwarded-proto'] === 'https');
    else serveFile(req, res);
  });
  const wss = new WebSocketServer({ noServer: true, maxPayload: 1024 });

  http.on('upgrade', (req, socket, head) => {
    // Only pages served by this server may connect.
    if (req.url !== '/ws' || !sameSite(req)) { socket.destroy(); return; }
    wss.handleUpgrade(req, socket, head, (ws) => wss.emit('connection', ws, req));
  });

  const getRoom = (code) => {
    if (rooms.has(code)) return rooms.get(code);
    const layout = code && store.getWorld(code);
    if (!layout) return null;
    const room = new Room(code, layout, store, { scareScale });
    rooms.set(code, room);
    return room;
  };

  wss.on('connection', (ws, req) => {
    const ip = (trustProxy && req.headers['x-forwarded-for']?.split(',').at(-1).trim()) || req.socket.remoteAddress;
    let room = null, player = null;
    let allowance = 60, refilled = Date.now();
    ws.alive = true;
    const send = (msg) => { if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(msg)); };
    const refuse = (why) => send({ t: 'refused', why });

    function start(m) {
      if (m.t === 'create') {
        if (creations.blocked(ip)) return refuse('That is a lot of new labyrinths! Try again in a few minutes.');
        creations.hit(ip);
        let code;
        do code = newWorldCode(); while (store.getWorld(code));
        store.addWorld(code, generateWorld(randomInt(2 ** 32), worldSize).serialize());
        return admit(getRoom(code), m);
      }
      if (m.t !== 'join' && m.t !== 'resume') return undefined;
      if (guesses.blocked(ip)) return refuse('Too many wrong codes. Take a break and try again in ten minutes.');
      const found = getRoom(cleanCode(m.world));
      if (!found) { guesses.hit(ip); return refuse('No labyrinth has that code. Check the spelling?'); }
      return admit(found, m);
    }

    function admit(r, m) {
      let p, key;
      if (m.t === 'resume') {
        key = cleanCode(m.key);
        const saved = store.getPlayer(r.code, hashKey(r.code, key));
        if (!saved) { guesses.hit(ip); return refuse('That explorer code does not match this labyrinth.'); }
        const old = r.players.get(saved.id);
        if (old) { r.leave(old); old.kick(); }
        // Read again: leaving has just saved the newest progress.
        p = store.getPlayer(r.code, hashKey(r.code, key));
      }
      if (r.players.size >= maxPlayers) return refuse(`This labyrinth is full (${maxPlayers} explorers).`);
      if (!p) {
        key = newPlayerKey();
        p = r.newPlayer(m.look, hashKey(r.code, key));
      }
      p.kick = () => { send({ t: 'kicked' }); ws.close(); };
      room = r; player = p;
      send({ t: 'key', world: r.code, key });
      return r.enter(p, send, m.scare);
    }

    ws.on('pong', () => { ws.alive = true; });
    ws.on('error', () => {});
    ws.on('message', (data) => {
      const now = Date.now();
      allowance = Math.min(60, allowance + ((now - refilled) / 1000) * 30);
      refilled = now;
      if (allowance < 1) return;
      allowance--;
      let m;
      try { m = JSON.parse(data); } catch { return; }
      if (!m || typeof m !== 'object') return;
      if (player) { if (room.players.get(player.id) === player) room.handle(player, m); } else start(m);
    });
    ws.on('close', () => { if (player) room.leave(player); });
  });

  const timers = [
    setInterval(() => { for (const r of rooms.values()) r.tick(); }, 100),
    setInterval(() => {
      for (const [code, r] of rooms) { r.save(); if (!r.players.size) rooms.delete(code); }
    }, 5000),
    setInterval(() => {
      for (const ws of wss.clients) { if (!ws.alive) ws.terminate(); else { ws.alive = false; ws.ping(); } }
      guesses.sweep(); creations.sweep();
    }, 20_000),
  ];

  return {
    http, rooms, store,
    listen: (port, host) => new Promise((ok, fail) => { http.once('error', fail); http.listen(port, host, () => ok(http.address().port)); }),
    async close() {
      timers.forEach(clearInterval);
      for (const r of rooms.values()) { r.save(); r.players.clear(); }
      for (const ws of wss.clients) ws.terminate();
      await new Promise((ok) => { http.close(ok); http.closeAllConnections(); });
      store.close();
    },
  };
}
