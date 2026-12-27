/**
 * Credentials with a shape distinctive enough to block on. Generic
 * "password = ..." matching is left out: a hard block must rarely be wrong.
 */
const SECRET = new RegExp(
  [
    'AKIA(?!IOSFODNN7EXAMPLE)[0-9A-Z]{16}', // AWS access key id (not the documented example)
    'gh[pousr]_[A-Za-z0-9]{36,}', // GitHub tokens
    'github_pat_[A-Za-z0-9_]{60,}',
    'sk-(?:ant-|proj-|or-v1-)?[A-Za-z0-9_-]{32,}', // OpenAI, Anthropic, OpenRouter
    'gsk_[A-Za-z0-9]{40,}', // Groq
    'sk_live_[A-Za-z0-9]{24,}', // Stripe
    'xox[abprs]-[0-9A-Za-z-]{20,}', // Slack
    'AIza[0-9A-Za-z_-]{35}', // Google API key
    '-----BEGIN (?:[A-Z]+ )?PRIVATE KEY-----',
  ].map((p) => `(?<![A-Za-z0-9_])(?:${p})`).join('|'),
  'g',
);

/** Files whose added lines carry a credential. */
export function filesAddingSecrets(files: { filename: string; patch?: string }[]): string[] {
  return files
    .filter((f) => f.patch?.split('\n').some((line) => line.startsWith('+') && line.search(SECRET) >= 0))
    .map((f) => f.filename);
}

/** Keep credentials out of anything sent to a model provider. */
export function redactSecrets(text: string): string {
  return text.replace(SECRET, '[REDACTED SECRET]');
}
