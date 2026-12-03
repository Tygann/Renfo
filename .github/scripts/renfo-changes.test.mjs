import assert from 'node:assert/strict';
import { test } from 'node:test';
import { needsWeb, verifyWeb } from './renfo-changes.mjs';

const base = 'a'.repeat(40);
const mergeBase = 'b'.repeat(40);
const head = 'c'.repeat(40);

test('only confirmed iOS paths skip web and API jobs', () => {
  assert.equal(needsWeb(['ios/Renfo/App.swift', 'ios/space and\nnewline.swift']), false);
  for (const path of ['web/main.js', 'api/contracts/schema.json', 'package-lock.json', '.github/workflows/quality.yml', 'unclassified', 'ios-other/test', 'ios']) {
    assert.equal(needsWeb(['ios/Renfo/App.swift', path]), true, path);
  }
  assert.equal(needsWeb([]), true);
});

test('PRs diff against their merge base, with both sides of moves included', () => {
  const calls = [];
  const runGit = (...args) => {
    calls.push(args);
    return Buffer.from(args[0] === 'merge-base' ? mergeBase + '\n' : 'ios/foo\0web/foo\0');
  };
  assert.equal(verifyWeb('pull_request', base, head, runGit), true);
  assert.deepEqual(calls, [
    ['merge-base', base, head],
    ['diff', '--no-renames', '--name-only', '-z', mergeBase, head, '--'],
  ]);
});

test('pushes compare the whole update to the prior tip', () => {
  const runGit = (...args) => {
    assert.deepEqual(args, ['diff', '--no-renames', '--name-only', '-z', base, head, '--']);
    return Buffer.from('ios/deleted.swift\0');
  };
  assert.equal(verifyWeb('push', base, head, runGit), false);
});

test('missing history, unsupported events and ambiguous output keep verification', () => {
  assert.equal(verifyWeb('push', base, head, () => { throw new Error('missing object'); }), true);
  assert.equal(verifyWeb('push', base, head, () => Buffer.from('ios/bad-output')), true);
  assert.equal(verifyWeb('pull_request', base, head, () => Buffer.from('')), true);
  assert.equal(verifyWeb('push', '', head), true);
  assert.equal(verifyWeb('workflow_dispatch', base, head), true);
});
