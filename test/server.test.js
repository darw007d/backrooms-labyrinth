// The real server, over real sockets.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { request } from 'node:http';
import WebSocket from 'ws';
import { createApp } from '../server/app.js';

const dir = mkdtempSync(join(tmpdir(), 'labyrinth-'));
test.after(() => rmSync(dir, { recursive: true }));

async function start(opts = {}) {
  const app = createApp({ dbFile: join(dir, `${Math.random()}.db`), ...opts });
  const port = await app.listen(0, '127.0.0.1');
  const connect = async (first, headers) => {
    const ws = new WebSocket(`ws://127.0.0.1:${port}/ws`, { headers });
    const inbox = [], waiting = [];
    ws.on('message', (d) => { inbox.push(JSON.parse(d)); waiting.splice(0).forEach((f) => f()); });
    ws.on('error', () => {});
    await new Promise((ok, fail) => { ws.once('open', ok); ws.once('error', fail); });
    const next = async (t) => {
      for (;;) {
        const i = inbox.findIndex((m) => m.t === t);
        if (i >= 0) return inbox.splice(i, 1)[0];
        await new Promise((ok, fail) => { waiting.push(ok); setTimeout(fail, 5000, new Error(`no "${t}"`)).unref(); });
      }
    };
    const send = (m) => ws.send(JSON.stringify(m));
    if (first) send(first);
    return { ws, next, send, inbox };
  };
  return { app, port, connect };
}

test('friends share a labyrinth, and saved exploration survives a restart', { timeout: 20_000 }, async () => {
  const dbFile = join(dir, 'save.db');
  let s = await start({ dbFile });
  const a = await s.connect({ t: 'create', look: { a: 1, b: 1, c: 1 }, scare: 'cozy' });
  const { key, world } = await a.next('key');
  const wa = await a.next('welcome');
  const b = await s.connect({ t: 'join', world: ` ${world.toLowerCase().replaceAll('-', ' ')} `, look: { a: 2, b: 2, c: 2 } });
  await b.next('key');
  const wb = await b.next('welcome');
  assert.deepEqual(wb.world, wa.world);
  assert.equal(wb.players.length, 1);
  assert.notDeepEqual([wa.you.x, wa.you.z], [wb.you.x, wb.you.z]);
  assert.equal((await a.next('joined')).player.id, wb.you.id);

  a.send({ t: 'move', x: wa.you.x + 0.5, z: wa.you.z + 0.5, yaw: 1, moving: true });
  a.send({ t: 'emote', e: 0 });
  assert.equal((await b.next('emote')).id, wa.you.id);
  const known = await a.next('known');
  await s.app.close();

  s = await start({ dbFile });
  const c = await s.connect({ t: 'resume', world, key });
  const wc = await c.next('welcome');
  assert.equal(wc.you.id, wa.you.id);
  assert.deepEqual([wc.you.x, wc.you.z, wc.you.yaw], [wa.you.x + 0.5, wa.you.z + 0.5, 1]);
  assert.deepEqual(wc.world, wa.world);
  const saved = Buffer.from(wc.you.known, 'base64');
  assert.ok(known.cells.every((i) => saved[i] === 2));

  // The same explorer opened twice: the newest window wins.
  const d = await s.connect({ t: 'resume', world, key });
  await d.next('welcome');
  await c.next('kicked');
  assert.equal([...s.app.rooms.get(world).players].length, 1);
  await s.app.close();
});

test('wrong codes, full labyrinths, other sites and stray files are refused', { timeout: 20_000 }, async () => {
  const s = await start({ maxPlayers: 1, wrongCodes: 2 });
  const a = await s.connect({ t: 'create' });
  const { world } = await a.next('key');
  const b = await s.connect({ t: 'join', world });
  assert.match((await b.next('refused')).why, /full/);
  b.send({ t: 'resume', world, key: 'NOT-A-REAL-1234' });
  assert.match((await b.next('refused')).why, /explorer code/);
  b.ws.send('{{{'); b.ws.send('null'); b.ws.send('5');
  b.send({ t: 'join', world: { evil: 1 } });
  assert.match((await b.next('refused')).why, /No labyrinth/);
  b.send({ t: 'join', world });
  assert.match((await b.next('refused')).why, /Too many wrong codes/);

  await assert.rejects(s.connect(null, { origin: 'https://elsewhere.example' }));

  const get = (path) => new Promise((ok) => { request({ port: s.port, host: '127.0.0.1', path }, (r) => { r.resume(); ok(r.statusCode); }).end(); });
  assert.equal(await get('/shared/world.js'), 200);
  assert.equal(await get('/vendor/three/build/three.module.js'), 200);
  for (const p of ['/../package.json', '/shared/../server/app.js', '/shared/..%2fserver/app.js', '/vendor/three/build/..%2f..%2f..%2fserver/app.js', '/data/labyrinth.db', '/%']) assert.equal(await get(p), 404, p);
  await s.app.close();
});

test('the list of saves comes back from a cookie that scripts cannot touch', { timeout: 20_000 }, async () => {
  const s = await start();
  const url = `http://127.0.0.1:${s.port}/saves`;
  const list = [{ world: 'TIGER-KITE-482', key: 'APPLE-DRUM-FROST-1234', look: { a: 1, b: 2, c: 3 } }];
  const kept = await fetch(url, { method: 'POST', body: JSON.stringify(list) });
  assert.equal(kept.status, 204);
  const cookie = kept.headers.get('set-cookie');
  assert.match(cookie, /HttpOnly; SameSite=Strict/);
  assert.deepEqual(await (await fetch(url, { headers: { cookie: cookie.split(';')[0] } })).json(), list);
  assert.deepEqual(await (await fetch(url, { headers: { cookie: 'saves=garbage' } })).json(), []);
  assert.equal((await fetch(url, { method: 'POST', body: '[{"world":"<b>"}]' })).status, 400);
  assert.equal((await fetch(url, { method: 'POST', body: JSON.stringify(list), headers: { origin: 'https://elsewhere.example' } })).status, 403);
  await s.app.close();
});
