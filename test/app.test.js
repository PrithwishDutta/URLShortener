const test = require('node:test');
const assert = require('node:assert');
const { createApp } = require('../server');

test('shorten, redirect, analytics, QR, auth and delete', async (t) => {
  const app = createApp({ dbFile: ':memory:', password: 'secret' });
  const server = app.listen(0, '127.0.0.1');
  await new Promise((r) => server.once('listening', r));
  t.after(() => server.close());
  const base = `http://127.0.0.1:${server.address().port}`;
  const call = (path, opts = {}) => fetch(base + path, {
    redirect: 'manual',
    ...opts,
    headers: { 'content-type': 'application/json', 'x-admin-password': 'secret', ...opts.headers },
  });
  const create = (body) => call('/api/links', { method: 'POST', body: JSON.stringify(body) });

  assert.equal((await call('/api/links', { headers: { 'x-admin-password': '' } })).status, 401);
  assert.equal((await create({ url: 'javascript:alert(1)' })).status, 400);
  assert.equal((await create({ url: 'https://example.com', alias: 'api' })).status, 400);

  const made = await create({ url: 'https://example.com/long/path', alias: 'demo' });
  assert.equal(made.status, 201);
  assert.equal((await made.json()).shortUrl, `${base}/demo`);
  assert.equal((await create({ url: 'https://example.com', alias: 'demo' })).status, 409);

  const phone = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Safari/604.1';
  const hit = await call('/demo?qr', { headers: { 'user-agent': phone, referer: 'https://news.example.org/x' } });
  assert.equal(hit.status, 302);
  assert.equal(hit.headers.get('location'), 'https://example.com/long/path');
  await call('/demo', { headers: { 'user-agent': 'Googlebot' } });

  const stats = await (await call('/api/links/demo/stats?days=7')).json();
  assert.equal(stats.total, 1);
  assert.equal(stats.bots, 1);
  assert.equal(stats.daily.length, 7);
  assert.equal(stats.referrers[0].name, 'news.example.org');
  assert.equal(stats.devices[0].name, 'Mobile');
  assert.equal(stats.sources[0].name, 'QR scan');

  assert.equal((await call('/api/links/demo/qr')).headers.get('content-type'), 'image/png');
  assert.match(await (await call('/api/links/demo/qr?format=svg')).text(), /^<svg/);

  app.locals.db.prepare('UPDATE links SET expires_at = 1 WHERE code = ?').run('demo');
  assert.equal((await call('/demo')).status, 410);
  assert.equal((await call('/api/links/demo', { method: 'DELETE' })).status, 204);
  assert.equal((await call('/demo')).status, 404);
});
