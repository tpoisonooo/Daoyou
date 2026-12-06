import { z } from 'zod';

import { compareWorldAmounts, WorldAmountSchema } from './amounts.js';
import {
  worldActorKey,
  WorldActorRefSchema,
  worldLocationKey,
  WorldLocationRefSchema,
  WorldResourceIdSchema,
  WorldRevisionSchema,
  WorldStableIdSchema,
  WorldTickSchema,
  WorldWorldIdSchema,
} from './identity.js';

export const WORLD_RESOURCE_ACCOUNTING_VALUES = [
  'conserved',
  'renewable',
  'depletable',
  'capacity',
  'informational',
  'derived',
] as const;

export const WorldResourceKindV1Schema = z.strictObject({
  version: z.literal(1),
  resourceId: WorldResourceIdSchema,
  displayName: z.string().trim().min(1).max(64),
  accounting: z.enum(WORLD_RESOURCE_ACCOUNTING_VALUES),
  unit: z.string().trim().min(1).max(16),
  divisible: z.boolean(),
  stackable: z.boolean(),
  transferable: z.boolean(),
  naturallyGrowing: z.boolean(),
  destructible: z.boolean(),
  maxAmount: WorldAmountSchema,
});

export const WorldStockRefSchema = z.strictObject({
  location: WorldLocationRefSchema,
  resourceId: WorldResourceIdSchema,
});

export const WorldLocationStockV1Schema = z
  .strictObject({
    version: z.literal(1),
    worldId: WorldWorldIdSchema,
    stock: WorldStockRefSchema,
    amount: WorldAmountSchema,
    capacity: WorldAmountSchema,
    revision: WorldRevisionSchema,
    lastSettledTick: WorldTickSchema,
  })
  .superRefine((stock, ctx) => {
    if (compareWorldAmounts(stock.amount, stock.capacity) > 0) {
      ctx.addIssue({
        code: 'custom',
        message: 'Stock amount exceeds capacity',
        path: ['amount'],
      });
    }
  });

export const WORLD_LEDGER_ACCOUNT_KINDS = [
  'location',
  'actor',
  'escrow',
  'external',
  'mint',
  'burn',
] as const;

export const WorldLocationLedgerAccountSchema = z.strictObject({
  kind: z.literal('location'),
  location: WorldLocationRefSchema,
});

export const WorldActorLedgerAccountSchema = z.strictObject({
  kind: z.literal('actor'),
  actor: WorldActorRefSchema,
});

export const WorldEscrowLedgerAccountSchema = z.strictObject({
  kind: z.literal('escrow'),
  escrowId: WorldStableIdSchema,
});

export const WorldExternalLedgerAccountSchema = z.strictObject({
  kind: z.literal('external'),
  externalId: WorldStableIdSchema,
});

export const WorldMintLedgerAccountSchema = z.strictObject({
  kind: z.literal('mint'),
});

export const WorldBurnLedgerAccountSchema = z.strictObject({
  kind: z.literal('burn'),
});

export const WorldLedgerAccountRefSchema = z.discriminatedUnion('kind', [
  WorldLocationLedgerAccountSchema,
  WorldActorLedgerAccountSchema,
  WorldEscrowLedgerAccountSchema,
  WorldExternalLedgerAccountSchema,
  WorldMintLedgerAccountSchema,
  WorldBurnLedgerAccountSchema,
]);

export const WorldResourceLedgerAccountRefSchema = z.strictObject({
  resourceId: WorldResourceIdSchema,
  account: WorldLedgerAccountRefSchema,
});

export const WorldLedgerRefSchema = z.strictObject({
  entryId: z.uuid(),
});

export type WorldResourceKindV1 = z.infer<typeof WorldResourceKindV1Schema>;
export type WorldStockRef = z.infer<typeof WorldStockRefSchema>;
export type WorldLocationStockV1 = z.infer<typeof WorldLocationStockV1Schema>;
export type WorldLedgerAccountRef = z.infer<typeof WorldLedgerAccountRefSchema>;
export type WorldResourceLedgerAccountRef = z.infer<
  typeof WorldResourceLedgerAccountRefSchema
>;
export type WorldLedgerRef = z.infer<typeof WorldLedgerRefSchema>;

export function worldStockKey(stock: WorldStockRef): string {
  return `${worldLocationKey(stock.location)}#${stock.resourceId}`;
}

export function sameWorldStock(
  left: WorldStockRef,
  right: WorldStockRef,
): boolean {
  return worldStockKey(left) === worldStockKey(right);
}

export function worldLedgerAccountKey(account: WorldLedgerAccountRef): string {
  switch (account.kind) {
    case 'location':
      return `location:${worldLocationKey(account.location)}`;
    case 'actor':
      return `actor:${worldActorKey(account.actor)}`;
    case 'escrow':
      return `escrow:${account.escrowId}`;
    case 'external':
      return `external:${account.externalId}`;
    case 'mint':
      return 'mint';
    case 'burn':
      return 'burn';
  }
}

export function worldResourceLedgerAccountKey(
  endpoint: WorldResourceLedgerAccountRef,
): string {
  return `${endpoint.resourceId}#${worldLedgerAccountKey(endpoint.account)}`;
}

export function sameWorldResourceLedgerAccount(
  left: WorldResourceLedgerAccountRef,
  right: WorldResourceLedgerAccountRef,
): boolean {
  return (
    worldResourceLedgerAccountKey(left) === worldResourceLedgerAccountKey(right)
  );
}

/** Shared transfer invariant for IR programs and applied facts. */
export function refineWorldStockTransferEndpoints(
  from: WorldResourceLedgerAccountRef,
  to: WorldResourceLedgerAccountRef,
  ctx: z.RefinementCtx,
): void {
  if (from.resourceId !== to.resourceId) {
    ctx.addIssue({
      code: 'custom',
      message: 'Stock transfers must preserve the resource kind',
      path: ['to', 'resourceId'],
    });
  }
  if (sameWorldResourceLedgerAccount(from, to)) {
    ctx.addIssue({
      code: 'custom',
      message: 'Stock transfers require distinct ledger accounts',
      path: ['to', 'account'],
    });
  }
  if (from.account.kind === 'burn') {
    ctx.addIssue({
      code: 'custom',
      message: 'A burn account cannot source a stock transfer',
      path: ['from', 'account', 'kind'],
    });
  }
  if (to.account.kind === 'mint') {
    ctx.addIssue({
      code: 'custom',
      message: 'A mint account cannot receive a stock transfer',
      path: ['to', 'account', 'kind'],
    });
  }
  if (from.account.kind === 'mint' && to.account.kind === 'burn') {
    ctx.addIssue({
      code: 'custom',
      message: 'A stock transfer cannot mint directly into burn',
      path: ['to', 'account', 'kind'],
    });
  }
}
