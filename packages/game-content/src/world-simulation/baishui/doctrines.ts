import type { WorldKnowledgeRef } from '@daoyou/game-domain/world-simulation';
import { BAISHUI_DOCTRINE_IDS } from './ids.js';
import { BAISHUI_PROVISIONAL_PROFILE as NUMBERS } from './provisional.js';
import { SOURCE_REFS, WORLD_ACTOR_REFS, WORLD_LOCATION_REFS } from './refs.js';
import {
  WorldDoctrineSeedV1Schema,
  type WorldDoctrineSeedV1,
} from './schemas.js';

function proposed(text: string, sourceRefs: readonly WorldKnowledgeRef[] = []) {
  return {
    text,
    provenance: 'proposed' as const,
    sourceRefs: [...sourceRefs],
  };
}

function provisional(
  text: string,
  sourceRefs: readonly WorldKnowledgeRef[] = [],
) {
  return {
    text,
    provenance: 'provisional' as const,
    sourceRefs: [...sourceRefs],
  };
}

function averageDays(rate: { numerator: string; denominator: number }): number {
  return Math.floor(Number(rate.numerator) / rate.denominator);
}

function turnoverDays(
  amount: string,
  rate: { numerator: string; denominator: number },
): number {
  return Math.floor(
    (Number(amount) * rate.denominator) / Number(rate.numerator),
  );
}

export const WANQIAO_DOCTRINE: WorldDoctrineSeedV1 =
  WorldDoctrineSeedV1Schema.parse({
    version: 1,
    doctrineRef: BAISHUI_DOCTRINE_IDS.wanqiao,
    actor: WORLD_ACTOR_REFS.wanqiao,
    displayName: '万窍山',
    sourceRefs: [
      SOURCE_REFS.sectWanqiao,
      SOURCE_REFS.sectWanqiaoLandmark,
      SOURCE_REFS.facilitySectArray,
    ],
    stableCore: [
      proposed('先听，再说。没有听清的事不当作事实，不用声势代替判断。', [
        SOURCE_REFS.sectWanqiaoLandmark,
      ]),
      proposed('留空。不把对手逼到没有转身处，也不把自己塞进没有退路的盟约。'),
      proposed(
        '取用有价。拿了山中的药、镇里的货，就付相应的代价，不白拿、不赖账。',
      ),
      proposed(
        '山谷的静是根本。护山音阵、夜间风声与门人呼吸，比一时胜负重要。',
      ),
    ],
    publicClaim: proposed('山中只问声律，不争河上长短。'),
    actualStrategy: [
      proposed('通过白水镇药铺长期订购白节根，尽量不直接与黄枫谷巡山冲突。', [
        SOURCE_REFS.npcPharmacyKeeper,
        SOURCE_REFS.sectWanqiao,
      ]),
      proposed('草木园自种一部分，但产量不足，必须外购。', [
        SOURCE_REFS.sectWanqiaoLandmark,
      ]),
      proposed(
        '用听风网络收集河道、巡山与渡口的变化，只把听见的当线索，不当作结论。',
      ),
      proposed('与阿禾保持长期、按次付钱的托运关系，不把船当宗门私产。', [
        SOURCE_REFS.npcAhe,
        SOURCE_REFS.performanceAheAsk,
      ]),
      proposed('药路被卡时，先派低调的买药弟子或客商，不先派护山弟子。'),
      proposed('守接引阵共用默契，不用音阵干扰河道或其他宗门。', [
        SOURCE_REFS.facilitySectArray,
      ]),
    ],
    privateDoubt: proposed(
      '“听得见，不等于管得了。”万窍山知道自己只能听见一部分动静，却未必能阻止巡山，也未必能让镇民优先卖给山里。',
    ),
    sevenSeeds: {
      irreplaceableAdvantage: proposed(
        '太岳深谷的石隙灵脉与草木园；能听风辨声的门人网络；在诸宗共用接引阵中的中立信誉。别人能买到药，却买不到“在山里听见什么”的能力。',
        [
          SOURCE_REFS.sectWanqiaoLandmark,
          SOURCE_REFS.sectWanqiao,
          SOURCE_REFS.facilitySectArray,
        ],
      ),
      externalDependency: proposed(
        '白节根与日常药材、粮食、纸张/工具经白水镇和河道输入；接引阵是下山捷径；黄枫谷控制的道路与巡山是事实上的通行条件；阿禾的船是常用运费最低的运输。',
        [
          SOURCE_REFS.npcPharmacyKeeper,
          SOURCE_REFS.passageFoothillToBaishui,
          SOURCE_REFS.areaTaiyue,
        ],
      ),
      ongoingUpkeep: provisional(
        `草木园、息心庐、百工坊、藏音阁的维护；接引阵轮值；每 ${NUMBERS.pharmacy.wanqiaoOrderEveryTicks} 日 ${NUMBERS.pharmacy.wanqiaoOrderAmount} 份白节根的订单；弟子下山采买与托运的盘缠、运费。`,
        [SOURCE_REFS.sectWanqiaoLandmark, SOURCE_REFS.facilitySectArray],
      ),
      bindingObligation: proposed(
        '诸宗共用接引阵的通行默契；不用音阵窥探或干扰其他宗门；保护进入山谷的访客；不以听风所得要挟镇民。',
        [SOURCE_REFS.facilitySectArray, SOURCE_REFS.sectWanqiao],
      ),
      approachingPressure: provisional(
        `药铺库存偏低、常青失踪导致供货不稳；黄枫谷巡山在柳坡加强；万窍山自己的订单已拖 ${NUMBERS.pharmacy.orderPolicy.overdueTicks} 日；若公开介入，可能被镇民视为“山里人抢药”。`,
        [
          SOURCE_REFS.npcPharmacyKeeper,
          SOURCE_REFS.placeFoothillPavilion,
          SOURCE_REFS.areaTaiyue,
        ],
      ),
      relationToAnotherSubject: proposed(
        '与黄枫谷是邻居与竞争者，不是公开战争；与白水镇是买主与长期客户，但镇民对高价采购有怨言；与阿禾是长期托运的熟人。',
        [SOURCE_REFS.sectWanqiao, SOURCE_REFS.areaTaiyue, SOURCE_REFS.npcAhe],
      ),
      unacknowledgedExit: proposed(
        '封谷自守，靠草木园、石隙灵脉和存药撑一段时间，放弃对河道与镇子的日常影响；或与黄枫谷做一笔“少说话、多拿药”的秘密交易。两条都损害它“只问声律”的自我形象。',
      ),
    },
    assets: [
      {
        assetId: 'asset.wanqiao.herb-garden',
        displayName: '草木园白节根',
        ledger: 'off-screen',
        ledgerNote:
          '草木园每周只产少量白节根，仅用于解释“为何还要外购”，不进入三地点库存。',
        provenance: 'provisional',
        sourceRefs: [SOURCE_REFS.sectWanqiaoLandmark],
      },
      {
        assetId: 'asset.wanqiao.stone-vein',
        displayName: '石隙灵脉',
        ledger: 'off-screen',
        ledgerNote: '石隙灵脉是万窍山既有宗门设施。',
        provenance: 'source',
        sourceRefs: [SOURCE_REFS.sectWanqiaoLandmark],
      },
      {
        assetId: 'asset.wanqiao.pharmacy-order',
        displayName: '镇里订单',
        ledger: 'external-account',
        resourceId: 'herb.baijie-root',
        ledgerNote: `每 ${NUMBERS.pharmacy.wanqiaoOrderEveryTicks} 日 ${NUMBERS.pharmacy.wanqiaoOrderAmount} 份，从药铺库存转入万窍山外部账；由执行器按外部账户结算，不得静默减库存。`,
        provenance: 'provisional',
        sourceRefs: [
          SOURCE_REFS.npcPharmacyKeeper,
          SOURCE_REFS.storyBaishuiMedicine,
        ],
      },
      {
        assetId: 'asset.wanqiao.listening-reports',
        displayName: '听风报告',
        ledger: 'knowledge',
        ledgerNote: '只作为 knowledgeRefs，不是资源库存。',
        provenance: 'proposed',
        sourceRefs: [SOURCE_REFS.sectWanqiao],
      },
    ],
    knowledgeBoundary: {
      knows: [
        proposed(
          '山谷与下山沿途的声响；若布有听风点或弟子在柳坡附近，才可能听见号声、落水声；自己的订单与草木园产量；弟子亲见的事。',
          [SOURCE_REFS.sectWanqiaoLandmark, SOURCE_REFS.placeFoothillPavilion],
        ),
      ],
      unknown: [
        proposed(
          '药铺账本细节、镇民私下怨气、黄枫谷巡逻命令、阿禾货舱里具体装了什么、常青的债务。',
          [SOURCE_REFS.npcPharmacyKeeper, SOURCE_REFS.areaTaiyue],
        ),
      ],
      inferableButFallible: [
        proposed(
          '从号声或水声推断“有人被巡山惊到”；从药铺延迟推断“镇里缺药”；从巡山频率推断“黄枫谷要收紧”。',
        ),
      ],
    },
    initialPressures: [
      provisional(
        `订单已拖 ${NUMBERS.pharmacy.orderPolicy.overdueTicks} 日；药铺掌柜说“等镇上的采药人回来”。`,
        [SOURCE_REFS.storyBaishuiMedicine, SOURCE_REFS.npcPharmacyKeeper],
      ),
      provisional(
        '草木园本季只够自用一半；若再拖下去，丹房与弟子用度开始紧张。',
        [SOURCE_REFS.sectWanqiaoLandmark],
      ),
      proposed(
        '若柳坡附近的听风弟子报告“有生人走动、巡山号比往常近”，万窍山也不知道来者是常青，更不知道他后来死了。',
      ),
    ],
    failureModes: [
      proposed(
        '药路断，丹房与弟子用度不足；长期无解可能被迫封谷或向黄枫谷让步。',
      ),
      proposed(
        '公开监听或介入被镇民、黄枫谷发现，失去“只问声律”的信誉，接引阵默契受质疑。',
        [SOURCE_REFS.facilitySectArray],
      ),
      proposed('与黄枫谷正面冲突，河道被封、镇子不敢卖药，万窍山先缺药。'),
      proposed(
        '过度依赖单一药铺或单一采药人，常青之死这类单点事件直接变成宗门压力。',
      ),
    ],
    allowedChanges: [
      proposed('向药铺买药或转移库存到外部账。', [
        SOURCE_REFS.npcPharmacyKeeper,
      ]),
      proposed('在发现遗藏时认领。'),
      proposed('更新与镇民、阿禾、黄枫谷的关系。', [
        SOURCE_REFS.npcAhe,
        SOURCE_REFS.areaTaiyue,
      ]),
      proposed('依据真实事件修订生存法则。'),
      proposed('安排听风与买药日程。'),
    ],
    forbiddenChanges: [
      proposed('征用阿禾的船。', [SOURCE_REFS.passageFoothillToBaishui]),
      proposed('关闭渡口。', [SOURCE_REFS.facilityFerryBerth]),
      proposed('没收黄枫谷巡山的货。', [SOURCE_REFS.areaTaiyue]),
      proposed('在没有证据时宣布镇民或黄枫谷“有罪”。'),
      proposed('改动地图、地点、通路、剧情或宗门 ID。'),
    ],
    storyProtectionConstraints: [
      proposed(
        '不征用阿禾的船与客簿，不永久关闭七个剧情通路；临时排队可以，剧情幕必须仍能完成。',
        [
          SOURCE_REFS.passageFoothillToBaishui,
          SOURCE_REFS.passageVillageToFoothill,
          SOURCE_REFS.facilityPassengerBook,
        ],
      ),
      proposed(
        '不提前写入或改写旧泊位的假灯、阵旗、散修线索；第九至十一章保护窗口内拒绝模拟事件。',
        [
          SOURCE_REFS.facilityReedBerth,
          SOURCE_REFS.storyBaishuiLamp,
          SOURCE_REFS.storyBaishuiNight,
        ],
      ),
    ],
  });

export const HUANGFENG_DOCTRINE: WorldDoctrineSeedV1 =
  WorldDoctrineSeedV1Schema.parse({
    version: 1,
    doctrineRef: BAISHUI_DOCTRINE_IDS.huangfeng,
    actor: WORLD_ACTOR_REFS.huangfeng,
    displayName: '黄枫谷',
    sourceRefs: [
      SOURCE_REFS.areaTaiyue,
      SOURCE_REFS.mapHuangfengBackhill,
      SOURCE_REFS.mapHuangfengArchive,
    ],
    stableCore: [
      proposed('地界要有人守。山、路、河不是无人区；没人守，就什么人都能进。', [
        SOURCE_REFS.areaTaiyue,
      ]),
      proposed(
        '收了租，就要挡事。镇民交了药税与例钱，巡山就有责任挡散修、野兽和外面的手。',
      ),
      proposed(
        '禁地不能开。后山禁地与藏经阁的封印比一时税收重要，任何进入者都要先被拦下。',
        [SOURCE_REFS.mapHuangfengBackhill, SOURCE_REFS.mapHuangfengArchive],
      ),
      proposed(
        '名声比一筐药草值钱。可以少收一筐，但不能让越国其余六派和镇民认为黄枫谷只会欺负采药人。',
      ),
    ],
    publicClaim: proposed('太岳山的路和河，黄枫谷管着；出了事，找巡山。', [
      SOURCE_REFS.areaTaiyue,
    ]),
    actualStrategy: [
      proposed(
        '以可见的巡逻维持“有人在管”的印象；频率不必高，但要在关键节点出现。',
        [SOURCE_REFS.areaTaiyue],
      ),
      proposed(
        '抽税要可预期，避免今天一成、明天三成；可预期才能让镇民继续种、继续采。',
      ),
      proposed(
        '不主动与万窍山开战；共用接引阵是诸宗默契，先破坏的一方会失去越国其余六派的支持。',
        [SOURCE_REFS.facilitySectArray],
      ),
      proposed('让镇子依赖黄枫谷的保护，但不把镇子逼到只能投靠别人。', [
        SOURCE_REFS.placeBaishuiTown,
      ]),
      proposed(
        '若出了人命，先判断有没有证据、谁会信、越国其余六派会怎么看，再决定上报、淡化或找替罪羊。',
      ),
      proposed(
        '对万窍山的买药行为保持监视，但不轻易拦截；拦截会把买主变成敌人。',
        [SOURCE_REFS.sectWanqiao],
      ),
      proposed('巡山在渡口查货时留下可回看的抽税/没收记录，不静默没收。', [
        SOURCE_REFS.facilityFerryBerth,
      ]),
    ],
    privateDoubt: proposed(
      '“巡山的人不够，管得越宽，越像在替别人看家。”黄枫谷知道自己的巡逻覆盖不了柳坡、苇丛和镇子三处；知道抽税越重，镇民越可能藏货或投靠万窍山；也知道一次误伤可能比十次巡逻更能毁掉名声。',
    ),
    sevenSeeds: {
      irreplaceableAdvantage: proposed(
        '太岳山目前最有组织、最能以“巡山”名义维持秩序的地方力量；后山禁地与藏经阁的战略储备；对山口、道路、渡口的实际控制；越国其余六派暂时默认的地方秩序。',
        [
          SOURCE_REFS.areaTaiyue,
          SOURCE_REFS.mapHuangfengBackhill,
          SOURCE_REFS.mapHuangfengArchive,
        ],
      ),
      externalDependency: proposed(
        '镇民的劳力、粮食、药草与例钱；共用接引阵；河道渡船；越国其余六派对其“地方秩序”的默认；巡山弟子的补给与轮换。',
        [
          SOURCE_REFS.placeBaishuiTown,
          SOURCE_REFS.facilitySectArray,
          SOURCE_REFS.passageFerryToTown,
        ],
      ),
      ongoingUpkeep: provisional(
        '巡逻、哨点、禁地封印、巡山弟子俸给、道路与渡埠修补；抽税本身也要人力和时间。',
        [SOURCE_REFS.mapHuangfengBackhill, SOURCE_REFS.facilityFerryBerth],
      ),
      bindingObligation: proposed(
        '挡散修与野兽，保渡口和镇子的基本安全；维持后山禁地封印；不破坏诸宗共用接引阵；不把镇子逼到无法生存。',
        [
          SOURCE_REFS.facilitySectArray,
          SOURCE_REFS.mapHuangfengBackhill,
          SOURCE_REFS.placeBaishuiTown,
        ],
      ),
      approachingPressure: provisional(
        '假灯/散修事件后巡山可信度被质疑；药税征收不足；万窍山在柳坡附近买药、听风；常青若死在巡山经过柳坡的时段，镇民可能把责任直接归到黄枫谷。',
        [
          SOURCE_REFS.storyBaishuiNight,
          SOURCE_REFS.placeFoothillPavilion,
          SOURCE_REFS.sectWanqiao,
        ],
      ),
      relationToAnotherSubject: proposed(
        '与万窍山是地主与邻居，互相需要又互相提防；与白水镇是保护者与收租者，镇民客气但怨气在积累；与阿禾是“有用但不可完全信任”的船夫。',
        [
          SOURCE_REFS.sectWanqiao,
          SOURCE_REFS.placeBaishuiTown,
          SOURCE_REFS.npcAhe,
        ],
      ),
      unacknowledgedExit: proposed(
        '把巡逻收缩回山口与禁地，让出河道的日常管理，只保留“有事再来”的名义；或抓一个散修/替罪羊结案，短期保住面子，长期失去镇民信任。两条都不愿公开承认。',
      ),
    },
    assets: [
      {
        assetId: 'asset.huangfeng.patrol-schedule',
        displayName: '巡山排班',
        ledger: 'schedule',
        ledgerNote: `每 ${NUMBERS.schedulePolicy.patrol.everyTicks} 日经过接引亭或白水渡一次；具体路线与频率是提议。`,
        provenance: 'provisional',
        sourceRefs: [SOURCE_REFS.areaTaiyue],
      },
      {
        assetId: 'asset.huangfeng.drug-tax',
        displayName: '药税',
        ledger: 'external-account',
        resourceId: 'herb.baijie-root',
        ledgerNote: `抽采药量约 ${NUMBERS.pharmacy.huangfengTaxPercentOfHarvest}%，约 ${NUMBERS.pharmacy.huangfengTaxPerTick} 份/日，从药铺或采药人流向黄枫谷外部账。`,
        provenance: 'provisional',
        sourceRefs: [SOURCE_REFS.placeBaishuiTown],
      },
      {
        assetId: 'asset.huangfeng.forbidden-holdings',
        displayName: '后山禁地与藏经阁',
        ledger: 'off-screen',
        ledgerNote: '后山禁地与藏经阁是黄枫谷既有内容。',
        provenance: 'source',
        sourceRefs: [
          SOURCE_REFS.mapHuangfengBackhill,
          SOURCE_REFS.mapHuangfengArchive,
        ],
      },
      {
        assetId: 'asset.huangfeng.patrol-bag',
        displayName: '巡山货袋与没收物',
        ledger: 'actor-account',
        resourceId: 'herb.baijie-root',
        ledgerNote: `若认领常青遗藏，${NUMBERS.cachePolicy.herbQuantity} 份白节根进入黄枫谷 actor/external 账户，木牌作为证据；不得静默增发。`,
        provenance: 'provisional',
        sourceRefs: [SOURCE_REFS.placeFoothillPavilion],
      },
      {
        assetId: 'asset.huangfeng.patrol-reports',
        displayName: '告示与巡逻报告',
        ledger: 'knowledge',
        ledgerNote: '只作为 knowledgeRefs，不是资源库存。',
        provenance: 'proposed',
        sourceRefs: [SOURCE_REFS.areaTaiyue],
      },
    ],
    knowledgeBoundary: {
      knows: [
        proposed(
          '自己的巡逻报告、抽税账与没收记录；巡山弟子亲见的事；镇口与渡口的公开动静。',
          [SOURCE_REFS.areaTaiyue, SOURCE_REFS.facilityFerryBerth],
        ),
      ],
      unknown: [
        proposed(
          '镇民私下的怨气与藏货、万窍山的内部订单与草木园产量、阿禾货舱细节、常青的债务与当日路线（除非巡山亲眼看见）。',
          [SOURCE_REFS.npcPharmacyKeeper, SOURCE_REFS.sectWanqiao],
        ),
      ],
      inferableButFallible: [
        proposed(
          '从“有人跑”推断“偷采”；从镇民沉默推断“服气”；从万窍山买药推断“要抢地盘”。',
        ),
      ],
    },
    initialPressures: [
      provisional(
        '近来河上不太平：若已完成相关剧情，是假灯/散修事件；否则用普通盗匪、雾夜失事的传闻替代。镇民问“巡山那晚在哪”，黄枫谷没有满意答案。',
        [SOURCE_REFS.storyBaishuiNight],
      ),
      provisional('本月药税还差一小截；巡山在渡口查货更频繁，镇民开始绕路。', [
        SOURCE_REFS.facilityFerryBerth,
      ]),
      proposed('万窍山的买药订单让药铺优先留货；黄枫谷怀疑“山里人在抬价”。', [
        SOURCE_REFS.sectWanqiao,
        SOURCE_REFS.npcPharmacyKeeper,
      ]),
      proposed(
        `常青第 ${NUMBERS.changqi.terminalTick + 1} 日未按时送药；巡山尚不知道原因，只知道柳坡有人跑过。`,
        [SOURCE_REFS.placeFoothillPavilion],
      ),
    ],
    failureModes: [
      proposed(
        '抽税过重或巡山暴力，镇民藏货、少采、迁出；药铺缺货，黄枫谷收入反而下降。',
      ),
      proposed(
        '镇民死亡被归因于巡山，越国其余六派介入、万窍山借机扩大影响、镇民拒交例钱。',
      ),
      proposed('对散修或假灯事件处理不当，“保护者”信誉崩塌，镇子转向别人。', [
        SOURCE_REFS.storyBaishuiNight,
      ]),
      proposed('禁地或藏经阁被侵入，宗门内部问责，地方压力让位于宗门危机。', [
        SOURCE_REFS.mapHuangfengBackhill,
        SOURCE_REFS.mapHuangfengArchive,
      ]),
      proposed('与万窍山开战，河道与药路同时断，双方都失去最需要的东西。', [
        SOURCE_REFS.sectWanqiao,
      ]),
    ],
    allowedChanges: [
      proposed('征收或转移药税到外部账。', [SOURCE_REFS.placeBaishuiTown]),
      proposed('在发现遗藏时认领或没收。'),
      proposed('更新与镇民、万窍山、阿禾的关系。', [
        SOURCE_REFS.placeBaishuiTown,
        SOURCE_REFS.sectWanqiao,
        SOURCE_REFS.npcAhe,
      ]),
      proposed('依据真实事件修订生存法则。'),
      proposed('安排巡逻与查货日程。'),
    ],
    forbiddenChanges: [
      proposed('霸占诸宗共用接引阵。', [SOURCE_REFS.facilitySectArray]),
      proposed('永久关闭渡口。', [SOURCE_REFS.facilityFerryBerth]),
      proposed('在没有证据时宣布镇民、万窍山或阿禾有罪。', [
        SOURCE_REFS.npcAhe,
      ]),
      proposed('改动地图、地点、通路、剧情或宗门 ID。'),
      proposed('把常青的死亡直接写成“已定罪”。'),
    ],
    storyProtectionConstraints: [
      proposed(
        '不永久关闭七个剧情通路；不替换或杀死阿禾、药铺掌柜、卖饼人、红帆船夫、岸上伙计、夜渡船工。',
        [
          SOURCE_REFS.npcAhe,
          SOURCE_REFS.npcPharmacyKeeper,
          SOURCE_REFS.npcCakeVendor,
          SOURCE_REFS.passageTownToFerry,
        ],
      ),
      proposed(
        '旧泊位在第九至十一章是剧情静默区；巡山不得提前发现或改写假灯、阵旗、散修线索。',
        [
          SOURCE_REFS.facilityReedBerth,
          SOURCE_REFS.storyBaishuiLamp,
          SOURCE_REFS.storyBaishuiNight,
        ],
      ),
      proposed(
        '常青之死只能作为“巡山惊扰 + 湿滑坡面 + 独行负重”的确定性示范，不得写成黄枫谷预谋杀人。',
      ),
    ],
  });

export const BAISHUI_TOWN_POPULACE_DOCTRINE: WorldDoctrineSeedV1 =
  WorldDoctrineSeedV1Schema.parse({
    version: 1,
    doctrineRef: BAISHUI_DOCTRINE_IDS.townPopulace,
    actor: WORLD_ACTOR_REFS.townPopulace,
    displayName: '白水镇民',
    sourceRefs: [
      SOURCE_REFS.placeBaishuiTown,
      SOURCE_REFS.npcPharmacyKeeper,
      SOURCE_REFS.facilityTownFerry,
      SOURCE_REFS.storyBaishuiMedicine,
    ],
    stableCore: [
      proposed(
        '靠水吃水，先活下去。河、渡、药、田是命根；面子和大义排在生存之后。',
        [SOURCE_REFS.placeBaishuiTown],
      ),
      proposed('药不能断。药铺是镇子与外界、与山上的连接；缺药比缺钱更可怕。', [
        SOURCE_REFS.npcPharmacyKeeper,
      ]),
      proposed('船不能停。渡口停了，镇子就成孤岛。', [
        SOURCE_REFS.facilityTownFerry,
      ]),
      proposed(
        '不替哪一家卖命。可以交租、可以合作，但不把镇子的命押在某一派的胜负上。',
      ),
      proposed('欠账要认，死人要埋。账本、人情、丧事都要有交代。'),
    ],
    publicClaim: proposed('白水镇只做买卖，不掺和山上的争斗。'),
    actualStrategy: [
      proposed('同时对黄枫谷、万窍山与其他宗门做生意，不公开站队。', [
        SOURCE_REFS.areaTaiyue,
        SOURCE_REFS.sectWanqiao,
      ]),
      proposed('交黄枫谷的例钱与药税，但留一部分“没入账”的库存应急。'),
      proposed('药铺优先保证镇民常用药，再考虑外宗订单。', [
        SOURCE_REFS.npcPharmacyKeeper,
      ]),
      proposed(
        '采药人按“哪片坡不被巡山盯、哪片坡还厚”分配，不把所有人派到同一片。',
      ),
      proposed('用阿禾与镇渡船工做中性信使，不让他们替某一方夹带私货。', [
        SOURCE_REFS.npcAhe,
        SOURCE_REFS.facilityTownFerry,
      ]),
      proposed(
        '出了人命先要说法，但不先动手；若对方是黄枫谷，倾向要赔偿或减租，而不是公开对抗。',
      ),
      proposed(
        '若长期被两边挤压，镇里会出现“找新靠山”或“搬市场”的声音；这是退路，不是日常策略。',
      ),
    ],
    privateDoubt: proposed(
      '“再这样下去，镇子迟早要选一边。”掌柜知道药铺越依赖万窍山，黄枫谷越会盯；船工知道巡山和万窍山都可能把渡口当筹码；采药人知道再采下去苇丛会空。',
    ),
    sevenSeeds: {
      irreplaceableAdvantage: proposed(
        '白水镇自己的药铺与集市；镇渡、泊船灯与渡埠；熟悉苇丛、柳坡、水情的本地劳力；密集的熟人网络。',
        [
          SOURCE_REFS.placeBaishuiTown,
          SOURCE_REFS.facilityTownFerry,
          SOURCE_REFS.npcPharmacyKeeper,
        ],
      ),
      externalDependency: proposed(
        '过河依赖阿禾与镇渡；山上的药、铁器、纸张与保护；黄枫谷巡山；采药人的供给；周围村落的粮食与柴炭。',
        [
          SOURCE_REFS.passageTownToFerry,
          SOURCE_REFS.npcAhe,
          SOURCE_REFS.areaTaiyue,
        ],
      ),
      ongoingUpkeep: provisional(
        '船、渡埠、灯油维护；药铺库存；镇民口粮；老幼照看；黄枫谷例钱与药税；船工与伙计的工钱。',
        [SOURCE_REFS.facilityTownFerry, SOURCE_REFS.npcPharmacyKeeper],
      ),
      bindingObligation: proposed(
        '保持渡口对行旅开放；给药铺供货、给病人用药；交租但要求保护；照看河上出事的人；不收留明抢的散修。',
        [SOURCE_REFS.facilityTownFerry, SOURCE_REFS.npcPharmacyKeeper],
      ),
      approachingPressure: provisional(
        `药铺账面只够周转 ${turnoverDays(NUMBERS.herb.stocks.pharmacy.amount, NUMBERS.pharmacy.outflowAveragePerTick)} 日，常青断供后约 ${averageDays(NUMBERS.pharmacy.deficitPolicy.afterChangqiTerminal.daysToZeroAtInitialStock)} 日见底；主苇丛被采薄、抽税；常青第 ${NUMBERS.changqi.terminalTick + 1} 日未归；假灯事件后夜里没人敢过河；黄枫谷与万窍山都在加价、加租。`,
        [
          SOURCE_REFS.npcPharmacyKeeper,
          SOURCE_REFS.placeBaishuiFerry,
          SOURCE_REFS.storyBaishuiNight,
        ],
      ),
      relationToAnotherSubject: proposed(
        '与黄枫谷是交租受保护，怨气在积累；与万窍山是卖药买主，既需要又怕被抬价；与阿禾是离不开的船夫与邻居；与玩家是客人、可能的证人或帮手。',
        [SOURCE_REFS.areaTaiyue, SOURCE_REFS.sectWanqiao, SOURCE_REFS.npcAhe],
      ),
      unacknowledgedExit: proposed(
        '接受万窍山或其他势力的保护，换掉黄枫谷的租；或把药市、渡口迁到上游，放弃白水镇的位置。两条都会让镇子失去一部分自主与身份。',
      ),
    },
    assets: [
      {
        assetId: 'asset.baishui-town.pharmacy-stock',
        displayName: '药铺白节根',
        ledger: 'location-stock',
        resourceId: 'herb.baijie-root',
        location: WORLD_LOCATION_REFS.baishuiTown,
        ledgerNote: `${NUMBERS.herb.stocks.pharmacy.amount}/${NUMBERS.herb.stocks.pharmacy.capacity}；镇民最直接的可观察资源。`,
        provenance: 'provisional',
        sourceRefs: [
          SOURCE_REFS.npcPharmacyKeeper,
          SOURCE_REFS.placeBaishuiTown,
        ],
      },
      {
        assetId: 'asset.baishui-town.population',
        displayName: '白水镇人口',
        ledger: 'population-cohort',
        resourceId: 'population.residents',
        location: WORLD_LOCATION_REFS.baishuiTown,
        ledgerNote: `${NUMBERS.populationPolicy.initialSize}/${NUMBERS.populationPolicy.capacity}；只记一个 cohort，角色构成是描述性分项。`,
        provenance: 'provisional',
        sourceRefs: [SOURCE_REFS.placeBaishuiTown],
      },
      {
        assetId: 'asset.baishui-town.ferry-and-lamp',
        displayName: '镇渡、泊船灯与渡埠',
        ledger: 'schedule',
        ledgerNote: '镇渡、泊船灯与渡埠是白水镇既有设施。',
        provenance: 'source',
        sourceRefs: [
          SOURCE_REFS.facilityTownFerry,
          SOURCE_REFS.storyBaishuiRecovery,
        ],
      },
      {
        assetId: 'asset.baishui-town.pharmacy-ledger',
        displayName: '药铺账本与欠账',
        ledger: 'relation',
        ledgerNote: '常青的木牌记录他的送货与欠账；是知识/关系，不是货币资源。',
        provenance: 'proposed',
        sourceRefs: [SOURCE_REFS.npcPharmacyKeeper],
      },
      {
        assetId: 'asset.baishui-town.fields',
        displayName: '田、果园与鱼梁',
        ledger: 'off-screen',
        ledgerNote: '只作为镇子维持的背景，不进入本轮资源账。',
        provenance: 'proposed',
      },
    ],
    knowledgeBoundary: {
      knows: [
        proposed(
          '药铺库存、欠账、谁送过货、谁家缺药；渡口谁过了河、货重不重；镇里谁家出事、谁在议论；巡山在镇口与渡口的公开行动。',
          [SOURCE_REFS.npcPharmacyKeeper, SOURCE_REFS.facilityTownFerry],
        ),
      ],
      unknown: [
        proposed(
          '宗门内部订单与政治、黄枫谷巡逻命令与真实动机、阿禾货舱里的私货、常青在柳坡的具体遭遇（除非有人看见或找到）。',
          [SOURCE_REFS.npcAhe, SOURCE_REFS.areaTaiyue],
        ),
      ],
      inferableButFallible: [
        proposed(
          '从“巡山那天在柳坡”推断“巡山把人逼死”；从“药铺少药”推断“药铺要关门”；从“万窍山买药”推断“山里人要断镇子的药”。',
        ),
      ],
    },
    initialPressures: [
      provisional(
        `药铺白节根 ${NUMBERS.herb.stocks.pharmacy.amount}/${NUMBERS.herb.stocks.pharmacy.capacity}，账面只够周转约 ${turnoverDays(NUMBERS.herb.stocks.pharmacy.amount, NUMBERS.pharmacy.outflowAveragePerTick)} 日；若常青断供，缺口约 ${averageDays(NUMBERS.pharmacy.deficitPolicy.afterChangqiTerminal.daysToZeroAtInitialStock)} 日见底；若巡山再收紧，约 ${averageDays(NUMBERS.pharmacy.deficitPolicy.afterPatrolTightening.daysToZeroAtInitialStock)} 日。常青应在第 ${NUMBERS.changqi.terminalTick + 1} 日午后送货。`,
        [SOURCE_REFS.npcPharmacyKeeper],
      ),
      provisional('黄枫谷本月药税还差一小截；巡山在渡口查货更勤。', [
        SOURCE_REFS.facilityFerryBerth,
      ]),
      provisional(
        `万窍山每 ${NUMBERS.pharmacy.wanqiaoOrderEveryTicks} 日 ${NUMBERS.pharmacy.wanqiaoOrderAmount} 份的订单已拖 ${NUMBERS.pharmacy.orderPolicy.overdueTicks} 日；掌柜在犹豫先给镇民还是先给山里。`,
        [SOURCE_REFS.sectWanqiao, SOURCE_REFS.npcPharmacyKeeper],
      ),
      provisional('假灯/散修事件后，夜里过河的人少了；船工要求加灯油、加钱。', [
        SOURCE_REFS.storyBaishuiNight,
      ]),
    ],
    failureModes: [
      proposed(
        `药铺断货，限量或停售、病人外流、人口迁出；连续 ${NUMBERS.populationPolicy.zeroStockCrisisTicks} 日进入危机。`,
      ),
      proposed('渡口停摆，镇子孤立，药价与粮价失控，采药人不敢出门。', [
        SOURCE_REFS.facilityTownFerry,
      ]),
      proposed('公开站队，另一方报复，镇民分裂，药铺与船工被夹在中间。'),
      proposed('收留散修或黑市货，巡山搜镇，镇民信任下降。'),
      proposed(
        '连续死亡或缺药，人口低于容量下限，劳力不足、船次减少，形成负循环。',
      ),
    ],
    allowedChanges: [
      proposed('人口出生、死亡、迁入与迁出。'),
      proposed('买卖或转移白节根到外部账。', [SOURCE_REFS.npcPharmacyKeeper]),
      proposed('派伙计或船工认领遗藏。'),
      proposed('更新与黄枫谷、万窍山、阿禾、玩家的关系。', [
        SOURCE_REFS.areaTaiyue,
        SOURCE_REFS.sectWanqiao,
        SOURCE_REFS.npcAhe,
      ]),
      proposed('依据真实事件修订镇子的生存法则。'),
      proposed('安排镇渡、药铺进货与人口检查日程。', [
        SOURCE_REFS.facilityTownFerry,
      ]),
    ],
    forbiddenChanges: [
      proposed('在没有证据时宣布某宗门有罪。'),
      proposed('关闭诸宗共用接引阵。', [SOURCE_REFS.facilitySectArray]),
      proposed('强迫阿禾夜渡。', [SOURCE_REFS.npcAhe]),
      proposed('把“镇民知道”当成“所有人都知道”。'),
      proposed('改动地图、地点、通路、剧情或宗门 ID。'),
    ],
    storyProtectionConstraints: [
      proposed(
        '不强迫阿禾夜渡，不扣船、不扣客簿；第十一章药铺掌柜必须在场，即使玩家自带药匣。',
        [
          SOURCE_REFS.npcAhe,
          SOURCE_REFS.npcPharmacyKeeper,
          SOURCE_REFS.storyBaishuiMedicine,
        ],
      ),
      proposed(
        '第十二章回程的镇渡与沿岸船不得被模拟阻塞；临时排队可以，剧情幕必须仍能完成。',
        [
          SOURCE_REFS.facilityTownFerry,
          SOURCE_REFS.passageBaishuiToFoothill,
          SOURCE_REFS.storyBaishuiRecovery,
        ],
      ),
      proposed(
        '镇民知识按角色与证据聚合，不把宗门私有信息、其他玩家关系或未发现的遗藏写进公共知识。',
      ),
    ],
  });

export const AHE_DOCTRINE: WorldDoctrineSeedV1 =
  WorldDoctrineSeedV1Schema.parse({
    version: 1,
    doctrineRef: BAISHUI_DOCTRINE_IDS.ahe,
    actor: WORLD_ACTOR_REFS.ahe,
    displayName: '阿禾',
    sourceRefs: [
      SOURCE_REFS.npcAhe,
      SOURCE_REFS.storyDeparture,
      SOURCE_REFS.storyBaishui,
      SOURCE_REFS.performanceAheAsk,
      SOURCE_REFS.performanceWait,
    ],
    stableCore: [
      proposed('船和人都要到岸。不为了多一趟钱超载、夜渡或闯雾；船坏了先修。', [
        SOURCE_REFS.performanceAheAsk,
        SOURCE_REFS.performanceWait,
      ]),
      proposed(
        '答应捎的东西要送到。药婆的药、客人的货、镇上的托付，答应了就送到；丢了要说明，不瞒。',
        [SOURCE_REFS.storyDeparture],
      ),
      proposed(
        '不替人瞒货，也不多问货。知道乘客带了什么，但不替谁站队；不运明知会害人的东西。',
      ),
      proposed(
        '不欠人情，也不让人欠命。收船钱，不收买命钱；救急可以，但不做谁的私船。',
      ),
      proposed(
        '岸上比山上可靠。相信熟客、水位、风向和可验证的承诺，不信空口的大义。',
        [SOURCE_REFS.npcAhe],
      ),
    ],
    publicClaim: proposed('我只是个摆渡的，顺流送货，不掺和山上的事。', [
      SOURCE_REFS.performanceAheAsk,
    ]),
    actualStrategy: [
      proposed('保持船况，维护两岸熟客；货运补客流。', [
        SOURCE_REFS.facilityFoothillLanding,
        SOURCE_REFS.facilityPassengerBook,
      ]),
      proposed('避开夜渡与芦苇口；对巡山客气但不靠近。', [
        SOURCE_REFS.facilityReedBerth,
      ]),
      proposed('对万窍山与镇子都按次收钱，不接固定雇请。', [
        SOURCE_REFS.sectWanqiao,
        SOURCE_REFS.placeBaishuiTown,
      ]),
      proposed('留一点粮、药与修船钱，不把家底押在一趟货上。'),
      proposed('用客簿记住谁坐过船、谁欠了人情，但不拿客簿要挟人。', [
        SOURCE_REFS.facilityPassengerBook,
      ]),
      proposed('有人问路时摊开水路图，说清水位、河弯与换船处。', [
        SOURCE_REFS.storyBaishui,
      ]),
    ],
    privateDoubt: proposed(
      '“河上越来越不太平，山上的事迟早要落到船上。”他怕被黄枫谷征船，怕万窍山或镇子把他当私船，也怕一次夜渡把船和人都赔进去；想过卖船搬回上游，但不愿承认，因为那等于丢下靠他过河的人。',
    ),
    sevenSeeds: {
      irreplaceableAdvantage: proposed(
        '熟悉水位、雾、河弯、旧桩与渡口时辰；有船和客簿；两岸熟客愿意把货与口信交给他。',
        [
          SOURCE_REFS.npcAhe,
          SOURCE_REFS.facilityPassengerBook,
          SOURCE_REFS.passageFoothillToBaishui,
        ],
      ),
      externalDependency: proposed(
        '船、河道、客人与货；修船钱与粮药；两岸熟人网络；不被任何一方扣船或征用。',
        [
          SOURCE_REFS.passageFoothillToBaishui,
          SOURCE_REFS.facilityFoothillLanding,
        ],
      ),
      ongoingUpkeep: proposed(
        '修船、缆绳、灯油与时间；按次收船钱，不接受买命钱。',
        [SOURCE_REFS.facilityFoothillLanding],
      ),
      bindingObligation: proposed(
        '答应捎的药、货与口信要送到；货损与延误要说明；不替人瞒货，也不替谁站队。',
        [SOURCE_REFS.storyDeparture],
      ),
      approachingPressure: proposed(
        '河上不太平、巡山与宗门可能征船、被当成私船、夜渡与雾天风险。',
        [SOURCE_REFS.storyBaishuiNight],
      ),
      relationToAnotherSubject: proposed(
        '与镇民、万窍山、黄枫谷保持按次收钱的中立；与药婆、卖饼人、船工、岸上伙计是同一条水路的熟人。',
        [
          SOURCE_REFS.npcCakeVendor,
          SOURCE_REFS.npcPharmacyKeeper,
          SOURCE_REFS.storyDeparture,
        ],
      ),
      unacknowledgedExit: proposed(
        '卖船、搬回上游或只跑白天短程；接受某一方的固定雇请，失去中立。高信任加重大危机才可能被玩家逼问出来，不是日常选项。',
      ),
    },
    assets: [
      {
        assetId: 'asset.ahe.boat',
        displayName: '渡船',
        ledger: 'off-screen',
        ledgerNote: '阿禾的船与柳树渡埠是第三、八、九至十二章的既有演出依赖。',
        provenance: 'source',
        sourceRefs: [
          SOURCE_REFS.passageFoothillToBaishui,
          SOURCE_REFS.performanceWait,
          SOURCE_REFS.storyBaishuiRecovery,
        ],
      },
      {
        assetId: 'asset.ahe.passenger-book',
        displayName: '早渡客簿',
        ledger: 'knowledge',
        ledgerNote: '记录乘客名字与早渡次序；知识/关系载体，不是货币。',
        provenance: 'source',
        sourceRefs: [
          SOURCE_REFS.facilityPassengerBook,
          SOURCE_REFS.storyDeparture,
        ],
      },
      {
        assetId: 'asset.ahe.route-knowledge',
        displayName: '航线知识',
        ledger: 'knowledge',
        ledgerNote: '水位、雾、河弯、旧桩、渡口时辰；不可复制成公共地图。',
        provenance: 'proposed',
        sourceRefs: [SOURCE_REFS.npcAhe, SOURCE_REFS.storyBaishui],
      },
      {
        assetId: 'asset.ahe.promises',
        displayName: '未兑现的承诺',
        ledger: 'relation',
        ledgerNote:
          '药、货、口信与欠他的人情；在关系/债务中记录，不进入世界库存。',
        provenance: 'proposed',
        sourceRefs: [SOURCE_REFS.storyDeparture],
      },
    ],
    knowledgeBoundary: {
      knows: [
        proposed(
          '水位、雾、风向、河弯、旧桩、渡口时辰；谁上了船、带了多少货（看得见的部分）；客簿上的名字；药婆、卖饼人、船夫、伙计的公开消息；镇上药铺何时开门。',
          [
            SOURCE_REFS.npcAhe,
            SOURCE_REFS.facilityPassengerBook,
            SOURCE_REFS.performanceWait,
          ],
        ),
      ],
      unknown: [
        proposed(
          '宗门内部计划、黄枫谷巡逻命令与真实动机、药铺账本、万窍山订单细节、玩家背包里的东西、常青在柳坡的具体遭遇（除非看见或听说）、隐藏遗藏。',
          [SOURCE_REFS.npcPharmacyKeeper, SOURCE_REFS.areaTaiyue],
        ),
      ],
      inferableButFallible: [
        proposed(
          '从货重与吃水推断乘客带了什么；从号声或水声推断出了事；从巡山频率推断要收紧；从药铺进货推断镇里缺药。',
        ),
      ],
    },
    initialPressures: [
      proposed('河上不太平；夜里过河的人少了，船工要求加灯油、加钱。', [
        SOURCE_REFS.storyBaishuiNight,
      ]),
      proposed(
        '常青天亮搭镇渡到白水渡，沿本岸上行到柳坡；阿禾在接引亭卸药，可能看见他往柳坡去。',
        [SOURCE_REFS.placeFoothillPavilion],
      ),
      proposed(
        '第八章“我还得顺流送货，今天不过河”仍是剧情入口；环境交互不得把这句话变成假话。',
        [SOURCE_REFS.performanceAheAsk, SOURCE_REFS.storyBaishui],
      ),
    ],
    failureModes: [
      proposed('船被扣、被征用或损坏，航线中断；两岸都失去最便宜的运输。'),
      proposed('被逼运私货或夜渡，失去中立，镇民与宗门都不再信他。'),
      proposed('把麻烦带上船，乘客与货一起受损，关系与信任下降。'),
      proposed('一次夜渡或超载把船和人都赔进去；这是硬保护禁止的 V1 结果。'),
    ],
    allowedChanges: [
      proposed('改变排队、货量、心情与公开传闻等软压力。'),
      proposed('依据证据更新与玩家的关系与承诺。'),
      proposed('在环境交互中报告船次、水位、雾与公开传闻。'),
      proposed('避开柳坡、芦苇口或某段航线，但不永久停航。'),
      proposed('在剧情允许时表达对常青之死的可惜与警觉。'),
    ],
    forbiddenChanges: [
      proposed('把 status 改为 dead、missing 或 departed。'),
      proposed('让他失去船或客簿。'),
      proposed('永久关闭七个剧情通路。', [
        SOURCE_REFS.passageFoothillToBaishui,
        SOURCE_REFS.passageVillageToFoothill,
      ]),
      proposed('替他运违禁货或强迫他夜渡。'),
      proposed('把后续章节的假灯、散修、夜渡细节塞进他的嘴。', [
        SOURCE_REFS.storyBaishuiNight,
      ]),
      proposed('让模拟状态替换、删除或改写既有静态 NPC 与演出。', [
        SOURCE_REFS.npcAhe,
      ]),
    ],
    storyProtectionConstraints: [
      proposed(
        '阿禾在 V1 恒为 active；不得死亡、失踪、离界、失去船或客簿；不得受妨碍操船的伤。',
        [
          SOURCE_REFS.npcAhe,
          SOURCE_REFS.passageFoothillToBaishui,
          SOURCE_REFS.facilityPassengerBook,
        ],
      ),
      proposed(
        '七个剧情通路不得永久关闭；临时延迟可以，但剧情幕必须仍能完成。',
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
        '旧泊位 reed-berth 在第九至十一章保护窗口内是静默区；不得生成遗藏、死亡、采摘或阵旗/假灯变化。',
        [
          SOURCE_REFS.facilityReedBerth,
          SOURCE_REFS.storyBaishuiLamp,
          SOURCE_REFS.storyBaishuiNight,
        ],
      ),
      proposed(
        '剧情台词仍以现有演出为准；环境交互只在没有剧情入口时补充，不提前泄露后续章节。',
        [SOURCE_REFS.performanceAheAsk],
      ),
    ],
  });

export const CHANGQI_DOCTRINE: WorldDoctrineSeedV1 =
  WorldDoctrineSeedV1Schema.parse({
    version: 1,
    doctrineRef: BAISHUI_DOCTRINE_IDS.changqi,
    actor: WORLD_ACTOR_REFS.changqi,
    displayName: '常青',
    sourceRefs: [
      SOURCE_REFS.placeBaishuiTown,
      SOURCE_REFS.placeBaishuiFerry,
      SOURCE_REFS.placeFoothillPavilion,
      SOURCE_REFS.npcPharmacyKeeper,
    ],
    stableCore: [
      proposed('多采一筐，账就少一点。他欠药铺的钱，采药是唯一还得起的路。', [
        SOURCE_REFS.npcPharmacyKeeper,
      ]),
      proposed(
        '不跟巡山争。看见巡山就躲或退，不硬顶；他相信“人跑了，货留下，就能过去”。',
        [SOURCE_REFS.areaTaiyue],
      ),
      proposed(
        '先送药铺，不把好货都卖给外宗或私贩；镇里缺药时更不该把货往外送。',
        [SOURCE_REFS.npcPharmacyKeeper],
      ),
      proposed('不欠船钱。阿禾与镇渡的船钱按次给；宁可少采一趟，不赖账。', [
        SOURCE_REFS.npcAhe,
        SOURCE_REFS.facilityTownFerry,
      ]),
    ],
    publicClaim: proposed('我就是给药铺采药的，巡山来了我就让。'),
    actualStrategy: [
      proposed('早起、走熟路、避开巡山班次。', [SOURCE_REFS.areaTaiyue]),
      proposed('把好货藏在苇丛或柳坡的干处。', [
        SOURCE_REFS.placeBaishuiFerry,
        SOURCE_REFS.placeFoothillPavilion,
      ]),
      proposed('先送药铺，再考虑私卖。', [SOURCE_REFS.npcPharmacyKeeper]),
      proposed('遇到巡山查货，能跑就跑，跑不了就认罚，不替任何人出头。', [
        SOURCE_REFS.areaTaiyue,
      ]),
    ],
    privateDoubt: proposed(
      '“再这么采下去，苇丛要空了；可我不采，账怎么还？”他知道过度采摘不对，但债务与生计逼着他采；也怕巡山哪天不再只是赶人。',
    ),
    sevenSeeds: {
      irreplaceableAdvantage: proposed(
        '知道哪片苇丛、柳坡厚，哪片被采过；知道巡山大约什么时候来；知道药铺收什么价、自己欠多少；是唯一常规上柳坡的镇里采药人。',
        [
          SOURCE_REFS.placeFoothillPavilion,
          SOURCE_REFS.placeBaishuiFerry,
          SOURCE_REFS.npcPharmacyKeeper,
        ],
      ),
      externalDependency: proposed(
        '药铺收货与赊账；镇渡与阿禾的船；可采的河岸；巡山不封死柳坡。',
        [
          SOURCE_REFS.npcPharmacyKeeper,
          SOURCE_REFS.facilityTownFerry,
          SOURCE_REFS.placeFoothillPavilion,
        ],
      ),
      ongoingUpkeep: proposed('船钱、饭钱、工具修补；欠药铺的药钱。', [
        SOURCE_REFS.npcPharmacyKeeper,
      ]),
      bindingObligation: proposed('先送药铺；不赖船钱；认账。', [
        SOURCE_REFS.npcPharmacyKeeper,
        SOURCE_REFS.npcAhe,
      ]),
      approachingPressure: provisional(
        '巡山收紧、苇丛变薄、债务、独行与湿滑坡面。',
        [SOURCE_REFS.areaTaiyue, SOURCE_REFS.placeFoothillPavilion],
      ),
      relationToAnotherSubject: proposed(
        '药铺掌柜是债主与收货人；阿禾是渡口见过、点头之交；黄枫谷巡山让他害怕、回避；万窍山与他没有直接关系。',
        [
          SOURCE_REFS.npcPharmacyKeeper,
          SOURCE_REFS.npcAhe,
          SOURCE_REFS.sectWanqiao,
        ],
      ),
      unacknowledgedExit: proposed(
        '放弃采药、离开镇子或接受救济；他不愿承认，因为那等于认下还不清的账，也丢了在镇里的面子。',
      ),
    },
    assets: [
      {
        assetId: 'asset.changqi.herb-satchel',
        displayName: `当日已采白节根 ${NUMBERS.changqi.dailyHarvest} 份`,
        ledger: 'actor-account',
        resourceId: 'herb.baijie-root',
        ledgerNote: `死亡结算先扣柳坡 ${NUMBERS.herb.stocks.foothill.amount}→${Number(NUMBERS.herb.stocks.foothill.amount) - Number(NUMBERS.changqi.dailyHarvest)}，再把 ${NUMBERS.changqi.dailyHarvest} 份放入遗藏；不是额外掉落。`,
        provenance: 'provisional',
        sourceRefs: [SOURCE_REFS.placeFoothillPavilion],
      },
      {
        assetId: 'asset.changqi.pharmacy-tally',
        displayName: '药铺收货木牌',
        ledger: 'cache-item',
        ledgerNote:
          '记着送货与欠账；药铺认牌不认人，未正式注册前不得直接发放。',
        provenance: 'proposed',
        sourceRefs: [SOURCE_REFS.npcPharmacyKeeper],
      },
      {
        assetId: 'asset.changqi.gatherer-knife',
        displayName: '采药短刀',
        ledger: 'cache-item',
        ledgerNote: '普通工具，无战斗数值。',
        provenance: 'proposed',
        sourceRefs: [SOURCE_REFS.placeFoothillPavilion],
      },
      {
        assetId: 'asset.changqi.pharmacy-debt',
        displayName: '欠药铺的药钱',
        ledger: 'relation',
        ledgerNote: '关系/账本事实，不是货币资源。',
        provenance: 'proposed',
        sourceRefs: [SOURCE_REFS.npcPharmacyKeeper],
      },
    ],
    knowledgeBoundary: {
      knows: [
        proposed(
          '哪片苇丛、柳坡厚，哪片被采过；巡山大约什么时候来；药铺收什么价、欠多少；阿禾与镇渡的船次；镇里谁家缺药。',
          [
            SOURCE_REFS.placeFoothillPavilion,
            SOURCE_REFS.placeBaishuiFerry,
            SOURCE_REFS.npcPharmacyKeeper,
          ],
        ),
      ],
      unknown: [
        proposed(
          '宗门内部事务、黄枫谷巡逻命令、万窍山订单、玩家的私事、假灯与散修的真相、隐藏遗藏。',
          [SOURCE_REFS.sectWanqiao, SOURCE_REFS.storyBaishuiNight],
        ),
      ],
      inferableButFallible: [
        proposed(
          '从巡山频率推断“最近要抓人”；从药价推断“山里人在抢药”；从阿禾的话推断“镇里缺货”。',
        ),
      ],
    },
    initialPressures: [
      provisional(
        `第 ${NUMBERS.changqi.terminalTick + 1} 日午后应送 ${NUMBERS.changqi.dailyHarvest} 份白节根到药铺；他不出现是第一条可观察异常。`,
        [SOURCE_REFS.npcPharmacyKeeper],
      ),
      provisional('巡山最近查得紧；柳坡湿滑；他选择躲而不是放弃货。', [
        SOURCE_REFS.areaTaiyue,
        SOURCE_REFS.placeFoothillPavilion,
      ]),
      provisional('欠药铺一笔药钱；多采一筐，账就少一点。', [
        SOURCE_REFS.npcPharmacyKeeper,
      ]),
      proposed(
        '他独居、无子女，独行负重；这是死亡示范的一部分，不是对普通镇民的普遍设定。',
      ),
    ],
    failureModes: [
      proposed(
        '死亡后不再出现在路线与药铺；尸体、遗藏与传闻按确定性时间线出现。',
      ),
      proposed(
        `遗藏被玩家、镇民、巡山或万窍山先认领；物品不复制，未认领则第 ${NUMBERS.cachePolicy.decayAfterTicks} 日后衰败。`,
      ),
      proposed('药铺供给下降，缺口扩大；镇民与巡山相互猜疑，但不得自动定罪。'),
      proposed(
        '被误写成“巡山预谋杀人”或“玩家可以无条件救人”；V1 不提供无结算的救援分支。',
      ),
    ],
    allowedChanges: [
      proposed('在演示事件中从 active 变为 dead，且不再复活。'),
      proposed('生成一次遗藏并记录来源、地点、物品与 revision。'),
      proposed(
        `人口 cohort 死亡 +${NUMBERS.populationPolicy.deaths.amount}，采药人分项 ${NUMBERS.populationPolicy.roleCounts.gatherers}→${NUMBERS.populationPolicy.roleCounts.gatherers + NUMBERS.populationPolicy.gathererTerminalRoleDelta}。`,
      ),
      proposed('安排寻找、巡逻与衰败日程。'),
      proposed('依据真实证据修订镇民、黄枫谷或万窍山的法则。'),
    ],
    forbiddenChanges: [
      proposed('复活、刷新或重复生成遗藏。'),
      proposed(`把 ${NUMBERS.changqi.dailyHarvest} 份白节根写成额外增发。`),
      proposed('把黄枫谷直接写成已定罪的凶手。'),
      proposed('让阿禾认领遗物。', [SOURCE_REFS.npcAhe]),
      proposed('把死亡地点移到旧泊位 reed-berth 或剧情静默区。', [
        SOURCE_REFS.facilityReedBerth,
      ]),
    ],
    storyProtectionConstraints: [
      proposed(
        `死亡只发生在 foothill-pavilion 的柳坡，不在 reed-berth；时间线第 ${NUMBERS.changqi.terminalTick + 1} 日上午，避开第九至十一章静默窗口。`,
        [
          SOURCE_REFS.placeFoothillPavilion,
          SOURCE_REFS.facilityReedBerth,
          SOURCE_REFS.storyBaishuiNight,
        ],
      ),
      proposed(
        '不替换、删除或死亡任何既有剧情 NPC；常青是新增模拟 NPC，不占用阿禾的第八章场景。',
        [SOURCE_REFS.npcAhe, SOURCE_REFS.performanceAheAsk],
      ),
      proposed(
        '真相按尸体、滑痕、号声、木牌与阿禾证词逐步揭露；镇民不能自动知道“巡山杀人”。',
      ),
    ],
  });

export const WORLD_SUBJECT_DOCTRINES: readonly WorldDoctrineSeedV1[] = [
  WANQIAO_DOCTRINE,
  HUANGFENG_DOCTRINE,
  BAISHUI_TOWN_POPULACE_DOCTRINE,
  AHE_DOCTRINE,
  CHANGQI_DOCTRINE,
];
