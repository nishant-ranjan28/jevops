import { refToUrl, type PullRequestRef } from './url';

/**
 * A very small GitHub REST client — no SDK.
 *
 * Runs server-side only. GITHUB_TOKEN, when present, raises the rate limit
 * from 60/hour to 5000/hour; it is read here and never leaves the server.
 * The only write is the opt-in PR comment (`upsertPullRequestComment`).
 */

export type GitHubErrorKind =
  | 'not-found'
  | 'private-or-missing'
  | 'rate-limited'
  | 'bad-credentials'
  | 'forbidden'
  | 'network'
  | 'unexpected';

export class GitHubError extends Error {
  readonly kind: GitHubErrorKind;
  /** Safe to render directly in the UI. */
  readonly userMessage: string;
  readonly status?: number;

  constructor(kind: GitHubErrorKind, userMessage: string, status?: number) {
    super(userMessage);
    this.name = 'GitHubError';
    this.kind = kind;
    this.userMessage = userMessage;
    this.status = status;
  }
}

export interface PullRequestFile {
  filename: string;
  /** Where a renamed file came from. */
  previousFilename?: string;
  status: string;
  additions: number;
  deletions: number;
  changes: number;
  patch?: string;
}

export interface PullRequestContext {
  ref: PullRequestRef;
  url: string;
  number: number;
  title: string;
  body: string;
  author: string;
  state: string;
  draft: boolean;
  merged: boolean;
  baseBranch: string;
  headBranch: string;
  changedFiles: number;
  additions: number;
  deletions: number;
  files: PullRequestFile[];
  /** True when the PR has more files than the API page we fetched. */
  filesTruncated: boolean;
}

const FILE_PAGE_SIZE = 100;
/** GitHub lists at most 3000 files for a pull request. */
const MAX_FILE_PAGES = 30;

/** Overridable for tests and GitHub Enterprise. Read per call, not at import. */
const apiRoot = () => process.env.GITHUB_API_URL?.trim() || 'https://api.github.com';

function headers(): Record<string, string> {
  const base: Record<string, string> = {
    Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28',
    // GitHub rejects requests without a User-Agent.
    'User-Agent': 'JevOps-Decision-Cockpit',
  };
  const token = process.env.GITHUB_TOKEN?.trim();
  if (token) base.Authorization = `Bearer ${token}`;
  return base;
}

function rateLimitMessage(response: Response): string {
  const reset = response.headers.get('x-ratelimit-reset');
  const authenticated = Boolean(process.env.GITHUB_TOKEN?.trim());
  const when = reset
    ? new Date(Number(reset) * 1000).toISOString().slice(11, 16)
    : null;
  const suffix = authenticated
    ? ''
    : ' Set GITHUB_TOKEN in .env.local to raise the limit from 60 to 5000 requests an hour.';
  return `GitHub rate limit reached${when ? `, resets at ${when} UTC` : ''}.${suffix}`;
}

interface WriteInit {
  method: 'POST' | 'PATCH';
  body: unknown;
}

async function request(path: string, signal?: AbortSignal, write?: WriteInit): Promise<Response> {
  let response: Response;
  try {
    response = await fetch(`${apiRoot()}${path}`, {
      headers: write ? { ...headers(), 'Content-Type': 'application/json' } : headers(),
      signal,
      ...(write ? { method: write.method, body: JSON.stringify(write.body) } : {}),
    });
  } catch (error) {
    if ((error as Error).name === 'AbortError') throw error;
    throw new GitHubError(
      'network',
      `Could not reach the GitHub API: ${(error as Error).message}`,
    );
  }

  if (response.ok) return response;

  const remaining = response.headers.get('x-ratelimit-remaining');
  if (response.status === 403 || response.status === 429) {
    if (remaining === '0') throw new GitHubError('rate-limited', rateLimitMessage(response), response.status);
    throw new GitHubError(
      'private-or-missing',
      'GitHub refused the request. The repository may be private or access-restricted.',
      response.status,
    );
  }
  if (response.status === 401) {
    throw new GitHubError(
      'bad-credentials',
      'GITHUB_TOKEN was rejected by GitHub. Check or remove it.',
      401,
    );
  }
  if (response.status === 404) {
    throw new GitHubError(
      'not-found',
      'No such pull request. It may not exist, or the repository may be private.',
      404,
    );
  }

  throw new GitHubError(
    'unexpected',
    `GitHub returned ${response.status} ${response.statusText || ''}`.trim(),
    response.status,
  );
}

async function json<T>(response: Response): Promise<T> {
  try {
    return (await response.json()) as T;
  } catch {
    throw new GitHubError('unexpected', 'GitHub returned a response that was not valid JSON.');
  }
}

interface RawPull {
  number?: number;
  title?: string;
  body?: string | null;
  state?: string;
  draft?: boolean;
  merged?: boolean;
  user?: { login?: string } | null;
  base?: { ref?: string } | null;
  head?: { ref?: string } | null;
  changed_files?: number;
  additions?: number;
  deletions?: number;
}

interface RawFile {
  filename?: string;
  previous_filename?: string;
  status?: string;
  additions?: number;
  deletions?: number;
  changes?: number;
  patch?: string;
}

/** Fetch the PR and its changed files. Throws GitHubError with a UI-safe message. */
export async function fetchPullRequest(
  ref: PullRequestRef,
  signal?: AbortSignal,
): Promise<PullRequestContext> {
  const base = `/repos/${encodeURIComponent(ref.owner)}/${encodeURIComponent(ref.repo)}/pulls/${ref.number}`;

  const pull = await json<RawPull>(await request(base, signal));
  if (typeof pull.number !== 'number') {
    throw new GitHubError('unexpected', 'GitHub returned a pull request without a number.');
  }

  const rawFiles: RawFile[] = [];
  // Without a token GitHub allows 60 calls an hour; a cut list is already treated cautiously.
  const pages = process.env.GITHUB_TOKEN?.trim() ? MAX_FILE_PAGES : 3;
  for (let page = 1; page <= pages; page++) {
    const batch = await json<RawFile[]>(
      await request(`${base}/files?per_page=${FILE_PAGE_SIZE}${page > 1 ? `&page=${page}` : ''}`, signal),
    );
    if (!Array.isArray(batch)) break;
    rawFiles.push(...batch);
    if (batch.length < FILE_PAGE_SIZE) break;
  }
  const files: PullRequestFile[] = rawFiles.map((f) => ({
    filename: f.filename ?? 'unknown',
    previousFilename: f.previous_filename,
    status: f.status ?? 'modified',
    additions: f.additions ?? 0,
    deletions: f.deletions ?? 0,
    changes: f.changes ?? 0,
    patch: f.patch,
  }));

  const changedFiles = pull.changed_files ?? files.length;

  return {
    ref,
    url: refToUrl(ref),
    number: pull.number,
    title: pull.title ?? '(no title)',
    body: pull.body ?? '',
    author: pull.user?.login ?? 'unknown',
    state: pull.state ?? 'unknown',
    draft: Boolean(pull.draft),
    merged: Boolean(pull.merged),
    baseBranch: pull.base?.ref ?? 'unknown',
    headBranch: pull.head?.ref ?? 'unknown',
    changedFiles,
    additions: pull.additions ?? files.reduce((n, f) => n + f.additions, 0),
    deletions: pull.deletions ?? files.reduce((n, f) => n + f.deletions, 0),
    files,
    filesTruncated: changedFiles > files.length,
  };
}

/** Numbers of the most recently updated merged pull requests, newest first. */
export async function listMergedPullRequests(owner: string, repo: string, count: number): Promise<number[]> {
  const base = `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/pulls`;
  const merged: number[] = [];
  // Closed includes unmerged ones, so read a few pages until there are enough.
  for (let page = 1; page <= 5 && merged.length < count; page++) {
    const batch = await json<{ number?: number; merged_at?: string | null }[]>(
      await request(`${base}?state=closed&sort=updated&direction=desc&per_page=100&page=${page}`),
    );
    if (!Array.isArray(batch)) break;
    for (const pull of batch) if (pull.merged_at && typeof pull.number === 'number') merged.push(pull.number);
    if (batch.length < 100) break;
  }
  return merged.slice(0, count);
}

/** A file's text at a branch, or null when the repository does not have it. */
export async function fetchRepoFile(
  ref: PullRequestRef,
  path: string,
  branch: string,
  signal?: AbortSignal,
): Promise<string | null> {
  const repo = `${encodeURIComponent(ref.owner)}/${encodeURIComponent(ref.repo)}`;
  try {
    const file = await json<{ content?: string; encoding?: string }>(
      await request(`/repos/${repo}/contents/${path}?ref=${encodeURIComponent(branch)}`, signal),
    );
    if (file.encoding !== 'base64' || typeof file.content !== 'string') {
      throw new GitHubError('unexpected', `GitHub did not return the contents of ${path}.`);
    }
    return Buffer.from(file.content, 'base64').toString('utf8');
  } catch (error) {
    if (error instanceof GitHubError && error.kind === 'not-found') return null;
    throw error;
  }
}

/* ------------------------------------------------------------ PR comment */

/** Marks the comment JevOps owns on a pull request, so a re-run edits it instead of adding another. */
export const JEVOPS_COMMENT_MARKER = '<!-- jevops:pr-risk -->';

export interface PostedComment {
  id: number;
  url: string;
  /** True when an existing JevOps comment was edited rather than a new one created. */
  updated: boolean;
}

interface RawComment {
  id?: number;
  body?: string | null;
  html_url?: string;
}

/** Re-labels write failures: a 403/404 on a write means "no permission", not "private repo". */
function asWriteError(error: unknown, repo: string): never {
  if (error instanceof GitHubError && (error.status === 403 || error.status === 404) && error.kind !== 'rate-limited') {
    throw new GitHubError(
      'forbidden',
      `GITHUB_TOKEN may not comment on ${repo}. A fine-grained token needs "Pull requests: write" on that repository.`,
      error.status,
    );
  }
  if (error instanceof GitHubError && error.status === 422) {
    throw new GitHubError('unexpected', 'GitHub rejected the comment body (422).', 422);
  }
  throw error;
}

/**
 * Post the JevOps decision on a pull request, or edit the earlier JevOps
 * comment when one exists (found by `JEVOPS_COMMENT_MARKER` in the first 100
 * comments). Throws GitHubError with a UI-safe message.
 */
export async function upsertPullRequestComment(
  ref: PullRequestRef,
  body: string,
  signal?: AbortSignal,
): Promise<PostedComment> {
  const repo = `${ref.owner}/${ref.repo}`;
  const issue = `/repos/${encodeURIComponent(ref.owner)}/${encodeURIComponent(ref.repo)}/issues`;
  const content = body.includes(JEVOPS_COMMENT_MARKER) ? body : `${JEVOPS_COMMENT_MARKER}\n${body}`;

  let existing: RawComment | undefined;
  try {
    const comments = await json<RawComment[]>(await request(`${issue}/${ref.number}/comments?per_page=100`, signal));
    existing = (Array.isArray(comments) ? comments : [])
      .filter((c) => typeof c.id === 'number' && c.body?.includes(JEVOPS_COMMENT_MARKER))
      .at(-1);
  } catch (error) {
    if ((error as Error).name === 'AbortError') throw error;
    asWriteError(error, repo);
  }

  if (existing?.id !== undefined) {
    try {
      const edited = await json<RawComment>(
        await request(`${issue}/comments/${existing.id}`, signal, { method: 'PATCH', body: { body: content } }),
      );
      return { id: edited.id ?? existing.id, url: edited.html_url ?? existing.html_url ?? '', updated: true };
    } catch (error) {
      if ((error as Error).name === 'AbortError') throw error;
      // Someone else's marked comment, or one we can no longer edit: post a fresh one.
      if (!(error instanceof GitHubError && (error.status === 403 || error.status === 404))) asWriteError(error, repo);
    }
  }

  try {
    const created = await json<RawComment>(
      await request(`${issue}/${ref.number}/comments`, signal, { method: 'POST', body: { body: content } }),
    );
    return { id: created.id ?? 0, url: created.html_url ?? '', updated: false };
  } catch (error) {
    if ((error as Error).name === 'AbortError') throw error;
    asWriteError(error, repo);
  }
}
