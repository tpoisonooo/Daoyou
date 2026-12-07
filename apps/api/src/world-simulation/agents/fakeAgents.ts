import {
  WorldMutationProgramV1Schema,
  type WorldTransitionProposalV1,
} from '@daoyou/game-domain/world-simulation';
import { Injectable } from '@nestjs/common';
import { stableCompactStringify } from '@server/utils/llmPayload.js';
import {
  WORLD_AGENT_ACTOR_PROPOSAL_LABEL,
  WORLD_AGENT_HEAVEN_VERDICT_LABEL,
  WorldAgentPlanSchema,
  WorldHeavenDecisionSchema,
  type WorldAgentFakeDecision,
  type WorldAgentGeneratedDecision,
  type WorldAgentGeneratedPlan,
  type WorldAgentPlan,
  type WorldAgentViewV1,
  type WorldAgentVisibleLocation,
  type WorldHeavenViewV1,
} from './types.js';

function chooseEvidenceKeys(
  view: WorldAgentViewV1,
  preferred: readonly string[],
): string[] {
  const available = new Set(view.knownEvidence.map((entry) => entry.key));
  const chosen = preferred.filter((key) => available.has(key));
  if (chosen.length > 0) {
    return chosen.slice(0, view.limits.maxEvidenceRefs);
  }
  return view.knownEvidence
    .slice(0, Math.min(2, view.limits.maxEvidenceRefs))
    .map((entry) => entry.key);
}

function chooseLocation(
  view: WorldAgentViewV1,
  preferredPlaceIds: readonly string[],
): WorldAgentVisibleLocation | null {
  for (const placeId of preferredPlaceIds) {
    const match = view.visibleLocations.find(
      (location) =>
        location.location.kind === 'area' &&
        location.location.placeId === placeId,
    );
    if (match) return match;
  }
  return view.visibleLocations[0] ?? null;
}

function schedulePlan(input: {
  view: WorldAgentViewV1;
  preferredLocations: readonly string[];
  preferredEvidence: readonly string[];
  dueTickOffset: number;
  summary: string;
  rationale: string;
}): WorldAgentPlan {
  const location = chooseLocation(input.view, input.preferredLocations);
  if (!location) {
    throw new Error(
      `No visible location is available for ${input.view.actorKey}`,
    );
  }
  return WorldAgentPlanSchema.parse({
    kind: 'schedule.self',
    dueTickOffset: input.dueTickOffset,
    locationKey: location.key,
    summary: input.summary,
    rationale: input.rationale,
    evidenceRefKeys: chooseEvidenceKeys(
      input.view,
      input.preferredEvidence,
    ),
  });
}

function fakePlan(view: WorldAgentViewV1): WorldAgentPlan {
  switch (view.actor.id) {
    case 'wanqiao':
      return schedulePlan({
        view,
        preferredLocations: [
          'foothill-pavilion',
          'baishui-ferry',
          'baishui-town',
        ],
        preferredEvidence: [
          'content:SECT_WANQIAO',
          'content:wanqiao',
          'content:sect-array',
        ],
        dueTickOffset: 2,
        summary:
          '派一名低调的买药弟子到接引亭一带问药路，先不与巡山照面。',
        rationale:
          '本山订单已拖、草木园不足；接引阵与山门声响是眼下能确认的路径。先听清动静，再决定是否加价或改走别路。',
      });
    case 'huangfeng':
      return schedulePlan({
        view,
        preferredLocations: ['foothill-pavilion', 'baishui-ferry'],
        preferredEvidence: [
          'content:TN_YUE_01',
          'content:SAT_TN_04',
          'content:SAT_TN_07',
        ],
        dueTickOffset: 1,
        summary:
          '按例派巡山弟子到接引亭与柳坡查货，留下可回看的抽税记录。',
        rationale:
          '本月药税不足，万窍山又在附近买药；以可见巡逻维持地界，但不在没有证据时挑起冲突。',
      });
    case 'ahe':
      return WorldAgentPlanSchema.parse({
        kind: 'doctrine.revise',
        summary:
          '河上不太平，先护船客与船况，再谈货运；不替任何一方夹带私货，也不因一时高价破例夜渡。',
        rationale:
          '近来水路不太平，巡山与宗门都可能把船当筹码；按客簿与熟客经验，先把人和船送到岸，再谈别的。',
        evidenceRefKeys: chooseEvidenceKeys(view, [
          'story-beat:mine-baishui',
          'content:ahe',
          'content:mine-baishui-ask',
        ]),
      });
    case 'baishui-town-populace':
      return schedulePlan({
        view,
        preferredLocations: ['baishui-town', 'baishui-ferry'],
        preferredEvidence: [
          'content:pharmacy-keeper',
          'story-beat:mine-baishui-medicine',
          'content:baishui-town',
        ],
        dueTickOffset: 1,
        summary:
          '掌柜与船工核对药铺库存、欠账与明日渡船，先保镇民常用药。',
        rationale:
          '药铺周转紧张、外宗订单积压；先按镇民优先的规矩盘账，再决定进货与渡船安排。',
      });
    default:
      throw new Error(`Unsupported fake agent subject: ${view.actor.id}`);
  }
}

function reviseProgram(input: {
  view: WorldHeavenViewV1;
  proposal: WorldTransitionProposalV1;
}): WorldTransitionProposalV1['originalProgram'] | null {
  const { view, proposal } = input;
  const ops = proposal.originalProgram.ops.map((op) => {
    if (op.op === 'schedule.create') {
      const clamped = Math.max(
        view.world.tick,
        Math.min(op.dueTick, view.world.tick + 2),
      );
      const dueTick =
        clamped === op.dueTick ? Math.max(view.world.tick, view.world.tick + 3) : clamped;
      return { ...op, dueTick };
    }
    if (op.op === 'doctrine.revise') {
      const suffix = '（天道裁定：先顾船客与可验证的承诺。）';
      const summary = `${op.revision.summary.slice(0, 1000 - suffix.length)}${suffix}`;
      return {
        ...op,
        revision: {
          ...op.revision,
          summary,
        },
      };
    }
    return op;
  });
  const program = WorldMutationProgramV1Schema.parse({
    ...proposal.originalProgram,
    ops,
  });
  if (
    stableCompactStringify(program) ===
    stableCompactStringify(proposal.originalProgram)
  ) {
    return null;
  }
  return program;
}

@Injectable()
export class WorldSimulationFakeAgentService {
  propose(view: WorldAgentViewV1): WorldAgentGeneratedPlan {
    return {
      plan: fakePlan(view),
      provider: {
        provider: 'fake',
        label: WORLD_AGENT_ACTOR_PROPOSAL_LABEL,
        degraded: false,
      },
    };
  }

  adjudicate(input: {
    view: WorldHeavenViewV1;
    proposal: WorldTransitionProposalV1;
    fakeDecision?: WorldAgentFakeDecision;
  }): WorldAgentGeneratedDecision {
    const provider = {
      provider: 'fake' as const,
      label: WORLD_AGENT_HEAVEN_VERDICT_LABEL,
      degraded: false,
    };
    if (input.fakeDecision === 'rejected') {
      return {
        decision: WorldHeavenDecisionSchema.parse({
          decision: 'rejected',
          rationale:
            '确定性本地裁决：按保守策略退回该提案；原程序不改动世界，也不产生任何事实。',
        }),
        provider,
      };
    }
    if (input.fakeDecision === 'revised') {
      const revisedProgram = reviseProgram(input);
      if (!revisedProgram) {
        return {
          decision: WorldHeavenDecisionSchema.parse({
            decision: 'rejected',
            rationale:
              '确定性本地裁决：该程序没有可在当前证据内安全收窄的操作，退回原提案。',
          }),
          provider,
        };
      }
      return {
        decision: WorldHeavenDecisionSchema.parse({
          decision: 'revised',
          rationale:
            '确定性本地裁决：原程序方向可行，但把执行时点或表述收回到当前证据能支撑的范围；原程序保留，裁决程序独立保存。',
          revisedProgram,
        }),
        provider,
      };
    }
    return {
      decision: WorldHeavenDecisionSchema.parse({
        decision: 'approved',
        rationale:
          '确定性本地裁决：程序只引用主体已知证据，权限、守恒、日程与剧情保护均通过，批准原程序。',
      }),
      provider,
    };
  }
}
