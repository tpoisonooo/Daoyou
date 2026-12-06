import type { WorldKnowledgeRef } from '@daoyou/game-domain/world-simulation';
import { BAISHUI_SILENT_ZONE_ID, BAISHUI_STORY_GUARD_ID } from './ids.js';
import { SOURCE_REFS, WORLD_LOCATION_REFS } from './refs.js';
import { WorldStoryGuardV1Schema, type WorldStoryGuardV1 } from './schemas.js';

function proposed(text: string, sourceRefs: readonly WorldKnowledgeRef[] = []) {
  return {
    text,
    provenance: 'proposed' as const,
    sourceRefs: [...sourceRefs],
  };
}

export const WORLD_STORY_GUARD: WorldStoryGuardV1 =
  WorldStoryGuardV1Schema.parse({
    version: 1,
    guardId: BAISHUI_STORY_GUARD_ID,
    sourceRefs: [
      SOURCE_REFS.npcAhe,
      SOURCE_REFS.npcCakeVendor,
      SOURCE_REFS.npcPharmacyKeeper,
      SOURCE_REFS.facilityPassengerBook,
      SOURCE_REFS.facilityReedBerth,
      SOURCE_REFS.passageVillageToFoothill,
      SOURCE_REFS.passageSectGateToFoothill,
      SOURCE_REFS.passageFoothillToBaishui,
      SOURCE_REFS.passageFerryToTown,
      SOURCE_REFS.passageTownToFerry,
      SOURCE_REFS.passageBaishuiToFoothill,
      SOURCE_REFS.passageFoothillToOwnSect,
      SOURCE_REFS.storyDeparture,
      SOURCE_REFS.storyBaishui,
      SOURCE_REFS.storyBaishuiLamp,
      SOURCE_REFS.storyBaishuiNight,
      SOURCE_REFS.storyBaishuiMedicine,
      SOURCE_REFS.storyBaishuiRecovery,
    ],
    protectedNpcs: [
      {
        protectionId: 'protection.npc.ahe',
        worldNpc: { kind: 'npc', id: 'ahe' },
        displayName: '阿禾',
        aliases: [
          { source: 'map-npc', sourceId: 'ahe' },
          { source: 'performance-cast', sourceId: 'he' },
          { source: 'story-entry', sourceId: 'mine-departure' },
          { source: 'story-entry', sourceId: 'mine-baishui' },
        ],
        mapNpcRefs: [
          { location: WORLD_LOCATION_REFS.villageFerry, npcId: 'ahe' },
          {
            location: WORLD_LOCATION_REFS.foothillPavilion,
            npcId: 'ahe',
          },
        ],
        performanceCasts: [
          {
            castKey: 'he',
            scriptIds: [
              'mine-departure-ask',
              'mine-departure-morning',
              'mine-baishui-ask',
            ],
          },
        ],
        requiredLocations: [
          WORLD_LOCATION_REFS.villageFerry,
          WORLD_LOCATION_REFS.foothillPavilion,
          WORLD_LOCATION_REFS.baishuiFerry,
        ],
        protectedAssets: [
          { assetId: 'asset.ahe.boat', label: '渡船' },
          { assetId: 'asset.ahe.passenger-book', label: '早渡客簿' },
          { assetId: 'asset.ahe.route-knowledge', label: '航线知识' },
        ],
        storyEntries: [
          SOURCE_REFS.storyDeparture,
          SOURCE_REFS.storyBaishui,
          SOURCE_REFS.storyBaishuiRecovery,
        ],
        provenance: 'proposed',
      },
      {
        protectionId: 'protection.npc.cake-vendor',
        displayName: '卖饼人',
        aliases: [{ source: 'map-npc', sourceId: 'cake-vendor' }],
        mapNpcRefs: [
          { location: WORLD_LOCATION_REFS.baishuiFerry, npcId: 'cake-vendor' },
        ],
        performanceCasts: [],
        requiredLocations: [WORLD_LOCATION_REFS.baishuiFerry],
        protectedAssets: [],
        storyEntries: [SOURCE_REFS.storyBaishui],
        provenance: 'proposed',
      },
      {
        protectionId: 'protection.npc.pharmacy-keeper',
        displayName: '药铺掌柜',
        aliases: [
          { source: 'map-npc', sourceId: 'pharmacy-keeper' },
          { source: 'performance-cast', sourceId: 'keeper' },
        ],
        mapNpcRefs: [
          {
            location: WORLD_LOCATION_REFS.baishuiTown,
            npcId: 'pharmacy-keeper',
          },
        ],
        performanceCasts: [
          {
            castKey: 'keeper',
            scriptIds: ['mine-baishui-deliver'],
          },
        ],
        requiredLocations: [WORLD_LOCATION_REFS.baishuiTown],
        protectedAssets: [],
        storyEntries: [SOURCE_REFS.storyBaishuiMedicine],
        provenance: 'proposed',
      },
      {
        protectionId: 'protection.performance.boatman',
        displayName: '红帆船夫',
        aliases: [{ source: 'performance-cast', sourceId: 'boatman' }],
        mapNpcRefs: [],
        performanceCasts: [
          {
            castKey: 'boatman',
            scriptIds: [
              'mine-baishui-wait',
              'mine-baishui-ask-boatman',
              'mine-baishui-deliver',
            ],
          },
        ],
        requiredLocations: [
          WORLD_LOCATION_REFS.baishuiFerry,
          WORLD_LOCATION_REFS.baishuiTown,
        ],
        protectedAssets: [],
        storyEntries: [
          SOURCE_REFS.storyBaishui,
          SOURCE_REFS.storyBaishuiNight,
          SOURCE_REFS.storyBaishuiMedicine,
        ],
        provenance: 'proposed',
      },
      {
        protectionId: 'protection.performance.porter',
        displayName: '岸上伙计',
        aliases: [{ source: 'performance-cast', sourceId: 'porter' }],
        mapNpcRefs: [],
        performanceCasts: [
          {
            castKey: 'porter',
            scriptIds: ['mine-baishui-wait', 'mine-baishui-ask-boatman'],
          },
        ],
        requiredLocations: [WORLD_LOCATION_REFS.baishuiFerry],
        protectedAssets: [],
        storyEntries: [SOURCE_REFS.storyBaishui, SOURCE_REFS.storyBaishuiNight],
        provenance: 'proposed',
      },
      {
        protectionId: 'protection.performance.ferryman',
        displayName: '夜渡船工',
        aliases: [{ source: 'performance-cast', sourceId: 'ferryman' }],
        mapNpcRefs: [],
        performanceCasts: [
          {
            castKey: 'ferryman',
            scriptIds: ['mine-baishui-signal', 'mine-baishui-morning'],
          },
        ],
        requiredLocations: [
          WORLD_LOCATION_REFS.baishuiFerry,
          WORLD_LOCATION_REFS.baishuiTown,
        ],
        protectedAssets: [],
        storyEntries: [
          SOURCE_REFS.storyBaishuiMedicine,
          SOURCE_REFS.storyBaishuiRecovery,
        ],
        provenance: 'proposed',
      },
      {
        protectionId: 'protection.performance.peer',
        displayName: '隔壁同门',
        aliases: [{ source: 'performance-cast', sourceId: 'peer' }],
        mapNpcRefs: [],
        performanceCasts: [
          {
            castKey: 'peer',
            scriptIds: [
              'mine-baishui-ask',
              'mine-baishui-wait',
              'mine-baishui-ask-boatman',
              'mine-baishui-warn',
              'mine-baishui-verdict',
              'mine-baishui-signal',
              'mine-baishui-deliver',
              'mine-baishui-morning',
              'mine-baishui-home',
            ],
          },
        ],
        requiredLocations: [
          WORLD_LOCATION_REFS.foothillPavilion,
          WORLD_LOCATION_REFS.baishuiFerry,
          WORLD_LOCATION_REFS.baishuiTown,
        ],
        protectedAssets: [],
        storyEntries: [
          SOURCE_REFS.storyBaishui,
          SOURCE_REFS.storyBaishuiLamp,
          SOURCE_REFS.storyBaishuiNight,
          SOURCE_REFS.storyBaishuiMedicine,
          SOURCE_REFS.storyBaishuiRecovery,
        ],
        provenance: 'proposed',
      },
    ],
    protectedPassages: [
      {
        passageId: 'village-ferry-to-foothill',
        storyEntries: [SOURCE_REFS.storyDeparture],
        provenance: 'source',
      },
      {
        passageId: 'sect-gate-to-foothill',
        storyEntries: [SOURCE_REFS.storyDeparture],
        provenance: 'source',
      },
      {
        passageId: 'foothill-to-baishui',
        storyEntries: [SOURCE_REFS.storyBaishui],
        provenance: 'source',
      },
      {
        passageId: 'baishui-ferry-to-town',
        storyEntries: [
          SOURCE_REFS.storyBaishuiLamp,
          SOURCE_REFS.storyBaishuiNight,
          SOURCE_REFS.storyBaishuiMedicine,
        ],
        provenance: 'source',
      },
      {
        passageId: 'baishui-town-to-ferry',
        storyEntries: [SOURCE_REFS.storyBaishuiRecovery],
        provenance: 'source',
      },
      {
        passageId: 'baishui-to-foothill',
        storyEntries: [SOURCE_REFS.storyBaishuiRecovery],
        provenance: 'source',
      },
      {
        passageId: 'foothill-to-own-sect',
        storyEntries: [SOURCE_REFS.storyBaishuiRecovery],
        provenance: 'source',
      },
    ],
    silentZones: [
      // V1 rules protect the whole baishui-ferry location; reed-berth remains
      // a content-level facility window until a facility-scoped guard exists.
      {
        zoneId: BAISHUI_SILENT_ZONE_ID,
        location: WORLD_LOCATION_REFS.baishuiFerry,
        facilityId: 'reed-berth',
        protectedStoryEntries: [
          SOURCE_REFS.storyBaishuiLamp,
          SOURCE_REFS.storyBaishuiNight,
          SOURCE_REFS.storyBaishuiMedicine,
        ],
        forbiddenSimulationEffects: [
          'cache.create',
          'cache.claim',
          'cache.decay',
          'npc.terminal',
          'stock.transfer',
          'schedule.create',
          'doctrine.revise',
        ],
      },
    ],
    hardRules: [
      proposed(
        '阿禾的 status 在 V1 不得变为 dead、missing 或 departed；不得受妨碍操船的伤；不得失去船或客簿。',
        [SOURCE_REFS.npcAhe, SOURCE_REFS.facilityPassengerBook],
      ),
      proposed(
        '七个剧情通路不得永久关闭；临时延迟或排队可以，但不能让剧情幕无法完成。',
        [
          SOURCE_REFS.passageVillageToFoothill,
          SOURCE_REFS.passageSectGateToFoothill,
          SOURCE_REFS.passageFoothillToBaishui,
          SOURCE_REFS.passageFerryToTown,
          SOURCE_REFS.passageTownToFerry,
          SOURCE_REFS.passageBaishuiToFoothill,
          SOURCE_REFS.passageFoothillToOwnSect,
        ],
      ),
      proposed(
        '既有静态场景条目 ahe、cake-vendor、pharmacy-keeper 与红帆船夫、岸上伙计、夜渡船工、隔壁同门不得被模拟替换、删除、死亡或失踪；模拟状态是叠加，不是改写。',
        [
          SOURCE_REFS.npcAhe,
          SOURCE_REFS.npcCakeVendor,
          SOURCE_REFS.npcPharmacyKeeper,
          SOURCE_REFS.performanceAheAsk,
          SOURCE_REFS.performanceWait,
          SOURCE_REFS.performanceAskBoatman,
          SOURCE_REFS.performanceSignal,
          SOURCE_REFS.performanceDeliver,
        ],
      ),
      proposed(
        'reed-berth 在第九至十一章保护窗口内是静默区：不得生成遗藏、死亡、采摘或阵旗/假灯变化；这些是剧情事实，不是随机事件。',
        [
          SOURCE_REFS.facilityReedBerth,
          SOURCE_REFS.storyBaishuiLamp,
          SOURCE_REFS.storyBaishuiNight,
          SOURCE_REFS.storyBaishuiMedicine,
        ],
      ),
      proposed(
        '若提案违反任一条，执行器拒绝并记录原因；不得静默夹取数值或先改后补。',
      ),
      proposed(
        '剧情保护按当前玩家进度判断，但世界事实保持全局一致；其他玩家看到同一个活着的阿禾，不分裂世界。',
        [SOURCE_REFS.npcAhe],
      ),
      proposed(
        '阿禾的剧情台词仍以现有演出为准；环境交互只在他没有剧情入口时补充，不提前泄露假灯、散修或夜渡细节。',
        [SOURCE_REFS.performanceAheAsk, SOURCE_REFS.storyBaishuiNight],
      ),
      proposed(
        '剧情需要时，阿禾的位置与船期以剧情幕为准；全局日程让位，不产生“他在别处”的矛盾。',
        [
          SOURCE_REFS.storyDeparture,
          SOURCE_REFS.storyBaishui,
          SOURCE_REFS.storyBaishuiRecovery,
        ],
      ),
      proposed(
        'V1 不提供解除保护的开关；解除保护需要主线完成或改版、替代船夫/通路、迁移方案与维护者批准。',
      ),
    ],
    rejectionReasons: [
      {
        reasonId: 'rejection.ahe-terminal',
        description:
          '阿禾是核心受保护 NPC；任何死亡、失踪、离界、失船或失客簿的提案都必须拒绝。',
      },
      {
        reasonId: 'rejection.protected-passage-closed',
        description: '七个剧情通路不得永久关闭；只允许可恢复的延迟或排队。',
      },
      {
        reasonId: 'rejection.reed-berth-window',
        description:
          '旧泊位 reed-berth 在第九至十一章保护窗口内是静默区；不得生成遗藏、死亡、采摘、阵旗/假灯或相关日程。',
      },
      {
        reasonId: 'rejection.static-npc-replaced',
        description:
          '既有静态场景 NPC 与演出 cast 不得被模拟替换、删除、死亡或失踪。',
      },
      {
        reasonId: 'rejection.unprotect-request',
        description:
          'V1 不接受解除剧情保护的请求；必须先完成主线改版、替代方案与维护者批准。',
      },
    ],
    unprotectPolicy: 'not-supported-in-v1',
  });
