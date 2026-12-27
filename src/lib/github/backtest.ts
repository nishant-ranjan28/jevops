/**
 * Shadow run: what the policy would have said about pull requests that were
 * already merged. It reads only; comment settings are removed first.
 */
import { runAnalysis } from '../pipeline';
import { STANCE_LABEL, STANCE_RANK, type AnalysisResult } from '../types';
import { listMergedPullRequests } from './client';

export const MAX_BACKTEST = 50;

export async function backtest(repo: string, count: number, log: (line: string) => void): Promise<string> {
  const match = repo.match(/^([\w.-]+)\/([\w.-]+)$/);
  if (!match) throw new Error('Give the repository as owner/name.');
  if (!Number.isInteger(count) || count < 1 || count > MAX_BACKTEST) {
    throw new Error(`Count must be a whole number from 1 to ${MAX_BACKTEST}.`);
  }
  delete process.env.JEVOPS_POST_PR_COMMENTS;

  const numbers = await listMergedPullRequests(match[1], match[2], count);
  const rows: string[] = [];
  let stopped = 0;
  let reviewed = 0;

  for (const number of numbers) {
    let result: AnalysisResult | null = null;
    let error = '';
    for await (const event of runAnalysis({ mode: 'pr-risk', input: '', prUrl: `${repo}#${number}` })) {
      if (event.type === 'error') error = event.message;
      if (event.type === 'result') result = event.result;
    }
    if (!result) {
      rows.push(`| #${number} | error | | ${error.replace(/[|\r\n]/g, ' ')} |`);
    } else {
      const { decision, trace, meta } = result;
      reviewed++;
      if (STANCE_RANK[decision.stance] >= STANCE_RANK.HOLD) stopped++;
      rows.push(
        `| #${number} | ${STANCE_LABEL[decision.stance]}${meta.source === 'mock' ? ' (mock)' : ''} | ${decision.score} | ${trace.slice(0, 3).map((r) => r.id).join(', ')} |`,
      );
    }
    log(`${rows.length}/${numbers.length} #${number}`);
  }

  return [
    `## Backtest of ${repo}`,
    '',
    `${stopped} of ${reviewed} merged pull requests would have been held or blocked.`,
    '',
    '| PR | Stance | Score | Top rules |',
    '|---|---|---:|---|',
    ...rows,
    '',
  ].join('\n');
}
