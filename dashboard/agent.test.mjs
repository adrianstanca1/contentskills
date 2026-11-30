import assert from 'node:assert/strict';
import {mkdtemp, mkdir, readFile, rm, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import test from 'node:test';
import {createAgent} from './agent.mjs';

const response = (message, tool_calls) => ({choices: [{message: {content: message, tool_calls}}]});

async function fixture(t, upstream, agentOptions = {}) {
  const root = await mkdtemp(join(tmpdir(), 'contentskills-agent-'));
  await mkdir(join(root, 'projects', 'demo'), {recursive: true});
  await mkdir(join(root, 'library'), {recursive: true});
  await writeFile(join(root, 'projects', 'demo', 'storyboard.json'), JSON.stringify({title: 'Demo', theme: 'minimal', shots: []}));
  await writeFile(join(root, 'library', 'unused'), '');
  t.after(() => rm(root, {recursive: true, force: true}));
  const agent = createAgent({root, fetchImpl: upstream, model: 'gemini-3.8-flash', apiKey: 'test-key', freeTierOnly: true, ...agentOptions});
  t.after(() => agent.close());
  return {agent, root};
}

test('chat is bounded, project-scoped and cannot render, approve, pay, or publish', async t => {
  let captured, calls = 0;
  const toolCall = {id: 'read-1', type: 'function', function: {name: 'read_project', arguments: '{"project":"demo"}'}};
  const {agent, root} = await fixture(t, async (_url, options) => {
    captured = JSON.parse(options.body);
    return Response.json(calls++ === 0 ? response('I will inspect the storyboard.', [toolCall]) : response('The storyboard draft is ready for your review.'));
  });
  await writeFile(join(root, 'projects', 'demo', 'storyboard.json'), JSON.stringify({title: 'Demo', theme: 'minimal', shots: []}));
  await writeFile(join(root, 'projects', 'demo', 'review.json'), JSON.stringify({marks: []}));

  const out = await agent.chat({message: 'Please check this draft', project: 'demo', history: []});
  assert.equal(calls, 2);
  assert.equal(out.reply, 'The storyboard draft is ready for your review.');
  assert.equal(out.actions[0].tool, 'read_project');
  assert.equal(JSON.parse(captured.messages.at(-1).content).title, 'Demo');
  assert.equal(out.actions.some(action => /make|approve|publish|pay|shell/i.test(action.tool)), false);
});

test('only a valid, existing project can be selected', async t => {
  const {agent} = await fixture(t, async () => Response.json(response('Should not be called.')));
  await assert.rejects(agent.chat({message: 'hi', project: '../etc/passwd'}), /project/i);
  await assert.rejects(agent.chat({message: 'hi', project: 'missing'}), /project/i);
});

test('tool arguments are schema-validated before dispatch', async t => {
  const call = {id: 'read-1', type: 'function', function: {name: 'read_project', arguments: '{"project":"../etc"}'}};
  const {agent} = await fixture(t, async () => Response.json(response('Check.', [call])));
  await assert.rejects(agent.chat({message: 'check', project: 'demo'}), /project/i);
});

test('cloud access stays disabled until a key and free-tier-only confirmation are set', async t => {
  let requests = 0;
  const {agent} = await fixture(t, async () => {
    requests++;
    return Response.json(response('Must not reach the network.'));
  }, {apiKey: '', freeTierOnly: false});

  assert.deepEqual(agent.status(), {provider: 'Google Gemini API', model: 'gemini-3.8-flash', configured: false, freeTierOnly: false, fallback: 'none'});
  await assert.rejects(agent.chat({message: 'hello', project: 'demo'}), /free-tier configuration/i);
  assert.equal(requests, 0);
});

test('a key without free-tier confirmation is reported as not configured', async t => {
  const {agent} = await fixture(t, async () => Response.json(response('Must not reach the network.')), {freeTierOnly: false});
  assert.equal(agent.status().configured, false);
});

test('OpenAI-style model ids and free-tier hosts are accepted', async t => {
  let captured;
  const {agent} = await fixture(t, async (url, options) => {
    captured = {url, options};
    return Response.json(response('Connected.'));
  }, {model: 'nous/welcome', url: 'https://welcome-api.nousresearch.com/v1/chat/completions', apiKey: 'test-secret'});

  const out = await agent.chat({message: 'hello', project: 'demo'});

  assert.equal(out.reply, 'Connected.');
  assert.equal(JSON.parse(captured.options.body).model, 'nous/welcome');
  assert.deepEqual(agent.status(), {provider: 'welcome-api.nousresearch.com', model: 'nous/welcome', configured: true, freeTierOnly: true, fallback: 'none'});
});

test('model requests use the configured remote endpoint and credentials', async t => {
  let captured;
  const {agent} = await fixture(t, async (url, options) => {
    captured = {url, options};
    return Response.json(response('Connected.'));
  }, {url: 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions', apiKey: 'test-secret'});

  const out = await agent.chat({message: 'hello', project: 'demo'});

  assert.equal(out.reply, 'Connected.');
  assert.equal(captured.url, 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions');
  assert.equal(captured.options.headers.authorization, 'Bearer test-secret');
  assert.equal(captured.options.body.includes('test-secret'), false);
});

