import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from '../tools/serve.mjs';

test('local server serves app files and refuses dotfiles and path escapes', async () => {
  const server = createServer();
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    const status = async (p) => (await fetch(base + p)).status;
    assert.equal(await status('/'), 200);
    assert.equal(await status('/js/app.mjs'), 200);
    assert.equal(await status('/.git/config'), 404);
    assert.equal(await status('/.gitignore'), 404);
    assert.equal(await status('/%2e%2e/%2e%2e/etc/hosts'), 404);
    assert.equal(await status('/nope.html'), 404);
    const res = await fetch(`${base}/js/app.mjs`);
    assert.match(res.headers.get('content-type'), /text\/javascript/);
  } finally {
    await new Promise((r) => server.close(r));
  }
});
