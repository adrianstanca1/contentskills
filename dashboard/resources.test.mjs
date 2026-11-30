import assert from 'node:assert/strict';
import test from 'node:test';
import {start} from './serve.mjs';

let server, base;
test.before(async () => {
  const started = await start(0);
  server = started.server;
  base = `http://127.0.0.1:${started.port}`;
});
test.after(async () => {
  if (server) await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
});

test('catalog lists repository-backed skills, plugins, themes, templates and video resources', async () => {
  const response = await fetch(`${base}/api/resources`);
  assert.equal(response.status, 200);
  const catalog = await response.json();
  assert.deepEqual(Object.keys(catalog).sort(), ['plugins', 'skills', 'templates', 'themes', 'video']);
  assert.equal(catalog.skills.length, 11);
  assert.equal(catalog.plugins.length, 3);
  assert.ok(catalog.themes.length >= 1);
  assert.ok(catalog.templates.length >= 1);
  assert.ok(catalog.video.length >= 1);
  for (const items of Object.values(catalog)) {
    for (const item of items) {
      assert.equal(typeof item.id, 'string');
      assert.equal(typeof item.name, 'string');
      assert.equal(typeof item.description, 'string');
      assert.match(item.href, /^\/(api|dashboard|library)\//);
    }
  }
});

test('skill details are read-only and returned as JSON text', async () => {
  const response = await fetch(`${base}/api/resources/skills/content-coach`);
  assert.equal(response.status, 200);
  assert.match(response.headers.get('content-type'), /application\/json/);
  const detail = await response.json();
  assert.equal(detail.id, 'content-coach');
  assert.match(detail.content, /^---\nname: content-coach/m);
});

test('resource detail routes reject unknown types and identifiers', async () => {
  assert.equal((await fetch(`${base}/api/resources/secrets/unknown`)).status, 404);
  assert.equal((await fetch(`${base}/api/resources/skills/../AGENTS.md`)).status, 404);
});
