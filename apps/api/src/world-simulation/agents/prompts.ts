import { readFileSync } from 'node:fs';
import {
  parsePromptTemplateMarkdown,
  renderPromptTemplate,
  type PromptTemplateFile,
  type RenderedPrompt,
} from '@server/lib/prompts/index.js';
import { stableCompactStringify } from '@server/utils/llmPayload.js';
import type { WorldAgentViewV1, WorldHeavenViewV1 } from './types.js';

function loadTemplate(source: string, id: string): PromptTemplateFile {
  const template = parsePromptTemplateMarkdown(
    readFileSync(new URL(`../../prompts/${source}`, import.meta.url), 'utf8'),
    source,
  );
  if (template.id !== id) {
    throw new Error(`Prompt 模板 id 不匹配: ${source} 声明为 ${template.id}`);
  }
  return template;
}

const ACTOR_PROPOSAL_TEMPLATE = loadTemplate(
  'world-actor-proposal.md',
  'world-actor-proposal',
);
const HEAVEN_VERDICT_TEMPLATE = loadTemplate(
  'world-heaven-verdict.md',
  'world-heaven-verdict',
);

function allowedActions(view: WorldAgentViewV1) {
  return [
    {
      kind: 'schedule.self' as const,
      dueTickOffset: {
        min: 1,
        max: view.limits.maxScheduleDueTickOffset,
      },
      locationKey: 'Must be one of visibleLocations[].key',
      summary: 'What the actor schedules, 1-500 Chinese characters',
      rationale: 'Why now, grounded only in knownEvidence, 1-2000 characters',
      evidenceRefKeys: `Up to ${view.limits.maxEvidenceRefs} keys copied from knownEvidence`,
    },
    ...(view.actor.kind === 'npc'
      ? [
          {
            kind: 'doctrine.revise' as const,
            summary:
              'A revised self-doctrine summary, 1-1000 Chinese characters',
            rationale:
              'Which known evidence and experience require the revision, 1-2000 characters',
            evidenceRefKeys: `1-${view.limits.maxEvidenceRefs} keys copied from knownEvidence`,
          },
        ]
      : []),
  ];
}

export function renderWorldActorProposalPrompt(
  view: WorldAgentViewV1,
): RenderedPrompt {
  return renderPromptTemplate(ACTOR_PROPOSAL_TEMPLATE, {
    payloadJson: stableCompactStringify({
      ...view,
      allowedActions: allowedActions(view),
    }),
  });
}

export function renderWorldHeavenVerdictPrompt(
  view: WorldHeavenViewV1,
): RenderedPrompt {
  return renderPromptTemplate(HEAVEN_VERDICT_TEMPLATE, {
    payloadJson: stableCompactStringify(view),
  });
}
