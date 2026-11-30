import assert from 'node:assert/strict';
import test from 'node:test';

// Configure before serve.mjs creates the agent; restore the real fetch for local HTTP.
process.env.CONTENTSKILLS_AGENT_API_KEY = 'test-key-not-in-responses';
process.env.CONTENTSKILLS_AGENT_FREE_TIER_ONLY = '1';
const realFetch = globalThis.fetch;
let modelCalls = 0;
globalThis.fetch = async (url, options) => {
  if (String(url).startsWith('http://127.0.0.1:')) return realFetch(url, options);
  modelCalls++;
  return Response.json({choices: [{message: {content: 'Hello from the assistant.'}}]});
};
const {start} = await import('./serve.mjs');

let server, base;
test.before(async () => {
  const started = await start(0);
  server = started.server;
  base = `http://127.0.0.1:${started.port}`;
});
test.after(async () => {
  globalThis.fetch = realFetch;
  if (server) await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
});

const ask = (message = 'hi', headers = {}) => fetch(`${base}/api/agent`, {
  method: 'POST',
  headers: {'Content-Type': 'application/json', ...headers},
  body: JSON.stringify({message}),
});

test('status reports configuration without exposing the key', async () => {
  const response = await fetch(`${base}/api/agent`);
  assert.equal(response.status, 200);
  const status = await response.json();
  assert.equal(status.configured, true);
  assert.equal(status.freeTierOnly, true);
  assert.equal(JSON.stringify(status).includes('test-key-not-in-responses'), false);
});

test('a same-origin chat reaches the model and returns text', async () => {
  const before = modelCalls;
  const response = await ask();
  assert.equal(response.status, 200);
  const data = await response.json();
  assert.equal(data.reply, 'Hello from the assistant.');
  assert.deepEqual(data.actions, []);
  assert.equal(modelCalls, before + 1);
});

test('a foreign origin cannot use the assistant', async () => {
  const response = await ask('hi', {Origin: 'https://evil.example'});
  assert.equal(response.status, 403);
});

test('a client is limited to twelve requests per minute', async () => {
  let limited = false;
  for (let i = 0; i < 13; i++) {
    const response = await ask('hi');
    if (response.status === 429) { limited = true; break; }
    assert.equal(response.status, 200);
  }
  assert.equal(limited, true);
});
