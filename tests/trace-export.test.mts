import assert from 'node:assert/strict';
import { test } from 'node:test';
import { computeDivergence } from '../src/lib/divergence';
import { MODES } from '../src/lib/modes';
import { traceToJson, traceToMarkdown } from '../src/lib/trace-export';
import type { LlmRecommendation } from '../src/lib/types';

const llm: LlmRecommendation = { stance: 'PROCEED', headline: 'Ship', rationale: 'Looks fine', confidence: 0.9 };
const run = MODES['deploy-gate'].run({ errorRatePct: 2.4, environment: 'production' });
const input = { decision: run.decision, trace: run.trace, llm, divergence: computeDivergence(llm, run.decision, run.trace) };

test('markdown carries verdict, rules, arithmetic, veto and the overridden recommendation', () => {
  const text = traceToMarkdown(input);
  assert.match(text, /^## ROLLBACK/);
  assert.match(text, /`DEP-ERR-001` \(\+45\)/);
  assert.match(text, /Score: \+45/);
  assert.match(text, /\*\*Hard veto:\*\* `DEP-ERR-001`/);
  assert.match(text, /was overridden/);
  assert.equal(text, traceToMarkdown(input));
});

test('json round-trips the decision', () => {
  assert.deepEqual(JSON.parse(traceToJson(input)).decision.headline, 'ROLLBACK');
});
