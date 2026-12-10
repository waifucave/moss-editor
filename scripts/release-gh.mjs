// A thin call of the `gh` CLI (present on GitHub's runners), JSON in and out.
import { execFileSync } from 'node:child_process';

/**
 * `gh <args>`; the answer parsed as JSON (null for an empty answer). With `allow404`, a 404 gives
 * null. With `method`, `json` is sent as the body. Throws an Error with `.status` on a failure.
 */
export function gh(args, { allow404 = false, method, json, env = process.env, out } = {}) {
  const full = [...args];
  if (method) full.splice(1, 0, '-X', method);
  if (json !== undefined) full.push('--input', '-');
  try {
    const stdout = execFileSync('gh', full, {
      env,
      input: json !== undefined ? JSON.stringify(json) : undefined,
      encoding: out ? undefined : 'utf8',
      stdio: ['pipe', out ?? 'pipe', 'pipe'],
      maxBuffer: 64 * 1024 * 1024,
    });
    if (out || !stdout || !stdout.trim()) return null;
    return JSON.parse(stdout);
  } catch (e) {
    const text = `${e.stderr ?? ''}`;
    if (allow404 && /HTTP 404|Not Found/.test(text)) return null;
    const err = new Error(`gh ${args.slice(0, 2).join(' ')} failed: ${text.trim().split('\n')[0]}`);
    err.status = Number((/HTTP (\d+)/.exec(text) ?? [])[1]) || undefined;
    throw err;
  }
}
