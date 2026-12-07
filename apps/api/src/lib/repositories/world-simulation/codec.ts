import {
  formatWorldAmount,
  parseWorldAmount,
  worldActorKey,
  worldLedgerAccountKey,
  worldLocationKey,
  worldResourceLedgerAccountKey,
} from '@daoyou/game-domain/world-simulation';
import type {
  WorldActorRef,
  WorldLedgerAccountRef,
  WorldLocationRef,
  WorldResourceLedgerAccountRef,
} from '@daoyou/game-domain/world-simulation';

export interface WorldActorColumns {
  actorKind: WorldActorRef['kind'];
  actorId: string;
  actorKey: string;
}

export function worldRevisionToDb(value: number): bigint {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new Error(`Invalid world revision: ${value}`);
  }
  return BigInt(value);
}

export function worldRevisionFromDb(value: bigint): number {
  if (value < 0n || value > BigInt(Number.MAX_SAFE_INTEGER)) {
    throw new Error('Stored world revision exceeds the JavaScript safe range');
  }
  return Number(value);
}

export function worldTickToDb(value: number): bigint {
  return worldRevisionToDb(value);
}

export function worldTickFromDb(value: bigint): number {
  return worldRevisionFromDb(value);
}

export function worldAmountToDb(value: string): bigint {
  return parseWorldAmount(value);
}

export function worldAmountFromDb(value: bigint): string {
  return formatWorldAmount(value);
}

export function worldSignedAmountFromDb(value: bigint): string {
  if (value < 0n) return `-${formatWorldAmount(-value)}`;
  return formatWorldAmount(value);
}

export function worldActorKeyOf(actor: WorldActorRef): string {
  return worldActorKey(actor);
}

export function worldActorColumns(actor: WorldActorRef): WorldActorColumns {
  return {
    actorKind: actor.kind,
    actorId: actor.id,
    actorKey: worldActorKeyOf(actor),
  };
}

export function worldLocationKeyOf(location: WorldLocationRef): string {
  return worldLocationKey(location);
}

export function worldLedgerAccountKeyOf(
  account: WorldLedgerAccountRef,
): string {
  return worldLedgerAccountKey(account);
}

export function worldResourceLedgerAccountKeyOf(
  account: WorldResourceLedgerAccountRef,
): string {
  return worldResourceLedgerAccountKey(account);
}

/** Locale-independent key ordering shared by deterministic world readers. */
export function compareWorldSimulationKeys(
  left: string,
  right: string,
): number {
  if (left === right) return 0;
  return left < right ? -1 : 1;
}
