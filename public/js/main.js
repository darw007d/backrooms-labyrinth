import {
  CELL, COLORS, DANCES, DOOR_DIST, EMOTES, EMOTE_CALL, GRAVITY, JUMP_SPEED, NAME_A, NAME_B, PLAYER_R, RUN, SCARE_LEVELS, SHAPES, WALK,
} from '../shared/game.js';
import { LANGS, PAGE_FR, getLang, pickLang, playerName, setLang, t } from '../shared/lang.js';
import { gainHat, hatsOf, isSolved, markSolved, wear, wornHat } from '../shared/gates.js';
import { COURSE_COUNT, PORTAL_DIST, Run, hasDone, markDone } from '../shared/courses.js';
import { DIRS, World, cellCentre, fromB64 } from '../shared/world.js';
import { MiniMap } from './minimap.js';
import { View } from './view.js';
import { ArtifactSocket, watchFamily } from './net-artifact.js';
import { Touch } from './touch.js';
import { LEVELS, Puzzle } from './puzzle.js';
import { playScare } from './scares.js';
import { drawShape } from './shapes.js';
import { WAY_ICONS, learnWay, waysOf } from '../shared/waypoints.js';
import { pauseAudio, setVolume, sounds, startAudio } from './audio.js';

// The same game runs from our own server, or as a claude.ai artifact (see scripts/build-artifact.js).
const ARTIFACT = document.documentElement.dataset.net === 'artifact';

const $ = (id) => document.getElementById(id);
const store = {
  get(k, fallback) { try { return JSON.parse(localStorage.getItem(`labyrinth:${k}`)) ?? fallback; } catch { return fallback; } },
  set(k, v) { try { localStorage.setItem(`labyrinth:${k}`, JSON.stringify(v)); } catch { /* private window: the explorer code still works */ } },
};
const any = (list) => Math.floor(Math.random() * list.length);

// --- Settings ----------------------------------------------------------------

const look = store.get('look', { a: any(NAME_A), b: any(NAME_B), c: any(COLORS) });
let scare = store.get('scare', 'spooky');

// Fixed text: the page is written in English, and the French comes from lang.js.
const fixed = [...document.querySelectorAll('[data-t]')].map((el) => ({ el, en: el.innerHTML }));
const labels = [...document.querySelectorAll('[data-tl]')].map((el) => ({ el, en: el.getAttribute('aria-label') }));
function drawLang() {
  const fr = getLang() === 'fr';
  document.documentElement.lang = getLang();
  for (const { el, en } of fixed) el.innerHTML = fr ? PAGE_FR[el.dataset.t] : en;
  for (const { el, en } of labels) el.setAttribute('aria-label', fr ? PAGE_FR[el.dataset.tl] : en);
  for (const box of document.querySelectorAll('.langs')) {
    box.replaceChildren(...Object.entries(LANGS).map(([l, name]) => {
      const b = Object.assign(document.createElement('button'), { type: 'button', textContent: name, lang: l });
      b.setAttribute('aria-pressed', l === getLang());
      b.onclick = () => { setLang(l); store.set('lang', l); drawLang(); redraw(); box.querySelector('[aria-pressed=true]').focus(); };
      return b;
    }));
  }
}
setLang(store.get('lang', null) ?? pickLang(navigator.languages ?? []));
drawLang();

// After a change of language: say everything again that is on the screen.
function redraw() {
  drawLook();
  drawColors();
  drawScare();
  drawEmotes();
  drawPuzzle();
  drawCourse();
  $('menu-error').textContent = '';
  if (!game) { drawSaves(); return; }
  $('pause-title').textContent = t().ready(playerName(game.me.look));
  if (game.zone >= 0) $('place').textContent = t().themes[game.zone];
  $('toasts').replaceChildren();
  drawBag();
  drawFriends();
  for (const p of game.players.values()) { view.removePlayer(p.id); view.addPlayer(p); }
}

function drawLook() {
  $('who-name').textContent = playerName(look);
  $('dot').style.background = COLORS[look.c];
  for (const [i, b] of [...$('colors').children].entries()) b.setAttribute('aria-pressed', i === look.c);
  store.set('look', look);
  for (const b of document.querySelectorAll('.join-new')) b.textContent = `➕ ${t().joinAs(playerName(look))}`;
}
COLORS.forEach((c, i) => {
  const b = document.createElement('button');
  b.type = 'button';
  b.style.background = c;
  b.onclick = () => { look.c = i; drawLook(); };
  $('colors').append(b);
});
const drawColors = () => [...$('colors').children].forEach((b, i) => b.setAttribute('aria-label', t().suit(i + 1)));
drawColors();
$('reroll').onclick = () => { look.a = any(NAME_A); look.b = any(NAME_B); drawLook(); };
drawLook();

function drawScare() {
  for (const box of [$('scare-menu'), $('scare-pause')]) {
    box.replaceChildren(...SCARE_LEVELS.map((level) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.setAttribute('aria-pressed', level === scare);
      const small = document.createElement('small');
      small.textContent = t().scares[level][1];
      b.append(t().scares[level][0], small);
      b.onclick = () => { scare = level; store.set('scare', scare); send({ t: 'scare', level }); drawScare(); };
      return b;
    }));
  }
}

$('volume').value = store.get('volume', 60);
setVolume($('volume').value / 100);
$('volume').oninput = (e) => { store.set('volume', +e.target.value); setVolume(e.target.value / 100); };

// --- Connection ----------------------------------------------------------------

let ws = null;
let session = null; // { world, key }: how to get back in after a hiccup
let retry = 0;
let game = null;

function send(m) { if (ws?.readyState === 1) ws.send(JSON.stringify(m)); }

function connect(first) {
  const sock = ARTIFACT ? new ArtifactSocket() : new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`);
  ws = sock;
  waiting = null;
  sock.onopen = () => { sock.send(JSON.stringify({ ...first, scare })); };
  sock.onmessage = (e) => { if (ws === sock) receive(JSON.parse(e.data)); };
  sock.onclose = () => {
    if (ws !== sock) return;
    ws = null;
    if (game && session) {
      $('offline').hidden = false;
      setTimeout(() => { if (session && !ws) connect({ t: 'resume', ...session }); }, Math.min(8000, 500 * 2 ** retry++));
    } else menuError(t().unreachable);
  };
}

function menuError(text) { $('menu-error').textContent = text; busy(false); showFamily(); }
function busy(on) { for (const b of $('menu').querySelectorAll('button')) b.disabled = on; }

function begin(first) {
  startAudio();
  $('menu-error').textContent = '';
  busy(true);
  stopFamily();
  connect(first);
}
$('create').onclick = () => begin({ t: 'create', look });
$('join').onsubmit = (e) => { e.preventDefault(); begin({ t: 'join', world: $('code').value, look }); };
$('resume').onsubmit = (e) => { e.preventDefault(); begin({ t: 'resume', world: $('r-world').value, key: $('r-key').value }); };

// What this browser can continue. The copy that lasts is a cookie set by the server (see server/app.js).
let saves = store.get('saves', []);
async function loadSaves() {
  if (ARTIFACT) return;
  try {
    const kept = await (await fetch('/saves')).json();
    saves = [...saves, ...kept.filter((k) => !saves.some((s) => s.world === k.world && s.key === k.key))].slice(0, 8);
    drawSaves();
  } catch { /* offline: use the local list */ }
}
function keepSave(entry) {
  saves = [entry, ...saves.filter((s) => s.world !== entry.world || s.key !== entry.key)].slice(0, 8);
  store.set('saves', saves);
  if (ARTIFACT) return;
  fetch('/saves', { method: 'POST', body: JSON.stringify(saves) }).catch(() => {});
}

// In the artifact there is nothing to type: the start page lists the family's labyrinths and explorers.
let stopFamily = () => {};
function showFamily() {
  if (!ARTIFACT) return;
  stopFamily();
  stopFamily = watchFamily((list) => {
    if (!list) { $('saves').textContent = t().noFamily; return; }
    $('saves').replaceChildren(...list.flatMap(({ code, explorers }) => {
      const title = Object.assign(document.createElement('h2'), { textContent: code });
      const mine = (e) => saves.some((s) => s.key === e.key);
      const rows = explorers.sort((a, b) => mine(b) - mine(a)).map((e) => {
        const b = document.createElement('button'), dot = document.createElement('i');
        b.type = 'button';
        dot.style.background = COLORS[e.look.c];
        b.append(dot, `▶ ${playerName(e.look)}`);
        if (e.playing) { b.disabled = true; b.append(` (${t().playing})`); }
        b.onclick = () => begin({ t: 'resume', world: code, key: e.key });
        return b;
      });
      const add = Object.assign(document.createElement('button'), { type: 'button', textContent: `➕ ${t().joinAs(playerName(look))}` });
      add.className = 'join-new';
      add.onclick = () => begin({ t: 'join', world: code, look });
      return [title, ...rows, add];
    }));
  });
}

function drawSaves() {
  if (ARTIFACT) { showFamily(); return; }
  $('saves').replaceChildren(...(saves.length ? [Object.assign(document.createElement('h2'), { textContent: t().continue })] : []),
    ...saves.map((s) => {
      const b = document.createElement('button');
      b.type = 'button';
      const small = document.createElement('small');
      small.textContent = s.world;
      const dot = document.createElement('i');
      dot.style.background = COLORS[s.look.c];
      b.append(dot, `▶ ${playerName(s.look)}`, small);
      b.onclick = () => begin({ t: 'resume', world: s.world, key: s.key });
      return b;
    }));
}

function backToMenu(message = '') {
  const old = ws;
  ws = null; session = null;
  document.body.classList.remove('unsaved');
  endRun();
  game = null;
  puzzle.cancel();
  stopSelfie();
  old?.close();
  if (document.pointerLockElement) document.exitPointerLock();
  pauseAudio();
  for (const id of ['hud', 'pause', 'offline', 'bigmap']) $(id).hidden = true;
  $('menu').hidden = false;
  busy(false);
  drawSaves();
  $('menu-error').textContent = message;
}
$('leave').onclick = () => backToMenu();

// --- Messages from the server --------------------------------------------------

const handlers = {
  refused: ({ why }) => { const text = t().refused[why]; if (game) backToMenu(text); else { const s = ws; ws = null; s.close(); menuError(text); } },
  kicked: () => backToMenu(t().elsewhere),
  key: (m) => { session = { world: m.world, key: m.key }; },
  welcome: (m) => startGame(m),
  joined: ({ player: p }) => { addFriend(p); toast(t().cameIn(playerName(p.look)), '👋'); },
  left: ({ id }) => {
    const p = game.players.get(id);
    if (!p) return;
    game.players.delete(id);
    view.removePlayer(id);
    drawFriends();
    toast(t().wentHome(playerName(p.look)), '🏠');
  },
  at: ({ p: list }) => {
    for (const [id, x, z, yaw, moving, y, course] of list) {
      const p = game.players.get(id);
      if (p) Object.assign(p, { x, z, yaw, y, course, moving: !!moving });
    }
  },
  pos: ({ x, z }) => { game.me.x = x; game.me.z = z; },
  known: ({ cells, level }) => { game.map.learn(cells, level); drawBag(); },
  noticed: ({ door }) => { game.doors.add(door); },
  found: ({ item }) => {
    const it = game.world.items[item];
    game.found.add(item);
    view.removeItem(it);
    if (it.kind === 'key') { sounds.found(); toast(t().foundKey(it.shape), it.shape); }
    if (it.kind === 'parchment') { sounds.parchment(); toast(t().foundParchment(direction(it)), '📜'); }
    if (it.kind === 'teddy') { sounds.teddy(); toast(t().foundTeddy(it.name), '🧸'); }
    drawBag();
  },
  door: ({ id, open }) => {
    game.world.openDoors[open ? 'add' : 'delete'](id);
    const m = view.doorMeshes.get(id);
    if (Math.hypot(m.position.x - game.me.x, m.position.z - game.me.z) < 10 * CELL) sounds.door();
  },
  locked: ({ door }) => { sounds.locked(); toast(t().locked(game.world.doors[door].shape), '🔒', game.world.doors[door].shape); },
  gate: ({ id, open }) => {
    game.world.openGates[open ? 'add' : 'delete'](id);
    const m = view.gateMeshes.get(id);
    if (Math.hypot(m.position.x - game.me.x, m.position.z - game.me.z) < 10 * CELL) sounds.door();
    if (open && game.solving === id) puzzle.close(false); // a friend was faster
  },
  solved: ({ gate }) => {
    markSolved(game.found, gate);
    view.showHat(game.world.gates[gate]);
    sounds.found();
    toast(t().gateOpen, '🎉', '🎩');
  },
  helper: ({ gate, ms }) => { view.helper(game.world.gates[gate], ms / 1000); sounds.hello(); toast(t().helper, '👾', '🏃'); },
  gothat: ({ hat }) => {
    gainHat(game.found, hat);
    view.hideHat(hat);
    sounds.teddy();
    toast(t().gotHat, '🎩', '🤳');
    drawBag();
  },
  hat: ({ id, hat }) => {
    if (id === game.me.id) { wear(game.found, hat); if (view.self) view.wear(view.self, hat); return; }
    const p = game.players.get(id);
    if (p) { p.hat = hat; view.wear(view.others.get(id), hat); }
  },
  dance: ({ id, d }) => { view.startDance(view.others.get(id), d); },
  saving: ({ ok }) => {
    if (!ok && !document.body.classList.contains('unsaved')) toast(t().notSaving, '⚠️', '💾');
    document.body.classList.toggle('unsaved', !ok);
  },
  way: ({ way }) => {
    learnWay(game.found, way);
    view.lightWays(game.found);
    sounds.found();
    toast(t().foundWay, WAY_ICONS[way], '🗺️');
    drawBag();
  },
  warp: ({ way, x, z }) => {
    Object.assign(game.me, { x, z, y: 0, vy: 0 });
    wash(true);
    sounds.whoosh();
    toast(t().warped, WAY_ICONS[way]);
  },
  dive: ({ portal }) => startRun(portal),
  cleared: ({ course, level, first }) => {
    markDone(game.found, course, level);
    const { run } = game;
    if (run) { view.course.prize.visible = false; view.confetti(run.x, run.y + 2.2, run.z - 1.5); view.confetti(run.x, run.y + 1.6, run.z - 1); }
    sounds.found();
    if (!first) toast(t().courseDone, '⭐');
    drawCourse();
    drawBag();
  },
  cheer: ({ id, item }) => { const p = game.players.get(id); if (p) toast(t().friendTeddy(playerName(p.look), game.world.items[item].name), '🧸'); },
  emote: ({ id, e, x, z }) => {
    sounds.emote();
    const p = game.players.get(id);
    if (!p) { toast(t().says(null, e), EMOTES[e].icon); return; }
    Object.assign(p, { x, z });
    if (e === EMOTE_CALL) p.callUntil = performance.now() + 10_000;
    view.bubble(id, e);
    toast(t().says(playerName(p.look), e), EMOTES[e].icon);
  },
  spook: (m) => !game.run && playScare(view, game.me, game.players.get(m.for) ?? game.me, m, () => scare, () => {
    if (store.get('hinted', false)) return;
    store.set('hinted', true);
    setTimeout(() => { if (game) toast(t().scareHint, '😱', '⏸'); }, 2500);
  }),
};
// Messages that arrive while the labyrinth is still being built wait their turn.
let waiting = null;
function receive(m) {
  if (waiting && m.t !== 'kicked') waiting.push(m);
  else if (game || ['refused', 'kicked', 'key', 'welcome'].includes(m.t)) handlers[m.t]?.(m);
}

// 0 is north, then clockwise in eighths.
function direction(it) {
  const dx = it.tx - it.x, dz = it.tz - it.z;
  return Math.round(Math.atan2(dx, -dz) / (Math.PI / 4)) & 7;
}

// --- Game ------------------------------------------------------------------------

const view = new View($('view'));
const loading = view.load();
let playing = false; // false while the pause card is up

async function startGame(m) {
  const reconnect = !!game, sock = ws;
  const back = game?.run ? { portal: game.portal, at: game.run.base } : diveAfter;
  waiting = [];
  await loading;
  if (ws !== sock) return;
  retry = 0;
  const world = World.deserialize(m.world);
  m.open.forEach((id) => world.openDoors.add(id));
  m.gates?.forEach((id) => world.openGates.add(id));
  const wasBusy = puzzle.open || !!view.selfie;
  puzzle.cancel();
  stopSelfie();
  endRun();
  const you = m.you;
  game = {
    code: m.code, world, players: new Map(), found: new Set(you.found), doors: new Set(you.doors),
    me: { id: you.id, look: you.look, x: you.x, z: you.z, yaw: you.yaw, pitch: 0, bob: 0, y: 0, vy: 0 },
    map: new MiniMap(world, fromB64(you.known)), zone: -1, visited: new Set(),
  };
  game.map.recount();
  view.setWorld(world, game.found);
  m.players.forEach(addFriend);
  drawFriends();
  drawBag();

  keepSave({ ...session, look: you.look });

  $('p-world').textContent = session.world;
  $('p-key').textContent = session.key;
  $('menu').hidden = true;
  $('offline').hidden = true;
  $('hud').hidden = false;
  if (reconnect && wasBusy) pause();
  if (!reconnect) {
    $('pause-title').textContent = t().ready(playerName(you.look));
    pause();
    $('pause').scrollTop = 0;
  }
  const late = waiting;
  waiting = null;
  late.forEach(receive);
  // In the middle of a jumping course when the connection went: back to the last safe stone.
  diveAfter = back;
  if (back) send({ t: 'dive', portal: back.portal });
}

function addFriend(p) { game.players.set(p.id, { ...p, callUntil: 0 }); view.addPlayer(p); drawFriends(); }

function drawFriends() {
  $('friends').replaceChildren(...[...game.players.values()].map((p) => {
    const d = document.createElement('div'), dot = document.createElement('i');
    dot.style.background = COLORS[p.look.c];
    d.append(dot, playerName(p.look));
    return d;
  }));
}

const holds = (shape) => game.world.items.some((i) => i.kind === 'key' && i.shape === shape && game.found.has(i.id));

function drawBag() {
  $('keys').replaceChildren(...SHAPES.map((_, i) => {
    const c = document.createElement('canvas');
    c.width = c.height = 92;
    const have = holds(i);
    c.classList.toggle('missing', !have);
    c.setAttribute('role', 'img');
    c.setAttribute('aria-label', t().keyLabel(i, have));
    drawShape(c.getContext('2d'), i, 46, 46, 27, have ? undefined : 'transparent', have ? '#1d1808' : '#fff');
    return c;
  }));
  const teddies = game.world.items.filter((i) => i.kind === 'teddy');
  $('teddies').textContent = `${teddies.filter((i) => game.found.has(i.id)).length} / ${teddies.length}`;
  $('hats').textContent = `${hatsOf(game.found).length} / ${game.world.gates.length + COURSE_COUNT}`;
  $('ways').textContent = `${waysOf(game.found).length} / ${game.world.waypoints.length}`;
  $('explored').textContent = t().percent((100 * game.map.seenCount) / game.map.total);
}

function shapeIcon(shape, size = 44) {
  const c = document.createElement('canvas');
  c.width = c.height = size * 2;
  c.style.width = c.style.height = `${size}px`;
  drawShape(c.getContext('2d'), shape, size, size, size * 0.72);
  return c;
}

// Every message leads with a picture (an emoji, or a key shape by number) for those who don't read yet.
function toast(text, ...icons) {
  const d = document.createElement('div');
  d.className = 'toast';
  d.append(...icons.map((i) => {
    if (typeof i === 'number') return shapeIcon(i);
    return Object.assign(document.createElement('b'), { textContent: i });
  }), text);
  $('toasts').append(d);
  while ($('toasts').children.length > 3) $('toasts').firstChild.remove();
  setTimeout(() => d.remove(), 5000);
}

// --- Controls ---------------------------------------------------------------------

const keys = new Set();
const jump = () => { if (playing && game.run) game.run.jump(); else if (playing && game.me.y === 0) { game.me.vy = JUMP_SPEED; sounds.jump(); } };
function toggleMap() {
  if (!playing || game.run) return;
  const open = $('bigmap').hidden;
  $('bigmap').hidden = !open;
  // The mouse is needed to choose a waypoint, and then to look around again.
  if (open && document.pointerLockElement) { letGo = true; document.exitPointerLock(); }
  if (!open && !byTouch()) lock();
}
// A tap on a waypoint found earlier teleports there.
function tapMap(e) {
  const box = $('bigmap-canvas').getBoundingClientRect(), way = game.map.tapped(e.clientX - box.left, e.clientY - box.top);
  if (way === null) return;
  toggleMap();
  send({ t: 'warp', way });
}

// Buttons for thumbs. pointerdown, not click: it answers at once, also while other fingers are down.
const press = (id, f) => $(id).addEventListener('pointerdown', (e) => { e.preventDefault(); f(); });
press('jump', jump);
press('use', () => useDoor());
press('map-btn', toggleMap);
press('pause-btn', () => pause());
press('talk', () => { $('emotes').hidden = !$('emotes').hidden; });
press('selfie', () => startSelfie());
$('map-close').onclick = toggleMap;
$('bigmap-canvas').onclick = tapMap;
EMOTES.forEach(({ icon }, e) => {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'round';
  b.textContent = icon;
  b.addEventListener('pointerdown', (ev) => { ev.preventDefault(); send({ t: 'emote', e }); $('emotes').hidden = true; });
  $('emotes').append(b);
});

const drawEmotes = () => [...$('emotes').children].forEach((b, e) => b.setAttribute('aria-label', t().emotes[e]));
drawEmotes();

// Show the controls that match what is being used right now.
const useTouch = (on) => document.body.classList.toggle('by-touch', on);
const byTouch = () => document.body.classList.contains('by-touch');
useTouch(matchMedia('(pointer: coarse)').matches);
addEventListener('pointerdown', (e) => useTouch(e.pointerType === 'touch'), true);

const turn = (dx, dy, k) => {
  game.me.yaw -= dx * k;
  game.me.pitch = Math.max(-1.2, Math.min(1.2, game.me.pitch - dy * k));
};
const touch = new Touch($('view'), { active: () => playing, onLook: (dx, dy) => turn(dx, dy, 0.0055) });

// event.code is the position of the key, so WASD is ZQSD on a French keyboard.
addEventListener('keydown', (e) => {
  if (!game || e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.code === 'Escape' && puzzle.open) { puzzle.close(false); return; }
  if ((e.code === 'Escape' || e.code === 'KeyC') && view.selfie) { stopSelfie(true); return; }
  if (e.code === 'Escape' && !$('bigmap').hidden) { toggleMap(); return; }
  if (e.code === 'Escape' && playing) { pause(); return; }
  if (!playing) return;
  if (/^(Arrow|Space|Tab)/.test(e.code)) e.preventDefault();
  if (e.repeat) return;
  useTouch(false);
  keys.add(e.code);
  if (e.code === 'KeyE' || e.code === 'Enter') useDoor();
  if (e.code === 'Space') jump();
  if (e.code === 'KeyC') startSelfie();
  if (game.run && e.code === 'KeyX') surface();
  if (game.run && e.code === 'KeyR' && game.run.finished) again();
  if (game.run && e.code === 'KeyH') setHelp((game.run.level + 1) % 3);
  if (e.code === 'KeyM' || e.key.toLowerCase() === 'm') toggleMap();
  const n = /^(Digit|Numpad)([1-5])$/.exec(e.code);
  if (n) send({ t: 'emote', e: n[2] - 1 });
});
addEventListener('keyup', (e) => keys.delete(e.code));
addEventListener('blur', () => { keys.clear(); if (playing && !byTouch()) pause(); });
let hiddenAt = 0;
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { hiddenAt = Date.now(); if (playing || puzzle.open || view.selfie) pause(); pauseAudio(); return; }
  // After a sleep the old connection may be dead without saying so: get a fresh one.
  if (game && session && Date.now() - hiddenAt > 15_000) { const old = ws; connect({ t: 'resume', ...session }); old?.close(); }
});

const lock = () => { try { Promise.resolve($('view').requestPointerLock()).catch(() => {}); } catch { /* arrows and dragging still work */ } };
let locked = false;
let letGo = false; // the game itself let go of the mouse
document.addEventListener('pointerlockchange', () => {
  const was = locked;
  locked = document.pointerLockElement === $('view');
  if (was && !locked && playing && !letGo) pause();
  letGo = false;
});
let dragging = false;
$('view').addEventListener('pointerdown', (e) => { $('emotes').hidden = true; if (!playing || e.pointerType === 'touch') return; if (locked) useDoor(); else { dragging = true; lock(); } });
addEventListener('pointerup', () => { dragging = false; });
addEventListener('pointermove', (e) => {
  if (!playing || e.pointerType === 'touch' || !(locked || dragging)) return;
  // Some browsers report one huge jump when the pointer is captured.
  if (Math.abs(e.movementX) > 300 || Math.abs(e.movementY) > 300) return;
  turn(e.movementX, e.movementY, 0.0024);
});

function pause() {
  stopSelfie();
  puzzle.cancel();
  playing = false;
  keys.clear();
  dragging = false;
  touch.reset();
  $('emotes').hidden = true;
  $('bigmap').hidden = true;
  $('pause').hidden = false;
  if (document.pointerLockElement) document.exitPointerLock();
  $('play').focus();
}
$('play').onclick = () => { $('pause').hidden = true; playing = true; $('play').blur(); startAudio(); if (!byTouch()) lock(); };

function doorInReach() {
  const { me, world } = game;
  let best = null, bestD = DOOR_DIST;
  for (const d of world.doors) {
    if (world.openDoors.has(d.id)) continue;
    const dir = DIRS.find((q) => q.bit === d.dir);
    const dist = Math.hypot(cellCentre(d.x) + dir.dx * CELL / 2 - me.x, cellCentre(d.z) + dir.dz * CELL / 2 - me.z);
    if (dist < bestD) { best = d; bestD = dist; }
  }
  if (!best) return null;
  // Only through its own two cells, not from behind a neighbouring wall.
  const cx = Math.floor(me.x / CELL), cz = Math.floor(me.z / CELL);
  const inside = world.roomOf.get(world.idx(cx, cz)) === best.id;
  if (!inside && (cx !== best.x || cz !== best.z)) return null;
  return { door: best, inside };
}
function useDoor() {
  if (game.run) { if (game.run.stuck) { game.run.bubble(); sounds.bubble(); } return; }
  const r = doorInReach();
  if (r) { send({ t: 'open', door: r.door.id }); return; }
  const g = gateInReach();
  if (!g) { const q = portalInReach(); if (q) send({ t: 'dive', portal: q.id }); return; }
  if (g.free) send({ t: 'pull', gate: g.gate.id });
  else if (g.gate.kind === 'puzzle') startPuzzle(g.gate.id);
  else { sounds.locked(); toast(t().teamHow, '👣', '🏃'); }
}

// --- Puzzle doors, team doors, selfies ---------------------------------------------

function gateInReach() {
  const { me, world, found } = game;
  const cx = Math.floor(me.x / CELL), cz = Math.floor(me.z / CELL);
  for (const g of world.gates) {
    const inside = cx === g.bx && cz === g.bz;
    if (world.openGates.has(g.id) || !(inside || (cx === g.x && cz === g.z))) continue;
    const dir = DIRS.find((q) => q.bit === g.dir);
    if (Math.hypot(cellCentre(g.x) + dir.dx * CELL / 2 - me.x, cellCentre(g.z) + dir.dz * CELL / 2 - me.z) > DOOR_DIST) continue;
    return { gate: g, free: inside || isSolved(found, g.id) };
  }
  return null;
}

// --- Jumping courses ------------------------------------------------------------------

let diveAfter = null; // { portal, at }: go back in there once the labyrinth is open again
const faceOut = (q) => { const d = DIRS.find((o) => o.bit === q.dir); return Math.atan2(d.dx, d.dz); };

function portalInReach() {
  const { me, world } = game;
  const cx = Math.floor(me.x / CELL), cz = Math.floor(me.z / CELL);
  for (const q of world.portals) {
    if (cx !== q.x || cz !== q.z) continue;
    const dir = DIRS.find((d) => d.bit === q.dir);
    if (Math.hypot(cellCentre(q.x) + dir.dx * CELL / 2 - me.x, cellCentre(q.z) + dir.dz * CELL / 2 - me.z) < PORTAL_DIST) return q;
  }
  return null;
}

// A wave of blue that goes away by itself.
function wash(light = false) { const w = $('wash'); w.classList.remove('go'); w.classList.toggle('light', light); void w.offsetWidth; w.classList.add('go'); }

function startRun(portal) {
  const again = diveAfter?.portal === portal ? diveAfter.at : 0;
  diveAfter = null;
  stopSelfie();
  const level = Math.min(2, Math.max(0, store.get('jumps', 0) | 0));
  game.portal = portal;
  game.run = new Run(game.world.portals[portal].course, level, again);
  Object.assign(game.me, { yaw: game.run.face, facing: game.run.face, pitch: -0.3, y: 0, vy: 0, bob: 0 });
  wash();
  sounds.splash();
  view.enterCourse(game.run, game.found, game.me);
  $('bigmap').hidden = true;
  $('place').textContent = '';
  document.body.classList.add('course');
  drawCourse();
  if (!store.get('jumped', false)) { store.set('jumped', true); toast(t().courseHow, '🏃', '💦'); }
}

function endRun() {
  if (!game?.run) return;
  stopSelfie();
  view.leaveCourse();
  game.run = null;
  game.me.aim = null;
  game.me.pitch = 0;
  game.me.yaw = faceOut(game.world.portals[game.portal]);
  game.zone = -1;
  document.body.classList.remove('course');
}

function surface() { send({ t: 'surface' }); endRun(); wash(); sounds.whoosh(); }
function again() {
  const { run, me } = game;
  game.run = view.course.run = new Run(run.course, run.level);
  me.yaw = me.facing = game.run.face; me.pitch = -0.3;
  wash();
  drawCourse();
}
function setHelp(level) { store.set('jumps', level); game.run.level = level; game.run.falls = 0; drawCourse(); }

function drawCourse() {
  if (!game?.run) return;
  const { run } = game;
  const button = (icon, label, f, small = '') => {
    const b = Object.assign(document.createElement('button'), { type: 'button' });
    b.append(icon, Object.assign(document.createElement('small'), { textContent: small }));
    b.setAttribute('aria-label', label);
    b.addEventListener('pointerdown', (e) => { e.preventDefault(); if (playing) f(); });
    return b;
  };
  $('course-bar').replaceChildren(
    button('🚪', t().surface, surface),
    ...LEVELS.map(({ icon }, i) => {
      const b = button(icon, t().jumps[i], () => setHelp(i), hasDone(game.found, run.course, i) ? '⭐' : '');
      b.setAttribute('aria-pressed', i === run.level);
      return b;
    }),
    ...(run.finished ? [button('🔁', t().again, again)] : []),
  );
}

function hopAlong(dt) {
  const { me, run } = game;
  const [vx, vz] = playing ? intent(dt) : [0, 0];
  const low = run.on >= 0;
  me.pitch = Math.min(0.3, me.pitch);
  if (vx || vz) me.facing = Math.atan2(-vx, -vz);
  run.face = me.facing;
  // On a tablet the camera turns along by itself while the other thumb is not looking around:
  // towards the next stone on the easiest level, with the walk on the others.
  if (playing && touch.stick && !touch.look && low) {
    const n = run.parts[run.last + 1], a = n && run.at(n);
    const off = a ? Math.atan2(-(a[0] - run.x), -(a[2] - run.z)) - me.yaw : 0, by = Math.atan2(Math.sin(off), Math.cos(off));
    if (run.level === 0 && touch.y > 0.5 && Math.abs(by) < 1.6) me.yaw += by * Math.min(1, dt * 2);
    else if (run.level > 0) me.yaw -= touch.x * 0.7 * dt;
  }
  run.step(dt, vx, vz);
  me.moving = playing && !!(vx || vz);
  if (me.moving && low) {
    const total = Math.hypot(vx, vz) * dt;
    stepped += total;
    if (Math.floor(stepped / 1.75) !== Math.floor((stepped - total) / 1.75)) sounds.step();
  }
  for (const e of run.events.splice(0)) {
    if (e === 'jump') sounds.jump();
    if (e === 'boing' || e === 'swept') { sounds.boing(); if (e === 'boing') view.course.boing(); }
    if (e === 'creak') sounds.creak();
    if (e === 'pop') sounds.pop();
    if (e === 'splash') {
      sounds.splash(); wash(true);
      view.confetti(run.x, run.y + 0.1, run.z, (c, f) => c.setHSL(0.53, 0.8, 0.6 + f * 0.35));
    }
    if (e === 'back' || e === 'pop') { me.yaw = me.facing = run.face; me.pitch = -0.3; }
    if (e === 'finish') { sayWhere(); send({ t: 'finish', level: run.level }); drawCourse(); }
  }
  // Show where a jump straight ahead would land, on the levels that help.
  me.aim = null;
  if (run.level < 2 && run.on >= 0) {
    const p = run.aim(-Math.sin(me.facing), -Math.cos(me.facing));
    if (p) me.aim = run.at(p);
  }
}
const sayWhere = () => send({ t: 'hop', w: game.run.where(), yaw: +game.me.facing.toFixed(3), moving: game.me.moving });

// Stop walking for something on the screen, without the pause card.
function hold() {
  playing = false;
  keys.clear();
  dragging = false;
  touch.reset();
  $('emotes').hidden = true;
  $('bigmap').hidden = true;
  if (document.pointerLockElement) { letGo = true; document.exitPointerLock(); }
}
function carryOn() { playing = true; if (!byTouch()) lock(); }

const puzzle = new Puzzle($('puzzle'), {
  level: Math.min(LEVELS.length - 1, Math.max(0, store.get('puzzle', 0) | 0)),
  onLevel: (i) => store.set('puzzle', i),
});
const drawPuzzle = () => puzzle.say({ levels: t().levels, shapes: t().shapes });
drawPuzzle();
function startPuzzle(id) {
  hold();
  game.solving = id;
  puzzle.start((solved) => {
    if (!game) return;
    game.solving = null;
    if (solved) send({ t: 'solve', gate: id });
    if ($('pause').hidden) carryOn();
  });
}

function startSelfie() {
  if (!playing) return;
  if (!view.startSelfie(game.me, wornHat(game.found))) { toast(t().noRoom, '🤳'); return; }
  hold();
  document.body.classList.add('selfie');
  const button = (icon, label, f) => {
    const b = Object.assign(document.createElement('button'), { type: 'button', className: 'round', textContent: icon });
    b.setAttribute('aria-label', label);
    b.addEventListener('pointerdown', (e) => { e.preventDefault(); f(); });
    return b;
  };
  const dances = DANCES.map((icon, d) => button(icon, t().dances[d], () => { view.startDance(view.self, d); sounds.party(); send({ t: 'dance', d }); }));
  const hats = hatsOf(game.found);
  // Through all hats, and then none.
  const next = () => { const all = [-1, ...hats]; send({ t: 'hat', hat: all[(all.indexOf(wornHat(game.found)) + 1) % all.length] }); };
  $('selfie-bar').replaceChildren(...dances, ...(hats.length ? [button('🎩', t().nextHat, next)] : []), button('✖', t().close, () => stopSelfie(true)));
  $('selfie-bar').hidden = false;
}
function stopSelfie(andPlay = false) {
  if (!view.selfie) return;
  view.stopSelfie();
  document.body.classList.remove('selfie');
  $('selfie-bar').hidden = true;
  if (andPlay) carryOn();
}

// --- Every frame --------------------------------------------------------------------

let last = performance.now(), sentAt = 0, sent = '', stepped = 0, mapAt = 0;

// Where the player wants to go: metres a second along x and z.
function intent(dt) {
  const { me } = game;
  const on = (...codes) => codes.some((c) => keys.has(c));
  if (on('ArrowLeft')) me.yaw += 2.3 * dt;
  if (on('ArrowRight')) me.yaw -= 2.3 * dt;
  let f = on('KeyW', 'ArrowUp') - on('KeyS', 'ArrowDown'), r = on('KeyD') - on('KeyA');
  let speed = on('ShiftLeft', 'ShiftRight') ? RUN : WALK;
  if (touch.stick) { f = touch.y; r = touch.x; speed = touch.run ? RUN : WALK * Math.min(1, Math.hypot(f, r) + 0.15); }
  const len = Math.hypot(f, r);
  if (!len) return [0, 0];
  f *= speed / len; r *= speed / len;
  return [-Math.sin(me.yaw) * f + Math.cos(me.yaw) * r, -Math.cos(me.yaw) * f - Math.sin(me.yaw) * r];
}

function walk(dt) {
  const { me, world } = game;
  if (me.vy || me.y) {
    me.y += me.vy * dt; me.vy -= GRAVITY * dt;
    if (me.y <= 0) me.y = me.vy = 0;
  }
  const [vx, vz] = intent(dt);
  me.moving = !!(vx || vz);
  if (!me.moving) { me.bob *= 0.8; return; }
  const total = Math.hypot(vx, vz) * dt, steps = Math.ceil(total / 0.25);
  for (let i = 0; i < steps; i++) [me.x, me.z] = world.collide(me.x + (vx * dt) / steps, me.z + (vz * dt) / steps, PLAYER_R);
  stepped += total;
  me.bob = Math.sin(stepped * 3.6) * 0.035;
  if (Math.floor(stepped / 1.75) !== Math.floor((stepped - total) / 1.75) && !me.y) sounds.step();
}

function useIcon(icon, ready) {
  const c = $('use').firstElementChild.getContext('2d');
  $('use').classList.toggle('ready', ready);
  c.clearRect(0, 0, 160, 160);
  c.font = '104px sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillStyle = '#fff';
  c.fillText(icon, 80, 88);
}

// The bubble for whoever is stuck, and what the keys do for those who have them.
function courseHud() {
  const { run } = game;
  const state = playing && run.stuck ? 'bubble' : '';
  if ($('use').dataset.state !== state) {
    $('use').dataset.state = state;
    $('use').hidden = !state;
    if (state) useIcon('🫧', true);
  }
  const prompt = byTouch() || !playing ? '' : run.stuck ? t().pressBubble : run.finished ? t().courseKeysEnd : t().courseKeys;
  if ($('prompt').textContent !== prompt) $('prompt').textContent = prompt;
}

function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  if (!game) return;
  const { me, world } = game;
  me.moving = false;
  if (game.run) {
    // A pause stops the course too. A selfie does not.
    if (playing || view.selfie) hopAlong(dt);
    if (now - sentAt > 90) { sayWhere(); sentAt = now; sent = ''; }
    view.frame(dt, now / 1000, me, game.players);
    courseHud();
    return;
  }
  if (playing) walk(dt);

  if (now - sentAt > 90) {
    const m = { t: 'move', x: +me.x.toFixed(3), z: +me.z.toFixed(3), yaw: +me.yaw.toFixed(3), y: +me.y.toFixed(2), moving: me.moving };
    const s = JSON.stringify(m);
    if (s !== sent) { send(m); sent = s; sentAt = now; }
  }

  view.frame(dt, now / 1000, me, game.players);

  const zone = world.zones[world.idx(Math.floor(me.x / CELL), Math.floor(me.z / CELL))];
  if (zone !== game.zone) {
    if (!game.visited.has(zone) && game.zone !== -1) { sounds.zone(); toast(t().welcomeTo[zone], ['💡', '🏊', '🎈', '🌿', '🌙'][zone]); }
    game.visited.add(zone);
    game.zone = zone;
    $('place').textContent = t().themes[zone];
  }

  const r = playing && doorInReach();
  let prompt = '';
  if (r) {
    const can = r.inside || holds(r.door.shape);
    prompt = can ? (byTouch() ? '' : t().pressE) : t().needKey(r.door.shape);
  }
  const g = playing && !r && gateInReach();
  if (g) prompt = byTouch() ? '' : g.free ? t().pressE : g.gate.kind === 'puzzle' ? t().pressPuzzle : t().teamHow;
  const q = playing && !r && !g && portalInReach();
  if (q) prompt = byTouch() ? '' : t().pressDive;
  const useState = q ? 'dive' : r ? `${r.door.shape}:${r.inside || holds(r.door.shape)}` : g ? `${g.gate.kind}:${g.free}` : '';
  if ($('use').dataset.state !== useState) {
    $('use').dataset.state = useState;
    $('use').hidden = !r && !g && !q;
    if (q) useIcon('🌊', true);
    if (g) {
      useIcon(g.free ? '🚪' : g.gate.kind === 'puzzle' ? '🎵' : '👣', g.free || g.gate.kind === 'puzzle');
    }
    if (r) {
      const can = r.inside || holds(r.door.shape), c = $('use').firstElementChild.getContext('2d');
      $('use').classList.toggle('ready', can);
      c.clearRect(0, 0, 160, 160);
      drawShape(c, r.door.shape, 80, 80, 48, can ? undefined : 'transparent', can ? '#1d1808' : '#fff');
    }
  }
  if ($('prompt').textContent !== prompt) $('prompt').textContent = prompt;

  if (now - mapAt > 50) {
    mapAt = now;
    game.map.draw($('minimap'), game, me.x, me.z, 15, { round: true });
    if (!$('bigmap').hidden) {
      const c = $('bigmap-canvas');
      const w = Math.min(innerWidth - 60, 1500), h = innerHeight - 130;
      if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
      game.map.drawAll(c, game);
    }
  }
}
requestAnimationFrame(frame);

drawScare();
drawSaves();
loadSaves();
// A link shared by a friend carries the code after the #, which browsers never send to a server's logs.
for (const id of ['join', 'elsewhere', 'grown-ups', 'invite']) $(id).hidden = ARTIFACT;
const invited = decodeURIComponent(location.hash.slice(1));
if (invited) { $('code').value = invited; $('join').classList.add('invited'); }
$('share').hidden = ARTIFACT || !(navigator.share || navigator.clipboard);
$('share').onclick = async () => {
  const url = `${location.origin}/#${session.world}`;
  try {
    if (navigator.share) await navigator.share({ title: 'Backrooms Labyrinth', url });
    else { await navigator.clipboard.writeText(url); $('share').textContent = t().copied; }
  } catch { /* closed the share sheet */ }
};
loading.catch(() => menuError(t().noLoad));

// When the artifact is updated, the platform reloads every open page. Carry on in the same labyrinth.
const hot = ARTIFACT && self.claude?.hot;
if (hot) {
  hot.snapshot?.(() => { ws?.room?.save(); return { session: game && session, dive: game?.run ? { portal: game.portal, at: game.run.base } : null }; });
  hot.ready?.((kept) => { if (kept?.session && !game && !ws) { diveAfter = kept.dive ?? null; begin({ t: 'resume', ...kept.session }); } });
}

// For automated tests in a real browser.
window.labyrinth = { get game() { return game; }, socket: () => ws, view, keys, touch, handlers };
