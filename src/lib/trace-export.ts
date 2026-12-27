/** The decision trace as text to paste into a PR, ticket or postmortem. Same run, same output. */
import type { FiredRule } from './jev/engine';
import { STANCE_LABEL, type Divergence, type JevDecision, type LlmRecommendation } from './types';

export interface TraceExport {
  decision: JevDecision;
  trace: FiredRule<string>[];
  llm: LlmRecommendation;
  divergence: Divergence;
}

const signed = (n: number) => (n > 0 ? `+${n}` : `${n}`);

export function traceToJson({ decision, trace, llm, divergence }: TraceExport): string {
  return JSON.stringify({ decision, trace, llm, divergence }, null, 2);
}

export function traceToMarkdown({ decision, trace, llm, divergence }: TraceExport): string {
  const sum = trace.reduce((total, r) => total + r.weight, 0);
  const lines = [
    `## ${decision.headline}`,
    '',
    `Policy \`${decision.policyId}\` v${decision.policyVersion} · ${decision.scoreLabel} ${decision.score}/100 · ${decision.severityLabel}`,
    '',
    '### Rules that fired',
    ...(trace.length ? trace.map((r) => `- \`${r.id}\` (${signed(r.weight)}) ${r.label}`) : ['None.']),
    '',
    `Score: ${trace.map((r) => signed(r.weight)).join(' ') || '0'} = ${sum}${sum !== decision.score ? `, clamped to ${decision.score}` : ''}`,
  ];
  if (decision.veto) lines.push('', `**Hard veto:** \`${decision.veto.ruleId}\` ${decision.veto.label} (${decision.veto.threshold})`);
  lines.push(
    '',
    divergence.agree
      ? `The model agreed: ${STANCE_LABEL[llm.stance]}.`
      : `The model recommended ${STANCE_LABEL[llm.stance]} and was overridden with ${STANCE_LABEL[divergence.jevStance]}.`,
    '',
    '### Required actions',
    ...decision.requiredActions.map((a) => `- ${a}`),
  );
  return `${lines.join('\n')}\n`;
}
