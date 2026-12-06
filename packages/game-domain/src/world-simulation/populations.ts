import { z } from 'zod';

import { compareWorldAmounts, WorldAmountSchema } from './amounts.js';
import {
  WorldAggregateActorRefSchema,
  WorldLocationRefSchema,
  WorldResourceIdSchema,
  WorldRevisionSchema,
  WorldStableIdSchema,
  WorldWorldIdSchema,
} from './identity.js';

export const WorldPopulationCohortRefSchema = z.strictObject({
  cohortId: WorldStableIdSchema,
  actor: WorldAggregateActorRefSchema,
  location: WorldLocationRefSchema,
});

export const WorldPopulationCohortV1Schema = z
  .strictObject({
    version: z.literal(1),
    worldId: WorldWorldIdSchema,
    cohort: WorldPopulationCohortRefSchema,
    resourceId: WorldResourceIdSchema,
    size: WorldAmountSchema,
    capacity: WorldAmountSchema,
    revision: WorldRevisionSchema,
  })
  .superRefine((cohort, ctx) => {
    if (compareWorldAmounts(cohort.size, cohort.capacity) > 0) {
      ctx.addIssue({
        code: 'custom',
        message: 'Population size exceeds capacity',
        path: ['size'],
      });
    }
  });

export type WorldPopulationCohortRef = z.infer<
  typeof WorldPopulationCohortRefSchema
>;
export type WorldPopulationCohortV1 = z.infer<
  typeof WorldPopulationCohortV1Schema
>;
