import { z } from 'zod';

import {
  WorldKnowledgeRefSchema,
  WorldLocationRefSchema,
  WorldNpcActorRefSchema,
  WorldPlayerActorRefSchema,
  WorldRevisionSchema,
  WorldStableIdSchema,
  WorldWorldIdSchema,
} from './identity.js';

export const WorldFactionIdentityV1Schema = z.strictObject({
  version: z.literal(1),
  factionId: WorldStableIdSchema,
  displayName: z.string().trim().min(1).max(64),
  homeLocation: WorldLocationRefSchema,
  sectId: WorldStableIdSchema.optional(),
  sourceRefs: z.array(WorldKnowledgeRefSchema).max(16),
});

export const WORLD_NPC_ROLE_VALUES = ['core', 'simulated'] as const;

export const WORLD_NPC_ALIAS_SOURCE_VALUES = [
  'map-npc',
  'story-entry',
  'performance-cast',
  'content-ref',
  'legacy',
] as const;

export const WorldNpcAliasSchema = z.strictObject({
  source: z.enum(WORLD_NPC_ALIAS_SOURCE_VALUES),
  sourceId: WorldStableIdSchema,
});

const distinctNpcAliases = z
  .array(WorldNpcAliasSchema)
  .max(16)
  .refine(
    (aliases) =>
      new Set(aliases.map((alias) => `${alias.source}:${alias.sourceId}`))
        .size === aliases.length,
    'NPC aliases must be unique',
  );

export const WorldNpcIdentityV1Schema = z.strictObject({
  version: z.literal(1),
  npcId: WorldStableIdSchema,
  displayName: z.string().trim().min(1).max(64),
  role: z.enum(WORLD_NPC_ROLE_VALUES),
  storyProtected: z.boolean(),
  aliases: distinctNpcAliases,
  homeLocation: WorldLocationRefSchema,
});

export const WORLD_NPC_STATUS_VALUES = [
  'active',
  'dead',
  'missing',
  'departed',
] as const;

export const WorldNpcStateV1Schema = z.strictObject({
  version: z.literal(1),
  worldId: WorldWorldIdSchema,
  npc: WorldNpcActorRefSchema,
  status: z.enum(WORLD_NPC_STATUS_VALUES),
  location: WorldLocationRefSchema,
  revision: WorldRevisionSchema,
});

export const WORLD_RELATION_SCORE_MAX = 1_000_000;

const WorldRelationScoreSchema = z
  .number()
  .int()
  .min(0)
  .max(WORLD_RELATION_SCORE_MAX);

export const WorldRelationScoresSchema = z.strictObject({
  familiarity: WorldRelationScoreSchema,
  trust: WorldRelationScoreSchema,
  debt: WorldRelationScoreSchema,
  fear: WorldRelationScoreSchema,
});

export const WorldNpcPlayerRelationV1Schema = z.strictObject({
  version: z.literal(1),
  worldId: WorldWorldIdSchema,
  npc: WorldNpcActorRefSchema,
  player: WorldPlayerActorRefSchema,
  scores: WorldRelationScoresSchema,
  revision: WorldRevisionSchema,
  evidenceRefs: z.array(WorldKnowledgeRefSchema).min(1).max(16),
});

export const WorldDoctrineRevisionDraftSchema = z
  .strictObject({
    revisionId: WorldStableIdSchema,
    basedOnRevisionId: WorldStableIdSchema.optional(),
    doctrineRef: WorldStableIdSchema,
    evidenceRefs: z.array(WorldKnowledgeRefSchema).min(1).max(16),
    summary: z.string().trim().min(1).max(1000),
  })
  .refine(
    (revision) =>
      revision.basedOnRevisionId === undefined ||
      revision.basedOnRevisionId !== revision.revisionId,
    'A doctrine revision cannot be based on itself',
  );

export const WorldDoctrineRevisionV1Schema = z
  .strictObject({
    version: z.literal(1),
    worldId: WorldWorldIdSchema,
    npc: WorldNpcActorRefSchema,
    revisionId: WorldStableIdSchema,
    basedOnRevisionId: WorldStableIdSchema.optional(),
    doctrineRef: WorldStableIdSchema,
    evidenceRefs: z.array(WorldKnowledgeRefSchema).min(1).max(16),
    summary: z.string().trim().min(1).max(1000),
    worldRevision: WorldRevisionSchema,
  })
  .refine(
    (revision) =>
      revision.basedOnRevisionId === undefined ||
      revision.basedOnRevisionId !== revision.revisionId,
    'A doctrine revision cannot be based on itself',
  );

export type WorldFactionIdentityV1 = z.infer<
  typeof WorldFactionIdentityV1Schema
>;
export type WorldNpcAlias = z.infer<typeof WorldNpcAliasSchema>;
export type WorldNpcIdentityV1 = z.infer<typeof WorldNpcIdentityV1Schema>;
export type WorldNpcStateV1 = z.infer<typeof WorldNpcStateV1Schema>;
export type WorldRelationScores = z.infer<typeof WorldRelationScoresSchema>;
export type WorldNpcPlayerRelationV1 = z.infer<
  typeof WorldNpcPlayerRelationV1Schema
>;
export type WorldDoctrineRevisionDraft = z.infer<
  typeof WorldDoctrineRevisionDraftSchema
>;
export type WorldDoctrineRevisionV1 = z.infer<
  typeof WorldDoctrineRevisionV1Schema
>;
