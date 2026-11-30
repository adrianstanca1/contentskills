#!/usr/bin/env node
// Upload a local video to YouTube as private through Blotato's REST API.
// Reads the API key from a 0600 file; never prints it. Nothing is published publicly
// unless --public --confirm PUBLISH are both supplied.
//   node scripts/publish-blotato.mjs --project <name> [--public --confirm PUBLISH]
import {readFileSync} from 'node:fs';
import {join, resolve, sep} from 'node:path';
import {pathToFileURL} from 'node:url';

export const PROJECT = /^[a-z0-9-]{1,64}$/;
const DEFAULT_KEY_FILE = '/home/administrator/.config/opencode/secrets/blotato-api-key';
const USAGE = 'Usage: publish-blotato.mjs --project <name> [--public --confirm PUBLISH]';

/** Parse and validate the CLI before any file or network access. */
export function parseArgs(args = process.argv.slice(2)) {
  const value = (name, fallback = null) => {
    const i = args.indexOf(name);
    return i >= 0 ? args[i + 1] ?? fallback : fallback;
  };
  const project = value('--project');
  if (!project) throw Error(USAGE);
  if (!PROJECT.test(project)) throw Error('Invalid project name.');
  const wantPublic = args.includes('--public');
  if (wantPublic && value('--confirm') !== 'PUBLISH') throw Error('Public publishing requires --public --confirm PUBLISH');
  return {project, wantPublic, handle: String(value('--handle', 'Historicaldudes')).toLowerCase(), accountId: value('--account-id'), relatedVideoId: value('--related-video-id')};
}

/** A metadata video path stays inside its project directory: no absolute paths or `..`. */
export function resolveVideo(cwd, project, video) {
  if (typeof video !== 'string' || !video || video.startsWith('/') || video.includes('\\') || /(^|\/)\.\.(\/|$)/.test(video)) throw Error('Invalid video path in publish metadata.');
  const base = resolve(cwd, 'projects', project), file = resolve(base, video);
  if (file !== base && !file.startsWith(base + sep)) throw Error('Video path escapes the project directory.');
  return file;
}

/** Private is the default; only an explicit confirmation may make a post public. */
export function buildPost({accountId, title, description, mediaUrl, wantPublic = false, relatedVideoId = null}) {
  const target = {targetType: 'youtube', title, privacyStatus: wantPublic ? 'public' : 'private', shouldNotifySubscribers: false, ...(relatedVideoId ? {relatedVideoId} : {})};
  return {post: {accountId, content: {platform: 'youtube', text: description, mediaUrls: [mediaUrl]}, target}, ...(wantPublic ? {} : {useNextFreeSlot: true})};
}

/** Never echo an upstream body: it can carry credentials or a presigned URL. */
export function httpError(method, path, status) {
  return Error(`${method} ${path} -> HTTP ${status}`);
}

export async function main({argv = process.argv.slice(2), fetchImpl = globalThis.fetch, readFile = readFileSync, keyFile = process.env.BLOTATO_KEY_FILE || DEFAULT_KEY_FILE, cwd = process.cwd(), log = console.log} = {}) {
  const {project, wantPublic, handle, accountId, relatedVideoId} = parseArgs(argv);
  let key;
  try { key = String(readFile(keyFile, 'utf8')).trim(); } catch { throw Error(`No API key file at ${keyFile}`); }
  if (!key) throw Error(`API key file ${keyFile} is empty`);

  const base = 'https://backend.blotato.com/v2';
  const headers = {'Content-Type': 'application/json', 'blotato-api-key': key};
  const api = async (path, options = {}) => {
    const response = await fetchImpl(base + path, {...options, headers: {...headers, ...(options.headers ?? {})}});
    if (!response.ok) throw httpError(options.method ?? 'GET', path, response.status);
    return response.json();
  };

  const metadataPath = join(cwd, 'projects', project, 'publish-metadata.md');
  const md = String(readFile(metadataPath, 'utf8'));
  const title = md.match(/\*\*Title:\*\*\s*`([^`]+)`/)?.[1];
  const description = md.split('## Description')[1]?.split('\n## ')[0]?.trim();
  if (!title || !description) throw Error(`Could not parse title/description from ${metadataPath}`);
  const videoPath = resolveVideo(cwd, project, md.match(/\*\*File:\*\*\s*([^\s]+)/)?.[1] ?? 'out/cut.mp4');

  const accounts = await api('/users/me/accounts');
  const all = Array.isArray(accounts) ? accounts : accounts.items ?? accounts.accounts ?? [];
  const found = all.filter(a => String(a.platform).toLowerCase() === 'youtube' && String(a.username ?? a.name ?? '').toLowerCase().includes(handle));
  if (!found.length) throw Error(`No YouTube account matching "${handle}" in Blotato. Available: ${all.map(a => `${a.platform}:${a.username ?? a.name}`).join(', ')}`);
  const account = accountId ? found.find(a => a.id === accountId) : found[0];
  if (accountId && !account) throw Error(`No matching YouTube account for --account-id ${accountId}.`);
  if (found.length > 1 && !accountId) log(`Multiple matches; using ${account.username ?? account.name} (${account.id}). Pass --account-id to choose.`);

  const upload = await api('/media/uploads', {method: 'POST', body: JSON.stringify({filename: videoPath.split(sep).at(-1)})});
  const put = await fetchImpl(upload.presignedUrl, {method: 'PUT', headers: {'Content-Type': 'video/mp4'}, body: readFile(videoPath)});
  if (!put.ok) throw Error(`Media upload failed: HTTP ${put.status}`);

  const post = buildPost({accountId: account.id, title, description, mediaUrl: upload.publicUrl, wantPublic, relatedVideoId});
  const result = await api('/posts', {method: 'POST', body: JSON.stringify(post)});
  log(JSON.stringify({account: account.username ?? account.name, title, privacy: post.post.target.privacyStatus, postSubmissionId: result.postSubmissionId ?? result.id ?? null}, null, 2));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch(error => { console.error(error.message); process.exitCode = 1; });
}
