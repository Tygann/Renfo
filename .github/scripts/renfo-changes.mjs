import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

const sha = /^[a-f0-9]{40}$/;
const git = (...args) => execFileSync('git', args, { maxBuffer: 16 * 1024 * 1024 });

const webIndependent = new Set([
  '.github/workflows/ios.yml',
  '.github/workflows/testflight-verification.yml',
  'README.md',
]);

export function needsWeb(paths) {
  // Only positively identified non-web paths can skip web/API verification.
  return paths.length === 0 || paths.some((path) => !webIndependent.has(path) &&
    (!path.startsWith('ios/') || path === 'ios/'));
}

export function needsIOS(paths) {
  return paths.length === 0 || paths.some((path) =>
    (path.startsWith('ios/') && path !== 'ios/') ||
    path === '.github/workflows/ios.yml' ||
    // Changes to the caller or router can alter which native tests run.
    path === '.github/workflows/quality.yml' ||
    path === '.github/scripts/renfo-changes.mjs');
}

export function changedPaths(event, base, head, runGit = git) {
  if (!['pull_request', 'push'].includes(event) || !sha.test(base) || !sha.test(head)) return [];
  try {
    // PR changes are relative to the merge base; pushes use their before SHA.
    const from = event === 'pull_request' ? runGit('merge-base', base, head).toString().trim() : base;
    if (!sha.test(from)) return [];
    // Disable rename detection so both endpoints are classified for moves across packages.
    const output = runGit('diff', '--no-renames', '--name-only', '-z', from, head, '--').toString();
    if (!output.endsWith('\0')) return [];
    return output.slice(0, -1).split('\0');
  } catch {
    return [];
  }
}

export function verifyWeb(event, base, head, runGit = git) {
  return needsWeb(changedPaths(event, base, head, runGit));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { EVENT_NAME, BASE_SHA, HEAD_SHA } = process.env;
  const paths = changedPaths(EVENT_NAME, BASE_SHA, HEAD_SHA);
  console.log('verify=' + needsWeb(paths));
  console.log('ios=' + needsIOS(paths));
}
