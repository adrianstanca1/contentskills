import assert from 'node:assert/strict';
import {mkdtemp, mkdir, rm, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import test from 'node:test';
import {buildPost, httpError, main, parseArgs, resolveVideo} from './publish-blotato.mjs';

const base = {accountId: 'acct-1', title: 'A history short', description: 'A description', mediaUrl: 'https://media.example/video.mp4'};

test('uploads are private by default and use the free slot', () => {
  const post = buildPost(base);
  assert.equal(post.post.target.privacyStatus, 'private');
  assert.equal(post.useNextFreeSlot, true);
  assert.equal(post.post.target.shouldNotifySubscribers, false);
});

test('public publishing needs the exact confirmation and drops the free slot', () => {
  assert.throws(() => parseArgs(['--project', 'demo', '--public']), /PUBLISH/);
  assert.throws(() => parseArgs(['--project', 'demo', '--public', '--confirm', 'yes']), /PUBLISH/);
  const {wantPublic} = parseArgs(['--project', 'demo', '--public', '--confirm', 'PUBLISH']);
  const post = buildPost({...base, wantPublic});
  assert.equal(post.post.target.privacyStatus, 'public');
  assert.equal('useNextFreeSlot' in post, false);
});

test('project and video paths cannot escape their directories', () => {
  assert.throws(() => parseArgs(['--project', '../etc']), /project/i);
  assert.throws(() => resolveVideo('/repo', 'demo', '../../secret.mp4'), /escapes|invalid/i);
  assert.throws(() => resolveVideo('/repo', 'demo', '/etc/passwd'), /escapes|invalid/i);
  assert.equal(resolveVideo('/repo', 'demo', 'out/cut.mp4'), '/repo/projects/demo/out/cut.mp4');
});

test('HTTP errors report status without echoing a response body or key', () => {
  const error = httpError('POST', '/posts', 401);
  assert.match(error.message, /HTTP 401/);
  assert.equal(error.message.includes('secret'), false);
});

async function fixture(t) {
  const cwd = await mkdtemp(join(tmpdir(), 'contentskills-publish-'));
  const keyFile = join(cwd, 'blotato-key');
  await writeFile(keyFile, 'test-key\n');
  await mkdir(join(cwd, 'projects', 'demo', 'out'), {recursive: true});
  await writeFile(join(cwd, 'projects', 'demo', 'publish-metadata.md'), '**Title:** `A history short`\n\n## Description\nA description\n\n**File:** out/cut.mp4\n');
  await writeFile(join(cwd, 'projects', 'demo', 'out', 'cut.mp4'), 'video-bytes');
  t.after(() => rm(cwd, {recursive: true, force: true}));
  return {cwd, keyFile};
}

async function mockFetch(calls, overrides = {}) {
  return async (url, options = {}) => {
    calls.push({url, options});
    if (overrides.accounts) return overrides.accounts;
    if (url.endsWith('/users/me/accounts')) return Response.json([{id: 'acct-1', platform: 'youtube', username: 'historicaldudes'}]);
    if (url.endsWith('/media/uploads')) return Response.json({presignedUrl: 'https://upload.example/put', publicUrl: 'https://cdn.example/video.mp4'});
    if (url === 'https://upload.example/put') return new Response(null, {status: 200});
    if (url.endsWith('/posts')) return Response.json({postSubmissionId: 'sub-1'});
    throw Error(`Unexpected URL: ${url}`);
  };
}

test('main sends the key header and posts a private payload', async t => {
  const {cwd, keyFile} = await fixture(t), calls = [], logs = [];
  await main({argv: ['--project', 'demo'], cwd, keyFile, fetchImpl: await mockFetch(calls), log: line => logs.push(line)});
  const upload = calls.find(call => call.url.endsWith('/media/uploads'));
  assert.equal(upload.options.headers['blotato-api-key'], 'test-key');
  const post = JSON.parse(calls.find(call => call.url.endsWith('/posts')).options.body);
  assert.equal(post.post.target.privacyStatus, 'private');
  assert.equal(post.useNextFreeSlot, true);
  assert.match(logs.at(-1), /"privacy": "private"/);
  assert.match(logs.at(-1), /"postSubmissionId": "sub-1"/);
});

test('main refuses an unknown --account-id before posting', async t => {
  const {cwd, keyFile} = await fixture(t), calls = [], logs = [];
  await assert.rejects(main({argv: ['--project', 'demo', '--account-id', 'wrong'], cwd, keyFile, fetchImpl: await mockFetch(calls), log: line => logs.push(line)}), /--account-id/);
  assert.equal(calls.some(call => call.url.endsWith('/posts')), false);
});

test('main does not echo an upstream error body', async t => {
  const {cwd, keyFile} = await fixture(t), calls = [];
  const failure = new Response('{"key":"super-secret"}', {status: 401});
  await assert.rejects(main({argv: ['--project', 'demo'], cwd, keyFile, fetchImpl: await mockFetch(calls, {accounts: failure}), log: () => {}}), error => {
    assert.match(error.message, /HTTP 401/);
    assert.equal(error.message.includes('super-secret'), false);
    return true;
  });
});
