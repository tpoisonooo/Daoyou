import {
  WorldFactionIdentityV1Schema,
  WorldNpcIdentityV1Schema,
  WorldNpcStateV1Schema,
  type WorldFactionIdentityV1,
  type WorldKnowledgeRef,
  type WorldNpcIdentityV1,
  type WorldNpcStateV1,
} from '@daoyou/game-domain/world-simulation';
import {
  AHE_DOCTRINE,
  BAISHUI_TOWN_POPULACE_DOCTRINE,
  CHANGQI_DOCTRINE,
  HUANGFENG_DOCTRINE,
  WANQIAO_DOCTRINE,
} from './doctrines.js';
import {
  BAISHUI_ACTOR_IDS,
  BAISHUI_SEED_IDS,
  WORLD_SIMULATION_INITIAL_REVISION,
  WORLD_SIMULATION_WORLD_ID,
} from './ids.js';
import { BAISHUI_PROVISIONAL_PROFILE as NUMBERS } from './provisional.js';
import { SOURCE_REFS, WORLD_ACTOR_REFS, WORLD_LOCATION_REFS } from './refs.js';
import {
  WorldAggregateSubjectSeedV1Schema,
  WorldFactionOrganizationSeedV1Schema,
  WorldNpcRelationPolicyV1Schema,
  WorldNpcSeedV1Schema,
  type WorldNpcProtectedAssetV1,
  type WorldNpcRelationPolicyV1,
  type WorldNpcSeedV1,
} from './schemas.js';

const proposed = (
  text: string,
  sourceRefs: readonly WorldKnowledgeRef[] = [],
) => ({
  text,
  provenance: 'proposed' as const,
  sourceRefs: [...sourceRefs],
});

export const WANQIAO_FACTION_IDENTITY: WorldFactionIdentityV1 =
  WorldFactionIdentityV1Schema.parse({
    version: 1,
    factionId: BAISHUI_ACTOR_IDS.wanqiao,
    displayName: '万窍山',
    homeLocation: WORLD_LOCATION_REFS.wanqiaoGate,
    sectId: BAISHUI_ACTOR_IDS.wanqiao,
    sourceRefs: [
      SOURCE_REFS.sectWanqiao,
      SOURCE_REFS.sectWanqiaoLandmark,
      SOURCE_REFS.facilitySectArray,
    ],
  });

export const HUANGFENG_FACTION_IDENTITY: WorldFactionIdentityV1 =
  WorldFactionIdentityV1Schema.parse({
    version: 1,
    factionId: BAISHUI_ACTOR_IDS.huangfeng,
    displayName: '黄枫谷',
    homeLocation: WORLD_LOCATION_REFS.huangfengBackhill,
    sourceRefs: [
      SOURCE_REFS.areaTaiyue,
      SOURCE_REFS.mapHuangfengBackhill,
      SOURCE_REFS.mapHuangfengArchive,
    ],
  });

export const BAISHUI_TOWN_POPULACE_SEED =
  WorldAggregateSubjectSeedV1Schema.parse({
    version: 1,
    seedKind: 'aggregate',
    seedId: BAISHUI_SEED_IDS.townPopulace,
    actor: WORLD_ACTOR_REFS.townPopulace,
    displayName: '白水镇民',
    homeLocation: WORLD_LOCATION_REFS.baishuiTown,
    sourceRefs: [
      SOURCE_REFS.placeBaishuiTown,
      SOURCE_REFS.placeBaishuiFerry,
      SOURCE_REFS.npcPharmacyKeeper,
      SOURCE_REFS.storyBaishuiMedicine,
    ],
    roleComposition: [
      {
        roleId: 'role.baishui-town.boat-workers',
        displayName: '船工与渡工',
        count: NUMBERS.populationPolicy.roleCounts.boatWorkers,
        descriptive: true,
        countsTowardCohort: false,
        note: proposed(
          `约 ${NUMBERS.populationPolicy.roleCounts.boatWorkers} 名船工与渡工；镇渡、沿岸船与夜渡都靠他们。`,
          [SOURCE_REFS.facilityTownFerry, SOURCE_REFS.performanceMorning],
        ),
      },
      {
        roleId: 'role.baishui-town.gatherers',
        displayName: '采药人',
        count: NUMBERS.populationPolicy.roleCounts.gatherers,
        descriptive: true,
        countsTowardCohort: false,
        note: proposed(
          `${NUMBERS.populationPolicy.roleCounts.gatherers} 名采药人，含常青；常青是唯一常规上柳坡的镇里采药人。`,
          [SOURCE_REFS.placeFoothillPavilion, SOURCE_REFS.placeBaishuiFerry],
        ),
      },
      {
        roleId: 'role.baishui-town.shop-hands',
        displayName: '药铺与店铺伙计',
        count: NUMBERS.populationPolicy.roleCounts.shopHands,
        descriptive: true,
        countsTowardCohort: false,
        note: proposed(
          `约 ${NUMBERS.populationPolicy.roleCounts.shopHands} 名药铺与店铺伙计；药铺认牌不认人。`,
          [SOURCE_REFS.npcPharmacyKeeper],
        ),
      },
      {
        roleId: 'role.baishui-town.dependents',
        displayName: '需照看的老幼',
        count: NUMBERS.populationPolicy.roleCounts.dependents,
        descriptive: true,
        countsTowardCohort: false,
        note: proposed(
          `约 ${NUMBERS.populationPolicy.roleCounts.dependents} 名需照看的老幼；缺药与迁出对他们影响最直接。`,
        ),
      },
      {
        roleId: 'role.baishui-town.other-households',
        displayName: '农户、渔户、零工及家属',
        count: null,
        descriptive: true,
        countsTowardCohort: false,
        note: proposed(
          '余下的农户、渔户、零工及家属；不另建 cohort，避免与总人口重复计数。',
        ),
      },
    ],
    knowledgePolicy: {
      aggregationRules: [
        proposed('至少一名有相关角色的镇民亲历或亲见，事实才进入聚合知识集。'),
        proposed(
          '至少两名镇民在渡口、药铺或巷口交换过消息；一人传闻不足以成为全镇知识。',
        ),
        proposed(
          '药铺掌柜在账本上留下记录（库存、欠账、进货）也算一条可追溯来源。',
          [SOURCE_REFS.npcPharmacyKeeper],
        ),
      ],
      propagationDelayTicks: 1,
      roleKnowledge: [
        {
          roleId: 'role.baishui-town.boat-workers',
          knows: [
            proposed('谁过了河、货重不重、船次是否延误。', [
              SOURCE_REFS.facilityTownFerry,
            ]),
          ],
        },
        {
          roleId: 'role.baishui-town.gatherers',
          knows: [
            proposed('哪片苇丛、柳坡被采过，巡山大约什么时候来。', [
              SOURCE_REFS.placeBaishuiFerry,
              SOURCE_REFS.placeFoothillPavilion,
            ]),
          ],
        },
        {
          roleId: 'role.baishui-town.shop-hands',
          knows: [
            proposed('药铺库存、欠账、谁送过货。', [
              SOURCE_REFS.npcPharmacyKeeper,
            ]),
          ],
        },
        {
          roleId: 'role.baishui-town.other-households',
          knows: [
            proposed('药价、排队、谁家出事；不知道宗门内部事务。', [
              SOURCE_REFS.placeBaishuiTown,
            ]),
          ],
        },
      ],
    },
    doctrine: BAISHUI_TOWN_POPULACE_DOCTRINE,
  });

export const WANQIAO_FACTION_SEED = WorldFactionOrganizationSeedV1Schema.parse({
  version: 1,
  seedKind: 'faction',
  seedId: BAISHUI_SEED_IDS.wanqiao,
  identity: WANQIAO_FACTION_IDENTITY,
  doctrine: WANQIAO_DOCTRINE,
});

export const HUANGFENG_FACTION_SEED =
  WorldFactionOrganizationSeedV1Schema.parse({
    version: 1,
    seedKind: 'faction',
    seedId: BAISHUI_SEED_IDS.huangfeng,
    identity: HUANGFENG_FACTION_IDENTITY,
    doctrine: HUANGFENG_DOCTRINE,
  });

export const WORLD_FACTION_SEEDS = [
  WANQIAO_FACTION_SEED,
  HUANGFENG_FACTION_SEED,
  BAISHUI_TOWN_POPULACE_SEED,
] as const;

export const AHE_NPC_IDENTITY: WorldNpcIdentityV1 =
  WorldNpcIdentityV1Schema.parse({
    version: 1,
    npcId: BAISHUI_ACTOR_IDS.ahe,
    displayName: '阿禾',
    role: 'core',
    storyProtected: true,
    aliases: [
      { source: 'map-npc', sourceId: 'ahe' },
      { source: 'performance-cast', sourceId: 'he' },
      { source: 'story-entry', sourceId: 'mine-departure' },
      { source: 'story-entry', sourceId: 'mine-baishui' },
    ],
    homeLocation: WORLD_LOCATION_REFS.villageFerry,
  });

export const AHE_INITIAL_STATE: WorldNpcStateV1 = WorldNpcStateV1Schema.parse({
  version: 1,
  worldId: WORLD_SIMULATION_WORLD_ID,
  npc: WORLD_ACTOR_REFS.ahe,
  status: 'active',
  location: WORLD_LOCATION_REFS.villageFerry,
  revision: WORLD_SIMULATION_INITIAL_REVISION,
});

export const AHE_RELATED_CONTENT_REFS = [
  {
    kind: 'passage' as const,
    refId: 'foothill-to-baishui',
    label: '阿禾的船',
  },
  {
    kind: 'facility' as const,
    refId: 'passenger-book',
    label: '早渡客簿',
  },
  {
    kind: 'facility' as const,
    refId: 'sect-array',
    label: '接引传送阵',
  },
  {
    kind: 'facility' as const,
    refId: 'foothill-landing',
    label: '柳树渡埠',
  },
  {
    kind: 'location' as const,
    refId: 'village-ferry',
    label: '村口渡口',
  },
  {
    kind: 'location' as const,
    refId: 'foothill-pavilion',
    label: '山脚接引亭',
  },
  {
    kind: 'location' as const,
    refId: 'baishui-ferry',
    label: '白水渡',
  },
  { kind: 'npc' as const, refId: 'herbalist', label: '药婆' },
  { kind: 'npc' as const, refId: 'cake-vendor', label: '卖饼人' },
  {
    kind: 'passage' as const,
    refId: 'village-ferry-to-foothill',
    label: '早渡去接引亭',
  },
  {
    kind: 'passage' as const,
    refId: 'baishui-to-foothill',
    label: '沿岸逆流回接引亭',
  },
];

export const AHE_RELATION_POLICY: WorldNpcRelationPolicyV1 =
  WorldNpcRelationPolicyV1Schema.parse({
    version: 1,
    npc: WORLD_ACTOR_REFS.ahe,
    firstMeetingCreatesRelation: true,
    meaningfulRelationCapacity: NUMBERS.ahe.meaningfulRelationCapacity,
    progressScores: [
      {
        progressRef: SOURCE_REFS.storyDeparture,
        scores: NUMBERS.ahe.afterDeparture,
        note: proposed(
          '已完成第三章早渡后，他认得你、愿意多说几句；第四章后同样适用。',
          [SOURCE_REFS.storyDeparture],
        ),
      },
      {
        progressRef: SOURCE_REFS.storyBaishui,
        scores: NUMBERS.ahe.afterBaishui,
        note: proposed('已完成第八章问船、坐船到白水渡后，熟悉与信任提高。', [
          SOURCE_REFS.storyBaishui,
          SOURCE_REFS.performanceAheAsk,
        ]),
      },
    ],
    trustEvidenceRequired: true,
    antiFarmingRules: [
      proposed(
        '重复闲聊只增加 familiarity 到上限，不增加 trust；trust 必须有事件证据。',
      ),
      proposed(
        '守住承诺、危险中先顾人、如实说明货损与延误、拒绝替某一方逼他站队，才可以提升信任。',
      ),
      proposed(
        '把麻烦带上船、夜渡或超载压力、拿客簿或航线要挟、在镇里散布他的私事，会降低信任或提高恐惧。',
        [SOURCE_REFS.facilityPassengerBook],
      ),
      proposed(
        `最多维持 ${NUMBERS.ahe.meaningfulRelationCapacity} 段有意义的关系；超出后新交互按普通客人处理，不进入深层对话。`,
      ),
    ],
  });

export const AHE_PROTECTED_ASSETS: readonly WorldNpcProtectedAssetV1[] = [
  {
    assetId: 'asset.ahe.boat',
    label: '渡船',
    reason: proposed(
      '第三、八、九至十二章依赖这条船与渡口；V1 保护它不被夺走或损毁。',
      [
        SOURCE_REFS.passageFoothillToBaishui,
        SOURCE_REFS.performanceWait,
        SOURCE_REFS.storyBaishuiRecovery,
      ],
    ),
  },
  {
    assetId: 'asset.ahe.passenger-book',
    label: '早渡客簿',
    reason: proposed('第三章早渡按客簿点名；V1 保护它不被夺走或交给陌生人。', [
      SOURCE_REFS.facilityPassengerBook,
      SOURCE_REFS.storyDeparture,
    ]),
  },
  {
    assetId: 'asset.ahe.route-knowledge',
    label: '航线知识',
    reason: proposed(
      '第八与第十二章依赖他知道水位、河弯与换船处；模拟不能把航线改成不可用。',
      [SOURCE_REFS.storyBaishui, SOURCE_REFS.storyBaishuiRecovery],
    ),
  },
];

export const AHE_NPC_SEED: WorldNpcSeedV1 = WorldNpcSeedV1Schema.parse({
  version: 1,
  seedId: BAISHUI_SEED_IDS.ahe,
  identity: AHE_NPC_IDENTITY,
  initialState: AHE_INITIAL_STATE,
  terminalPolicy: 'story-protected',
  protectedAssets: AHE_PROTECTED_ASSETS,
  relatedContentRefs: AHE_RELATED_CONTENT_REFS,
  relationPolicy: AHE_RELATION_POLICY,
  endgame: {
    v1Triggerable: false,
    notes: [
      proposed(
        '长期可退隐上游或交接航线；V1 只允许伏笔，不允许触发死亡、失踪、离界或失船。',
      ),
      proposed('现有台词的“他”称与熟客关系不变；不得新增未经确认的称呼。', [
        SOURCE_REFS.performanceAheAsk,
        SOURCE_REFS.storyDeparture,
      ]),
    ],
  },
  doctrine: AHE_DOCTRINE,
});

export const CHANGQI_NPC_IDENTITY: WorldNpcIdentityV1 =
  WorldNpcIdentityV1Schema.parse({
    version: 1,
    npcId: BAISHUI_ACTOR_IDS.changqi,
    displayName: '常青',
    role: 'simulated',
    storyProtected: false,
    aliases: [],
    homeLocation: WORLD_LOCATION_REFS.baishuiTown,
  });

export const CHANGQI_INITIAL_STATE: WorldNpcStateV1 =
  WorldNpcStateV1Schema.parse({
    version: 1,
    worldId: WORLD_SIMULATION_WORLD_ID,
    npc: WORLD_ACTOR_REFS.changqi,
    status: 'active',
    location: WORLD_LOCATION_REFS.foothillPavilion,
    revision: WORLD_SIMULATION_INITIAL_REVISION,
  });

export const CHANGQI_RELATED_CONTENT_REFS = [
  {
    kind: 'location' as const,
    refId: 'baishui-town',
    label: '白水镇巷内居所',
  },
  {
    kind: 'location' as const,
    refId: 'baishui-ferry',
    label: '镇渡上岸处',
  },
  {
    kind: 'location' as const,
    refId: 'foothill-pavilion',
    label: '柳坡采药地',
  },
  { kind: 'facility' as const, refId: 'town-ferry', label: '镇渡' },
  {
    kind: 'npc' as const,
    refId: 'pharmacy-keeper',
    label: '药铺掌柜',
  },
  { kind: 'npc' as const, refId: 'ahe', label: '渡口熟人' },
];

export const CHANGQI_NPC_SEED: WorldNpcSeedV1 = WorldNpcSeedV1Schema.parse({
  version: 1,
  seedId: BAISHUI_SEED_IDS.changqi,
  identity: CHANGQI_NPC_IDENTITY,
  initialState: CHANGQI_INITIAL_STATE,
  terminalPolicy: 'deterministic-terminal-demo',
  protectedAssets: [],
  relatedContentRefs: CHANGQI_RELATED_CONTENT_REFS,
  endgame: {
    v1Triggerable: true,
    notes: [
      proposed(
        '确定性死亡示范是 V1 终局；永久死亡、不复活，本地测试世界可重置，生产世界不重置。',
      ),
    ],
  },
  doctrine: CHANGQI_DOCTRINE,
});

export const WORLD_NPC_SEEDS = [AHE_NPC_SEED, CHANGQI_NPC_SEED] as const;
