import { z } from 'zod';

import {
  WorldContentHashSchema,
  WorldRevisionSchema,
  WorldTickSchema,
  WorldWorldIdSchema,
} from './identity.js';

/** V1 clock rule: one world tick advances one world day. */
export const WORLD_SIMULATION_TICKS_PER_DAY = 1;

export const WorldStateV1Schema = z.strictObject({
  version: z.literal(1),
  worldId: WorldWorldIdSchema,
  revision: WorldRevisionSchema,
  tick: WorldTickSchema,
  seedVersion: z.number().int().positive(),
  seedHash: WorldContentHashSchema,
});

export type WorldStateV1 = z.infer<typeof WorldStateV1Schema>;
