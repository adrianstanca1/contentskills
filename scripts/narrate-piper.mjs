#!/usr/bin/env node
// Narrate a ContentSkills storyboard with the open-source Piper TTS, then transcribe
// locally with faster-whisper so the result is a drop-in voice.json with word timings.
//   node scripts/narrate-piper.mjs <project> [--out voice-piper]
// Copy <project>/voice-piper/voice.json over <project>/voice/voice.json to use it,
// and set the storyboard's voice.provider to "recorded" so Kokoro does not regenerate it.
import {spawnSync} from 'node:child_process';
import {mkdirSync, readFileSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';

const NAME = /^[a-z0-9][a-z0-9-]{0,63}$/;
const project = process.argv[2];
const outName = process.argv.includes('--out') ? process.argv[process.argv.indexOf('--out') + 1] : 'voice-piper';
if (!project) throw Error('Usage: narrate-piper.mjs <project> [--out voice-piper]');
if (!NAME.test(project) || !NAME.test(outName ?? '')) throw Error('Project and output names must be plain folder names (a-z, 0-9, -).');
const root = process.cwd();
const base = join(root, 'projects', project);
const sb = JSON.parse(readFileSync(join(base, 'storyboard.json'), 'utf8'));
const home = process.env.HOME ?? '';
const piper = process.env.PIPER_BIN || join(home, '.local/bin/piper');
const model = process.env.PIPER_MODEL || join(home, '.local/share/piper-voices/en_US-lessac-medium.onnx');
const transcriber = join(root, '.tools/venv-transcribe/bin/python');
const transcribe = join(root, 'pipeline/transcribe.py');
const models = join(root, '.tools/transcribe-models');
const out = join(base, outName);
mkdirSync(out, {recursive: true});

const run = (cmd, args, extra = {}) => {
  const r = spawnSync(cmd, args, {stdio: ['pipe', 'pipe', 'pipe'], ...extra});
  if (r.status !== 0) throw Error(`${cmd} failed: ${r.stderr?.toString().slice(-800) ?? r.status}`);
  return r;
};
const duration = file => {
  const r = spawnSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', file], {encoding: 'utf8'});
  return Number(r.stdout.trim());
};

const shots = {};
for (const shot of sb.shots) {
  const text = (shot.narration ?? '').trim();
  if (!text) continue;
  const wav = join(out, `${shot.id}.wav`);
  run(piper, ['--model', model, '--output_file', wav], {input: text});
  const cache = join(out, `${shot.id}.json`);
  run(transcriber, [transcribe, wav, cache, models, '--clean']);
  const heard = JSON.parse(readFileSync(cache, 'utf8'));
  const words = heard.words.map(w => ({text: w.text, start: w.start, end: w.end}));
  const dur = duration(wav);
  shots[shot.id] = {text, file: `${shot.id}.wav`, duration: Number(dur.toFixed(3)), timing: 'piper+whisper', words};
  console.log(`${shot.id}: ${dur.toFixed(2)}s, ${words.length} words`);
}
writeFileSync(join(out, 'voice.json'), JSON.stringify({provider: 'piper', voice: model.split(/[\\/]/).at(-1).replace(/\.onnx$/, ''), speed: 1.0, shots}, null, 2) + '\n');
console.log(`Wrote ${join(out, 'voice.json')}`);
