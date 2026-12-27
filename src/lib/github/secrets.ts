/**
 * Credentials with a shape distinctive enough to block on. Generic
 * "password = ..." matching is left out: a hard block must rarely be wrong.
 */
const SECRET = new RegExp(
  [
    'AKIA(?!IOSFODNN7EXAMPLE)[0-9A-Z]{16}', // AWS access key id (not the documented example)
    'gh[pousr]_[A-Za-z0-9]{36,}', // GitHub tokens
    'github_pat_[A-Za-z0-9_]{60,}',
    'sk-(?:ant-|proj-|or-v1-)[A-Za-z0-9_-]{32,}', // Anthropic, OpenAI project, OpenRouter
    'sk-[A-Za-z0-9]{32,}', // older OpenAI; no hyphens, so kebab-case names do not match
    'gsk_[A-Za-z0-9]{40,}', // Groq
    'sk_live_[A-Za-z0-9]{24,}', // Stripe
    'xox[abprs]-[0-9A-Za-z-]{20,}', // Slack
    'AIza[0-9A-Za-z_-]{35}', // Google API key
  ].map((p) => `(?<![A-Za-z0-9_-])(?:${p})`).join('|') + '|-----BEGIN (?:[A-Z]+ )?PRIVATE KEY-----',
  'g',
);

/**
 * A whole key block, not just its header. Without an END line (a cut hunk) it
 * runs to the next hunk or the end of the text.
 */
const PRIVATE_KEY_BLOCK =
  /-----BEGIN (?:[A-Z]+ )?PRIVATE KEY-----[\s\S]*?(?:-----END (?:[A-Z]+ )?PRIVATE KEY-----|(?=\n@@)|$)/g;

/** Files whose added lines carry a credential. */
export function filesAddingSecrets(files: { filename: string; patch?: string }[]): string[] {
  return files
    .filter((f) => f.patch?.split('\n').some((line) => line.startsWith('+') && line.search(SECRET) >= 0))
    .map((f) => f.filename);
}

/** Keep credentials out of anything sent to a model provider. */
export function redactSecrets(text: string): string {
  return text.replace(PRIVATE_KEY_BLOCK, '[REDACTED SECRET]').replace(SECRET, '[REDACTED SECRET]');
}
