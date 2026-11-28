'use strict';

const fs = require('fs');
const path = require('path');
const { DatabaseSync } = require('node:sqlite');

const DB_PATH = process.env.DB_PATH || path.join(__dirname, 'data', 'links.db');
fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });

const db = new DatabaseSync(DB_PATH);
db.exec('PRAGMA journal_mode = WAL');
db.exec('PRAGMA foreign_keys = ON');

db.exec(`
  CREATE TABLE IF NOT EXISTS links (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    code       TEXT NOT NULL UNIQUE,
    url        TEXT NOT NULL,
    clicks     INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS clicks (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    link_id    INTEGER NOT NULL REFERENCES links(id) ON DELETE CASCADE,
    clicked_at TEXT NOT NULL DEFAULT (datetime('now')),
    referrer   TEXT
  );

  CREATE INDEX IF NOT EXISTS idx_clicks_link_date ON clicks (link_id, clicked_at);
`);

const stmts = {
  insertLink: db.prepare('INSERT INTO links (code, url) VALUES (?, ?)'),
  findByCode: db.prepare('SELECT * FROM links WHERE code = ?'),
  bumpClicks: db.prepare('UPDATE links SET clicks = clicks + 1 WHERE id = ?'),
  insertClick: db.prepare('INSERT INTO clicks (link_id, referrer) VALUES (?, ?)'),
  daily: db.prepare(`
    SELECT date(clicked_at) AS day, COUNT(*) AS total
    FROM clicks
    WHERE link_id = ? AND clicked_at >= datetime('now', '-6 days', 'start of day')
    GROUP BY day
    ORDER BY day
  `),
};

function createLink(code, url) {
  stmts.insertLink.run(code, url);
  return stmts.findByCode.get(code);
}

function getLink(code) {
  return stmts.findByCode.get(code);
}

function getLinks(codes) {
  if (!codes.length) return [];
  const marks = codes.map(() => '?').join(',');
  return db
    .prepare(`SELECT * FROM links WHERE code IN (${marks}) ORDER BY created_at DESC, id DESC`)
    .all(...codes);
}

// Registra o clique e incrementa o contador na mesma transação.
function registerClick(linkId, referrer) {
  db.exec('BEGIN');
  try {
    stmts.bumpClicks.run(linkId);
    stmts.insertClick.run(linkId, referrer);
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

// Cliques dos últimos 7 dias, incluindo dias sem nenhum clique.
function getDailyClicks(linkId) {
  const rows = new Map(stmts.daily.all(linkId).map((r) => [r.day, r.total]));
  const result = [];
  for (let i = 6; i >= 0; i--) {
    const d = new Date();
    d.setUTCDate(d.getUTCDate() - i);
    const day = d.toISOString().slice(0, 10);
    result.push({ day, total: rows.get(day) || 0 });
  }
  return result;
}

module.exports = { db, createLink, getLink, getLinks, registerClick, getDailyClicks };
