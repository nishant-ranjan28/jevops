import type { FactCorrection } from '../types';
import type { PullRequestContext } from './client';
import { PATH } from './paths';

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
): { raw: Record<string, unknown>; corrections: FactCorrection[] } {
  const out: Record<string, unknown> = { ...raw };
  const corrections: FactCorrection[] = [];
  const settled = new Set<string>();
  const complete = !pr.filesTruncated;
  const any = (pattern: RegExp) => pr.files.some((f) => pattern.test(f.filename));

  const set = (field: string, value: unknown) => {
    settled.add(field);
    if (JSON.stringify(out[field]) === JSON.stringify(value)) return;
    // A field the model never sent is filled in, not "corrected".
    if (out[field] !== undefined && out[field] !== null) {
      corrections.push({ field, model: JSON.stringify(out[field]), github: JSON.stringify(value) });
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

  // With a partial file list, "no test file seen" proves nothing.
  if (any(PATH.test)) set('hasTests', true);
  else if (complete) {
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
