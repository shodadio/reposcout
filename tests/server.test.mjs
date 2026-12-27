import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const server = require('../server.js');

function request(port, path) {
  return new Promise(function (resolve, reject) {
    const req = http.get({ host: '127.0.0.1', port: port, path: path }, function (res) {
      res.resume();
      res.on('end', function () { resolve(res.statusCode); });
    });
    req.on('error', reject);
  });
}

test('preview server serves app files and blocks extra and hidden files', async function (t) {
  await new Promise(function (resolve) { server.listen(0, '127.0.0.1', resolve); });
  t.after(function () { return new Promise(function (resolve) { server.close(resolve); }); });
  const port = server.address().port;

  assert.equal(await request(port, '/'), 200);
  assert.equal(await request(port, '/app.js'), 200);
  assert.equal(await request(port, '/feed/latest.json'), 200);
  assert.equal(await request(port, '/favicon.png'), 200);
  assert.equal(await request(port, '/apple-touch-icon.png'), 200);
  assert.equal(await request(port, '/src/haptics.js'), 200);
  assert.equal(await request(port, '/package.json'), 404);
  assert.equal(await request(port, '/tests/core.test.mjs'), 404);
  assert.equal(await request(port, '/.git/config'), 403);
  assert.equal(await request(port, '/%00'), 400);
});
