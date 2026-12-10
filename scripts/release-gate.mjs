// The release gate: run by the build workflow before anything is built, and again right before
// the release is made.
//
//   node scripts/release-gate.mjs            on a checkout: release.json, upstream.json, CHANGELOG.md
//   node scripts/release-gate.mjs --github   in the workflow: the same, plus what the run is and
//                                            what already exists on GitHub
//
// A run releases only when it was started by hand (workflow_dispatch) with the `release` box
// checked. Then it must be on the branch main, and neither the tag nor a release for it (draft or
// published) may exist. Every other run (a push to a lane branch, or by hand without the box)
// checks the version and the changelog and releases nothing. Writes `version`, `tag` and `start`
// (dispatch or none) to the step's outputs.
import { appendFileSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { gh } from './release-gh.mjs';

export const tagOf = (upstream, moss) => `v${upstream}-moss.${moss}`;

/** Problems with the files (none when right). */
export function versionProblems({ release, upstream, changelog }) {
  const problems = [];
  const up = release?.upstream;
  const n = release?.moss;
  if (typeof up !== 'string' || !/^\d+\.\d+\.\d+$/.test(up))
    problems.push(`release.json: "upstream" ${JSON.stringify(up)} is not a version (major.minor.patch).`);
  if (!Number.isInteger(n) || n < 1)
    problems.push(`release.json: "moss" ${JSON.stringify(n)} is not a whole number from 1.`);
  if (typeof up === 'string' && up !== upstream?.tag)
    problems.push(`release.json says Code - OSS ${up}, but upstream.json pins ${upstream?.tag}.`);
  if (problems.length) return problems;
  const tag = tagOf(up, n);
  const escaped = tag.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  if (!new RegExp(`^## \\[?v?${escaped.slice(1)}\\]?(\\s|$)`, 'm').test(changelog ?? ''))
    problems.push(`CHANGELOG.md has no section for ${tag} (a heading "## ${tag}").`);
  return problems;
}

/**
 * The problems with releasing (none when it may go ahead).
 * `start`: 'dispatch' (by hand with the release box) or undefined (no release: a check only);
 * `ref`: the run's ref; `tagExists`: whether the tag exists; `releases`: { draft } of each release
 * GitHub has for the tag.
 */
export function releaseProblems({ release, upstream, changelog, start, ref, tagExists, releases }) {
  const problems = versionProblems({ release, upstream, changelog });
  if (start !== 'dispatch') return problems;
  if (ref !== 'refs/heads/main')
    problems.push(`A release is made from main, not from ${ref || 'an unknown ref'}.`);
  const tag = tagOf(release?.upstream, release?.moss);
  if (tagExists) problems.push(`The tag ${tag} exists already. Nothing is built.`);
  for (const r of releases ?? [])
    problems.push(
      r.draft
        ? `A draft release for ${tag} exists already (a run that did not finish?). Delete the draft, then run again.`
        : `The release ${tag} exists already. Nothing is built.`,
    );
  return problems;
}

/** 'dispatch' for a run by hand with the release box checked; anything else releases nothing. */
export function startOf(env) {
  return env.GITHUB_EVENT_NAME === 'workflow_dispatch' && env.RELEASE === 'true'
    ? 'dispatch'
    : undefined;
}

/** Whether the tag exists on GitHub (an exact lookup; a 404 means no). */
export function tagCommit(tag, env = process.env) {
  const r = gh(['api', `repos/${env.GITHUB_REPOSITORY}/git/ref/tags/${tag}`], { allow404: true, env });
  if (r === null) return null;
  return r.object?.sha ?? null;
}

/** The releases (drafts included, with a token that can write) for the tag. */
export function releasesFor(tag, env = process.env) {
  const all = gh(['api', '--paginate', '--slurp', `repos/${env.GITHUB_REPOSITORY}/releases?per_page=100`], { env });
  return all.flat().filter((r) => r.tag_name === tag);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
  const release = JSON.parse(read('release.json'));
  const upstream = JSON.parse(read('upstream.json'));
  const changelog = read('CHANGELOG.md');
  const facts = { release, upstream, changelog };
  const tag = tagOf(release.upstream, release.moss);
  if (process.argv[2] === '--github') {
    const start = startOf(process.env);
    Object.assign(facts, { start, ref: process.env.GITHUB_REF ?? '' });
    if (start) {
      facts.tagExists = tagCommit(tag) !== null;
      facts.releases = releasesFor(tag).map((r) => ({ draft: r.draft }));
    }
  }
  const problems = releaseProblems(facts);
  if (problems.length) {
    for (const p of problems) console.error(`release gate: ${p}`);
    process.exit(1);
  }
  const start = facts.start ?? 'none';
  console.log(`${tag} (release: ${start === 'none' ? 'no' : 'by hand, from main'})`);
  if (process.env.GITHUB_OUTPUT)
    appendFileSync(process.env.GITHUB_OUTPUT, `version=${release.upstream}\ntag=${tag}\nstart=${start}\n`);
}
