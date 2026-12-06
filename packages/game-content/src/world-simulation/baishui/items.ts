import { BAISHUI_ITEM_IDS } from './ids.js';
import { SOURCE_REFS } from './refs.js';
import { WorldItemSeedV1Schema, type WorldItemSeedV1 } from './schemas.js';

export const WORLD_ITEM_SEEDS: readonly WorldItemSeedV1[] = [
  WorldItemSeedV1Schema.parse({
    version: 1,
    itemId: BAISHUI_ITEM_IDS.herb,
    displayName: '白节根',
    itemKind: 'herb-material',
    stackLimit: 999,
    inventoryGrant: 'story-material',
    sourceRefs: [
      SOURCE_REFS.materialNingxiRoot,
      SOURCE_REFS.storyFoundationPill,
    ],
    notes: {
      text: '名称白节根，凡品、土属性，根皮黄褐、节上泛白；第十三章丹方用量为两份。',
      provenance: 'source',
      sourceRefs: [
        SOURCE_REFS.materialNingxiRoot,
        SOURCE_REFS.storyFoundationPill,
      ],
    },
  }),
  WorldItemSeedV1Schema.parse({
    version: 1,
    itemId: BAISHUI_ITEM_IDS.pharmacyTally,
    displayName: '药铺收货木牌',
    itemKind: 'quest-token',
    stackLimit: 1,
    inventoryGrant: 'pending-inventory-registration',
    sourceRefs: [SOURCE_REFS.npcPharmacyKeeper, SOURCE_REFS.placeBaishuiTown],
    notes: {
      text: '记着常青的送货与欠账，药铺认牌不认人；是凭记/任务物品，不是货币，未接入正式背包注册前不得发放。',
      provenance: 'proposed',
      sourceRefs: [SOURCE_REFS.npcPharmacyKeeper],
    },
  }),
  WorldItemSeedV1Schema.parse({
    version: 1,
    itemId: BAISHUI_ITEM_IDS.gathererKnife,
    displayName: '采药短刀',
    itemKind: 'tool',
    stackLimit: 1,
    inventoryGrant: 'pending-inventory-registration',
    sourceRefs: [SOURCE_REFS.placeFoothillPavilion],
    notes: {
      text: '常青的普通采药工具，没有战斗数值；未接入正式背包注册前不得发放。',
      provenance: 'proposed',
      sourceRefs: [SOURCE_REFS.placeFoothillPavilion],
    },
  }),
];
