import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { PullRequestContext } from '../src/lib/github/client';
import { applyGitHubFacts } from '../src/lib/github/facts';
import { matchesGlob, parseRepoConfig } from '../src/lib/github/repo-config';
import { MODES } from '../src/lib/modes';

test('globs', () => {
  for (const [path, pattern, expected] of [
    ['src/billing/a.ts', 'src/billing/**', true],
    ['src/billing/x/y.ts', 'src/billing/*', false],
    ['src/billing/a.ts', 'src/*/a.ts', true],
    ['a.sql', '**/*.sql', true],
    ['db/x/a.sql', '**/*.sql', true],
    ['db/x/a.sqlx', '**/*.sql', false],
    ['src/xbilling/a.ts', '**/billing/**', false],
    ['src/billing/a.ts', '**/billing/**', true],
  ] as const) {
    assert.equal(matchesGlob(path, pattern), expected, `${pattern} on ${path}`);
  }
});

test('a broken config is an error, not ignored', () => {
  assert.throws(() => parseRepoConfig('{'), /not valid JSON/);
  assert.throws(() => parseRepoConfig('{"disabledRules":["PR-NOPE"]}'), /disabledRules\.0: no such rule/);
  assert.throws(() => parseRepoConfig('{"treshholds":{}}'), /\.jevops\.json/);
});

test('disabled rules and thresholds change the decision', () => {
  const facts = { hasTests: false, changeTypes: ['feature'] };
  const plain = MODES['pr-risk'].run(facts);
  const off = MODES['pr-risk'].run(facts, parseRepoConfig('{"disabledRules":["PR-TEST-001"]}'));
  assert.ok(plain.trace.some((r) => r.id === 'PR-TEST-001'));
  assert.ok(!off.trace.some((r) => r.id === 'PR-TEST-001'));
  const strict = MODES['pr-risk'].run(facts, parseRepoConfig('{"thresholds":{"blockScore":1}}'));
  assert.equal(strict.decision.headline, 'BLOCK');
});

test('a sensitive path holds the change', () => {
  const run = MODES['pr-risk'].run({ touchesSensitivePath: true, hasTests: true });
  assert.ok(run.trace.some((r) => r.id === 'PR-REPO-001'));
  assert.equal(run.decision.headline, 'HOLD');
});

test('renaming a file out of a sensitive folder, or an incomplete list, still counts', () => {
  const context = (files: object[], filesTruncated = false) =>
    ({ files, filesTruncated, changedFiles: files.length, additions: 0, deletions: 0 }) as PullRequestContext;
  const moved = context([{ filename: 'src/service.ts', previousFilename: 'src/billing/service.ts', status: 'renamed' }]);
  assert.equal(applyGitHubFacts({}, moved, ['src/billing/**']).raw.touchesSensitivePath, true);
  const partial = context([{ filename: 'src/a.ts', status: 'modified' }], true);
  assert.equal(applyGitHubFacts({}, partial, ['src/billing/**']).raw.touchesSensitivePath, true);
  assert.equal(applyGitHubFacts({}, partial).raw.touchesSensitivePath, undefined);
});
