/**
 * Per-repository policy settings, read from `.jevops.json` on the pull
 * request's base branch so a change cannot loosen the rules that judge it.
 */
import { z } from 'zod';
import { prRiskRules } from '../jev/policies/pr-risk';

export const REPO_CONFIG_PATH = '.jevops.json';

const score = z.number().int().min(0).max(100);
// Bounded because the live review reads this file from any public repository.
const glob = z.string().min(1).max(100).refine((g) => (g.match(/\*+/g)?.length ?? 0) <= 4, 'at most 4 wildcards');

const schema = z.strictObject({
  disabledRules: z
    .array(z.string().refine((id) => prRiskRules.some((r) => r.id === id), 'no such rule'))
    .max(50)
    .default([]),
  thresholds: z
    .strictObject({ blockScore: score, holdScore: score, stagedRolloutScore: score, featureFlagScore: score })
    .partial()
    .default({}),
  /** Changes under these paths are held for a security review. */
  sensitivePaths: z.array(glob).max(20).default([]),
});

export type RepoConfig = z.infer<typeof schema>;

/** Throws with a readable message: a broken config must not be silently ignored. */
export function parseRepoConfig(text: string): RepoConfig {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error(`${REPO_CONFIG_PATH} is not valid JSON.`);
  }
  const parsed = schema.safeParse(data);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    throw new Error(`${REPO_CONFIG_PATH}: ${issue.path.join('.') || 'file'}: ${issue.message}`);
  }
  return parsed.data;
}

/**
 * `*` matches within a path segment, `**` across them. Matched by dynamic
 * programming rather than a RegExp, so no pattern can backtrack badly.
 */
export function matchesGlob(path: string, pattern: string): boolean {
  const tokens = pattern.match(/\*\*\/|\*\*|\*|[^*]/g) ?? [];
  let reach = new Array<boolean>(path.length + 1).fill(false);
  reach[0] = true;
  for (const token of tokens) {
    const next = new Array<boolean>(path.length + 1).fill(false);
    let open = false;
    for (let i = 0; i <= path.length; i++) {
      if (token === '**') next[i] = open ||= reach[i];
      else if (token === '**/') {
        // Zero or more whole directories.
        next[i] = reach[i] || (open && path[i - 1] === '/');
        open ||= reach[i];
      } else if (token === '*') {
        open = reach[i] || (open && path[i - 1] !== '/');
        next[i] = open;
      } else next[i] = i > 0 && reach[i - 1] && path[i - 1] === token;
    }
    reach = next;
  }
  return reach[path.length];
}
