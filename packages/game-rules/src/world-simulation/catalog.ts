import { z } from 'zod';

import {
  compareWorldAmounts,
  worldActorKey,
  WorldAggregateActorRefSchema,
  WorldAmountSchema,
  WorldFactionActorRefSchema,
  WorldKnowledgeRefSchema,
  worldLocationKey,
  WorldLocationRefSchema,
  WorldNpcActorRefSchema,
  WorldPositiveAmountSchema,
  WorldResourceIdSchema,
  WorldResourceKindV1Schema,
  WorldStableIdSchema,
  WorldWorldIdSchema,
  type WorldResourceId,
  type WorldResourceKindV1,
  type WorldStableId,
} from '@daoyou/game-domain/world-simulation';

import { worldEvidenceRefKey, worldGrowthRuleLookupKey } from './keys.js';

/**
 * Content catalogs register concrete faction, NPC and aggregate actors only.
 * Player identities are strict protocol actors minted by the server session and
 * must never become content registration rows.
 */
export const WorldCatalogActorRefSchema = z.discriminatedUnion('kind', [
  WorldFactionActorRefSchema,
  WorldNpcActorRefSchema,
  WorldAggregateActorRefSchema,
]);

/**
 * A host-supplied growth rule. Content owns seasons and habitats; this package
 * only settles a resolved per-world-day rate against a stock.
 */
export const WorldGrowthRuleV1Schema = z.strictObject({
  version: z.literal(1),
  growthRuleId: WorldStableIdSchema,
  resourceId: WorldResourceIdSchema,
  location: WorldLocationRefSchema,
  amountPerWorldDay: WorldAmountSchema,
  maxAmountPerApplication: WorldPositiveAmountSchema,
});

export const WorldStoryProtectionV1Schema = z.strictObject({
  version: z.literal(1),
  protectedActors: z.array(WorldCatalogActorRefSchema).max(64),
  nonClaimantActors: z.array(WorldCatalogActorRefSchema).max(64),
  silentLocations: z.array(WorldLocationRefSchema).max(64),
});

function hasDuplicates(values: readonly string[]): boolean {
  return new Set(values).size !== values.length;
}

const actorMapKeySchema = z
  .string()
  .regex(/^(?:faction|npc|aggregate|player|world):.+$/);

export const WorldSimulationCatalogV1Schema = z
  .strictObject({
    version: z.literal(1),
    worldId: WorldWorldIdSchema,
    resources: z.array(WorldResourceKindV1Schema).min(1).max(64),
    growthRules: z.array(WorldGrowthRuleV1Schema).max(128),
    locations: z.array(WorldLocationRefSchema).min(1).max(256),
    actors: z.array(WorldCatalogActorRefSchema).max(256),
    escrows: z.array(WorldStableIdSchema).max(64),
    externals: z.array(WorldStableIdSchema).max(64),
    items: z.array(WorldStableIdSchema).max(512),
    storyProtection: WorldStoryProtectionV1Schema,
    knownEvidenceByActor: z.record(
      actorMapKeySchema,
      z.array(WorldKnowledgeRefSchema).max(64),
    ),
    stewardedLocationsByActor: z.record(
      actorMapKeySchema,
      z.array(WorldLocationRefSchema).max(64),
    ),
  })
  .superRefine((catalog, ctx) => {
    const resourceIds = catalog.resources.map(
      (resource) => resource.resourceId,
    );
    if (hasDuplicates(resourceIds)) {
      ctx.addIssue({
        code: 'custom',
        message: 'Catalog resources must use distinct resource ids',
        path: ['resources'],
      });
    }
    const locationKeys = catalog.locations.map(worldLocationKey);
    if (hasDuplicates(locationKeys)) {
      ctx.addIssue({
        code: 'custom',
        message: 'Catalog locations must be unique',
        path: ['locations'],
      });
    }
    const actorKeys = catalog.actors.map(worldActorKey);
    if (hasDuplicates(actorKeys)) {
      ctx.addIssue({
        code: 'custom',
        message: 'Catalog actors must be unique',
        path: ['actors'],
      });
    }
    for (const [field, values] of [
      ['escrows', catalog.escrows],
      ['externals', catalog.externals],
      ['items', catalog.items],
    ] as const) {
      if (hasDuplicates(values)) {
        ctx.addIssue({
          code: 'custom',
          message: `Catalog ${field} must be unique`,
          path: [field],
        });
      }
    }

    const resourcesById = new Map(
      catalog.resources.map((resource) => [resource.resourceId, resource]),
    );
    const locationKeySet = new Set(locationKeys);
    const actorKeySet = new Set(actorKeys);
    const worldKey = `world:${catalog.worldId}`;

    const growthRuleIds = catalog.growthRules.map((rule) => rule.growthRuleId);
    if (hasDuplicates(growthRuleIds)) {
      ctx.addIssue({
        code: 'custom',
        message: 'Growth rule ids must be unique',
        path: ['growthRules'],
      });
    }
    const growthRuleKeys = catalog.growthRules.map((rule) =>
      worldGrowthRuleLookupKey(
        rule.resourceId,
        rule.location,
        rule.growthRuleId,
      ),
    );
    if (hasDuplicates(growthRuleKeys)) {
      ctx.addIssue({
        code: 'custom',
        message: 'Growth rules must be unique per resource, location and id',
        path: ['growthRules'],
      });
    }
    for (const [index, rule] of catalog.growthRules.entries()) {
      const resource = resourcesById.get(rule.resourceId);
      if (!resource) {
        ctx.addIssue({
          code: 'custom',
          message: 'Growth rules must reference a registered resource',
          path: ['growthRules', index, 'resourceId'],
        });
        continue;
      }
      if (!resource.naturallyGrowing) {
        ctx.addIssue({
          code: 'custom',
          message: 'Growth rules require a naturally growing resource',
          path: ['growthRules', index, 'resourceId'],
        });
      }
      if (!locationKeySet.has(worldLocationKey(rule.location))) {
        ctx.addIssue({
          code: 'custom',
          message: 'Growth rules must reference a registered location',
          path: ['growthRules', index, 'location'],
        });
      }
      if (
        compareWorldAmounts(
          rule.amountPerWorldDay,
          rule.maxAmountPerApplication,
        ) > 0
      ) {
        ctx.addIssue({
          code: 'custom',
          message: 'Growth must not exceed its per-application cap per day',
          path: ['growthRules', index, 'amountPerWorldDay'],
        });
      }
    }

    for (const [
      index,
      actor,
    ] of catalog.storyProtection.protectedActors.entries()) {
      if (!actorKeySet.has(worldActorKey(actor))) {
        ctx.addIssue({
          code: 'custom',
          message: 'Protected actors must be registered catalog actors',
          path: ['storyProtection', 'protectedActors', index],
        });
      }
    }
    for (const [
      index,
      actor,
    ] of catalog.storyProtection.nonClaimantActors.entries()) {
      if (!actorKeySet.has(worldActorKey(actor))) {
        ctx.addIssue({
          code: 'custom',
          message: 'Non-claimant actors must be registered catalog actors',
          path: ['storyProtection', 'nonClaimantActors', index],
        });
      }
    }
    for (const [
      index,
      location,
    ] of catalog.storyProtection.silentLocations.entries()) {
      if (!locationKeySet.has(worldLocationKey(location))) {
        ctx.addIssue({
          code: 'custom',
          message: 'Silent locations must be registered catalog locations',
          path: ['storyProtection', 'silentLocations', index],
        });
      }
    }

    for (const key of Object.keys(catalog.knownEvidenceByActor)) {
      if (!actorKeySet.has(key) && key !== worldKey) {
        ctx.addIssue({
          code: 'custom',
          message: 'Known evidence must be keyed by a registered actor',
          path: ['knownEvidenceByActor', key],
        });
        continue;
      }
      const refs = catalog.knownEvidenceByActor[key] ?? [];
      if (hasDuplicates(refs.map(worldEvidenceRefKey))) {
        ctx.addIssue({
          code: 'custom',
          message: 'Known evidence refs must be unique per actor',
          path: ['knownEvidenceByActor', key],
        });
      }
    }
    for (const key of Object.keys(catalog.stewardedLocationsByActor)) {
      if (!actorKeySet.has(key) && key !== worldKey) {
        ctx.addIssue({
          code: 'custom',
          message: 'Stewardship must be keyed by a registered actor',
          path: ['stewardedLocationsByActor', key],
        });
        continue;
      }
      const stewarded = catalog.stewardedLocationsByActor[key] ?? [];
      if (hasDuplicates(stewarded.map(worldLocationKey))) {
        ctx.addIssue({
          code: 'custom',
          message: 'Stewarded locations must be unique per actor',
          path: ['stewardedLocationsByActor', key],
        });
      }
      for (const [index, location] of stewarded.entries()) {
        if (!locationKeySet.has(worldLocationKey(location))) {
          ctx.addIssue({
            code: 'custom',
            message: 'Stewarded locations must be registered locations',
            path: ['stewardedLocationsByActor', key, index],
          });
        }
      }
    }
  });

export type WorldGrowthRuleV1 = z.infer<typeof WorldGrowthRuleV1Schema>;
export type WorldStoryProtectionV1 = z.infer<
  typeof WorldStoryProtectionV1Schema
>;
export type WorldSimulationCatalogV1 = z.infer<
  typeof WorldSimulationCatalogV1Schema
>;

export type WorldSimulationCatalogIndex = {
  catalog: WorldSimulationCatalogV1;
  resourceById: ReadonlyMap<WorldResourceId, WorldResourceKindV1>;
  locationKeys: ReadonlySet<string>;
  actorKeys: ReadonlySet<string>;
  escrowIds: ReadonlySet<WorldStableId>;
  externalIds: ReadonlySet<WorldStableId>;
  itemIds: ReadonlySet<WorldStableId>;
  growthRuleByKey: ReadonlyMap<string, WorldGrowthRuleV1>;
  protectedActorKeys: ReadonlySet<string>;
  nonClaimantActorKeys: ReadonlySet<string>;
  silentLocationKeys: ReadonlySet<string>;
  knownEvidenceByActor: ReadonlyMap<string, ReadonlySet<string>>;
  stewardedLocationKeysByActor: ReadonlyMap<string, ReadonlySet<string>>;
};

export function buildWorldSimulationCatalogIndex(
  catalog: WorldSimulationCatalogV1,
): WorldSimulationCatalogIndex {
  const knownEvidenceByActor = new Map<string, ReadonlySet<string>>();
  for (const [actorKey, refs] of Object.entries(catalog.knownEvidenceByActor)) {
    knownEvidenceByActor.set(actorKey, new Set(refs.map(worldEvidenceRefKey)));
  }
  const stewardedLocationKeysByActor = new Map<string, ReadonlySet<string>>();
  for (const [actorKey, locations] of Object.entries(
    catalog.stewardedLocationsByActor,
  )) {
    stewardedLocationKeysByActor.set(
      actorKey,
      new Set(locations.map(worldLocationKey)),
    );
  }
  return {
    catalog,
    resourceById: new Map(
      catalog.resources.map((resource) => [resource.resourceId, resource]),
    ),
    locationKeys: new Set(catalog.locations.map(worldLocationKey)),
    actorKeys: new Set(catalog.actors.map(worldActorKey)),
    escrowIds: new Set(catalog.escrows),
    externalIds: new Set(catalog.externals),
    itemIds: new Set(catalog.items),
    growthRuleByKey: new Map(
      catalog.growthRules.map((rule) => [
        worldGrowthRuleLookupKey(
          rule.resourceId,
          rule.location,
          rule.growthRuleId,
        ),
        rule,
      ]),
    ),
    protectedActorKeys: new Set(
      catalog.storyProtection.protectedActors.map(worldActorKey),
    ),
    nonClaimantActorKeys: new Set(
      catalog.storyProtection.nonClaimantActors.map(worldActorKey),
    ),
    silentLocationKeys: new Set(
      catalog.storyProtection.silentLocations.map(worldLocationKey),
    ),
    knownEvidenceByActor,
    stewardedLocationKeysByActor,
  };
}

export type WorldSimulationCatalogParseResult =
  | {
      ok: true;
      catalog: WorldSimulationCatalogV1;
      index: WorldSimulationCatalogIndex;
    }
  | { ok: false; message: string };

export function parseWorldSimulationCatalog(
  input: unknown,
): WorldSimulationCatalogParseResult {
  const parsed = WorldSimulationCatalogV1Schema.safeParse(input);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    const path = issue?.path.join('.') ?? '';
    return {
      ok: false,
      message: issue
        ? `${path ? `${path}: ` : ''}${issue.message}`
        : 'Invalid world simulation catalog',
    };
  }
  return {
    ok: true,
    catalog: parsed.data,
    index: buildWorldSimulationCatalogIndex(parsed.data),
  };
}

export function worldSimulationCatalogEvidenceFor(
  index: WorldSimulationCatalogIndex,
  actorKey: string,
): ReadonlySet<string> {
  return index.knownEvidenceByActor.get(actorKey) ?? new Set<string>();
}
