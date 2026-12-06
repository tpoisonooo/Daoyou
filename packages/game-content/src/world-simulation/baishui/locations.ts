import {
  WorldLocationStockV1Schema,
  type WorldKnowledgeRef,
  type WorldLocationStockV1,
} from '@daoyou/game-domain/world-simulation';
import {
  BAISHUI_GROWTH_PROFILE_ID,
  BAISHUI_RESOURCE_IDS,
  WORLD_SIMULATION_INITIAL_REVISION,
  WORLD_SIMULATION_INITIAL_TICK,
  WORLD_SIMULATION_WORLD_ID,
} from './ids.js';
import { BAISHUI_PROVISIONAL_PROFILE as NUMBERS } from './provisional.js';
import { SOURCE_REFS, WORLD_ACTOR_REFS, WORLD_LOCATION_REFS } from './refs.js';
import {
  WorldLocationSeedV1Schema,
  WorldSimulationFlowV1Schema,
  type WorldLocationSeedV1,
  type WorldSimulationFlowV1,
} from './schemas.js';

const foothillPavilion = WORLD_LOCATION_REFS.foothillPavilion;
function formatAverageDays(rate: {
  numerator: string;
  denominator: number;
}): number {
  return Math.floor(Number(rate.numerator) / rate.denominator);
}

function formatTurnoverDays(
  amount: string,
  rate: { numerator: string; denominator: number },
): number {
  return Math.floor(
    (Number(amount) * rate.denominator) / Number(rate.numerator),
  );
}

const baishuiFerry = WORLD_LOCATION_REFS.baishuiFerry;
const baishuiTown = WORLD_LOCATION_REFS.baishuiTown;

function herbStock(
  location: WorldLocationStockV1['stock']['location'],
  amount: string,
  capacity: string,
): WorldLocationStockV1 {
  return WorldLocationStockV1Schema.parse({
    version: 1,
    worldId: WORLD_SIMULATION_WORLD_ID,
    stock: {
      location,
      resourceId: BAISHUI_RESOURCE_IDS.herb,
    },
    amount,
    capacity,
    revision: WORLD_SIMULATION_INITIAL_REVISION,
    lastSettledTick: WORLD_SIMULATION_INITIAL_TICK,
  });
}

const source = (text: string, sourceRefs: readonly WorldKnowledgeRef[]) => ({
  text,
  provenance: 'source' as const,
  sourceRefs: [...sourceRefs],
});

const proposed = (
  text: string,
  sourceRefs: readonly WorldKnowledgeRef[] = [],
) => ({
  text,
  provenance: 'proposed' as const,
  sourceRefs: [...sourceRefs],
});

const provisional = (
  text: string,
  sourceRefs: readonly WorldKnowledgeRef[] = [],
) => ({
  text,
  provenance: 'provisional' as const,
  sourceRefs: [...sourceRefs],
});

export const WORLD_LOCATION_SEEDS: readonly WorldLocationSeedV1[] = [
  WorldLocationSeedV1Schema.parse({
    version: 1,
    location: foothillPavilion,
    displayName: '山脚接引亭',
    role: proposed(
      '上游门户、小队药坡、宗门人流与地方巡山的交叉点；三种主张在此重叠。',
      [
        SOURCE_REFS.areaTaiyue,
        SOURCE_REFS.placeFoothillPavilion,
        SOURCE_REFS.facilitySectArray,
      ],
    ),
    sourceRefs: [
      SOURCE_REFS.areaTaiyue,
      SOURCE_REFS.placeFoothillPavilion,
      SOURCE_REFS.facilitySectArray,
      SOURCE_REFS.facilityFoothillLanding,
      SOURCE_REFS.npcAhe,
      SOURCE_REFS.storyDeparture,
      SOURCE_REFS.storyBaishui,
    ],
    stocks: [
      herbStock(
        foothillPavilion,
        NUMBERS.herb.stocks.foothill.amount,
        NUMBERS.herb.stocks.foothill.capacity,
      ),
    ],
    growth: {
      naturallyGrows: true,
      growthProfileId: BAISHUI_GROWTH_PROFILE_ID,
    },
    pressures: [
      {
        pressureId: 'pressure.foothill-pavilion.thin-slope',
        label: '柳坡白节根被采薄',
        observableClue: proposed(
          '坡面有新土、断茎，只剩小株；篮子堆在石阶边。',
        ),
        inspectedData: provisional(
          '当前存量/容量、再生/日、最近采摘者、是否进入恢复期。',
        ),
        mostAffected: [
          WORLD_ACTOR_REFS.townPopulace,
          WORLD_ACTOR_REFS.wanqiao,
          WORLD_ACTOR_REFS.changqi,
        ],
        changedBy: proposed('采摘量、巡山驱赶、生长季与过度采摘。', [
          SOURCE_REFS.placeFoothillPavilion,
        ]),
      },
      {
        pressureId: 'pressure.foothill-pavilion.berth-congestion',
        label: '渡埠拥堵',
        observableClue: proposed('石阶上的人、货筐与船吃水线；阿禾来回搬筐。'),
        inspectedData: provisional('候船人数/货量、下一班船、阿禾的船况。'),
        mostAffected: [
          WORLD_ACTOR_REFS.ahe,
          WORLD_ACTOR_REFS.townPopulace,
          WORLD_ACTOR_REFS.wanqiao,
        ],
        changedBy: proposed('船次、雾、剧情幕与巡山检查。', [
          SOURCE_REFS.facilityFoothillLanding,
          SOURCE_REFS.performanceWait,
        ]),
      },
      {
        pressureId: 'pressure.foothill-pavilion.patrol-friction',
        label: '巡山与宗门人流的摩擦',
        observableClue: proposed('巡山脚印、号声、木牌旁的临时告示。'),
        inspectedData: provisional('巡逻班次、上次检查时间、抽税记录。'),
        mostAffected: [
          WORLD_ACTOR_REFS.changqi,
          WORLD_ACTOR_REFS.wanqiao,
          WORLD_ACTOR_REFS.townPopulace,
        ],
        changedBy: proposed('巡逻制度、事件与其他宗门态度。', [
          SOURCE_REFS.areaTaiyue,
          SOURCE_REFS.mapHuangfengBackhill,
        ]),
      },
      {
        pressureId: 'pressure.foothill-pavilion.slope-accident',
        label: '坡陡水急的事故风险',
        observableClue: proposed('湿泥、断根、石阶水印；雾天看不清。'),
        inspectedData: provisional('事故风险等级与最近事故。'),
        mostAffected: [
          WORLD_ACTOR_REFS.changqi,
          WORLD_ACTOR_REFS.ahe,
          WORLD_ACTOR_REFS.wanqiao,
        ],
        changedBy: proposed('天气、巡逻惊吓、负重与是否独行。', [
          SOURCE_REFS.placeFoothillPavilion,
        ]),
      },
    ],
    initialObservations: [
      provisional(
        `柳坡白节根 ${NUMBERS.herb.stocks.foothill.amount}/${NUMBERS.herb.stocks.foothill.capacity}，春季再生 +${NUMBERS.herb.growth.spring.foothill}/日；被采过但还没见底。`,
      ),
      source(
        '阿禾的船常靠在两棵柳树下，他在船上接空筐；第八章从接引亭向阿禾问船。',
        [
          SOURCE_REFS.npcAhe,
          SOURCE_REFS.performanceAheAsk,
          SOURCE_REFS.performanceWait,
        ],
      ),
      proposed(
        '阿禾上午在渡埠卸药、接筐；船况良好；第八章剧情入口优先于任何环境交互。',
      ),
      proposed(
        `常青存活；早晨从镇渡过来，沿本岸上行到柳坡；第 ${NUMBERS.changqi.terminalTick + 1} 日午后应回渡埠。`,
      ),
      provisional(
        `黄枫谷巡山每 ${NUMBERS.schedulePolicy.patrol.everyTicks} 日经过一次，下一次在第 ${NUMBERS.schedulePolicy.patrol.foothillFirstDueTick + 1} 日；巡逻路线与频率是提议。`,
      ),
    ],
    failureModes: [
      proposed(
        '过度采摘使柳坡进入恢复期或休眠，镇里采药人转向白水渡主苇丛，主苇丛压力上升。',
      ),
      proposed(
        '巡山惊扰导致采药人逃跑、受伤或死亡；若死了人，镇民与黄枫谷的信任下降。',
      ),
      proposed(
        '接引阵或渡埠被剧情或模拟阻塞；第八章、第十二章无法接续时，由剧情保护守卫直接拒绝。',
      ),
      proposed(
        '玩家把柳坡当成无限采集点；存量下降、再生变慢、药铺缺货是真实后果，不是提示文案。',
      ),
    ],
  }),
  WorldLocationSeedV1Schema.parse({
    version: 1,
    location: baishuiFerry,
    displayName: '白水渡',
    role: proposed(
      '主采药场、过河瓶颈与消息汇聚点；旧泊位是第九至十一章的剧情静默区。',
      [
        SOURCE_REFS.placeBaishuiFerry,
        SOURCE_REFS.facilityFerryBerth,
        SOURCE_REFS.facilityReedBerth,
      ],
    ),
    sourceRefs: [
      SOURCE_REFS.areaTaiyue,
      SOURCE_REFS.placeBaishuiFerry,
      SOURCE_REFS.facilityFerryBerth,
      SOURCE_REFS.facilityReedBerth,
      SOURCE_REFS.npcCakeVendor,
      SOURCE_REFS.performanceWait,
      SOURCE_REFS.performanceAskBoatman,
      SOURCE_REFS.storyBaishuiLamp,
      SOURCE_REFS.storyBaishuiNight,
    ],
    stocks: [
      herbStock(
        baishuiFerry,
        NUMBERS.herb.stocks.ferry.amount,
        NUMBERS.herb.stocks.ferry.capacity,
      ),
    ],
    growth: {
      naturallyGrows: true,
      growthProfileId: BAISHUI_GROWTH_PROFILE_ID,
    },
    pressures: [
      {
        pressureId: 'pressure.baishui-ferry.thin-reeds',
        label: '主苇丛被采薄',
        observableClue: proposed('芦苇被成片翻起、泥里断根，晾晒的根束减少。'),
        inspectedData: provisional(
          '存量/容量、再生/日、最近采摘、是否进入恢复期。',
        ),
        mostAffected: [
          WORLD_ACTOR_REFS.townPopulace,
          WORLD_ACTOR_REFS.wanqiao,
          WORLD_ACTOR_REFS.changqi,
        ],
        changedBy: proposed('采摘量、抽税、散修偷采与季节。', [
          SOURCE_REFS.placeBaishuiFerry,
        ]),
      },
      {
        pressureId: 'pressure.baishui-ferry.crossing-queue',
        label: '过河排队',
        observableClue: proposed(
          '石阶上候船的人、货担、船次牌与钟声；雾大时更慢。',
        ),
        inspectedData: provisional(
          '下一班船、候船人数、是否夜渡、是否受剧情保护。',
        ),
        mostAffected: [
          WORLD_ACTOR_REFS.ahe,
          WORLD_ACTOR_REFS.townPopulace,
          WORLD_ACTOR_REFS.wanqiao,
        ],
        changedBy: proposed('船次、雾、剧情幕与夜间安全。', [
          SOURCE_REFS.facilityFerryBerth,
          SOURCE_REFS.performanceAskBoatman,
        ]),
      },
      {
        pressureId: 'pressure.baishui-ferry.tax-and-seizure',
        label: '抽税与没收',
        observableClue: proposed('巡山在渡口查货；药篓被翻；告示。'),
        inspectedData: provisional('抽税比例、上次没收记录、谁有主张。'),
        mostAffected: [
          WORLD_ACTOR_REFS.townPopulace,
          WORLD_ACTOR_REFS.changqi,
          WORLD_ACTOR_REFS.wanqiao,
        ],
        changedBy: proposed('黄枫谷政策、事件与其他宗门压力。', [
          SOURCE_REFS.areaTaiyue,
          SOURCE_REFS.mapHuangfengBackhill,
        ]),
      },
      {
        pressureId: 'pressure.baishui-ferry.reed-berth-anomaly',
        label: '旧泊位的异常',
        observableClue: proposed('芦苇缝里的光、断桩上的白木、泥里的旗杆印。'),
        inspectedData: provisional(
          '仅当玩家发现或剧情推进后可见；不是公开数据。',
        ),
        mostAffected: [WORLD_ACTOR_REFS.ahe, WORLD_ACTOR_REFS.townPopulace],
        changedBy: proposed('剧情进度；模拟不得在保护窗口写入。', [
          SOURCE_REFS.facilityReedBerth,
          SOURCE_REFS.storyBaishuiLamp,
          SOURCE_REFS.storyBaishuiNight,
        ]),
      },
      {
        pressureId: 'pressure.baishui-ferry.rumor-cluster',
        label: '传闻聚集',
        observableClue: proposed(
          '卖饼人、岸上伙计、候船人交谈；说法互相矛盾。',
        ),
        inspectedData: provisional('玩家已听到的传闻、来源与可信度。'),
        mostAffected: [
          WORLD_ACTOR_REFS.townPopulace,
          WORLD_ACTOR_REFS.ahe,
          WORLD_ACTOR_REFS.wanqiao,
        ],
        changedBy: proposed('目击者、传播时间与谁在说。', [
          SOURCE_REFS.npcCakeVendor,
          SOURCE_REFS.performanceWait,
        ]),
      },
    ],
    initialObservations: [
      provisional(
        `下游苇丛白节根 ${NUMBERS.herb.stocks.ferry.amount}/${NUMBERS.herb.stocks.ferry.capacity}，春季再生 +${NUMBERS.herb.growth.spring.ferry}/日；靠岸处被采得最狠，里侧还有。`,
      ),
      source('卖饼人在木牌后烙饼；红帆货船与岸上伙计按剧情靠岸。', [
        SOURCE_REFS.npcCakeVendor,
        SOURCE_REFS.performanceWait,
        SOURCE_REFS.performanceAskBoatman,
      ]),
      proposed('红帆货船与夜渡按剧情时间出现，不并入日常模拟。'),
      proposed(
        '旧泊位 reed-berth 是剧情静默区；第九至十一章保护窗口内不得生成遗藏、死亡、采摘或传闻事件。',
        [SOURCE_REFS.facilityReedBerth],
      ),
      proposed(
        '常青从镇渡上岸后沿本岸上行，不进入旧泊位；他的路线与剧情旧泊位分开。',
      ),
      provisional(
        `黄枫谷巡山每 ${NUMBERS.schedulePolicy.patrol.everyTicks} 日经过渡口一次，与接引亭巡逻错开。`,
      ),
    ],
    failureModes: [
      proposed(
        '主苇丛过度采摘使药铺缺货，玩家与镇民转向柳坡，柳坡也进入恢复期。',
      ),
      proposed(
        '渡口排队过长让玩家误以为剧情卡住；必须区分环境延迟与剧情不可用，并让剧情幕优先。',
      ),
      proposed('抽税过重让采药人少来、镇民改走黑市、药铺成本上升。'),
      proposed(
        '旧泊位被模拟事件污染，假灯/阵旗/散修线索被提前或改写；由剧情保护守卫拒绝。',
        [SOURCE_REFS.facilityReedBerth, SOURCE_REFS.storyBaishuiNight],
      ),
      proposed(
        '传闻失真，镇民把“有人落水”说成“巡山杀人”，把“药铺少药”说成“药铺要关门”；玩家需要自己核对。',
      ),
    ],
  }),
  WorldLocationSeedV1Schema.parse({
    version: 1,
    location: baishuiTown,
    displayName: '白水镇',
    role: proposed(
      '需求端、人口账与药铺库存；一个需要药、需要船、需要保护，又不想被任何一方吞并的聚落。',
      [
        SOURCE_REFS.placeBaishuiTown,
        SOURCE_REFS.npcPharmacyKeeper,
        SOURCE_REFS.facilityTownFerry,
      ],
    ),
    sourceRefs: [
      SOURCE_REFS.areaTaiyue,
      SOURCE_REFS.placeBaishuiTown,
      SOURCE_REFS.facilityTownFerry,
      SOURCE_REFS.npcPharmacyKeeper,
      SOURCE_REFS.storyBaishuiMedicine,
      SOURCE_REFS.storyBaishuiRecovery,
    ],
    stocks: [
      herbStock(
        baishuiTown,
        NUMBERS.herb.stocks.pharmacy.amount,
        NUMBERS.herb.stocks.pharmacy.capacity,
      ),
    ],
    growth: {
      naturallyGrows: false,
    },
    pressures: [
      {
        pressureId: 'pressure.baishui-town.low-pharmacy-stock',
        label: '药铺白节根库存偏低',
        observableClue: proposed(
          '药柜里只剩一层底、晒药场空、掌柜在账本上划数。',
        ),
        inspectedData: provisional(
          '存量/容量、周转天数、缺口天数、最近进货与欠账。',
        ),
        mostAffected: [
          WORLD_ACTOR_REFS.townPopulace,
          WORLD_ACTOR_REFS.wanqiao,
          WORLD_ACTOR_REFS.ahe,
        ],
        changedBy: proposed('采药人供货、万窍山订单、抽税与损耗。', [
          SOURCE_REFS.npcPharmacyKeeper,
          SOURCE_REFS.storyBaishuiMedicine,
        ]),
      },
      {
        pressureId: 'pressure.baishui-town.labour-strain',
        label: '人口与劳力紧张',
        observableClue: proposed(
          '巷口人少、几户门上锁、渡口船工换人、药铺前排队。',
        ),
        inspectedData: provisional(
          '人口数/容量、最近出生/死亡/迁入/迁出、角色构成。',
        ),
        mostAffected: [
          WORLD_ACTOR_REFS.townPopulace,
          WORLD_ACTOR_REFS.changqi,
          WORLD_ACTOR_REFS.ahe,
        ],
        changedBy: proposed('药价、死亡、迁徙与巡山冲突。'),
      },
      {
        pressureId: 'pressure.baishui-town.crossing-dependence',
        label: '过河依赖',
        observableClue: proposed('镇渡的船次、泊船灯、候船人；雾天停渡。'),
        inspectedData: provisional('镇渡班次、是否停渡、替代路线（无）。'),
        mostAffected: [
          WORLD_ACTOR_REFS.townPopulace,
          WORLD_ACTOR_REFS.ahe,
          WORLD_ACTOR_REFS.changqi,
        ],
        changedBy: proposed('船次、天气、剧情与船工不足。', [
          SOURCE_REFS.facilityTownFerry,
          SOURCE_REFS.storyBaishuiRecovery,
        ]),
      },
      {
        pressureId: 'pressure.baishui-town.huangfeng-rent',
        label: '黄枫谷的租与保护',
        observableClue: proposed('巡山在镇口或渡口出现；告示；镇民回避话题。'),
        inspectedData: provisional('抽税比例、上次缴纳、镇民怨气与信任。'),
        mostAffected: [
          WORLD_ACTOR_REFS.townPopulace,
          WORLD_ACTOR_REFS.huangfeng,
          WORLD_ACTOR_REFS.wanqiao,
        ],
        changedBy: proposed('巡山事件、收成与其他宗门态度。', [
          SOURCE_REFS.areaTaiyue,
          SOURCE_REFS.mapHuangfengBackhill,
        ]),
      },
      {
        pressureId: 'pressure.baishui-town.wanqiao-dependence',
        label: '对万窍山的依赖与猜疑',
        observableClue: proposed(
          '万窍山弟子来买药；药铺优先留货；镇民议论“山里人把药买贵了”。',
        ),
        inspectedData: provisional('订单量、是否优先、欠款与人情。'),
        mostAffected: [
          WORLD_ACTOR_REFS.townPopulace,
          WORLD_ACTOR_REFS.wanqiao,
          WORLD_ACTOR_REFS.huangfeng,
        ],
        changedBy: proposed('订单、缺货与巡山冲突。', [
          SOURCE_REFS.sectWanqiao,
          SOURCE_REFS.npcPharmacyKeeper,
        ]),
      },
    ],
    initialObservations: [
      provisional(
        `药铺白节根 ${NUMBERS.herb.stocks.pharmacy.amount}/${NUMBERS.herb.stocks.pharmacy.capacity}；账面只够周转约 ${formatTurnoverDays(NUMBERS.herb.stocks.pharmacy.amount, NUMBERS.pharmacy.outflowAveragePerTick)} 日，靠每日进货维持；常青断供时缺口约 ${formatAverageDays(NUMBERS.pharmacy.deficitPolicy.afterChangqiTerminal.daysToZeroAtInitialStock)} 日见底，巡山再收紧约 ${formatAverageDays(NUMBERS.pharmacy.deficitPolicy.afterPatrolTightening.daysToZeroAtInitialStock)} 日。`,
      ),
      provisional(
        `人口 ${NUMBERS.populationPolicy.initialSize}/${NUMBERS.populationPolicy.capacity}；常青是 ${NUMBERS.populationPolicy.roleCounts.gatherers} 名采药人之一；角色构成见聚合主体种子。`,
      ),
      source('药铺掌柜在镇中；镇渡从高挂泊船灯的石阶下去，天亮就有船。', [
        SOURCE_REFS.npcPharmacyKeeper,
        SOURCE_REFS.facilityTownFerry,
        SOURCE_REFS.storyBaishuiMedicine,
      ]),
      proposed('镇民对巡山客气但不多说。'),
      proposed(
        `常青应在第 ${NUMBERS.changqi.terminalTick + 1} 日午后送一批白节根到药铺；他没出现是第一条可观察异常。`,
      ),
    ],
    failureModes: [
      proposed(
        '药铺库存归零后限量、停售、病人外流、人口迁出；第十一章交药仍可用玩家自带的药匣，但掌柜必须在场。',
        [SOURCE_REFS.npcPharmacyKeeper, SOURCE_REFS.storyBaishuiMedicine],
      ),
      proposed('镇渡停摆使镇子孤立，药价与粮价上涨，采药人不敢过河。', [
        SOURCE_REFS.facilityTownFerry,
      ]),
      proposed('公开倒向万窍山或黄枫谷，另一方报复，镇民分裂。'),
      proposed('收留散修或黑市货，巡山搜镇，镇民信任下降。'),
      proposed(
        '连续死亡或缺药使人口低于容量下限，劳力不足、船次减少，形成负循环。',
      ),
    ],
  }),
];

export const WORLD_SIMULATION_FLOWS: readonly WorldSimulationFlowV1[] = [
  WorldSimulationFlowV1Schema.parse({
    version: 1,
    flowId: 'flow.baishui.herb-wild-to-pharmacy',
    flowKind: 'herb',
    summary: proposed('白节根从两处野生地点流入镇里的药铺。', [
      SOURCE_REFS.placeFoothillPavilion,
      SOURCE_REFS.placeBaishuiFerry,
      SOURCE_REFS.npcPharmacyKeeper,
    ]),
    sourceAndDestination: proposed('柳坡、下游苇丛 → 采药人 → 白水镇药铺。'),
    bottleneck: proposed('采摘量、再生、抽税与巡山。'),
    observableEvidence: proposed('坡面/苇丛薄厚、药柜、晾晒根束。'),
    sliceUse: proposed('主资源账。', [
      SOURCE_REFS.materialNingxiRoot,
      SOURCE_REFS.placeBaishuiTown,
    ]),
  }),
  WorldSimulationFlowV1Schema.parse({
    version: 1,
    flowId: 'flow.baishui.herb-pharmacy-outflow',
    flowKind: 'herb',
    summary: proposed(
      '药铺库存流向镇民消耗、万窍山订单、黄枫谷抽税与自然损耗。',
      [
        SOURCE_REFS.npcPharmacyKeeper,
        SOURCE_REFS.sectWanqiao,
        SOURCE_REFS.areaTaiyue,
      ],
    ),
    sourceAndDestination: proposed(
      '药铺 → 镇民消耗、万窍山订单、黄枫谷抽税、损耗。',
    ),
    bottleneck: proposed('周转/缺口天数、订单优先与抽税。'),
    observableEvidence: proposed('药柜、账本、巡山货袋。'),
    sliceUse: provisional(
      '需求与下沉；离屏落账由执行器按 external/actor 账户结算，不得静默减库存。',
    ),
  }),
  WorldSimulationFlowV1Schema.parse({
    version: 1,
    flowId: 'flow.baishui.people-crossing',
    flowKind: 'people',
    summary: proposed('村口早渡、接引亭、白水渡与镇渡构成日常人流。', [
      SOURCE_REFS.passageVillageToFoothill,
      SOURCE_REFS.passageFoothillToBaishui,
      SOURCE_REFS.passageFerryToTown,
      SOURCE_REFS.passageTownToFerry,
    ]),
    sourceAndDestination: proposed(
      '镇、村、各宗 → 渡口、山门；回程靠镇渡与沿岸船。',
    ),
    bottleneck: proposed('船次、雾、剧情幕与夜间安全。'),
    observableEvidence: proposed('候船人、渡钟、泊船灯。'),
    sliceUse: proposed('聚合人口与通行；不新增独立旅行系统。'),
  }),
  WorldSimulationFlowV1Schema.parse({
    version: 1,
    flowId: 'flow.baishui.information-rumor',
    flowKind: 'information',
    summary: proposed(
      '船工、卖饼人、岸上伙计、药铺掌柜与巡山弟子各自看到一部分。',
      [
        SOURCE_REFS.npcAhe,
        SOURCE_REFS.npcCakeVendor,
        SOURCE_REFS.npcPharmacyKeeper,
        SOURCE_REFS.performanceWait,
      ],
    ),
    sourceAndDestination: proposed('目击者 → 渡口、镇巷、宗门。'),
    bottleneck: proposed('传播时间、信任与谁在说。'),
    observableEvidence: proposed('传闻、告示、人物反应。'),
    sliceUse: proposed('知识边界；传闻不是事实，必须带来源与可信度。'),
  }),
  WorldSimulationFlowV1Schema.parse({
    version: 1,
    flowId: 'flow.baishui.risk',
    flowKind: 'risk',
    summary: proposed('巡山、散修、天气与过度采摘把风险带到三地。', [
      SOURCE_REFS.areaTaiyue,
      SOURCE_REFS.facilityReedBerth,
      SOURCE_REFS.storyBaishuiNight,
    ]),
    sourceAndDestination: proposed('巡山、散修、天气、过度采摘 → 三地。'),
    bottleneck: proposed('旧泊位静默区与剧情保护。'),
    observableEvidence: proposed('脚印、号声、断桩、灯。'),
    sliceUse: proposed('失败模式；保护窗口内拒绝写入。'),
  }),
];
