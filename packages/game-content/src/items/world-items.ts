import type { ItemDefinition } from '@daoyou/game-domain/inventory';
import { BAISHUI_ITEM_IDS } from '../world-simulation/baishui/ids.js';

export const WORLD_ITEM_DEFINITIONS = [
  {
    id: BAISHUI_ITEM_IDS.pharmacyTally,
    name: '药铺收货木牌',
    kind: 'quest_item',
    stackLimit: 1,
    description: '记着常青的送货与欠账。药铺认牌不认人，不是货币。',
  },
  {
    id: BAISHUI_ITEM_IDS.gathererKnife,
    name: '采药短刀',
    kind: 'tool',
    stackLimit: 1,
    description: '常青平日采药用的短刀，没有战斗数值。',
  },
] as const satisfies readonly ItemDefinition[];
