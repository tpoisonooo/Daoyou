import {
  worldActorKey,
  type WorldActorRef,
  type WorldKnowledgeRef,
  type WorldMutationOpKind,
} from '@daoyou/game-domain/world-simulation';

import type { WorldSimulationCatalogIndex } from './catalog.js';
import { worldSimulationCatalogEvidenceFor } from './catalog.js';
import { worldEvidenceRefKey } from './keys.js';
import {
  createWorldSimulationRejection,
  type WorldSimulationRejection,
} from './rejections.js';

const NON_EVIDENCE_SOURCES = new Set<string>(['proposal', 'verdict']);

export type WorldSimulationOpContext = {
  opIndex: number;
  op: WorldMutationOpKind;
};

/**
 * Evidence must be a real world reference the acting subject could know.
 * Proposals and verdicts are decisions, not observations, so they can never
 * justify a relation or doctrine change by themselves.
 */
export function checkWorldEvidenceRefs(
  actor: WorldActorRef,
  refs: readonly WorldKnowledgeRef[],
  catalogIndex: WorldSimulationCatalogIndex,
  context: WorldSimulationOpContext,
): WorldSimulationRejection | null {
  const seen = new Set<string>();
  const actorKey = worldActorKey(actor);
  const known =
    actor.kind === 'world'
      ? null
      : worldSimulationCatalogEvidenceFor(catalogIndex, actorKey);
  for (const ref of refs) {
    const refKey = worldEvidenceRefKey(ref);
    if (seen.has(refKey)) {
      return createWorldSimulationRejection(
        'validation',
        'evidence_duplicate',
        `Evidence ref ${refKey} is repeated`,
        context,
      );
    }
    seen.add(refKey);
    if (NON_EVIDENCE_SOURCES.has(ref.source)) {
      return createWorldSimulationRejection(
        'validation',
        'evidence_invalid_source',
        `Evidence ref ${refKey} is a decision, not a world observation`,
        context,
      );
    }
    if (known && !known.has(refKey)) {
      return createWorldSimulationRejection(
        'validation',
        'evidence_unknown',
        `Actor ${actorKey} does not know evidence ${refKey}`,
        context,
      );
    }
  }
  return null;
}
