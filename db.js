const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');

function openDb(file) {
  if (file !== ':memory:') fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;
    CREATE TABLE IF NOT EXISTS links (
      code       TEXT PRIMARY KEY,
      url        TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      expires_at INTEGER
    );
    CREATE TABLE IF NOT EXISTS clicks (
      id       INTEGER PRIMARY KEY,
      code     TEXT NOT NULL REFERENCES links(code) ON DELETE CASCADE,
      at       INTEGER NOT NULL,
      referrer TEXT NOT NULL,
      browser  TEXT NOT NULL,
      os       TEXT NOT NULL,
      device   TEXT NOT NULL,
      source   TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS clicks_code_at ON clicks(code, at);
  `);
  return db;
}

module.exports = { openDb };
