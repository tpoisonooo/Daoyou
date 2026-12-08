import {
  WORLD_RELATION_SCORE_MAX,
  WorldAggregateActorRefSchema,
  WorldAmountSchema,
  WorldAreaLocationRefSchema,
  WorldCacheDecayedFactSchema,
  WorldCacheItemSchema,
  WorldFactV1Schema,
  WorldFactionActorRefSchema,
  WorldFactionIdentityV1Schema,
  WorldKnowledgeRefSchema,
  WorldLocationStockV1Schema,
  WorldMutationAmountSchema,
  WorldMutationDeltaSchema,
  WorldNpcActorRefSchema,
  WorldNpcAliasSchema,
  WorldNpcIdentityV1Schema,
  WorldNpcStateV1Schema,
  WorldNpcTerminatedFactSchema,
  WorldPopulationCohortRefSchema,
  WorldPopulationCohortV1Schema,
  WorldPositiveAmountSchema,
  WorldRelationScoresSchema,
  WorldResourceIdSchema,
  WorldResourceKindV1Schema,
  WorldRevisionSchema,
  WorldStableIdSchema,
  WorldSystemActorRefSchema,
  WorldTickSchema,
  WorldTransitionIntentSchema,
  WorldWorldIdSchema,
  compareWorldAmounts,
  sameWorldLocation,
} from '@daoyou/game-domain/world-simulation';
import { z } from 'zod';
import { BAISHUI_SILENT_ZONE_FACILITY_ID } from './ids.js';

export const WORLD_SEED_PROVENANCE_VALUES = [
  'source',
  'proposed',
  'provisional',
] as const;

export const WorldSeedProvenanceSchema = z.enum(WORLD_SEED_PROVENANCE_VALUES);

export const WorldSeedSubjectActorRefSchema = z.discriminatedUnion('kind', [
  WorldFactionActorRefSchema,
  WorldNpcActorRefSchema,
  WorldAggregateActorRefSchema,
  WorldSystemActorRefSchema,
]);

export const WorldSeedStatementV1Schema = z
  .strictObject({
    text: z.string().trim().min(1).max(2000),
    provenance: WorldSeedProvenanceSchema,
    sourceRefs: z.array(WorldKnowledgeRefSchema).max(16),
  })
  .superRefine((statement, ctx) => {
    if (
      statement.provenance === 'source' &&
      statement.sourceRefs.length === 0
    ) {
      ctx.addIssue({
        code: 'custom',
        message: 'Sourced seed statements require a source reference',
        path: ['sourceRefs'],
      });
    }
  });

export const WorldSevenSeedsV1Schema = z.strictObject({
  irreplaceableAdvantage: WorldSeedStatementV1Schema,
  externalDependency: WorldSeedStatementV1Schema,
  ongoingUpkeep: WorldSeedStatementV1Schema,
  bindingObligation: WorldSeedStatementV1Schema,
  approachingPressure: WorldSeedStatementV1Schema,
  relationToAnotherSubject: WorldSeedStatementV1Schema,
  unacknowledgedExit: WorldSeedStatementV1Schema,
});

export const WORLD_SUBJECT_ASSET_LEDGER_VALUES = [
  'location-stock',
  'population-cohort',
  'external-account',
  'actor-account',
  'cache-item',
  'schedule',
  'knowledge',
  'relation',
  'off-screen',
] as const;

export const WorldSubjectAssetV1Schema = z
  .strictObject({
    assetId: WorldStableIdSchema,
    displayName: z.string().trim().min(1).max(64),
    ledger: z.enum(WORLD_SUBJECT_ASSET_LEDGER_VALUES),
    resourceId: WorldResourceIdSchema.optional(),
    location: WorldAreaLocationRefSchema.optional(),
    ledgerNote: z.string().trim().min(1).max(500),
    provenance: WorldSeedProvenanceSchema,
    sourceRefs: z.array(WorldKnowledgeRefSchema).max(16).default([]),
  })
  .superRefine((asset, ctx) => {
    const needsResource =
      asset.ledger === 'location-stock' ||
      asset.ledger === 'population-cohort' ||
      asset.ledger === 'external-account' ||
      asset.ledger === 'actor-account';
    if (needsResource && !asset.resourceId) {
      ctx.addIssue({
        code: 'custom',
        message: 'Ledger assets require a registered world resource',
        path: ['resourceId'],
      });
    }
    if (!needsResource && asset.resourceId) {
      ctx.addIssue({
        code: 'custom',
        message: 'Only stock or account assets carry a world resource',
        path: ['resourceId'],
      });
    }
    if (
      (asset.ledger === 'location-stock' ||
        asset.ledger === 'population-cohort') &&
      !asset.location
    ) {
      ctx.addIssue({
        code: 'custom',
        message: 'Location and population assets require a location',
        path: ['location'],
      });
    }
    if (asset.provenance === 'source' && asset.sourceRefs.length === 0) {
      ctx.addIssue({
        code: 'custom',
        message: 'Sourced assets require a source reference',
        path: ['sourceRefs'],
      });
    }
  });

export const WorldKnowledgeBoundaryV1Schema = z.strictObject({
  knows: z.array(WorldSeedStatementV1Schema).min(1).max(16),
  unknown: z.array(WorldSeedStatementV1Schema).min(1).max(16),
  inferableButFallible: z.array(WorldSeedStatementV1Schema).min(1).max(16),
});

export const WorldDoctrineSeedV1Schema = z
  .strictObject({
    version: z.literal(1),
    doctrineRef: WorldStableIdSchema,
    actor: WorldSeedSubjectActorRefSchema,
    displayName: z.string().trim().min(1).max(64),
    sourceRefs: z.array(WorldKnowledgeRefSchema).min(1).max(32),
    stableCore: z.array(WorldSeedStatementV1Schema).min(1).max(8),
    publicClaim: WorldSeedStatementV1Schema,
    actualStrategy: z.array(WorldSeedStatementV1Schema).min(1).max(16),
    privateDoubt: WorldSeedStatementV1Schema,
    sevenSeeds: WorldSevenSeedsV1Schema,
    assets: z.array(WorldSubjectAssetV1Schema).min(1).max(16),
    knowledgeBoundary: WorldKnowledgeBoundaryV1Schema,
    initialPressures: z.array(WorldSeedStatementV1Schema).min(1).max(16),
    failureModes: z.array(WorldSeedStatementV1Schema).min(1).max(16),
    allowedChanges: z.array(WorldSeedStatementV1Schema).min(1).max(16),
    forbiddenChanges: z.array(WorldSeedStatementV1Schema).min(1).max(16),
    storyProtectionConstraints: z
      .array(WorldSeedStatementV1Schema)
      .min(1)
      .max(16),
  })
  .superRefine((doctrine, ctx) => {
    if (doctrine.actor.kind === 'world') {
      ctx.addIssue({
        code: 'custom',
        message: 'The world system actor does not carry a doctrine',
        path: ['actor'],
      });
    }
    const assetIds = doctrine.assets.map((asset) => asset.assetId);
    if (new Set(assetIds).size !== assetIds.length) {
      ctx.addIssue({
        code: 'custom',
        message: 'Doctrine asset ids must be unique',
        path: ['assets'],
      });
    }
  });

export const WorldFactionOrganizationSeedV1Schema = z
  .strictObject({
    version: z.literal(1),
    seedKind: z.literal('faction'),
    seedId: WorldStableIdSchema,
    identity: WorldFactionIdentityV1Schema,
    doctrine: WorldDoctrineSeedV1Schema,
  })
  .superRefine((seed, ctx) => {
    if (
      seed.doctrine.actor.kind !== 'faction' ||
      seed.doctrine.actor.id !== seed.identity.factionId
    ) {
      ctx.addIssue({
        code: 'custom',
        message: 'Faction seed doctrine must match its faction identity',
        path: ['doctrine', 'actor'],
      });
    }
  });

export const WorldAggregateSubjectSeedV1Schema = z
  .strictObject({
    version: z.literal(1),
    seedKind: z.literal('aggregate'),
    seedId: WorldStableIdSchema,
    actor: WorldAggregateActorRefSchema,
    displayName: z.string().trim().min(1).max(64),
    homeLocation: WorldAreaLocationRefSchema,
    sourceRefs: z.array(WorldKnowledgeRefSchema).min(1).max(16),
    roleComposition: z
      .array(
        z.strictObject({
          roleId: WorldStableIdSchema,
          displayName: z.string().trim().min(1).max(64),
          count: z.number().int().min(0).max(100000).nullable(),
          descriptive: z.literal(true),
          countsTowardCohort: z.literal(false),
          note: WorldSeedStatementV1Schema,
        }),
      )
      .min(1)
      .max(16),
    knowledgePolicy: z.strictObject({
      aggregationRules: z.array(WorldSeedStatementV1Schema).min(1).max(16),
      propagationDelayTicks: WorldTickSchema,
      roleKnowledge: z
        .array(
          z.strictObject({
            roleId: WorldStableIdSchema,
            knows: z.array(WorldSeedStatementV1Schema).min(1).max(8),
          }),
        )
        .min(1)
        .max(16),
    }),
    doctrine: WorldDoctrineSeedV1Schema,
  })
  .superRefine((seed, ctx) => {
    if (
      seed.doctrine.actor.kind !== 'aggregate' ||
      seed.doctrine.actor.id !== seed.actor.id
    ) {
      ctx.addIssue({
        code: 'custom',
        message: 'Aggregate seed doctrine must match its aggregate actor',
        path: ['doctrine', 'actor'],
      });
    }
  });

export const WorldFactionSeedV1Schema = z.discriminatedUnion('seedKind', [
  WorldFactionOrganizationSeedV1Schema,
  WorldAggregateSubjectSeedV1Schema,
]);

export const WorldResourceSeedV1Schema = z.strictObject({
  version: z.literal(1),
  resource: WorldResourceKindV1Schema,
  itemIds: z.array(WorldStableIdSchema).max(8),
  sourceRefs: z.array(WorldKnowledgeRefSchema).min(1).max(16),
  notes: WorldSeedStatementV1Schema,
});

export const WorldGrowthRateV1Schema = z.strictObject({
  location: WorldAreaLocationRefSchema,
  amountPerTick: WorldAmountSchema,
});

export const WorldSeasonGrowthRuleV1Schema = z.strictObject({
  version: z.literal(1),
  ruleId: WorldStableIdSchema,
  season: z.enum(['spring', 'summer', 'autumn', 'winter']),
  rates: z.array(WorldGrowthRateV1Schema).min(1).max(8),
});

export const WorldRecoveringGrowthRuleV1Schema = z
  .strictObject({
    version: z.literal(1),
    ruleId: WorldStableIdSchema,
    thresholdPercentOfCapacity: z.number().int().min(1).max(100),
    durationTicks: z.number().int().min(1).max(365),
    multiplierNumerator: z.number().int().min(1).max(10),
    multiplierDenominator: z.number().int().min(1).max(10),
    appliesTo: z.array(WorldAreaLocationRefSchema).min(1).max(8),
  })
  .superRefine((rule, ctx) => {
    if (rule.multiplierNumerator >= rule.multiplierDenominator) {
      ctx.addIssue({
        code: 'custom',
        message: 'Recovering growth must reduce the seasonal rate',
        path: ['multiplierNumerator'],
      });
    }
  });

export const WorldDormantGrowthRuleV1Schema = z.strictObject({
  version: z.literal(1),
  ruleId: WorldStableIdSchema,
  durationTicks: z.number().int().min(1).max(365),
  appliesTo: z.array(WorldAreaLocationRefSchema).min(1).max(8),
  amountPerTick: z.literal('0'),
});

export const WorldHerbGrowthProfileV1Schema = z
  .strictObject({
    version: z.literal(1),
    profileId: WorldStableIdSchema,
    resourceId: WorldResourceIdSchema,
    defaultSeason: z.enum(['spring', 'summer', 'autumn', 'winter']),
    seasons: z.array(WorldSeasonGrowthRuleV1Schema).length(4),
    recovering: WorldRecoveringGrowthRuleV1Schema,
    dormant: WorldDormantGrowthRuleV1Schema,
  })
  .superRefine((profile, ctx) => {
    const seasons = profile.seasons.map((rule) => rule.season);
    if (new Set(seasons).size !== seasons.length) {
      ctx.addIssue({
        code: 'custom',
        message: 'Seasonal growth rules must be unique',
        path: ['seasons'],
      });
    }
    if (!seasons.includes(profile.defaultSeason)) {
      ctx.addIssue({
        code: 'custom',
        message: 'The default season requires a growth rule',
        path: ['defaultSeason'],
      });
    }
    const locationKey = (location: { areaId: string; placeId: string }) =>
      `${location.areaId}/${location.placeId}`;
    const expectedKeys = profile.seasons[0].rates
      .map((rate) => locationKey(rate.location))
      .sort();
    for (const rule of profile.seasons) {
      const keys = rule.rates.map((rate) => locationKey(rate.location)).sort();
      if (
        keys.length !== expectedKeys.length ||
        keys.some((key, index) => key !== expectedKeys[index])
      ) {
        ctx.addIssue({
          code: 'custom',
          message: 'Seasonal growth rules must cover the same locations',
          path: ['seasons'],
        });
        break;
      }
    }
    const rateKeys = new Set(expectedKeys);
    const appliesToKeys = new Set([
      ...profile.recovering.appliesTo.map(
        (location) => `${location.areaId}/${location.placeId}`,
      ),
      ...profile.dormant.appliesTo.map(
        (location) => `${location.areaId}/${location.placeId}`,
      ),
    ]);
    for (const key of appliesToKeys) {
      if (!rateKeys.has(key)) {
        ctx.addIssue({
          code: 'custom',
          message: 'Recovery and dormancy must apply to growing locations',
          path: ['recovering', 'appliesTo'],
        });
      }
    }
  });

export const WorldLocationPressureV1Schema = z.strictObject({
  pressureId: WorldStableIdSchema,
  label: z.string().trim().min(1).max(64),
  observableClue: WorldSeedStatementV1Schema,
  inspectedData: WorldSeedStatementV1Schema,
  mostAffected: z.array(WorldSeedSubjectActorRefSchema).min(1).max(8),
  changedBy: WorldSeedStatementV1Schema,
});

export const WorldLocationSeedV1Schema = z
  .strictObject({
    version: z.literal(1),
    location: WorldAreaLocationRefSchema,
    displayName: z.string().trim().min(1).max(64),
    role: WorldSeedStatementV1Schema,
    sourceRefs: z.array(WorldKnowledgeRefSchema).min(1).max(16),
    stocks: z.array(WorldLocationStockV1Schema).min(1).max(4),
    growth: z.strictObject({
      naturallyGrows: z.boolean(),
      growthProfileId: WorldStableIdSchema.optional(),
    }),
    pressures: z.array(WorldLocationPressureV1Schema).min(1).max(16),
    initialObservations: z.array(WorldSeedStatementV1Schema).min(1).max(16),
    failureModes: z.array(WorldSeedStatementV1Schema).min(1).max(16),
  })
  .superRefine((seed, ctx) => {
    for (const stock of seed.stocks) {
      if (!sameWorldLocation(stock.stock.location, seed.location)) {
        ctx.addIssue({
          code: 'custom',
          message: 'Location stocks must belong to their seeded location',
          path: ['stocks'],
        });
      }
    }
    if (seed.growth.naturallyGrows !== Boolean(seed.growth.growthProfileId)) {
      ctx.addIssue({
        code: 'custom',
        message: 'Growing locations require a growth profile',
        path: ['growth'],
      });
    }
  });

export const WorldSimulationFlowV1Schema = z.strictObject({
  version: z.literal(1),
  flowId: WorldStableIdSchema,
  flowKind: z.enum(['herb', 'people', 'information', 'risk']),
  summary: WorldSeedStatementV1Schema,
  sourceAndDestination: WorldSeedStatementV1Schema,
  bottleneck: WorldSeedStatementV1Schema,
  observableEvidence: WorldSeedStatementV1Schema,
  sliceUse: WorldSeedStatementV1Schema,
});

export const WorldProvisionalMigrationPolicyV1Schema = z
  .strictObject({
    version: z.literal(1),
    checkEveryTicks: z.number().int().min(1).max(365),
    admission: z.strictObject({
      populationDeltaMin: z.number().int().min(1).max(100),
      populationDeltaMax: z.number().int().min(1).max(100),
      minTurnoverDaysAtLeast: z.number().int().min(0).max(3650),
      maxDeficitPerTick: z.literal('0'),
      minimumTrustScore: z.number().int().min(0).max(WORLD_RELATION_SCORE_MAX),
    }),
    departure: z.strictObject({
      populationDeltaMin: z.number().int().min(-100).max(-1),
      populationDeltaMax: z.number().int().min(-100).max(-1),
      maxDeficitDaysAtOrBelow: z.number().int().min(0).max(365),
      turnoverDaysBelow: z.number().int().min(0).max(3650),
      minimumFearScore: z.number().int().min(0).max(WORLD_RELATION_SCORE_MAX),
    }),
    lowPopulation: z.strictObject({
      belowCapacityPercent: z.number().int().min(1).max(100),
      populationDeltaMin: z.number().int().min(-100).max(-1),
      populationDeltaMax: z.number().int().min(-100).max(-1),
    }),
  })
  .superRefine((policy, ctx) => {
    if (
      policy.admission.populationDeltaMin > policy.admission.populationDeltaMax
    ) {
      ctx.addIssue({
        code: 'custom',
        message: 'Admission delta range is inverted',
        path: ['admission', 'populationDeltaMin'],
      });
    }
    if (
      policy.departure.populationDeltaMin > policy.departure.populationDeltaMax
    ) {
      ctx.addIssue({
        code: 'custom',
        message: 'Departure delta range is inverted',
        path: ['departure', 'populationDeltaMin'],
      });
    }
    if (
      policy.lowPopulation.populationDeltaMin >
      policy.lowPopulation.populationDeltaMax
    ) {
      ctx.addIssue({
        code: 'custom',
        message: 'Low-population departure range is inverted',
        path: ['lowPopulation', 'populationDeltaMin'],
      });
    }
  });

export const WorldPopulationDynamicsV1Schema = z.strictObject({
  version: z.literal(1),
  cohort: WorldPopulationCohortRefSchema,
  baselineBirthEveryTicks: z.number().int().min(1).max(3650),
  baselineDeathEveryTicks: z.number().int().min(1).max(3650),
  migrationCheckEveryTicks: z.number().int().min(1).max(365),
  migrationPolicy: WorldProvisionalMigrationPolicyV1Schema,
  zeroStockCrisisTicks: z.number().int().min(1).max(30),
  crisisDepartures: WorldMutationDeltaSchema,
  crisisDeaths: WorldMutationDeltaSchema,
  changqiTerminalDeaths: WorldMutationDeltaSchema,
  gathererRole: z.strictObject({
    roleId: WorldStableIdSchema,
    delta: z.number().int().min(-64).max(0),
    countsTowardCohort: z.literal(false),
  }),
  gathererReplacement: z.strictObject({
    afterTicks: z.number().int().min(1).max(365),
    minimumPopulation: WorldAmountSchema,
    minimumTrustScore: z.number().int().min(0).max(WORLD_RELATION_SCORE_MAX),
    supplyPerTick: WorldMutationAmountSchema,
  }),
});

export const WorldAmountPairV1Schema = z.strictObject({
  amount: WorldAmountSchema,
  capacity: WorldAmountSchema,
});

export const WorldProvisionalRateV1Schema = z.strictObject({
  amount: WorldPositiveAmountSchema,
  everyTicks: z.number().int().min(1).max(3650),
});

export const WorldProvisionalAverageV1Schema = z.strictObject({
  numerator: WorldAmountSchema,
  denominator: z.number().int().min(1).max(100000),
});

export const WorldProvisionalHerbInflowRoutineV1Schema = z.strictObject({
  routineId: WorldStableIdSchema,
  actor: WorldSeedSubjectActorRefSchema,
  location: WorldAreaLocationRefSchema,
  rate: WorldProvisionalRateV1Schema,
  startsAtTick: WorldTickSchema,
  stopsAfterNpcTerminal: WorldNpcActorRefSchema.optional(),
  supersededByTerminalDemoId: WorldStableIdSchema.optional(),
  note: WorldSeedStatementV1Schema,
});

export const WorldProvisionalHarvestPolicyV1Schema = z.strictObject({
  singleHarvestMax: WorldPositiveAmountSchema,
  maxDailyGrowthPerTick: WorldAmountSchema,
  harvestLocations: z.array(WorldAreaLocationRefSchema).min(1).max(8),
  recoveringThresholdPercentOfCapacity: z.number().int().min(1).max(100),
  recoveringDurationTicks: z.number().int().min(1).max(365),
  dormantDurationTicks: z.number().int().min(1).max(365),
});

export const WorldProvisionalHerbPolicyV1Schema = z
  .strictObject({
    version: z.literal(1),
    worldMaxAmount: WorldAmountSchema,
    harvestPolicy: WorldProvisionalHarvestPolicyV1Schema,
    stocks: z.strictObject({
      foothill: WorldAmountPairV1Schema,
      ferry: WorldAmountPairV1Schema,
      pharmacy: WorldAmountPairV1Schema,
    }),
    growth: z.strictObject({
      spring: z.strictObject({
        foothill: WorldAmountSchema,
        ferry: WorldAmountSchema,
      }),
      summer: z.strictObject({
        foothill: WorldAmountSchema,
        ferry: WorldAmountSchema,
      }),
      autumn: z.strictObject({
        foothill: WorldAmountSchema,
        ferry: WorldAmountSchema,
      }),
      winter: z.strictObject({
        foothill: WorldAmountSchema,
        ferry: WorldAmountSchema,
      }),
      recovering: z.strictObject({
        thresholdPercentOfCapacity: z.number().int().min(1).max(100),
        durationTicks: z.number().int().min(1).max(365),
        multiplierNumerator: z.number().int().min(1).max(10),
        multiplierDenominator: z.number().int().min(1).max(10),
      }),
      dormant: z.strictObject({
        durationTicks: z.number().int().min(1).max(365),
        amountPerTick: z.literal('0'),
      }),
    }),
  })
  .superRefine((herb, ctx) => {
    for (const [key, stock] of Object.entries(herb.stocks)) {
      if (compareWorldAmounts(stock.amount, stock.capacity) > 0) {
        ctx.addIssue({
          code: 'custom',
          message: 'Provisional stock amount exceeds capacity',
          path: ['stocks', key, 'amount'],
        });
      }
      if (compareWorldAmounts(stock.capacity, herb.worldMaxAmount) > 0) {
        ctx.addIssue({
          code: 'custom',
          message: 'Provisional stock capacity exceeds the world maximum',
          path: ['stocks', key, 'capacity'],
        });
      }
    }
    for (const [season, rates] of Object.entries({
      spring: herb.growth.spring,
      summer: herb.growth.summer,
      autumn: herb.growth.autumn,
      winter: herb.growth.winter,
    })) {
      for (const [place, rate] of Object.entries(rates)) {
        if (
          compareWorldAmounts(rate, herb.harvestPolicy.maxDailyGrowthPerTick) >
          0
        ) {
          ctx.addIssue({
            code: 'custom',
            message: 'Growth rate exceeds the declared daily bound',
            path: ['growth', season, place],
          });
        }
      }
    }
    if (
      herb.growth.recovering.multiplierNumerator >=
      herb.growth.recovering.multiplierDenominator
    ) {
      ctx.addIssue({
        code: 'custom',
        message: 'Recovering growth must reduce the seasonal rate',
        path: ['growth', 'recovering', 'multiplierNumerator'],
      });
    }
  });

export const WorldProvisionalGathererReplacementV1Schema = z.strictObject({
  afterTicks: z.number().int().min(1).max(365),
  minimumPopulation: WorldAmountSchema,
  minimumTrustScore: z.number().int().min(0).max(WORLD_RELATION_SCORE_MAX),
  supplyPerTick: WorldMutationAmountSchema,
});

export const WorldProvisionalPopulationPolicyV1Schema = z.strictObject({
  version: z.literal(1),
  worldMaxAmount: WorldAmountSchema,
  initialSize: WorldAmountSchema,
  capacity: WorldAmountSchema,
  roleCounts: z.strictObject({
    boatWorkers: z.number().int().min(0).max(100000),
    gatherers: z.number().int().min(0).max(100000),
    shopHands: z.number().int().min(0).max(100000),
    dependents: z.number().int().min(0).max(100000),
  }),
  births: WorldProvisionalRateV1Schema,
  deaths: WorldProvisionalRateV1Schema,
  migrationCheckEveryTicks: z.number().int().min(1).max(365),
  migrationPolicy: WorldProvisionalMigrationPolicyV1Schema,
  zeroStockCrisisTicks: z.number().int().min(1).max(30),
  crisisDepartures: WorldMutationDeltaSchema,
  crisisDeaths: WorldMutationDeltaSchema,
  gathererTerminalRoleDelta: z.number().int().min(-64).max(0),
  gathererReplacement: WorldProvisionalGathererReplacementV1Schema,
});

export const WorldProvisionalDeficitScenarioV1Schema = z.strictObject({
  inflowPerTick: WorldProvisionalAverageV1Schema,
  deficitPerTick: WorldProvisionalAverageV1Schema,
  daysToZeroAtInitialStock: WorldProvisionalAverageV1Schema,
});

export const WorldProvisionalPharmacyPolicyV1Schema = z.strictObject({
  version: z.literal(1),
  resourceId: WorldResourceIdSchema,
  residentConsumptionPerTick: WorldPositiveAmountSchema,
  spoilagePerTick: WorldPositiveAmountSchema,
  huangfengTaxPerTick: WorldPositiveAmountSchema,
  huangfengTaxPercentOfHarvest: z.number().int().min(0).max(100),
  wanqiaoOrderAmount: WorldPositiveAmountSchema,
  wanqiaoOrderEveryTicks: z.number().int().min(1).max(3650),
  baselineInflow: z.strictObject({
    routines: z.array(WorldProvisionalHerbInflowRoutineV1Schema).min(1).max(8),
    averagePerTick: WorldProvisionalAverageV1Schema,
  }),
  outflowAveragePerTick: WorldProvisionalAverageV1Schema,
  baselineDeficitPerTick: WorldProvisionalAverageV1Schema,
  deficitPolicy: z.strictObject({
    tightWhenDeficitDaysAtOrBelow: z.number().int().min(1).max(365),
    crisisWhenDeficitDaysAtOrBelow: z.number().int().min(1).max(365),
    lowTurnoverWhenDaysBelow: z.number().int().min(1).max(365),
    patrolTighteningHarvestReductionPerTick: WorldPositiveAmountSchema,
    afterChangqiTerminal: WorldProvisionalDeficitScenarioV1Schema,
    afterPatrolTightening: WorldProvisionalDeficitScenarioV1Schema,
  }),
  orderPolicy: z.strictObject({
    overdueTicks: z.number().int().min(0).max(365),
    priority: z.enum(['residents-first', 'wanqiao-order-first']),
  }),
});

export const WorldProvisionalSchedulePolicyV1Schema = z.strictObject({
  version: z.literal(1),
  aheFerry: z.strictObject({
    firstDueTick: WorldTickSchema,
    everyTicks: z.number().int().min(1).max(3650),
  }),
  townFerry: z.strictObject({
    firstDueTick: WorldTickSchema,
    everyTicks: z.number().int().min(1).max(3650),
  }),
  patrol: z.strictObject({
    foothillFirstDueTick: WorldTickSchema,
    ferryFirstDueTick: WorldTickSchema,
    everyTicks: z.number().int().min(1).max(3650),
  }),
  wanqiaoOrder: z.strictObject({
    firstDueTick: WorldTickSchema,
    everyTicks: z.number().int().min(1).max(3650),
  }),
  pharmacyFlows: z.strictObject({
    firstDueTick: WorldTickSchema,
    everyTicks: z.number().int().min(1).max(3650),
  }),
  populationCheck: z.strictObject({
    firstDueTick: WorldTickSchema,
    everyTicks: z.number().int().min(1).max(3650),
  }),
  searchChangqi: z.strictObject({ dueTick: WorldTickSchema }),
  terminalDemo: z.strictObject({ dueTick: WorldTickSchema }),
  cacheDecay: z.strictObject({ dueTick: WorldTickSchema }),
});

export const WORLD_CACHE_CLAIMANT_VALUES = [
  'player-when-present',
  'baishui-town-populace',
  'huangfeng',
  'wanqiao',
] as const;

export const WorldCacheClaimantV1Schema = z.enum(WORLD_CACHE_CLAIMANT_VALUES);

export const WorldProvisionalCachePolicyV1Schema = z.strictObject({
  version: z.literal(1),
  decayAfterTicks: z.number().int().min(1).max(365),
  herbQuantity: WorldPositiveAmountSchema,
  tallyQuantity: WorldPositiveAmountSchema,
  knifeQuantity: WorldPositiveAmountSchema,
  claimOrder: z.array(WorldCacheClaimantV1Schema).min(1).max(8),
  aheNeverClaims: z.literal(true),
  backpackRequired: z.literal(true),
});

export const WorldProvisionalAhePolicyV1Schema = z.strictObject({
  version: z.literal(1),
  meaningfulRelationCapacity: z.number().int().min(1).max(64),
  afterDeparture: WorldRelationScoresSchema,
  afterBaishui: WorldRelationScoresSchema,
});

export const WorldBaishuiProvisionalProfileV1Schema = z
  .strictObject({
    version: z.literal(1),
    provenance: z.literal('provisional'),
    sourceRefs: z.array(WorldKnowledgeRefSchema).min(1).max(32),
    herb: WorldProvisionalHerbPolicyV1Schema,
    populationPolicy: WorldProvisionalPopulationPolicyV1Schema,
    changqi: z.strictObject({
      dailyHarvest: WorldPositiveAmountSchema,
      terminalTick: WorldTickSchema,
      townPopulationAfterDeath: WorldAmountSchema,
    }),
    schedulePolicy: WorldProvisionalSchedulePolicyV1Schema,
    pharmacy: WorldProvisionalPharmacyPolicyV1Schema,
    cachePolicy: WorldProvisionalCachePolicyV1Schema,
    ahe: WorldProvisionalAhePolicyV1Schema,
  })
  .superRefine((profile, ctx) => {
    const population = profile.populationPolicy;
    if (compareWorldAmounts(population.initialSize, population.capacity) > 0) {
      ctx.addIssue({
        code: 'custom',
        message: 'Provisional population exceeds capacity',
        path: ['populationPolicy', 'initialSize'],
      });
    }
    if (
      compareWorldAmounts(population.capacity, population.worldMaxAmount) > 0
    ) {
      ctx.addIssue({
        code: 'custom',
        message: 'Provisional population capacity exceeds the world maximum',
        path: ['populationPolicy', 'capacity'],
      });
    }
    if (
      compareWorldAmounts(
        population.gathererReplacement.minimumPopulation,
        population.capacity,
      ) > 0
    ) {
      ctx.addIssue({
        code: 'custom',
        message: 'Gatherer replacement threshold exceeds population capacity',
        path: ['populationPolicy', 'gathererReplacement', 'minimumPopulation'],
      });
    }
  });

export const WorldItemSeedV1Schema = z.strictObject({
  version: z.literal(1),
  itemId: WorldStableIdSchema,
  displayName: z.string().trim().min(1).max(64),
  itemKind: z.enum(['herb-material', 'quest-token', 'tool']),
  stackLimit: z.number().int().min(1).max(9999),
  inventoryGrant: z.enum([
    'story-material',
    'pending-inventory-registration',
    'inventory-item',
  ]),
  sourceRefs: z.array(WorldKnowledgeRefSchema).max(16),
  notes: WorldSeedStatementV1Schema,
});

export const WorldCacheClaimantPolicyV1Schema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('player-when-present') }),
  z.strictObject({
    kind: z.literal('actor'),
    actor: WorldSeedSubjectActorRefSchema,
  }),
]);

export const WorldCacheTemplateV1Schema = z
  .strictObject({
    version: z.literal(1),
    cacheId: WorldStableIdSchema,
    location: WorldAreaLocationRefSchema,
    sourceActor: WorldNpcActorRefSchema,
    items: z.array(WorldCacheItemSchema).min(1).max(16),
    visibility: z.literal('hidden'),
    decayAfterTicks: WorldTickSchema,
    claimOrder: z.array(WorldCacheClaimantPolicyV1Schema).min(1).max(8),
    aheNeverClaims: z.literal(true),
    backpackRequired: z.literal(true),
    sourceRefs: z.array(WorldKnowledgeRefSchema).min(1).max(16),
    provenance: WorldSeedProvenanceSchema,
  })
  .superRefine((cache, ctx) => {
    if (
      new Set(cache.items.map((item) => item.itemId)).size !==
      cache.items.length
    ) {
      ctx.addIssue({
        code: 'custom',
        message: 'Cache template items must use distinct ids',
        path: ['items'],
      });
    }
    const actorKeys = cache.claimOrder
      .filter((claimant) => claimant.kind === 'actor')
      .map((claimant) => `${claimant.actor.kind}:${claimant.actor.id}`);
    if (new Set(actorKeys).size !== actorKeys.length) {
      ctx.addIssue({
        code: 'custom',
        message: 'Cache claim actors must be unique',
        path: ['claimOrder'],
      });
    }
  });

export const WorldTerminalDemoV1Schema = z
  .strictObject({
    version: z.literal(1),
    demoId: WorldStableIdSchema,
    worldId: WorldWorldIdSchema,
    npc: WorldNpcActorRefSchema,
    location: WorldAreaLocationRefSchema,
    atTick: WorldTickSchema,
    cause: z.literal('patrol-disturbance-slope-fall'),
    narrativeSummary: WorldSeedStatementV1Schema,
    evidenceRefs: z.array(WorldKnowledgeRefSchema).min(3).max(16),
    preTerminalHarvest: z.strictObject({
      stock: z.strictObject({
        location: WorldAreaLocationRefSchema,
        resourceId: WorldResourceIdSchema,
      }),
      amount: WorldMutationAmountSchema,
      reason: z.literal('harvest'),
      expectedAmountAfter: WorldAmountSchema,
    }),
    expectedNpcStatus: z.literal('dead'),
    terminalFact: WorldNpcTerminatedFactSchema,
    cacheId: WorldStableIdSchema,
    cacheDecayFact: WorldCacheDecayedFactSchema,
    populationTransition: z.strictObject({
      cohort: WorldPopulationCohortRefSchema,
      expectedRevision: WorldRevisionSchema,
      births: z.literal('0'),
      deaths: z.literal('1'),
      arrivals: z.literal('0'),
      departures: z.literal('0'),
      sizeAfter: WorldAmountSchema,
    }),
    expectedFacts: z.array(WorldFactV1Schema).min(1).max(8),
    deterministic: z.literal(true),
    requiresLlm: z.literal(false),
    storyGuardRef: WorldStableIdSchema,
    timeline: z
      .array(
        z.strictObject({
          atTick: WorldTickSchema,
          summary: WorldSeedStatementV1Schema,
          witnesses: z.array(WorldSeedSubjectActorRefSchema).max(8),
          evidence: WorldSeedStatementV1Schema,
        }),
      )
      .min(1)
      .max(16),
  })
  .superRefine((demo, ctx) => {
    if (demo.terminalFact.npc.id !== demo.npc.id) {
      ctx.addIssue({
        code: 'custom',
        message: 'The terminal fact must name the demo NPC',
        path: ['terminalFact', 'npc'],
      });
    }
    if (!sameWorldLocation(demo.terminalFact.location, demo.location)) {
      ctx.addIssue({
        code: 'custom',
        message: 'The terminal fact must record the demo location',
        path: ['terminalFact', 'location'],
      });
    }
    if (demo.terminalFact.cause !== demo.cause) {
      ctx.addIssue({
        code: 'custom',
        message: 'The terminal fact must record the demo cause',
        path: ['terminalFact', 'cause'],
      });
    }
    if (demo.cacheDecayFact.cacheId !== demo.cacheId) {
      ctx.addIssue({
        code: 'custom',
        message: 'The decay fact must name the demo cache',
        path: ['cacheDecayFact', 'cacheId'],
      });
    }
    if (!sameWorldLocation(demo.cacheDecayFact.location, demo.location)) {
      ctx.addIssue({
        code: 'custom',
        message: 'The decay fact must record the demo location',
        path: ['cacheDecayFact', 'location'],
      });
    }
    if (!demo.expectedFacts.some((fact) => fact.kind === 'npc.terminated')) {
      ctx.addIssue({
        code: 'custom',
        message: 'The demo must expect its terminal fact',
        path: ['expectedFacts'],
      });
    }
    if (!demo.expectedFacts.some((fact) => fact.kind === 'cache.decayed')) {
      ctx.addIssue({
        code: 'custom',
        message: 'The demo must expect its cache decay fact',
        path: ['expectedFacts'],
      });
    }
    if (
      !sameWorldLocation(demo.preTerminalHarvest.stock.location, demo.location)
    ) {
      ctx.addIssue({
        code: 'custom',
        message: 'The demo harvest must belong to the death location',
        path: ['preTerminalHarvest', 'stock', 'location'],
      });
    }
    const cohortLocation = demo.populationTransition.cohort.location;
    if (
      cohortLocation.kind !== 'area' ||
      cohortLocation.areaId !== 'TN_YUE_01' ||
      cohortLocation.placeId !== 'baishui-town'
    ) {
      ctx.addIssue({
        code: 'custom',
        message: 'The demo population cohort must remain in baishui-town',
        path: ['populationTransition', 'cohort', 'location'],
      });
    }
  });

export const WorldScheduleSeedV1Schema = z
  .strictObject({
    version: z.literal(1),
    scheduleId: WorldStableIdSchema,
    actor: WorldSeedSubjectActorRefSchema,
    dueTick: WorldTickSchema,
    repeatEveryTicks: z.number().int().min(1).max(3650).optional(),
    location: WorldAreaLocationRefSchema.optional(),
    intent: WorldTransitionIntentSchema,
    storyProtected: z.boolean(),
    silentZoneAware: z.boolean(),
    provenance: WorldSeedProvenanceSchema,
    sourceRefs: z.array(WorldKnowledgeRefSchema).max(16),
  })
  .superRefine((schedule, ctx) => {
    if (schedule.provenance === 'source' && schedule.sourceRefs.length === 0) {
      ctx.addIssue({
        code: 'custom',
        message: 'Sourced schedules require a source reference',
        path: ['sourceRefs'],
      });
    }
  });

export const WorldBaishuiLivingRouteStepV1Schema = z.strictObject({
  version: z.literal(1),
  stepId: WorldStableIdSchema,
  order: z.number().int().min(0).max(31),
  location: WorldAreaLocationRefSchema,
  facilityRefId: WorldStableIdSchema.optional(),
  activityKey: WorldStableIdSchema,
  visibleEvidence: WorldSeedStatementV1Schema,
});

export const WorldBaishuiLivingRouteV1Schema = z
  .strictObject({
    version: z.literal(1),
    routeId: WorldStableIdSchema,
    actor: WorldSeedSubjectActorRefSchema,
    summary: WorldSeedStatementV1Schema,
    storyEncounterPrecedence: z.boolean(),
    silentZoneAware: z.literal(true),
    forbiddenFacilityIds: z.array(WorldStableIdSchema).min(1).max(8),
    steps: z.array(WorldBaishuiLivingRouteStepV1Schema).min(2).max(16),
  })
  .superRefine((route, ctx) => {
    if (!route.forbiddenFacilityIds.includes(BAISHUI_SILENT_ZONE_FACILITY_ID)) {
      ctx.addIssue({
        code: 'custom',
        message: 'Living routes must name the silent reed-berth as forbidden',
        path: ['forbiddenFacilityIds'],
      });
    }
    if (
      route.forbiddenFacilityIds.length !==
      new Set(route.forbiddenFacilityIds).size
    ) {
      ctx.addIssue({
        code: 'custom',
        message: 'Forbidden facility ids must be unique',
        path: ['forbiddenFacilityIds'],
      });
    }
    const stepIds = new Set<string>();
    route.steps.forEach((step, index) => {
      if (step.order !== index) {
        ctx.addIssue({
          code: 'custom',
          message: 'Route steps must be ordered from zero without gaps',
          path: ['steps', index, 'order'],
        });
      }
      if (stepIds.has(step.stepId)) {
        ctx.addIssue({
          code: 'custom',
          message: 'Route step ids must be unique',
          path: ['steps', index, 'stepId'],
        });
      }
      stepIds.add(step.stepId);
      if (
        step.facilityRefId &&
        route.forbiddenFacilityIds.includes(step.facilityRefId)
      ) {
        ctx.addIssue({
          code: 'custom',
          message: 'A route step cannot enter a forbidden facility',
          path: ['steps', index, 'facilityRefId'],
        });
      }
      if (route.forbiddenFacilityIds.includes(step.location.placeId)) {
        ctx.addIssue({
          code: 'custom',
          message: 'A route step cannot target a forbidden place',
          path: ['steps', index, 'location', 'placeId'],
        });
      }
    });
  });

export const WorldBaishuiLivingStandingFlowV1Schema = z
  .strictObject({
    version: z.literal(1),
    flowId: WorldStableIdSchema,
    handlerKey: WorldStableIdSchema,
    actor: WorldSeedSubjectActorRefSchema,
    location: WorldAreaLocationRefSchema,
    resourceId: WorldResourceIdSchema,
    rate: WorldProvisionalRateV1Schema,
    startsAtTick: WorldTickSchema,
    stopsAfterNpcTerminal: WorldNpcActorRefSchema.optional(),
    supersededByTerminalDemoId: WorldStableIdSchema.optional(),
    note: WorldSeedStatementV1Schema,
  })
  .superRefine((flow, ctx) => {
    if (
      Boolean(flow.stopsAfterNpcTerminal) !==
      Boolean(flow.supersededByTerminalDemoId)
    ) {
      ctx.addIssue({
        code: 'custom',
        message:
          'A terminal-stopped flow requires its superseding terminal demo',
        path: ['supersededByTerminalDemoId'],
      });
    }
  });

const WorldAheDailyFerryHandlerV1Schema = z.strictObject({
  handlerKey: z.literal('ahe.daily-ferry'),
  routeId: WorldStableIdSchema,
  storyEncounterPrecedence: z.literal(true),
  silentZoneAware: z.literal(true),
  claimsCaches: z.literal(false),
});

const WorldTownDawnFerryHandlerV1Schema = z.strictObject({
  handlerKey: z.literal('baishui-town.dawn-ferry'),
  from: WorldAreaLocationRefSchema,
  to: WorldAreaLocationRefSchema,
  deferDuringStoryWindow: z.literal(true),
  permanentStopAllowed: z.literal(false),
  silentZoneAware: z.literal(true),
});

const WorldHuangfengPatrolFoothillHandlerV1Schema = z.strictObject({
  handlerKey: z.literal('huangfeng.patrol.foothill'),
  routeId: WorldStableIdSchema,
  patrolLeg: z.literal('foothill'),
  announceWithHorn: z.literal(true),
  silentZoneAware: z.literal(true),
});

const WorldHuangfengPatrolFerryHandlerV1Schema = z.strictObject({
  handlerKey: z.literal('huangfeng.patrol.ferry'),
  routeId: WorldStableIdSchema,
  patrolLeg: z.literal('ferry'),
  announceWithHorn: z.literal(true),
  silentZoneAware: z.literal(true),
});

const WorldWanqiaoHerbOrderHandlerV1Schema = z.strictObject({
  handlerKey: z.literal('wanqiao.herb-order'),
  destination: WorldAreaLocationRefSchema,
  resourceId: WorldResourceIdSchema,
  orderAmount: WorldPositiveAmountSchema,
  orderEveryTicks: z.number().int().min(1).max(3650),
  overdueTicks: z.number().int().min(0).max(365),
  priority: z.literal('residents-first'),
  ledger: z.literal('external-account'),
});

const WorldPharmacyConsumptionHandlerV1Schema = z.strictObject({
  handlerKey: z.literal('baishui-town.pharmacy-consumption'),
  location: WorldAreaLocationRefSchema,
  resourceId: WorldResourceIdSchema,
  residentConsumptionPerTick: WorldPositiveAmountSchema,
  spoilagePerTick: WorldPositiveAmountSchema,
  priority: z.literal('residents-first'),
  ledger: z.literal('location-stock'),
});

const WorldHuangfengDrugTaxHandlerV1Schema = z.strictObject({
  handlerKey: z.literal('huangfeng.drug-tax'),
  location: WorldAreaLocationRefSchema,
  resourceId: WorldResourceIdSchema,
  taxPerTick: WorldPositiveAmountSchema,
  taxPercentOfHarvest: z.number().int().min(0).max(100),
  destination: z.literal('external-account'),
});

const WorldPopulationCheckHandlerV1Schema = z.strictObject({
  handlerKey: z.literal('baishui-town.population-check'),
  cohortId: WorldStableIdSchema,
  migrationPolicy: WorldProvisionalMigrationPolicyV1Schema,
  gathererReplacement: WorldProvisionalGathererReplacementV1Schema,
});

const WorldTownBirthsHandlerV1Schema = z.strictObject({
  handlerKey: z.literal('baishui-town.births'),
  cohortId: WorldStableIdSchema,
  rate: WorldProvisionalRateV1Schema,
});

const WorldTownDeathsHandlerV1Schema = z.strictObject({
  handlerKey: z.literal('baishui-town.deaths'),
  cohortId: WorldStableIdSchema,
  rate: WorldProvisionalRateV1Schema,
});

const WorldSearchChangqiHandlerV1Schema = z.strictObject({
  handlerKey: z.literal('baishui-town.search-changqi'),
  missingNpc: WorldNpcActorRefSchema,
  dueTick: WorldTickSchema,
  searchRoute: z.array(WorldAreaLocationRefSchema).min(1).max(4),
  witnessRefs: z.array(WorldKnowledgeRefSchema).min(1).max(8),
  silentZoneAware: z.literal(true),
  claimsCache: z.literal(false),
});

const WorldChangqiTerminalDemoHandlerV1Schema = z.strictObject({
  handlerKey: z.literal('changqi.terminal-demo'),
  demoId: WorldStableIdSchema,
  location: WorldAreaLocationRefSchema,
  cacheId: WorldStableIdSchema,
  harvestAmount: WorldPositiveAmountSchema,
  populationDeaths: WorldMutationDeltaSchema,
  silentZoneAware: z.literal(true),
});

const WorldChangqiCacheDecayHandlerV1Schema = z
  .strictObject({
    handlerKey: z.literal('cache.changqi.decay'),
    cacheId: WorldStableIdSchema,
    location: WorldAreaLocationRefSchema,
    decayAfterTicks: z.number().int().min(1).max(365),
    claimOrder: z.array(WorldCacheClaimantV1Schema).min(1).max(8),
    thirdPartyClaimOrder: z.array(WorldSeedSubjectActorRefSchema).min(1).max(4),
    thirdPartyClaimBeforeDecayTicks: z.number().int().min(1).max(365),
    aheNeverClaims: z.literal(true),
    silentZoneAware: z.literal(true),
  })
  .superRefine((handler, ctx) => {
    if (handler.thirdPartyClaimBeforeDecayTicks > handler.decayAfterTicks) {
      ctx.addIssue({
        code: 'custom',
        message: 'Third-party claims must happen before the cache decays',
        path: ['thirdPartyClaimBeforeDecayTicks'],
      });
    }
    if (
      handler.thirdPartyClaimOrder.some(
        (actor) => actor.kind === 'npc' && actor.id === 'ahe',
      )
    ) {
      ctx.addIssue({
        code: 'custom',
        message: 'Ahe must never join a cache claim order',
        path: ['thirdPartyClaimOrder'],
      });
    }
  });

export const WorldBaishuiScheduleHandlerV1Schema = z.discriminatedUnion(
  'handlerKey',
  [
    WorldAheDailyFerryHandlerV1Schema,
    WorldTownDawnFerryHandlerV1Schema,
    WorldHuangfengPatrolFoothillHandlerV1Schema,
    WorldHuangfengPatrolFerryHandlerV1Schema,
    WorldWanqiaoHerbOrderHandlerV1Schema,
    WorldPharmacyConsumptionHandlerV1Schema,
    WorldHuangfengDrugTaxHandlerV1Schema,
    WorldPopulationCheckHandlerV1Schema,
    WorldTownBirthsHandlerV1Schema,
    WorldTownDeathsHandlerV1Schema,
    WorldSearchChangqiHandlerV1Schema,
    WorldChangqiTerminalDemoHandlerV1Schema,
    WorldChangqiCacheDecayHandlerV1Schema,
  ],
);

export const WorldBaishuiScheduleHandlerBindingV1Schema = z.strictObject({
  version: z.literal(1),
  scheduleId: WorldStableIdSchema,
  handler: WorldBaishuiScheduleHandlerV1Schema,
});

export const WorldBaishuiLivingRoutinesV1Schema = z
  .strictObject({
    version: z.literal(1),
    worldId: WorldWorldIdSchema,
    provenance: WorldSeedProvenanceSchema,
    sourceRefs: z.array(WorldKnowledgeRefSchema).min(1).max(32),
    routes: z.array(WorldBaishuiLivingRouteV1Schema).min(1).max(8),
    standingFlows: z
      .array(WorldBaishuiLivingStandingFlowV1Schema)
      .min(1)
      .max(8),
    scheduleHandlers: z
      .array(WorldBaishuiScheduleHandlerBindingV1Schema)
      .min(1)
      .max(64),
  })
  .superRefine((routines, ctx) => {
    if (routines.provenance === 'source' && routines.sourceRefs.length === 0) {
      ctx.addIssue({
        code: 'custom',
        message: 'Sourced living routines require a source reference',
        path: ['sourceRefs'],
      });
    }
    const routeIds = new Set<string>();
    routines.routes.forEach((route, index) => {
      if (routeIds.has(route.routeId)) {
        ctx.addIssue({
          code: 'custom',
          message: 'Living route ids must be unique',
          path: ['routes', index, 'routeId'],
        });
      }
      routeIds.add(route.routeId);
    });
    const flowIds = new Set<string>();
    routines.standingFlows.forEach((flow, index) => {
      if (flowIds.has(flow.flowId)) {
        ctx.addIssue({
          code: 'custom',
          message: 'Standing flow ids must be unique',
          path: ['standingFlows', index, 'flowId'],
        });
      }
      flowIds.add(flow.flowId);
    });
    const scheduleIds = new Set<string>();
    const handlerKeys = new Set<string>();
    routines.scheduleHandlers.forEach((binding, index) => {
      if (scheduleIds.has(binding.scheduleId)) {
        ctx.addIssue({
          code: 'custom',
          message: 'Every schedule id may bind only one handler',
          path: ['scheduleHandlers', index, 'scheduleId'],
        });
      }
      scheduleIds.add(binding.scheduleId);
      const handlerKey = binding.handler.handlerKey;
      if (handlerKeys.has(handlerKey)) {
        ctx.addIssue({
          code: 'custom',
          message: 'Handler keys must be unique within the living profile',
          path: ['scheduleHandlers', index, 'handler', 'handlerKey'],
        });
      }
      handlerKeys.add(handlerKey);
      if (
        'routeId' in binding.handler &&
        !routeIds.has(binding.handler.routeId)
      ) {
        ctx.addIssue({
          code: 'custom',
          message: 'A handler must reference a seeded living route',
          path: ['scheduleHandlers', index, 'handler', 'routeId'],
        });
      }
    });
  });

export const WorldNpcRelatedContentRefV1Schema = z.strictObject({
  kind: z.enum(['location', 'facility', 'npc', 'passage', 'story', 'asset']),
  refId: WorldStableIdSchema,
  label: z.string().trim().min(1).max(64),
});

export const WorldNpcRelationPolicyV1Schema = z.strictObject({
  version: z.literal(1),
  npc: WorldNpcActorRefSchema,
  firstMeetingCreatesRelation: z.literal(true),
  meaningfulRelationCapacity: z.number().int().min(1).max(64),
  progressScores: z
    .array(
      z.strictObject({
        progressRef: WorldKnowledgeRefSchema,
        scores: WorldRelationScoresSchema,
        note: WorldSeedStatementV1Schema,
      }),
    )
    .min(1)
    .max(16),
  trustEvidenceRequired: z.literal(true),
  antiFarmingRules: z.array(WorldSeedStatementV1Schema).min(1).max(16),
});

export const WorldNpcProtectedAssetV1Schema = z.strictObject({
  assetId: WorldStableIdSchema,
  label: z.string().trim().min(1).max(64),
  reason: WorldSeedStatementV1Schema,
});

export const WorldNpcEndgameV1Schema = z.strictObject({
  v1Triggerable: z.boolean(),
  notes: z.array(WorldSeedStatementV1Schema).min(1).max(16),
});

export const WorldNpcSeedV1Schema = z
  .strictObject({
    version: z.literal(1),
    seedId: WorldStableIdSchema,
    identity: WorldNpcIdentityV1Schema,
    initialState: WorldNpcStateV1Schema,
    terminalPolicy: z.enum(['story-protected', 'deterministic-terminal-demo']),
    protectedAssets: z.array(WorldNpcProtectedAssetV1Schema).max(8),
    relatedContentRefs: z.array(WorldNpcRelatedContentRefV1Schema).max(16),
    relationPolicy: WorldNpcRelationPolicyV1Schema.optional(),
    endgame: WorldNpcEndgameV1Schema.optional(),
    doctrine: WorldDoctrineSeedV1Schema,
  })
  .superRefine((seed, ctx) => {
    if (
      seed.identity.npcId !== seed.initialState.npc.id ||
      seed.initialState.npc.kind !== 'npc'
    ) {
      ctx.addIssue({
        code: 'custom',
        message: 'NPC identity and initial state must match',
        path: ['initialState', 'npc'],
      });
    }
    if (
      seed.doctrine.actor.kind !== 'npc' ||
      seed.doctrine.actor.id !== seed.identity.npcId
    ) {
      ctx.addIssue({
        code: 'custom',
        message: 'NPC seed doctrine must match its identity',
        path: ['doctrine', 'actor'],
      });
    }
    if (
      seed.identity.storyProtected !==
      (seed.terminalPolicy === 'story-protected')
    ) {
      ctx.addIssue({
        code: 'custom',
        message: 'Story protection and terminal policy must agree',
        path: ['terminalPolicy'],
      });
    }
    if (seed.identity.storyProtected && seed.protectedAssets.length === 0) {
      ctx.addIssue({
        code: 'custom',
        message: 'Story-protected NPCs require protected assets',
        path: ['protectedAssets'],
      });
    }
    if (
      seed.relationPolicy &&
      seed.relationPolicy.npc.id !== seed.identity.npcId
    ) {
      ctx.addIssue({
        code: 'custom',
        message: 'Relation policy must belong to the seeded NPC',
        path: ['relationPolicy', 'npc'],
      });
    }
  });

export const WORLD_SILENT_ZONE_FORBIDDEN_EFFECTS = [
  'cache.create',
  'cache.claim',
  'cache.decay',
  'npc.terminal',
  'stock.transfer',
  'schedule.create',
  'doctrine.revise',
] as const;

export const WorldStoryGuardV1Schema = z.strictObject({
  version: z.literal(1),
  guardId: WorldStableIdSchema,
  sourceRefs: z.array(WorldKnowledgeRefSchema).min(1).max(32),
  protectedNpcs: z
    .array(
      z.strictObject({
        protectionId: WorldStableIdSchema,
        worldNpc: WorldNpcActorRefSchema.optional(),
        displayName: z.string().trim().min(1).max(64),
        aliases: z.array(WorldNpcAliasSchema).max(16),
        mapNpcRefs: z
          .array(
            z.strictObject({
              location: WorldAreaLocationRefSchema,
              npcId: WorldStableIdSchema,
            }),
          )
          .max(8),
        performanceCasts: z
          .array(
            z.strictObject({
              castKey: WorldStableIdSchema,
              scriptIds: z.array(WorldStableIdSchema).min(1).max(16),
            }),
          )
          .max(8),
        requiredLocations: z.array(WorldAreaLocationRefSchema).max(8),
        protectedAssets: z
          .array(
            z.strictObject({
              assetId: WorldStableIdSchema,
              label: z.string().trim().min(1).max(64),
            }),
          )
          .max(8),
        storyEntries: z.array(WorldKnowledgeRefSchema).max(16),
        provenance: WorldSeedProvenanceSchema,
      }),
    )
    .min(1)
    .max(16),
  protectedPassages: z
    .array(
      z.strictObject({
        passageId: WorldStableIdSchema,
        storyEntries: z.array(WorldKnowledgeRefSchema).min(1).max(8),
        provenance: WorldSeedProvenanceSchema,
      }),
    )
    .length(7),
  silentZones: z
    .array(
      z.strictObject({
        zoneId: WorldStableIdSchema,
        location: WorldAreaLocationRefSchema,
        facilityId: WorldStableIdSchema,
        protectedStoryEntries: z.array(WorldKnowledgeRefSchema).min(1).max(8),
        forbiddenSimulationEffects: z
          .array(z.enum(WORLD_SILENT_ZONE_FORBIDDEN_EFFECTS))
          .min(1)
          .max(8),
      }),
    )
    .min(1)
    .max(4),
  hardRules: z.array(WorldSeedStatementV1Schema).min(1).max(16),
  rejectionReasons: z
    .array(
      z.strictObject({
        reasonId: WorldStableIdSchema,
        description: z.string().trim().min(1).max(500),
      }),
    )
    .min(1)
    .max(16),
  unprotectPolicy: z.literal('not-supported-in-v1'),
});

export const WorldSimulationSeedMetadataV1Schema = z.strictObject({
  version: z.literal(1),
  worldId: WorldWorldIdSchema,
  seedVersion: z.number().int().positive(),
  initialRevision: WorldRevisionSchema,
  initialTick: WorldTickSchema,
  ticksPerWorldDay: z.literal(1),
  startSeason: z.enum(['spring', 'summer', 'autumn', 'winter']),
  sourceRefs: z.array(WorldKnowledgeRefSchema).min(1).max(64),
  seedHashAlgorithm: z.literal('sha256'),
  canonicalization: z.literal('world.simulation.canonical-json.v1'),
});

export const WorldSimulationSeedPayloadV1Schema = z.strictObject({
  version: z.literal(1),
  metadata: WorldSimulationSeedMetadataV1Schema,
  resources: z.array(WorldResourceSeedV1Schema).length(2),
  growthProfile: WorldHerbGrowthProfileV1Schema,
  locations: z.array(WorldLocationSeedV1Schema).length(3),
  flows: z.array(WorldSimulationFlowV1Schema).min(1).max(16),
  population: WorldPopulationCohortV1Schema,
  provisionalProfile: WorldBaishuiProvisionalProfileV1Schema,
  populationDynamics: WorldPopulationDynamicsV1Schema,
  factionSeeds: z.array(WorldFactionSeedV1Schema).length(3),
  npcSeeds: z.array(WorldNpcSeedV1Schema).length(2),
  items: z.array(WorldItemSeedV1Schema).min(1).max(8),
  cacheTemplate: WorldCacheTemplateV1Schema,
  terminalDemo: WorldTerminalDemoV1Schema,
  schedules: z.array(WorldScheduleSeedV1Schema).min(1).max(32),
  storyGuard: WorldStoryGuardV1Schema,
});

export type WorldSeedProvenance = z.infer<typeof WorldSeedProvenanceSchema>;
export type WorldSeedStatementV1 = z.infer<typeof WorldSeedStatementV1Schema>;
export type WorldSevenSeedsV1 = z.infer<typeof WorldSevenSeedsV1Schema>;
export type WorldSubjectAssetV1 = z.infer<typeof WorldSubjectAssetV1Schema>;
export type WorldKnowledgeBoundaryV1 = z.infer<
  typeof WorldKnowledgeBoundaryV1Schema
>;
export type WorldDoctrineSeedV1 = z.infer<typeof WorldDoctrineSeedV1Schema>;
export type WorldFactionOrganizationSeedV1 = z.infer<
  typeof WorldFactionOrganizationSeedV1Schema
>;
export type WorldAggregateSubjectSeedV1 = z.infer<
  typeof WorldAggregateSubjectSeedV1Schema
>;
export type WorldFactionSeedV1 = z.infer<typeof WorldFactionSeedV1Schema>;
export type WorldResourceSeedV1 = z.infer<typeof WorldResourceSeedV1Schema>;
export type WorldSeasonGrowthRuleV1 = z.infer<
  typeof WorldSeasonGrowthRuleV1Schema
>;
export type WorldHerbGrowthProfileV1 = z.infer<
  typeof WorldHerbGrowthProfileV1Schema
>;
export type WorldLocationPressureV1 = z.infer<
  typeof WorldLocationPressureV1Schema
>;
export type WorldLocationSeedV1 = z.infer<typeof WorldLocationSeedV1Schema>;
export type WorldSimulationFlowV1 = z.infer<typeof WorldSimulationFlowV1Schema>;
export type WorldPopulationDynamicsV1 = z.infer<
  typeof WorldPopulationDynamicsV1Schema
>;
export type WorldItemSeedV1 = z.infer<typeof WorldItemSeedV1Schema>;
export type WorldCacheTemplateV1 = z.infer<typeof WorldCacheTemplateV1Schema>;
export type WorldTerminalDemoV1 = z.infer<typeof WorldTerminalDemoV1Schema>;
export type WorldScheduleSeedV1 = z.infer<typeof WorldScheduleSeedV1Schema>;
export type WorldBaishuiLivingRouteStepV1 = z.infer<
  typeof WorldBaishuiLivingRouteStepV1Schema
>;
export type WorldBaishuiLivingRouteV1 = z.infer<
  typeof WorldBaishuiLivingRouteV1Schema
>;
export type WorldBaishuiLivingStandingFlowV1 = z.infer<
  typeof WorldBaishuiLivingStandingFlowV1Schema
>;
export type WorldBaishuiScheduleHandlerV1 = z.infer<
  typeof WorldBaishuiScheduleHandlerV1Schema
>;
export type WorldBaishuiScheduleHandlerBindingV1 = z.infer<
  typeof WorldBaishuiScheduleHandlerBindingV1Schema
>;
export type WorldBaishuiLivingRoutinesV1 = z.infer<
  typeof WorldBaishuiLivingRoutinesV1Schema
>;
export type WorldCacheClaimantV1 = z.infer<typeof WorldCacheClaimantV1Schema>;
export type WorldNpcRelatedContentRefV1 = z.infer<
  typeof WorldNpcRelatedContentRefV1Schema
>;
export type WorldNpcRelationPolicyV1 = z.infer<
  typeof WorldNpcRelationPolicyV1Schema
>;
export type WorldNpcProtectedAssetV1 = z.infer<
  typeof WorldNpcProtectedAssetV1Schema
>;
export type WorldNpcEndgameV1 = z.infer<typeof WorldNpcEndgameV1Schema>;
export type WorldNpcSeedV1 = z.infer<typeof WorldNpcSeedV1Schema>;
export type WorldStoryGuardV1 = z.infer<typeof WorldStoryGuardV1Schema>;
export type WorldSimulationSeedMetadataV1 = z.infer<
  typeof WorldSimulationSeedMetadataV1Schema
>;
export type WorldProvisionalRateV1 = z.infer<
  typeof WorldProvisionalRateV1Schema
>;
export type WorldProvisionalAverageV1 = z.infer<
  typeof WorldProvisionalAverageV1Schema
>;
export type WorldProvisionalHerbInflowRoutineV1 = z.infer<
  typeof WorldProvisionalHerbInflowRoutineV1Schema
>;
export type WorldProvisionalHarvestPolicyV1 = z.infer<
  typeof WorldProvisionalHarvestPolicyV1Schema
>;
export type WorldProvisionalHerbPolicyV1 = z.infer<
  typeof WorldProvisionalHerbPolicyV1Schema
>;
export type WorldProvisionalMigrationPolicyV1 = z.infer<
  typeof WorldProvisionalMigrationPolicyV1Schema
>;
export type WorldProvisionalGathererReplacementV1 = z.infer<
  typeof WorldProvisionalGathererReplacementV1Schema
>;
export type WorldProvisionalPopulationPolicyV1 = z.infer<
  typeof WorldProvisionalPopulationPolicyV1Schema
>;
export type WorldProvisionalDeficitScenarioV1 = z.infer<
  typeof WorldProvisionalDeficitScenarioV1Schema
>;
export type WorldProvisionalPharmacyPolicyV1 = z.infer<
  typeof WorldProvisionalPharmacyPolicyV1Schema
>;
export type WorldProvisionalSchedulePolicyV1 = z.infer<
  typeof WorldProvisionalSchedulePolicyV1Schema
>;
export type WorldProvisionalCachePolicyV1 = z.infer<
  typeof WorldProvisionalCachePolicyV1Schema
>;
export type WorldProvisionalAhePolicyV1 = z.infer<
  typeof WorldProvisionalAhePolicyV1Schema
>;
export type WorldBaishuiProvisionalProfileV1 = z.infer<
  typeof WorldBaishuiProvisionalProfileV1Schema
>;
export type WorldSimulationSeedPayloadV1 = z.infer<
  typeof WorldSimulationSeedPayloadV1Schema
>;
