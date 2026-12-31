const path = require('node:path');
const crypto = require('node:crypto');
const express = require('express');
const QRCode = require('qrcode');
const { openDb } = require('./db');

// Paths the app itself uses, so they cannot be taken as aliases.
const RESERVED = new Set(['api', 'index.html', 'app.js', 'style.css', 'favicon.ico', 'robots.txt']);
const ALIAS = /^[A-Za-z0-9_-]{3,32}$/;
const ALPHABET = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';

const randomCode = (n = 6) =>
  Array.from({ length: n }, () => ALPHABET[crypto.randomInt(ALPHABET.length)]).join('');

function parseUserAgent(ua = '') {
  const pick = (rules) => (rules.find(([re]) => re.test(ua)) || [null, 'Other'])[1];
  const bot = /bot|crawl|spider|preview|facebookexternalhit|slurp|curl|wget/i.test(ua);
  return {
    browser: bot ? 'Bot' : pick([
      [/Edg(e|A|iOS)?\//, 'Edge'], [/OPR\/|Opera/, 'Opera'], [/SamsungBrowser/, 'Samsung'],
      [/Firefox\/|FxiOS/, 'Firefox'], [/Chrome\/|CriOS/, 'Chrome'], [/Safari\//, 'Safari'],
    ]),
    os: pick([
      [/Android/, 'Android'], [/iPhone|iPad|iPod/, 'iOS'], [/Windows/, 'Windows'],
      [/Mac OS X/, 'macOS'], [/Linux/, 'Linux'],
    ]),
    device: bot ? 'Bot' : /iPad|Tablet/.test(ua) ? 'Tablet' : /Mobi|iPhone|Android/.test(ua) ? 'Mobile' : 'Desktop',
  };
}

function referrerHost(header) {
  try { return new URL(header).hostname || 'Direct'; } catch { return 'Direct'; }
}

function createApp({ dbFile, password = '', baseUrl = '', trustProxy = false } = {}) {
  const db = openDb(dbFile || path.join(__dirname, 'data', 'links.db'));
  const app = express();
  app.disable('x-powered-by');
  if (trustProxy) app.set('trust proxy', 1);
  app.use(express.json({ limit: '10kb' }));
  app.use((req, res, next) => {
    res.set('X-Content-Type-Options', 'nosniff');
    res.set('X-Frame-Options', 'DENY');
    next();
  });

  const base = (req) => (baseUrl || `${req.protocol}://${req.get('host')}`).replace(/\/+$/, '');
  const findLink = (code) => db.prepare('SELECT * FROM links WHERE code = ?').get(code);
  const present = (req, link) => ({
    code: link.code,
    url: link.url,
    shortUrl: `${base(req)}/${link.code}`,
    createdAt: link.created_at,
    expiresAt: link.expires_at,
    clicks: link.clicks ?? 0,
  });

  // --- API (password protected when ADMIN_PASSWORD is set) ---
  const api = express.Router();
  const digest = (s) => crypto.createHash('sha256').update(s).digest();
  const failures = new Map(); // ip -> { count, resetAt }

  api.use((req, res, next) => {
    if (!password) return next();
    const now = Date.now();
    let f = failures.get(req.ip);
    if (f && f.resetAt < now) { failures.delete(req.ip); f = undefined; }
    if (f && f.count >= 10) return res.status(429).json({ error: 'Too many wrong passwords. Try again later.' });
    const given = req.get('x-admin-password') || '';
    if (crypto.timingSafeEqual(digest(given), digest(password))) return next();
    if (given) failures.set(req.ip, { count: (f?.count || 0) + 1, resetAt: f?.resetAt || now + 15 * 60_000 });
    res.status(401).json({ error: 'Password required' });
  });

  api.post('/links', (req, res) => {
    const { url, alias, expiresInDays } = req.body || {};
    let target;
    try { target = new URL(String(url).trim()); } catch { /* handled below */ }
    if (!target || !['http:', 'https:'].includes(target.protocol) || target.href.length > 2048) {
      return res.status(400).json({ error: 'Enter a full http:// or https:// URL (max 2048 characters).' });
    }
    if (target.host === new URL(base(req)).host) {
      return res.status(400).json({ error: 'That link already points to this shortener.' });
    }

    let days = null;
    if (expiresInDays !== undefined && expiresInDays !== null && expiresInDays !== '') {
      days = Number(expiresInDays);
      if (!(days > 0 && days <= 3650)) return res.status(400).json({ error: 'Expiry must be between 1 and 3650 days.' });
    }

    let code = String(alias || '').trim();
    if (code) {
      if (!ALIAS.test(code) || RESERVED.has(code.toLowerCase())) {
        return res.status(400).json({ error: 'Alias must be 3-32 letters, numbers, - or _ and not a reserved word.' });
      }
      if (findLink(code)) return res.status(409).json({ error: 'That alias is already taken.' });
    } else {
      do code = randomCode(); while (findLink(code));
    }

    const now = Date.now();
    db.prepare('INSERT INTO links (code, url, created_at, expires_at) VALUES (?, ?, ?, ?)')
      .run(code, target.href, now, days ? now + days * 86_400_000 : null);
    res.status(201).json(present(req, findLink(code)));
  });

  api.get('/links', (req, res) => {
    const rows = db.prepare(`
      SELECT l.*, COUNT(c.id) AS clicks FROM links l
      LEFT JOIN clicks c ON c.code = l.code AND c.device != 'Bot'
      GROUP BY l.code ORDER BY l.created_at DESC
    `).all();
    res.json(rows.map((r) => present(req, r)));
  });

  api.get('/links/:code/stats', (req, res) => {
    const link = findLink(req.params.code);
    if (!link) return res.status(404).json({ error: 'Link not found' });
    const days = Math.min(Math.max(parseInt(req.query.days, 10) || 30, 1), 365);
    const today = Math.floor(Date.now() / 86_400_000);
    const since = (today - days + 1) * 86_400_000;
    const where = "code = ? AND at >= ? AND device != 'Bot'";

    const perDay = new Map(db.prepare(
      `SELECT at / 86400000 AS day, COUNT(*) AS n FROM clicks WHERE ${where} GROUP BY day`
    ).all(link.code, since).map((r) => [r.day, r.n]));
    const daily = Array.from({ length: days }, (_, i) => {
      const day = today - days + 1 + i;
      return { date: new Date(day * 86_400_000).toISOString().slice(0, 10), clicks: perDay.get(day) || 0 };
    });
    const group = (column) => db.prepare(
      `SELECT ${column} AS name, COUNT(*) AS clicks FROM clicks WHERE ${where} GROUP BY ${column} ORDER BY clicks DESC LIMIT 8`
    ).all(link.code, since);
    const total = daily.reduce((sum, d) => sum + d.clicks, 0);
    const bots = db.prepare("SELECT COUNT(*) AS n FROM clicks WHERE code = ? AND at >= ? AND device = 'Bot'")
      .get(link.code, since).n;

    res.json({
      ...present(req, { ...link, clicks: total }),
      days, total, bots, daily,
      referrers: group('referrer'),
      browsers: group('browser'),
      systems: group('os'),
      devices: group('device'),
      sources: group('source'),
    });
  });

  api.get('/links/:code/qr', async (req, res, next) => {
    try {
      const link = findLink(req.params.code);
      if (!link) return res.status(404).json({ error: 'Link not found' });
      // The ?qr marker lets analytics tell scans apart from ordinary clicks.
      const text = `${base(req)}/${link.code}?qr`;
      if (req.query.format === 'svg') {
        return res.type('image/svg+xml').send(await QRCode.toString(text, { type: 'svg', margin: 2 }));
      }
      res.type('png').send(await QRCode.toBuffer(text, { width: 600, margin: 2 }));
    } catch (err) { next(err); }
  });

  api.delete('/links/:code', (req, res) => {
    const { changes } = db.prepare('DELETE FROM links WHERE code = ?').run(req.params.code);
    changes ? res.status(204).end() : res.status(404).json({ error: 'Link not found' });
  });

  app.use('/api', api);
  app.use(express.static(path.join(__dirname, 'public')));

  // --- Redirect ---
  app.get('/:code', (req, res) => {
    const link = findLink(req.params.code);
    if (!link) return res.status(404).type('text').send('This short link does not exist.');
    if (link.expires_at && link.expires_at < Date.now()) {
      return res.status(410).type('text').send('This short link has expired.');
    }
    if (req.method === 'GET') {
      const ua = parseUserAgent(req.get('user-agent'));
      db.prepare('INSERT INTO clicks (code, at, referrer, browser, os, device, source) VALUES (?, ?, ?, ?, ?, ?, ?)')
        .run(link.code, Date.now(), referrerHost(req.get('referer')), ua.browser, ua.os, ua.device,
          'qr' in req.query ? 'QR scan' : 'Link');
    }
    // 302 + no-store so every visit reaches the server and gets counted.
    res.set('Cache-Control', 'no-store').redirect(302, link.url);
  });

  app.use((err, req, res, next) => {
    const status = err.status || 500;
    if (status === 500) console.error(err);
    res.status(status).json({ error: status === 500 ? 'Server error' : 'Bad request' });
  });

  app.locals.db = db;
  return app;
}

if (require.main === module) {
  const password = process.env.ADMIN_PASSWORD || '';
  const port = Number(process.env.PORT) || 3000;
  // Without a password, only accept connections from this computer.
  const host = password ? '0.0.0.0' : '127.0.0.1';
  createApp({
    password,
    dbFile: process.env.DB_FILE,
    baseUrl: process.env.BASE_URL,
    trustProxy: process.env.TRUST_PROXY === '1',
  }).listen(port, host, () => {
    console.log(`URL shortener running at http://localhost:${port}`);
    if (!password) console.log('No ADMIN_PASSWORD set: local access only.');
  });
}

module.exports = { createApp };
