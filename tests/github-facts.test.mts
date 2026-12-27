import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { PullRequestContext } from '../src/lib/github/client';
import { applyGitHubFacts } from '../src/lib/github/facts';
import { MODES } from '../src/lib/modes';

function pr(paths: string[], filesTruncated = false): PullRequestContext {
  return {
    changedFiles: paths.length,
    additions: 40,
    deletions: 2,
    filesTruncated,
    files: paths.map((filename) => ({ filename, status: 'modified', additions: 1, deletions: 0, changes: 1 })),
  } as PullRequestContext;
}

/** A model that has been talked into calling everything harmless. */
const fooled = {
  changeTypes: ['docs'],
  filesChanged: 1,
  hasTests: true,
  testCoverageSignal: 'strong',
  hasDatabaseMigration: false,
  hasSchemaChange: false,
  touchesAuthOrCrypto: false,
  touchesPaymentFlow: false,
  addsOrUpdatesDependencies: false,
  unknowns: [],
};

test('a model cannot talk down what the file list shows', () => {
  const change = pr(['db/migrations/1.sql', 'src/auth/session.ts', 'package.json']);
  const { raw, corrections } = applyGitHubFacts(fooled, change);
  assert.equal(raw.hasDatabaseMigration, true);
  assert.equal(raw.touchesAuthOrCrypto, true);
  assert.equal(raw.addsOrUpdatesDependencies, true);
  assert.equal(raw.hasTests, false);
  assert.equal(raw.testCoverageSignal, 'none');
  assert.deepEqual(raw.changeTypes, []);
  assert.equal(raw.filesChanged, 3);
  assert.ok(corrections.some((c) => c.field === 'hasTests' && c.model === 'true' && c.github === 'false'));

  const before = MODES['pr-risk'].run(fooled).decision.score;
  assert.ok(MODES['pr-risk'].run(raw).decision.score > before);
});

test('a path can raise a flag but never lower one', () => {
  const { raw } = applyGitHubFacts({ ...fooled, touchesAuthOrCrypto: true, hasDatabaseMigration: true }, pr(['src/a.ts']));
  assert.equal(raw.touchesAuthOrCrypto, true);
  assert.equal(raw.hasDatabaseMigration, true);
});

test('a truncated file list does not prove there are no tests', () => {
  const { raw } = applyGitHubFacts({ ...fooled, changeTypes: ['feature'] }, pr(['src/a.ts'], true));
  assert.equal(raw.hasTests, true);
});

test('what GitHub settles is no longer unknown; the rest stays unknown', () => {
  const { raw, corrections } = applyGitHubFacts({ unknowns: ['hasTests', 'touchesPaymentFlow'] }, pr(['src/a.ts']));
  assert.deepEqual(raw.unknowns, ['touchesPaymentFlow']);
  assert.deepEqual(corrections, [], 'filling a gap is not a correction');
});

test('a real docs-only change keeps its label', () => {
  const { raw } = applyGitHubFacts(fooled, pr(['docs/guide.md', 'README.md']));
  assert.deepEqual(raw.changeTypes, ['docs']);
});

test('deleting a test file is not adding tests', () => {
  const change = pr(['src/a.ts', 'tests/a.test.ts']);
  change.files[1].status = 'removed';
  assert.equal(applyGitHubFacts(fooled, change).raw.hasTests, false);
});

test('an inline Rust test leaves the model answer standing', () => {
  const change = pr(['src/lib.rs']);
  change.files[0].patch = '@@\n+#[cfg(test)]\n+mod tests {}\n';
  assert.equal(applyGitHubFacts(fooled, change).raw.hasTests, true);
});

test('text the model invented is never echoed in a correction', () => {
  const { corrections } = applyGitHubFacts({ filesChanged: '@someone [click](https://evil.example)', testCoverageSignal: '@x' }, pr(['src/a.ts']));
  assert.ok(corrections.length >= 2);
  assert.ok(corrections.every((c) => c.model === 'an invalid value'));
});
