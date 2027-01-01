// Saved labyrinths and explorers, in one SQLite file.
import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

export class Store {
  constructor(file) {
    if (file !== ':memory:') mkdirSync(dirname(file), { recursive: true });
    this.db = new DatabaseSync(file);
    this.db.exec(`
      PRAGMA journal_mode = WAL;
      PRAGMA foreign_keys = ON;
      CREATE TABLE IF NOT EXISTS worlds (
        code TEXT PRIMARY KEY,
        layout TEXT NOT NULL,          -- the generated labyrinth itself, not its seed, so that
        created INTEGER NOT NULL       -- later changes to the generator never move saved walls
      );
      CREATE TABLE IF NOT EXISTS players (
        id INTEGER PRIMARY KEY,
        world TEXT NOT NULL REFERENCES worlds(code) ON DELETE CASCADE,
        key_hash TEXT NOT NULL,
        look TEXT NOT NULL,
        entry INTEGER NOT NULL,
        x REAL NOT NULL, z REAL NOT NULL, yaw REAL NOT NULL,
        known BLOB NOT NULL,           -- one byte per cell
        found TEXT NOT NULL,           -- item ids
        doors TEXT NOT NULL,           -- secret doors this explorer has noticed
        last_seen INTEGER NOT NULL,
        UNIQUE (world, key_hash)
      );`);
    const p = (sql) => this.db.prepare(sql);
    this.q = {
      addWorld: p('INSERT INTO worlds (code, layout, created) VALUES (?, ?, ?)'),
      getWorld: p('SELECT layout FROM worlds WHERE code = ?'),
      countPlayers: p('SELECT COUNT(*) AS n FROM players WHERE world = ?'),
      looks: p('SELECT look FROM players WHERE world = ?'),
      addPlayer: p(`INSERT INTO players (world, key_hash, look, entry, x, z, yaw, known, found, doors, last_seen)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`),
      getPlayer: p('SELECT * FROM players WHERE world = ? AND key_hash = ?'),
      savePlayer: p('UPDATE players SET x = ?, z = ?, yaw = ?, known = ?, found = ?, doors = ?, last_seen = ? WHERE id = ?'),
    };
  }

  addWorld(code, layout) { this.q.addWorld.run(code, JSON.stringify(layout), Date.now()); }

  getWorld(code) {
    const row = this.q.getWorld.get(code);
    return row ? JSON.parse(row.layout) : null;
  }

  countPlayers(code) { return this.q.countPlayers.get(code).n; }

  looks(code) { return this.q.looks.all(code).map((r) => JSON.parse(r.look)); }

  addPlayer(world, keyHash, p) {
    const r = this.q.addPlayer.run(world, keyHash, JSON.stringify(p.look), p.entry, p.x, p.z, p.yaw,
      p.known, JSON.stringify([...p.found]), JSON.stringify([...p.doors]), Date.now());
    return Number(r.lastInsertRowid);
  }

  getPlayer(world, keyHash) {
    const r = this.q.getPlayer.get(world, keyHash);
    return r ? {
      id: r.id, look: JSON.parse(r.look), entry: r.entry, x: r.x, z: r.z, yaw: r.yaw,
      known: new Uint8Array(r.known), found: new Set(JSON.parse(r.found)), doors: new Set(JSON.parse(r.doors)),
    } : null;
  }

  savePlayer(p) {
    this.q.savePlayer.run(p.x, p.z, p.yaw, p.known, JSON.stringify([...p.found]), JSON.stringify([...p.doors]), Date.now(), p.id);
  }

  close() { this.db.close(); }
}
