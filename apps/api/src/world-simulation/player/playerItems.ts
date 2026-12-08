import type {
  WorldPlayerCacheExteriorViewV1,
  WorldPlayerGrantedItemViewV1,
} from '@daoyou/contracts/world-simulation';
import { FOUNDATION_LESSON_MATERIALS } from '@daoyou/game-content/alchemy';
import {
  BAISHUI_CACHE_IDS,
  BAISHUI_ITEM_IDS,
  WORLD_SIMULATION_SEED_PAYLOAD,
} from '@daoyou/game-content/world-simulation';
import {
  MaterialFactsSchema,
  type ItemGrant,
} from '@daoyou/game-domain/inventory';
import type { WorldCacheItem } from '@daoyou/game-domain/world-simulation';
import { WorldPlayerError } from './playerErrors.js';

const HERB_ITEM_ID = BAISHUI_ITEM_IDS.herb;
const FIXED_CACHE_ITEM_IDS = new Set<string>([
  BAISHUI_ITEM_IDS.pharmacyTally,
  BAISHUI_ITEM_IDS.gathererKnife,
]);

const displayNames = new Map(
  WORLD_SIMULATION_SEED_PAYLOAD.items.map((item) => [
    item.itemId,
    item.displayName,
  ]),
);

export function worldItemDisplayName(itemId: string): string {
  return displayNames.get(itemId) ?? itemId;
}

/**
 * Server-owned exterior copy for a cache the player has not opened. It stays
 * separate from the seed payload so the world content hash is unchanged.
 */
const CACHE_EXTERIORS: Readonly<
  Record<string, WorldPlayerCacheExteriorViewV1>
> = {
  [BAISHUI_CACHE_IDS.changqiFoothillSlope]: {
    title: '湿透的药篓',
    description:
      '半倒在湿泥里的竹药篓，篓身浸得发涨，口边露出几茎草药的叶梢，旁边搁着一块药铺收货木牌。篓里究竟收着什么，要取回打开才知道。',
  },
};

const UNKNOWN_CACHE_EXTERIOR: WorldPlayerCacheExteriorViewV1 = {
  title: '遗落的包裹',
  description:
    '路边搁着一件被人落下的东西，外头看不出里头有什么，取回打开才知分晓。',
};

export function worldCacheExteriorOf(
  cacheId: string,
): WorldPlayerCacheExteriorViewV1 {
  return CACHE_EXTERIORS[cacheId] ?? UNKNOWN_CACHE_EXTERIOR;
}

function materialGrant(quantity: number): ItemGrant {
  const facts = FOUNDATION_LESSON_MATERIALS[HERB_ITEM_ID];
  if (!facts) {
    throw new WorldPlayerError(
      'WORLD_UNSUPPORTED_ITEM',
      409,
      '白节根缺少材料档案，暂时无法入袋。',
    );
  }
  return {
    definitionId: 'material.v1',
    quantity,
    instanceData: MaterialFactsSchema.parse({
      name: facts.name,
      type: facts.type,
      rank: facts.rank,
      element: facts.element ?? null,
      description: facts.description,
    }),
  };
}

export function herbGrant(quantity: number): ItemGrant {
  return materialGrant(quantity);
}

export function herbGrantView(quantity: number): WorldPlayerGrantedItemViewV1 {
  return {
    itemId: HERB_ITEM_ID,
    displayName: worldItemDisplayName(HERB_ITEM_ID),
    quantity,
  };
}

function quantityOf(item: WorldCacheItem): number {
  if (!/^[1-9][0-9]{0,6}$/.test(item.quantity)) {
    throw new WorldPlayerError(
      'WORLD_UNSUPPORTED_ITEM',
      409,
      '遗藏里的物品数量无法入袋。',
    );
  }
  return Number(item.quantity);
}

/**
 * Cache contents were validated by the world content catalog, but the player
 * slice only knows how to hand over the three registered Changqi items.
 */
export function cacheItemGrants(items: readonly WorldCacheItem[]): {
  grants: ItemGrant[];
  views: WorldPlayerGrantedItemViewV1[];
} {
  const grants: ItemGrant[] = [];
  const views: WorldPlayerGrantedItemViewV1[] = [];
  for (const item of items) {
    const quantity = quantityOf(item);
    if (item.itemId === HERB_ITEM_ID) {
      grants.push(materialGrant(quantity));
      views.push(herbGrantView(quantity));
      continue;
    }
    if (FIXED_CACHE_ITEM_IDS.has(item.itemId)) {
      grants.push({ definitionId: item.itemId, quantity });
      views.push({
        itemId: item.itemId,
        displayName: worldItemDisplayName(item.itemId),
        quantity,
      });
      continue;
    }
    throw new WorldPlayerError(
      'WORLD_UNSUPPORTED_ITEM',
      409,
      `遗藏里的“${worldItemDisplayName(item.itemId)}”暂时无法入袋。`,
    );
  }
  return { grants, views };
}

export function actionItemViews(
  grants: readonly { itemId: string; quantity: string }[],
): WorldPlayerGrantedItemViewV1[] {
  return grants.map((grant) => ({
    itemId: grant.itemId,
    displayName: worldItemDisplayName(grant.itemId),
    quantity: Number(grant.quantity),
  }));
}
