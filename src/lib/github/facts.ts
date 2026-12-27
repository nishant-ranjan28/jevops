import type { FactCorrection } from '../types';
import type { PullRequestContext } from './client';
import { PATH } from './paths';
import { matchesGlob } from './repo-config';
import { filesAddingSecrets } from './secrets';

const INLINE_RUST_TEST = /^\+\s*#\[(cfg\(test\)|(tokio::)?test)\]/m;

const WORDS = new Set(['none', 'partial', 'strong', 'unknown', 'docs', 'test']);

/**
 * What the model said, for display. This runs before the schema gate and ends up
 * in a PR comment, so anything but a number, boolean or known word is withheld.
 */
function describe(value: unknown): string {
  const safe = (v: unknown) => typeof v === 'boolean' || typeof v === 'number' || (typeof v === 'string' && WORDS.has(v));
  return safe(value) || (Array.isArray(value) && value.every(safe)) ? JSON.stringify(value) : 'an invalid value';
}

/**
 * Replace what the model said with what GitHub already knows. The model reads
 * author-written text, so it must not be able to talk a structural fact down.
 *
 * Counts and the file list are GitHub's to state. A path that signals risk
 * (auth, payment, migration, dependency) can only raise a flag: its absence
 * proves nothing about auth or payments, so the model's answer stands there.
 */
export function applyGitHubFacts(
  raw: Record<string, unknown>,
  pr: PullRequestContext,
  sensitivePaths: string[] = [],
): { raw: Record<string, unknown>; corrections: FactCorrection[] } {
  const out: Record<string, unknown> = { ...raw };
  const corrections: FactCorrection[] = [];
  const settled = new Set<string>();
  const complete = !pr.filesTruncated;
  // A rename counts on both sides, so moving a file does not take it out of a gate.
  const paths = pr.files.flatMap((f) => (f.previousFilename ? [f.filename, f.previousFilename] : [f.filename]));
  const any = (pattern: RegExp) => paths.some((path) => pattern.test(path));

  const set = (field: string, value: unknown) => {
    settled.add(field);
    if (JSON.stringify(out[field]) === JSON.stringify(value)) return;
    // A field the model never sent is filled in, not "corrected".
    if (out[field] !== undefined && out[field] !== null) {
      corrections.push({ field, model: describe(out[field]), github: JSON.stringify(value) });
    }
    out[field] = value;
  };

  set('filesChanged', pr.changedFiles);
  set('linesAdded', pr.additions);
  set('linesRemoved', pr.deletions);

  if (any(PATH.auth)) set('touchesAuthOrCrypto', true);
  if (any(PATH.payment)) set('touchesPaymentFlow', true);
  if (any(PATH.migration)) set('hasDatabaseMigration', true);
  if (any(PATH.dependency)) set('addsOrUpdatesDependencies', true);

  if (filesAddingSecrets(pr.files).length) set('addsSecret', true);
  // Files that could not be listed might be sensitive ones, so an incomplete list is held.
  if (sensitivePaths.length && (!complete || paths.some((path) => sensitivePaths.some((g) => matchesGlob(path, g))))) {
    set('touchesSensitivePath', true);
  }

  // A deleted test is not a test. With a partial file list, or tests written
  // inside the source file (Rust), "no test file seen" proves nothing.
  const testFile = pr.files.some((f) => f.status !== 'removed' && PATH.test.test(f.filename));
  const inlineTest = pr.files.some((f) => f.filename.endsWith('.rs') && INLINE_RUST_TEST.test(f.patch ?? ''));
  if (testFile) set('hasTests', true);
  else if (complete && !inlineTest) {
    set('hasTests', false);
    set('testCoverageSignal', 'none');
  }

  // "Only docs and tests" switches rules off, so the paths have to agree.
  const types = out.changeTypes;
  const claimsDocsOnly = Array.isArray(types) && types.length > 0 && types.every((t) => t === 'docs' || t === 'test');
  const isDocsOnly = complete && pr.files.every((f) => PATH.docs.test(f.filename) || PATH.test.test(f.filename));
  if (claimsDocsOnly && !isDocsOnly) set('changeTypes', []);

  if (Array.isArray(out.unknowns)) out.unknowns = out.unknowns.filter((u) => !settled.has(u as string));

  return { raw: out, corrections };
}
