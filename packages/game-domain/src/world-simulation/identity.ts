import { z } from 'zod';

export const WORLD_STABLE_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,95}$/;
export const WORLD_RESOURCE_ID_PATTERN = /^[a-z][a-z0-9]*(?:[._-][a-z0-9]+)*$/;
export const WORLD_WORLD_ID_PATTERN = /^world\.[a-z0-9][a-z0-9._:-]{0,57}$/;
export const WORLD_CONTENT_HASH_PATTERN = /^sha256:[0-9a-f]{64}$/;
export const WORLD_PROGRAM_HASH_PATTERN = WORLD_CONTENT_HASH_PATTERN;

/** Stable identity minted by content seeds or the world executor. */
export const WorldStableIdSchema = z
  .string()
  .regex(WORLD_STABLE_ID_PATTERN, 'Expected a stable world identifier');

export const WorldResourceIdSchema = z
  .string()
  .max(96)
  .regex(WORLD_RESOURCE_ID_PATTERN, 'Expected a world resource identifier');

export const WorldWorldIdSchema = z
  .string()
  .regex(WORLD_WORLD_ID_PATTERN, 'Expected a world identifier');

export const WorldRevisionSchema = z
  .number()
  .int()
  .min(0)
  .max(Number.MAX_SAFE_INTEGER);

export const WorldTickSchema = z
  .number()
  .int()
  .min(0)
  .max(Number.MAX_SAFE_INTEGER);

export const WorldContentHashSchema = z
  .string()
  .regex(WORLD_CONTENT_HASH_PATTERN, 'Expected a sha256 content hash');

export const WorldProgramHashSchema = WorldContentHashSchema;

export const WORLD_KNOWLEDGE_SOURCE_VALUES = [
  'proposal',
  'verdict',
  'applied-fact',
  'domain-event',
  'story-beat',
  'npc-memory',
  'observation',
  'world-snapshot',
  'content',
] as const;

export const WorldKnowledgeRefSchema = z.strictObject({
  source: z.enum(WORLD_KNOWLEDGE_SOURCE_VALUES),
  refId: WorldStableIdSchema,
});

export const WorldAreaLocationRefSchema = z.strictObject({
  kind: z.literal('area'),
  areaId: WorldStableIdSchema,
  placeId: WorldStableIdSchema,
});

export const WorldNodeLocationRefSchema = z.strictObject({
  kind: z.literal('node'),
  nodeId: WorldStableIdSchema,
});

export const WorldLocationRefSchema = z.discriminatedUnion('kind', [
  WorldAreaLocationRefSchema,
  WorldNodeLocationRefSchema,
]);

export const WORLD_ACTOR_KINDS = [
  'faction',
  'npc',
  'aggregate',
  'player',
  'world',
] as const;

export const WorldFactionActorRefSchema = z.strictObject({
  kind: z.literal('faction'),
  id: WorldStableIdSchema,
});

export const WorldNpcActorRefSchema = z.strictObject({
  kind: z.literal('npc'),
  id: WorldStableIdSchema,
});

export const WorldAggregateActorRefSchema = z.strictObject({
  kind: z.literal('aggregate'),
  id: WorldStableIdSchema,
});

export const WorldPlayerActorRefSchema = z.strictObject({
  kind: z.literal('player'),
  id: z.uuid(),
});

export const WorldSystemActorRefSchema = z.strictObject({
  kind: z.literal('world'),
  id: WorldWorldIdSchema,
});

export const WorldActorRefSchema = z.discriminatedUnion('kind', [
  WorldFactionActorRefSchema,
  WorldNpcActorRefSchema,
  WorldAggregateActorRefSchema,
  WorldPlayerActorRefSchema,
  WorldSystemActorRefSchema,
]);

export type WorldStableId = z.infer<typeof WorldStableIdSchema>;
export type WorldResourceId = z.infer<typeof WorldResourceIdSchema>;
export type WorldWorldId = z.infer<typeof WorldWorldIdSchema>;
export type WorldRevision = z.infer<typeof WorldRevisionSchema>;
export type WorldTick = z.infer<typeof WorldTickSchema>;
export type WorldProgramHash = z.infer<typeof WorldProgramHashSchema>;
export type WorldContentHash = z.infer<typeof WorldContentHashSchema>;
export type WorldKnowledgeRef = z.infer<typeof WorldKnowledgeRefSchema>;
export type WorldAreaLocationRef = z.infer<typeof WorldAreaLocationRefSchema>;
export type WorldNodeLocationRef = z.infer<typeof WorldNodeLocationRefSchema>;
export type WorldLocationRef = z.infer<typeof WorldLocationRefSchema>;
export type WorldActorRef = z.infer<typeof WorldActorRefSchema>;
export type WorldFactionActorRef = z.infer<typeof WorldFactionActorRefSchema>;
export type WorldNpcActorRef = z.infer<typeof WorldNpcActorRefSchema>;
export type WorldAggregateActorRef = z.infer<
  typeof WorldAggregateActorRefSchema
>;
export type WorldPlayerActorRef = z.infer<typeof WorldPlayerActorRefSchema>;
export type WorldSystemActorRef = z.infer<typeof WorldSystemActorRefSchema>;

export function worldLocationKey(location: WorldLocationRef): string {
  if (location.kind === 'area') {
    return `area/${location.areaId}/${location.placeId}`;
  }
  return `node/${location.nodeId}`;
}

export function sameWorldLocation(
  left: WorldLocationRef,
  right: WorldLocationRef,
): boolean {
  return worldLocationKey(left) === worldLocationKey(right);
}

export function worldActorKey(actor: WorldActorRef): string {
  return `${actor.kind}:${actor.id}`;
}

export function sameWorldActor(
  left: WorldActorRef,
  right: WorldActorRef,
): boolean {
  return worldActorKey(left) === worldActorKey(right);
}
