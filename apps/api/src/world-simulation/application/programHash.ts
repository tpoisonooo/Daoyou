import {
  WorldMutationProgramV1Schema,
  WorldProgramHashSchema,
  worldMutationProgramHashInput,
  worldMutationProgramsEqual,
  type WorldMutationProgramV1,
  type WorldProgramHash,
} from '@daoyou/game-domain/world-simulation';
import {
  verifyWorldMutationProgramHash,
  type WorldProgramHasher,
  type WorldSimulationRejection,
} from '@daoyou/game-rules/world-simulation';
import { createHash } from 'node:crypto';

export function sha256ContentHash(input: string): string {
  return `sha256:${createHash('sha256').update(input, 'utf8').digest('hex')}`;
}

/** Host cryptography for the rules package's canonical program JSON. */
export const sha256ProgramHasher: WorldProgramHasher = sha256ContentHash;

export function hashWorldMutationProgram(
  program: WorldMutationProgramV1,
): WorldProgramHash {
  const parsed = WorldMutationProgramV1Schema.parse(program);
  return WorldProgramHashSchema.parse(
    sha256ProgramHasher(worldMutationProgramHashInput(parsed)),
  );
}

export type WorldProgramHashCheck =
  | { ok: true; hash: WorldProgramHash }
  | { ok: false; rejection: WorldSimulationRejection };

export function checkWorldMutationProgramHash(input: {
  program: WorldMutationProgramV1;
  expectedHash: WorldProgramHash;
}): WorldProgramHashCheck {
  return verifyWorldMutationProgramHash({
    program: input.program,
    expectedHash: input.expectedHash,
    hasher: sha256ProgramHasher,
  });
}

export function sameWorldMutationProgram(
  left: WorldMutationProgramV1,
  right: WorldMutationProgramV1,
): boolean {
  return worldMutationProgramsEqual(left, right);
}
