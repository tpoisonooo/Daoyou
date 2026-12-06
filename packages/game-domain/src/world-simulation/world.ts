import { z } from 'zod';

import {
  WorldContentHashSchema,
  WorldRevisionSchema,
  WorldTickSchema,
  WorldWorldIdSchema,
} from './identity.js';

export const WorldStateV1Schema = z.strictObject({
  version: z.literal(1),
  worldId: WorldWorldIdSchema,
  revision: WorldRevisionSchema,
  tick: WorldTickSchema,
  seedVersion: z.number().int().positive(),
  seedHash: WorldContentHashSchema,
});

export type WorldStateV1 = z.infer<typeof WorldStateV1Schema>;
