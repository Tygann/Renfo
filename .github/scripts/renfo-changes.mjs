import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

const sha = /^[a-f0-9]{40}$/;
const git = (...args) => execFileSync('git', args, { maxBuffer: 16 * 1024 * 1024 });

export function needsWeb(paths) {
  // Only positively identified iOS paths can skip web/API checks.
  return paths.length === 0 || paths.some((path) => !path.startsWith('ios/') || path === 'ios/');
}

export function verifyWeb(event, base, head, runGit = git) {
  if (!['pull_request', 'push'].includes(event) || !sha.test(base) || !sha.test(head)) return true;
  try {
    // PR changes are relative to the merge base; pushes use their before SHA.
    const from = event === 'pull_request' ? runGit('merge-base', base, head).toString().trim() : base;
    if (!sha.test(from)) return true;
    // Disable rename detection so both endpoints are classified for moves across packages.
    const output = runGit('diff', '--no-renames', '--name-only', '-z', from, head, '--').toString();
    if (!output.endsWith('\0')) return true;
    return needsWeb(output.slice(0, -1).split('\0'));
  } catch {
    return true;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { EVENT_NAME, BASE_SHA, HEAD_SHA } = process.env;
  console.log(verifyWeb(EVENT_NAME, BASE_SHA, HEAD_SHA));
}
