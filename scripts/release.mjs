// The release job's steps, after the gate (release-gate.mjs). Plain `gh api` calls, no release
// action.
//
//   node scripts/release.mjs sums      prints, for each archive in dist/, its name, bytes and SHA-256
//                                      (one block, JSON, for MOSS's lock file); checks the file list;
//                                      writes the SHA256SUMS file to meta/. A run without a release
//                                      stops here.
//   node scripts/release.mjs draft     the draft pre-release, with the notes, the five archives and
//                                      SHA256SUMS; writes its id to the step's outputs (`id`) at once
//   node scripts/release.mjs files     downloads every file of the draft back and compares its
//                                      SHA-256 with what was built
//   node scripts/release.mjs publish   reads the tag again (it must still not exist), then publishes
//   node scripts/release.mjs verify    the tag is at the run's commit; a published pre-release with
//                                      the six files as built
//   node scripts/release.mjs cleanup   after a failure: deletes the draft THIS run made (by its id,
//                                      while it is still a draft with this run's tag), nothing else
//
// From the environment: TAG, VERSION (the gate's outputs), RELEASE_ID (the draft's id),
// GITHUB_REPOSITORY, GITHUB_SHA, GH_TOKEN; DIST (default dist) and META (default meta).
import { createHash } from 'node:crypto';
import {
  appendFileSync, createReadStream, mkdirSync, mkdtempSync, readdirSync, readFileSync, openSync,
  closeSync, statSync, writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gh } from './release-gh.mjs';
import { tagCommit } from './release-gate.mjs';

/** The five archives a release holds, in the order they are listed. */
export const ARCHIVES = [
  { id: 'linux-x64', name: 'moss-editor-server-linux-x64-web.tar.gz' },
  { id: 'linux-arm64', name: 'moss-editor-server-linux-arm64-web.tar.gz' },
  { id: 'darwin-arm64', name: 'moss-editor-server-darwin-arm64-web.tar.gz' },
  { id: 'darwin-x64', name: 'moss-editor-server-darwin-x64-web.tar.gz' },
  { id: 'win32-x64', name: 'moss-editor-server-win32-x64-web.zip' },
];
export const ARCHIVE_NAMES = ARCHIVES.map((a) => a.name);
export const SUMS_NAME = 'SHA256SUMS';
/** MOSS's plugin downloads accept archives up to this size. */
export const MAX_BYTES = 256 * 1024 * 1024;

/** What is wrong with the names found in dist (none when it holds exactly the five archives). */
export function fileListProblems(names) {
  const missing = ARCHIVE_NAMES.filter((n) => !names.includes(n)).map((n) => `missing ${n}`);
  const extra = names.filter((n) => !ARCHIVE_NAMES.includes(n)).map((n) => `unexpected ${n}`);
  const dupes = names.filter((n, i) => names.indexOf(n) !== i).map((n) => `${n} twice`);
  return [...missing, ...extra, ...dupes];
}

/** `sha256sum -c` format: "<hash>  <name>" per line, in the archive order. */
export const sumsText = (files) => files.map((f) => `${f.sha256}  ${f.name}\n`).join('');

/** The block MOSS copies into its lock file: one entry per archive with name, bytes and SHA-256. */
export function lockBlock(files) {
  const o = {};
  for (const a of ARCHIVES) {
    const f = files.find((x) => x.name === a.name);
    o[a.id] = { name: f.name, size: f.size, sha256: f.sha256 };
  }
  return JSON.stringify(o, null, 2);
}

/** The archives as a Markdown table for the release notes. */
export const archivesTable = (files) =>
  [
    '| Archive | Bytes | SHA-256 |',
    '| --- | ---: | --- |',
    ...files.map((f) => `| \`${f.name}\` | ${f.size} | \`${f.sha256}\` |`),
  ].join('\n');

/** The release notes: the template with its placeholders filled in. */
export const notesText = (template, { tag, upstream, files }) =>
  template
    .replaceAll('{{tag}}', tag)
    .replaceAll('{{upstream}}', upstream)
    .replaceAll('{{archives}}', archivesTable(files));

/**
 * What the cleanup deletes: only the release with this run's id, only while it is a draft and
 * still carries this run's tag. A published release and any tag are never deleted by the run.
 */
export function cleanupPlan({ tag, release }) {
  return { release: release !== null && release.tag_name === tag && release.draft === true };
}

const sha256 = (path) =>
  new Promise((resolve, reject) => {
    const h = createHash('sha256');
    const s = createReadStream(path);
    s.on('data', (d) => h.update(d));
    s.on('end', () => resolve(h.digest('hex')));
    s.on('error', reject);
  });

/** The five archives in `dist`, each with its size and SHA-256; any other file there is refused. */
async function built(dist) {
  const problems = fileListProblems(readdirSync(dist));
  if (problems.length) throw new Error(`dist must hold exactly the five archives: ${problems.join(', ')}.`);
  const files = [];
  for (const { name } of ARCHIVES) {
    const path = join(dist, name);
    const { size } = statSync(path);
    if (size > MAX_BYTES) throw new Error(`${name} is ${size} bytes, over the ${MAX_BYTES} limit.`);
    files.push({ name, path, size, sha256: await sha256(path) });
  }
  return files;
}

function output(env, values) {
  if (!env.GITHUB_OUTPUT) return;
  appendFileSync(env.GITHUB_OUTPUT, Object.entries(values).map(([k, v]) => `${k}=${v}\n`).join(''));
}

function need(env, ...names) {
  for (const n of names) if (!env[n]) throw new Error(`release.mjs needs ${n}.`);
}

const repo = (env) => `repos/${env.GITHUB_REPOSITORY}`;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

/** What differs between the published release and what this run built (none when right). */
function publishedProblems(env, files, sums) {
  const problems = [];
  const tagSha = tagCommit(env.TAG, env);
  if (tagSha === null) problems.push(`the tag ${env.TAG} does not exist`);
  else if (tagSha !== env.GITHUB_SHA)
    problems.push(`the tag ${env.TAG} is at ${tagSha}, not at this run's commit ${env.GITHUB_SHA}`);
  const r = gh(['api', `${repo(env)}/releases/${env.RELEASE_ID}`], { allow404: true, env });
  if (!r) return [...problems, `the release ${env.RELEASE_ID} cannot be found`];
  if (r.tag_name !== env.TAG) problems.push(`the release is for ${r.tag_name}, not ${env.TAG}`);
  if (r.draft) problems.push('the release is still a draft');
  if (!r.prerelease) problems.push('the release is not marked as a pre-release');
  const want = [...files.map((f) => ({ name: f.name, size: f.size, sha256: f.sha256 })), sums];
  for (const f of want) {
    const a = (r.assets ?? []).find((x) => x.name === f.name);
    if (!a) problems.push(`${f.name} is missing`);
    else if (a.size !== f.size) problems.push(`${f.name} has ${a.size} bytes, not ${f.size}`);
    else if (a.digest && a.digest !== `sha256:${f.sha256}`)
      problems.push(`${f.name} has the digest ${a.digest}, not the built sha256:${f.sha256}`);
  }
  for (const a of r.assets ?? [])
    if (!want.some((f) => f.name === a.name)) problems.push(`the release also holds ${a.name}`);
  return problems;
}

async function sumsFile(env, files) {
  const meta = env.META || 'meta';
  const path = join(meta, SUMS_NAME);
  const text = sumsText(files);
  return { name: SUMS_NAME, path, text, size: Buffer.byteLength(text), sha256: createHash('sha256').update(text).digest('hex') };
}

export const steps = {
  async sums(env, log) {
    const files = await built(env.DIST || 'dist');
    const sums = await sumsFile(env, files);
    mkdirSync(env.META || 'meta', { recursive: true });
    writeFileSync(sums.path, sums.text);
    log('--- name, bytes and SHA-256 of each archive (copy into the lock file)');
    for (const f of files) log(`${f.name}  bytes=${f.size}  sha256=${f.sha256}`);
    log('--- lock block');
    log(lockBlock(files));
    log('--- SHA256SUMS');
    log(sums.text.trimEnd());
    log('---');
  },

  async draft(env, log) {
    need(env, 'TAG', 'VERSION', 'GITHUB_SHA', 'GITHUB_REPOSITORY');
    const files = await built(env.DIST || 'dist');
    const sums = await sumsFile(env, files);
    mkdirSync(env.META || 'meta', { recursive: true });
    writeFileSync(sums.path, sums.text);
    if (tagCommit(env.TAG, env) !== null) throw new Error(`The tag ${env.TAG} exists already: nothing is made.`);
    const template = readFileSync(new URL('../release/notes.md', import.meta.url), 'utf8');
    const release = gh(['api', `${repo(env)}/releases`], {
      method: 'POST',
      env,
      json: {
        tag_name: env.TAG,
        target_commitish: env.GITHUB_SHA,
        name: `MOSS Editor ${env.TAG}`,
        body: notesText(template, { tag: env.TAG, upstream: env.VERSION, files }),
        draft: true,
        prerelease: true,
      },
    });
    // At once, so that the cleanup knows this draft whatever fails after.
    output(env, { id: release.id });
    log(`draft ${release.id} for ${env.TAG} at ${env.GITHUB_SHA}`);
    for (const f of [...files, sums]) {
      gh(['api', `https://uploads.github.com/${repo(env)}/releases/${release.id}/assets?name=${encodeURIComponent(f.name)}`,
        '-H', 'Content-Type: application/octet-stream', '--input', f.path], { method: 'POST', env });
      log(`uploaded ${f.name} (${f.size} bytes)`);
    }
  },

  async files(env, log) {
    need(env, 'RELEASE_ID', 'GITHUB_REPOSITORY');
    const files = await built(env.DIST || 'dist');
    const sums = await sumsFile(env, files);
    const want = [...files, sums];
    const assets = gh(['api', '--paginate', '--slurp', `${repo(env)}/releases/${env.RELEASE_ID}/assets?per_page=100`], { env }).flat();
    const names = assets.map((a) => a.name).sort();
    if (JSON.stringify(names) !== JSON.stringify(want.map((f) => f.name).sort()))
      throw new Error(`The draft holds ${names.join(', ') || 'no files'}, not the five archives and ${SUMS_NAME}.`);
    const back = mkdtempSync(join(tmpdir(), 'moss-editor-back-'));
    for (const f of want) {
      const asset = assets.find((a) => a.name === f.name);
      const target = join(back, f.name);
      const fd = openSync(target, 'w');
      try {
        gh(['api', '-H', 'Accept: application/octet-stream', `${repo(env)}/releases/assets/${asset.id}`], { env, out: fd });
      } finally {
        closeSync(fd);
      }
      const got = await sha256(target);
      if (got !== f.sha256) throw new Error(`${f.name} in the draft is ${got}, not the built ${f.sha256}.`);
      log(`${got}  ${f.name}`);
    }
  },

  async publish(env, log) {
    need(env, 'TAG', 'RELEASE_ID', 'GITHUB_REPOSITORY');
    if (tagCommit(env.TAG, env) !== null)
      throw new Error(`The tag ${env.TAG} appeared after the gate: nothing is published.`);
    gh(['api', `${repo(env)}/releases/${env.RELEASE_ID}`], { method: 'PATCH', env, json: { draft: false } });
    log(`published ${env.TAG}`);
  },

  async verify(env, log) {
    need(env, 'TAG', 'RELEASE_ID', 'GITHUB_SHA', 'GITHUB_REPOSITORY');
    const files = await built(env.DIST || 'dist');
    const sums = await sumsFile(env, files);
    let problems = [];
    for (let attempt = 1; attempt <= 5; attempt++) {
      if (attempt > 1) await wait(Number(env.VERIFY_WAIT_MS ?? 5000));
      try {
        problems = publishedProblems(env, files, sums);
      } catch (e) {
        problems = [`a read failed (${e.message})`];
      }
      if (problems.length === 0) return log(`${env.TAG}: published pre-release with ${files.length + 1} files, as built`);
      log(`check ${attempt} of 5: ${problems.join('; ')}`);
    }
    throw new Error(`Published, but ${problems.join('; ')}.`);
  },

  async cleanup(env, log) {
    if (!env.TAG || !env.RELEASE_ID) return log('nothing to clean: this run created no release');
    const release = gh(['api', `${repo(env)}/releases/${env.RELEASE_ID}`], { allow404: true, env });
    if (cleanupPlan({ tag: env.TAG, release }).release) {
      gh(['api', `${repo(env)}/releases/${env.RELEASE_ID}`], { method: 'DELETE', env });
      log(`deleted the draft ${env.RELEASE_ID}`);
    } else if (release !== null) {
      log(`kept the release ${env.RELEASE_ID} (${release.draft ? 'draft of another tag' : 'published'}): a published release is never deleted by the run`);
    }
  },
};

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const step = steps[process.argv[2]];
  if (!step) {
    console.error(`usage: node scripts/release.mjs ${Object.keys(steps).join('|')}`);
    process.exit(2);
  }
  try {
    await step(process.env, (line) => console.log(line));
  } catch (e) {
    console.error(`release: ${e.message}`);
    process.exit(1);
  }
}
