// Playing from a claude.ai artifact, where there is no server of ours.
//
// Every open page runs the same Room as the server does, but only for its own explorer.
// Two services of the artifact platform connect the pages:
//   "room": who has the page open right now. Each explorer keeps publishing their state there.
//   "db":   documents that last. Labyrinths and explorers are saved there.
// Everything in "room" is absolute state with counters, because single messages may get lost.
//
// ArtifactSocket looks like a WebSocket, so the rest of the game cannot tell the difference.
import { CELL, DANCES, EMOTES } from '../shared/game.js';
import { DIRS, fromB64, generateWorld, toB64 } from '../shared/world.js';
import { Room, SCARE_KINDS, cleanLook } from '../shared/room.js';
import { cleanWhere, isCourseHat } from '../shared/courses.js';
import { wornHat } from '../shared/gates.js';
import { newPlayerKey, newWorldCode } from '../shared/codes.js';

const SAVE_MS = 6000;
const SHOWN = 6; // labyrinths on the start page

let services = null;
const connectServices = () => (services ??= Promise.all([self.claude?.use('db'), self.claude?.use('room')])
  .then(([db, live]) => ({ db: db ?? null, live: live ?? null })));

// A read that the store has confirmed, rather than a copy left from an earlier visit.
function fresh(ref) {
  return new Promise((ok, fail) => {
    let stop = () => {};
    const end = (f, v) => { clearTimeout(timer); f(v); queueMicrotask(() => stop()); };
    const timer = setTimeout(end, 12_000, fail, new Error('no answer'));
    stop = ref.onSnapshot((s) => { if (!s.metadata.fromCache) end(ok, s); }, (e) => end(fail, e));
  });
}

// --- What is stored ------------------------------------------------------------

const labyrinths = (db) => db.collection('labyrinths');
const explorers = (db, code) => db.collection(`labyrinths/${code}/explorers`);

// Four cells to a byte: a whole map takes about 5 KB.
export function packKnown(known) {
  const out = new Uint8Array(Math.ceil(known.length / 4));
  known.forEach((v, i) => { out[i >> 2] |= v << ((i & 3) * 2); });
  return toB64(out);
}
export function unpackKnown(text, length) {
  const bytes = fromB64(text);
  return Uint8Array.from({ length }, (_, i) => (bytes[i >> 2] >> ((i & 3) * 2)) & 3);
}

const toBody = (p) => ({
  look: p.look, entry: p.entry, x: p.x, z: p.z, yaw: p.yaw, known: packKnown(p.known), found: [...p.found], doors: [...p.doors],
});
const toPlayer = (key, b, cells) => ({
  id: key, look: cleanLook(b.look), entry: b.entry, x: b.x, z: b.z, yaw: b.yaw,
  known: unpackKnown(b.known, cells), found: new Set(b.found), doors: new Set(b.doors),
});

// Saves one explorer, one write at a time, always the newest state.
const unsaved = new Map(); // explorer key -> body not stored yet, so that a quick return never reads older progress
let writing = Promise.resolve();
// Two failures in a row, or no answer for a while, and the player is told. Someone who may open the artifact
// but not change it can play, yet nothing of it is kept.
let failures = 0;
let onSaving = () => {}; // called with true or false
const saved = (ok) => { failures = ok ? 0 : failures + 1; if (ok || failures > 1) onSaving(ok); };
function write(db, code, key, body) {
  unsaved.set(key, body);
  writing = writing.then(async () => {
    const newest = unsaved.get(key);
    if (!newest) return;
    const slow = setTimeout(() => onSaving(false), 15_000);
    try {
      await explorers(db, code).doc(key).set(newest);
      if (unsaved.get(key) === newest) unsaved.delete(key);
      saved(true);
    } catch { saved(false); } // kept in "unsaved": the next save tries again
    clearTimeout(slow);
  });
  return writing;
}

// --- The start page --------------------------------------------------------------

// Calls back with [{ code, explorers: [{ key, look, playing }] }], newest labyrinth first, whenever it changes.
export function watchFamily(update) {
  let stopped = false;
  const stops = [], lists = new Map();
  let codes = [], live = null;
  const playing = () => new Set((live?.peers() ?? []).filter((p) => !p.sameTab).map((p) => p.presence.id));
  const show = () => {
    if (stopped) return;
    const now = playing();
    update(codes.map((code) => ({ code, explorers: (lists.get(code) ?? []).map((e) => ({ ...e, playing: now.has(e.key) })) })));
  };
  const failed = () => { if (!stopped) update(null); };
  const slow = setTimeout(failed, 12_000);
  connectServices().then(({ db, live: l }) => {
    if (stopped) return;
    if (!db) { clearTimeout(slow); failed(); return; }
    live = l;
    if (live) stops.push(live.onPeers(show, () => {}));
    stops.push(labyrinths(db).orderBy('created', 'desc').limit(SHOWN).onSnapshot((s) => {
      if (!s.metadata.fromCache) clearTimeout(slow);
      codes = s.docs.map((d) => d.id);
      for (const code of codes) {
        if (lists.has(code)) continue;
        lists.set(code, []);
        stops.push(explorers(db, code).onSnapshot((e) => {
          lists.set(code, e.docs.map((d) => ({ key: d.id, look: cleanLook(d.data().look) })));
          show();
        }, () => {}));
      }
      show();
    }, () => { clearTimeout(slow); failed(); }));
  }).catch(failed);
  return () => { stopped = true; clearTimeout(slow); stops.forEach((f) => f()); };
}

// --- Friends' state, as published by their pages -------------------------------------

const num = (v) => Number.isFinite(v);
export function cleanPeer(s, code, world) {
  if (!s || s.lab !== code || typeof s.id !== 'string' || ![s.x, s.z, s.yaw].every(num)) return null;
  const at = (c) => Array.isArray(c) && c.length === 2 && c.every(Number.isInteger) && world.inside(c[0], c[1]);
  const span = world.size * CELL - 0.01;
  const sp = s.spook, kinds = [...new Set(Object.values(SCARE_KINDS).flat())];
  return {
    id: s.id.slice(0, 64), since: num(s.since) ? s.since : 0, look: cleanLook(s.look),
    x: Math.max(0, Math.min(span, s.x)), z: Math.max(0, Math.min(span, s.z)), yaw: s.yaw, y: num(s.y) ? Math.max(0, Math.min(1.2, s.y)) : 0,
    moving: !!s.moving,
    doors: Array.isArray(s.doors) ? s.doors.filter((d) => world.doors.some((q) => q.id === d)) : [],
    // Pages opened before puzzle doors existed do not send these.
    hat: world.gates.some((g) => g.id === s.hat) || isCourseHat(s.hat) ? s.hat : -1,
    course: cleanWhere(s.course),
    gates: Array.isArray(s.gates) ? s.gates.filter((id) => world.gates.some((g) => g.id === id)) : [],
    dance: num(s.dance?.n) && DANCES[s.dance.d] ? s.dance : null,
    emote: num(s.emote?.n) && EMOTES[s.emote.e] ? s.emote : null,
    cheer: num(s.cheer?.n) && world.items[s.cheer.item]?.kind === 'teddy' ? s.cheer : null,
    spook: num(sp?.n) && kinds.includes(sp.kind) && Array.isArray(sp.path) && sp.path.length > 0 && sp.path.length <= 8 && sp.path.every(at)
      && (sp.kind !== 'window' || DIRS.some((d) => d.bit === sp.side)) && (!['corner', 'dash'].includes(sp.kind) || sp.path.length > 1) ? sp : null,
  };
}

// --- The game ---------------------------------------------------------------------------

const friendInfo = ({ id, look, hat, x, z, yaw, moving, course }) => ({ id, look, hat, x, z, yaw, moving, course });

export class ArtifactSocket {
  constructor() {
    this.readyState = 1;
    this.timers = [];
    this.stops = [];
    this.friends = new Map(); // explorer id -> last clean state
    this.state = { emote: null, cheer: null, spook: null, dance: null };
    this.mine = new Map(); // doors this explorer opened -> true while open
    setTimeout(() => this.onopen?.());
  }

  tell(m) { if (this.readyState === 1) this.onmessage?.({ data: JSON.stringify(m) }); }

  send(text) {
    const m = JSON.parse(text);
    if (!this.me) { this.begin(m).catch(() => this.tell({ t: 'refused', why: 'answer' })); return; }
    const before = new Set(this.room.world.openDoors);
    this.room.handle(this.me, m);
    // The room tells everybody else about a dance, and here that is the friends' pages.
    if (m.t === 'dance' && DANCES[m.d]) this.state.dance = { n: (this.state.dance?.n ?? 0) + 1, d: m.d };
    if (m.t === 'open' && this.room.world.openDoors.has(m.door) && !before.has(m.door)) this.mine.set(m.door, true);
  }

  async begin(m) {
    if (this.starting) return;
    this.starting = true;
    const { db, live } = await connectServices();
    if (!db) { this.starting = false; this.tell({ t: 'refused', why: 'signin' }); return; }
    this.db = db;
    await writing;

    let code = m.world, layout;
    if (m.t === 'create') {
      code = newWorldCode();
      layout = generateWorld(crypto.getRandomValues(new Uint32Array(1))[0]).serialize();
      try {
        await db.doc(`labyrinths/${code}/parts/layout`).set(layout);
        await labyrinths(db).doc(code).set({ created: Date.now() }); // last: this is what lists it on the start page
      } catch { this.starting = false; this.tell({ t: 'refused', why: 'nosave' }); return; }
    } else {
      const saved = await fresh(db.doc(`labyrinths/${code}/parts/layout`));
      if (!saved.exists) { this.starting = false; this.tell({ t: 'refused', why: 'gone' }); return; }
      layout = saved.data();
    }

    const looks = [];
    const store = {
      countPlayers: () => looks.length,
      looks: () => looks,
      addPlayer: (_, key, p) => { write(db, code, key, toBody(p)); return key; },
      savePlayer: (p) => write(db, code, p.id, toBody(p)).then(() => { if (unsaved.has(p.id)) p.dirty = true; }),
    };
    const room = new Room(code, layout, store);
    this.live = live;

    let me, key = m.key;
    if (m.t === 'resume') {
      const doc = unsaved.has(key) ? null : await fresh(explorers(db, code).doc(key));
      if (doc && !doc.exists) { this.starting = false; this.tell({ t: 'refused', why: 'explorer' }); return; }
      me = toPlayer(key, doc ? doc.data() : unsaved.get(key), room.world.size ** 2);
    } else {
      if (m.t === 'join') for (const d of (await fresh(explorers(db, code))).docs) looks.push(cleanLook(d.data().look));
      key = newPlayerKey();
      me = room.newPlayer(m.look, key);
    }
    if (this.readyState !== 1) return; // closed meanwhile

    this.room = room;
    this.code = code;
    this.since = Date.now();
    this.tell({ t: 'key', world: code, key });
    if (live) this.meet();
    this.me = me;
    failures = 0;
    onSaving = (ok) => this.tell({ t: 'saving', ok });
    room.enter(me, (msg) => this.fromRoom(msg), m.scare);

    this.timers.push(setInterval(() => this.tick(), 100), setInterval(() => room.save(), SAVE_MS));
    const leaving = () => { if (document.hidden) room.save(); };
    document.addEventListener('visibilitychange', leaving);
    this.stops.push(() => document.removeEventListener('visibilitychange', leaving));
    if (live) this.stops.push(live.onPeers(() => this.meet(), () => {}));
  }

  // Messages from our own Room to our own explorer. Some of them interest friends too.
  fromRoom(msg) {
    const next = (k, v) => { this.state[k] = { n: (this.state[k]?.n ?? 0) + 1, ...v }; };
    if (msg.t === 'emote') next('emote', { e: msg.e });
    if (msg.t === 'found' && this.room.world.items[msg.item].kind === 'teddy') next('cheer', { item: msg.item });
    if (msg.t === 'spook') next('spook', { kind: msg.kind, path: msg.path, side: msg.side });
    if (msg.t === 'welcome') msg = { ...msg, players: [...this.friends.values()].map(friendInfo) };
    this.tell(msg);
  }

  tick() {
    const { room, me, live } = this;
    room.tick();
    for (const id of this.mine.keys()) if (!room.world.openDoors.has(id)) this.mine.delete(id);
    if (this.friends.size) {
      this.tell({ t: 'at', p: [...this.friends.values()].map((f) => [f.id, f.x, f.z, f.yaw, f.moving ? 1 : 0, f.y, f.course]) });
    }
    if (!live) return;
    const r = (v) => Math.round(v * 100) / 100;
    const state = {
      lab: this.code, id: me.id, since: this.since, look: me.look, x: r(me.x), z: r(me.z), y: r(me.y), yaw: r(me.yaw),
      moving: me.moving, doors: [...this.mine.keys()], gates: room.ownGates(), hat: wornHat(me.found), course: me.course, ...this.state,
    };
    const text = JSON.stringify(state);
    // Say it again now and then even if nothing changed, in case the last message got lost.
    if (text === this.published && Date.now() - this.publishedAt < 2000) return;
    this.published = text;
    this.publishedAt = Date.now();
    live.presence(state).catch(() => { this.published = ''; });
  }

  // Compare who is here with who was here a moment ago.
  meet() {
    const { room } = this;
    const now = new Map();
    for (const peer of this.live.peers()) {
      if (peer.sameTab) continue;
      const f = cleanPeer(peer.presence, this.code, room.world);
      if (!f) continue;
      if (this.me && f.id === this.me.id) {
        // The same explorer opened on another device: the newest one plays on.
        if (f.since > this.since) { this.tell({ t: 'kicked' }); this.stop(); return; }
        continue;
      }
      if (!now.has(f.id) || now.get(f.id).since < f.since) now.set(f.id, f);
    }
    const old = this.friends;
    this.friends = now;
    room.others = now;
    room.gatesHeld = new Set([...now.values()].flatMap((f) => f.gates));
    const held = new Set([...now.values()].flatMap((f) => f.doors));
    if (this.me) {
      for (const id of old.keys()) if (!now.has(id)) this.tell({ t: 'left', id });
      for (const [id, f] of now) {
        const was = old.get(id);
        if (!was) { this.tell({ t: 'joined', player: friendInfo(f) }); continue; }
        const news = (k) => f[k] && f[k].n !== was[k]?.n;
        if (news('emote')) this.tell({ t: 'emote', id, e: f.emote.e, x: f.x, z: f.z });
        if (f.hat !== was.hat) this.tell({ t: 'hat', id, hat: f.hat });
        if (news('dance')) this.tell({ t: 'dance', id, d: f.dance.d });
        if (news('cheer')) this.tell({ t: 'cheer', id, item: f.cheer.item });
        if (news('spook') && Math.hypot(f.x - this.me.x, f.z - this.me.z) < 10 * CELL) {
          this.tell({ t: 'spook', id: f.spook.n, kind: f.spook.kind, path: f.spook.path, side: f.spook.side, for: id });
        }
      }
    }
    // A door a friend holds open stays open here; afterwards it may shut as usual.
    for (const id of held) if (!this.mine.has(id)) room.swing(id, Infinity);
    for (const [id, until] of room.doorTimers) if (until === Infinity && !held.has(id)) room.doorTimers.set(id, Date.now());
  }

  stop() {
    this.timers.forEach(clearInterval);
    this.stops.forEach((f) => f());
    this.timers = []; this.stops = [];
    this.live?.presence({ lab: null, id: null }).catch(() => {});
  }

  close() {
    if (this.readyState !== 1) return;
    const running = this.timers.length > 0;
    this.stop();
    if (running) this.room.save();
    this.readyState = 3;
    setTimeout(() => this.onclose?.());
  }
}
