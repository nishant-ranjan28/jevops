import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { PullRequestContext } from '../src/lib/github/client';
import { applyGitHubFacts } from '../src/lib/github/facts';
import { filesAddingSecrets, redactSecrets } from '../src/lib/github/secrets';
import { MODES } from '../src/lib/modes';

// Assembled at run time so the repository itself contains nothing secret-shaped.
const aws = 'AKIA' + 'Q'.repeat(16);
const token = 'gh' + 'p_' + 'a1'.repeat(18);

const file = (patch: string) => ({ filename: 'src/config.ts', status: 'modified', additions: 1, deletions: 0, changes: 1, patch });

test('only added lines count', () => {
  assert.deepEqual(filesAddingSecrets([file(`@@\n+const key = '${aws}';`)]), ['src/config.ts']);
  assert.deepEqual(filesAddingSecrets([file(`@@\n-const key = '${aws}';\n+const key = env.KEY;`)]), []);
  assert.deepEqual(filesAddingSecrets([file('@@\n+const key = "AKIAIOSFODNN7EXAMPLE";')]), []);
  assert.deepEqual(filesAddingSecrets([file('@@\n+const task-runner-configuration-for-the-build = 1;')]), []);
});

test('redaction removes every credential', () => {
  const out = redactSecrets(`a ${aws} b ${token} c`);
  assert.equal(out, 'a [REDACTED SECRET] b [REDACTED SECRET] c');
});

test('a committed credential blocks, whatever the model says', () => {
  const pr = { changedFiles: 1, additions: 1, deletions: 0, filesTruncated: false, files: [file(`@@\n+x = '${token}'`)] } as PullRequestContext;
  const { raw } = applyGitHubFacts({ hasTests: true, changeTypes: ['docs'], unknowns: [] }, pr);
  const { decision } = MODES['pr-risk'].run(raw);
  assert.equal(decision.headline, 'BLOCK');
  assert.equal(decision.veto?.ruleId, 'PR-SEC-006');
});

test('pasted facts without the field are not counted as repaired', () => {
  assert.ok(!MODES['pr-risk'].run({}).validation.repairs.some((r) => r.field === 'addsSecret'));
});

test('a private key is redacted whole, with or without its end line', () => {
  const begin = `-----BEGIN RSA ${'PRIVATE'} KEY-----`;
  const end = `-----END RSA ${'PRIVATE'} KEY-----`;
  const full = redactSecrets(`@@\n+${begin}\n+MIIEbody\n+${end}\n+after`);
  assert.equal(full, '@@\n+[REDACTED SECRET]\n+after');
  const cut = redactSecrets(`@@\n+${begin}\n+MIIEbody\n@@ -9 +9 @@\n+kept`);
  assert.equal(cut, '@@\n+[REDACTED SECRET]\n@@ -9 +9 @@\n+kept');
});

test('a long kebab-case name is not a key', () => {
  const css = '@@\n+  --sk-loading-spinner-background-color-hover: red;\n+const a = "sk-circle-fade-dot-animation-delay-long";';
  assert.deepEqual(filesAddingSecrets([file(css)]), []);
  assert.equal(filesAddingSecrets([file(`@@\n+k = "${'sk-' + 'aB3'.repeat(16)}"`)]).length, 1);
});

test('a credential on a removed line is still redacted', () => {
  assert.equal(redactSecrets(`@@\n-${token}\n-${aws}`), '@@\n-[REDACTED SECRET]\n-[REDACTED SECRET]');
});
