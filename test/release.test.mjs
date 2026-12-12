// Run with: node --test test/
import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { releaseProblems, startOf, tagOf, versionProblems } from '../scripts/release-gate.mjs';
import {
  ARCHIVE_NAMES, archivesTable, cleanupPlan, fileListProblems, lockBlock, notesText, sumsText,
} from '../scripts/release.mjs';

const release = { upstream: '1.150.0', moss: 1 };
const upstream = { tag: '1.150.0' };
const changelog = '# Changelog\n\n## v1.150.0-moss.1\n\nFirst.\n';
const ok = { release, upstream, changelog };
const byHand = { ...ok, start: 'dispatch', ref: 'refs/heads/main', tagExists: false, releases: [] };

test('the tag is v<upstream>-moss.<n>', () => {
  assert.equal(tagOf('1.150.0', 1), 'v1.150.0-moss.1');
  assert.equal(tagOf(release.upstream, 12), 'v1.150.0-moss.12');
});

test('a good version and changelog pass', () => {
  assert.deepEqual(versionProblems(ok), []);
  assert.deepEqual(releaseProblems(byHand), []);
  assert.deepEqual(releaseProblems({ ...ok, changelog: '## [v1.150.0-moss.1] - today\n' }), []);
});

test('the changelog section is required', () => {
  assert.equal(versionProblems({ ...ok, changelog: '# Changelog\n' }).length, 1);
  assert.equal(versionProblems({ ...ok, changelog: '## v1.150.0-moss.2\n' }).length, 1);
  assert.equal(versionProblems({ ...ok, changelog: '## v1.150.0-moss.10\n' }).length, 1);
  assert.equal(versionProblems({ ...ok, changelog: 'v1.150.0-moss.1 mentioned in text\n' }).length, 1);
});

test('the version must be well formed and match upstream.json', () => {
  assert.equal(versionProblems({ ...ok, release: { upstream: '1.150', moss: 1 } }).length > 0, true);
  assert.equal(versionProblems({ ...ok, release: { upstream: '1.150.0', moss: 0 } }).length > 0, true);
  assert.equal(versionProblems({ ...ok, release: { upstream: '1.150.0', moss: '1' } }).length > 0, true);
  assert.equal(versionProblems({ ...ok, upstream: { tag: '1.151.0' } }).length, 1);
});

test('a release is made from main only', () => {
  assert.equal(releaseProblems({ ...byHand, ref: 'refs/heads/lane/a3-release' }).length, 1);
  assert.equal(releaseProblems({ ...byHand, ref: 'refs/tags/v1.150.0-moss.1' }).length, 1);
  assert.equal(releaseProblems({ ...byHand, ref: '' }).length, 1);
});

test('no tag and no release (draft or published) may exist', () => {
  assert.equal(releaseProblems({ ...byHand, tagExists: true }).length, 1);
  assert.equal(releaseProblems({ ...byHand, releases: [{ draft: true }] }).length, 1);
  assert.equal(releaseProblems({ ...byHand, releases: [{ draft: false }] }).length, 1);
});

test('a run without the release box releases nothing and checks only the files', () => {
  const other = { ...ok, start: undefined, ref: 'refs/heads/lane/x' };
  assert.deepEqual(releaseProblems(other), []);
  assert.equal(releaseProblems({ ...other, changelog: '' }).length, 1);
});

test('only a dispatch with the box checked starts a release', () => {
  assert.equal(startOf({ GITHUB_EVENT_NAME: 'workflow_dispatch', RELEASE: 'true' }), 'dispatch');
  assert.equal(startOf({ GITHUB_EVENT_NAME: 'workflow_dispatch', RELEASE: 'false' }), undefined);
  assert.equal(startOf({ GITHUB_EVENT_NAME: 'workflow_dispatch', RELEASE: '' }), undefined);
  assert.equal(startOf({ GITHUB_EVENT_NAME: 'push', RELEASE: 'true' }), undefined);
  assert.equal(startOf({ GITHUB_EVENT_NAME: 'push', GITHUB_REF: 'refs/heads/main' }), undefined);
});

test('the file list is exactly the five archives', () => {
  assert.deepEqual(ARCHIVE_NAMES, [
    'moss-editor-server-linux-x64-web.tar.gz',
    'moss-editor-server-linux-arm64-web.tar.gz',
    'moss-editor-server-darwin-arm64-web.tar.gz',
    'moss-editor-server-darwin-x64-web.tar.gz',
    'moss-editor-server-win32-x64-web.zip',
  ]);
  assert.deepEqual(fileListProblems([...ARCHIVE_NAMES]), []);
  assert.deepEqual(fileListProblems([...ARCHIVE_NAMES].reverse()), []);
  assert.deepEqual(fileListProblems(ARCHIVE_NAMES.slice(1)), [`missing ${ARCHIVE_NAMES[0]}`]);
  assert.deepEqual(fileListProblems([...ARCHIVE_NAMES, 'notes.txt']), ['unexpected notes.txt']);
  assert.equal(fileListProblems([...ARCHIVE_NAMES, ARCHIVE_NAMES[0]]).length, 1);
});

test('the build workflow produces the archive names the release expects', () => {
  const wf = readFileSync(new URL('../.github/workflows/build.yml', import.meta.url), 'utf8');
  for (const n of ARCHIVE_NAMES) {
    const [, platform, arch, ext] = /^moss-editor-server-(\w+)-(\w+)-web\.(tar\.gz|zip)$/.exec(n);
    const row = new RegExp(`id: ${platform}-${arch},.*archive: ${ext === 'zip' ? 'zip' : 'tar'}`);
    assert.match(wf, row, n);
  }
});

const files = ARCHIVE_NAMES.map((name, i) => ({ name, size: 1000 + i, sha256: String(i).repeat(64) }));

test('SHA256SUMS and the lock block list every archive', () => {
  const sums = sumsText(files).trimEnd().split('\n');
  assert.equal(sums.length, 5);
  assert.equal(sums[0], `${'0'.repeat(64)}  ${ARCHIVE_NAMES[0]}`);
  const lock = JSON.parse(lockBlock(files));
  assert.deepEqual(Object.keys(lock), ['linux-x64', 'linux-arm64', 'darwin-arm64', 'darwin-x64', 'win32-x64']);
  assert.deepEqual(lock['win32-x64'], { name: ARCHIVE_NAMES[4], size: 1004, sha256: '4'.repeat(64) });
});

test('the release notes carry the table, the start command, the licence files and the notice', () => {
  const template = readFileSync(new URL('../release/notes.md', import.meta.url), 'utf8');
  const text = notesText(template, { tag: 'v1.150.0-moss.1', upstream: '1.150.0', files });
  assert.doesNotMatch(text, /\{\{/);
  for (const f of files) assert.ok(text.includes(f.sha256) && text.includes(f.name));
  assert.ok(archivesTable(files).split('\n').length === 7);
  for (const s of ['Code - OSS 1.150.0', 'MIT', 'Open VSX',
    'bin/moss-editor-server --host 127.0.0.1 --port <port> --connection-token-file <file>',
    'LICENSE.txt', 'ThirdPartyNotices.txt', 'LICENSE-MOSS-EDITOR.txt', 'THIRD-PARTY.md',
    'are trademarks of Microsoft. MOSS Editor is not affiliated with or endorsed by Microsoft.'])
    assert.ok(text.includes(s), s);
});

test('the cleanup deletes only the draft this run made', () => {
  const tag = 'v1.150.0-moss.1';
  assert.deepEqual(cleanupPlan({ tag, release: { tag_name: tag, draft: true } }), { release: true });
  assert.deepEqual(cleanupPlan({ tag, release: { tag_name: tag, draft: false } }), { release: false });
  assert.deepEqual(cleanupPlan({ tag, release: { tag_name: 'v0.0.1', draft: true } }), { release: false });
  assert.deepEqual(cleanupPlan({ tag, release: null }), { release: false });
});
