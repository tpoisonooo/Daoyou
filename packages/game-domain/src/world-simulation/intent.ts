import { z } from 'zod';

import { WorldKnowledgeRefSchema } from './identity.js';

export const WorldTransitionIntentSchema = z.strictObject({
  summary: z.string().trim().min(1).max(500),
  rationale: z.string().trim().min(1).max(2000),
  knowledgeRefs: z.array(WorldKnowledgeRefSchema).max(32),
});

export type WorldTransitionIntent = z.infer<typeof WorldTransitionIntentSchema>;
