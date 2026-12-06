import type {
  WorldActorRef,
  WorldKnowledgeRef,
  WorldLocationRef,
} from '@daoyou/game-domain/world-simulation';
import { BAISHUI_ACTOR_IDS } from './ids.js';

function contentRef(refId: string): WorldKnowledgeRef {
  return { source: 'content', refId };
}

function storyRef(refId: string): WorldKnowledgeRef {
  return { source: 'story-beat', refId };
}

export const WORLD_LOCATION_REFS = {
  villageFerry: {
    kind: 'area',
    areaId: 'TN_MINE_VALLEY',
    placeId: 'village-ferry',
  },
  foothillPavilion: {
    kind: 'area',
    areaId: 'TN_YUE_01',
    placeId: 'foothill-pavilion',
  },
  baishuiFerry: {
    kind: 'area',
    areaId: 'TN_YUE_01',
    placeId: 'baishui-ferry',
  },
  baishuiTown: {
    kind: 'area',
    areaId: 'TN_YUE_01',
    placeId: 'baishui-town',
  },
  wanqiaoGate: {
    kind: 'node',
    nodeId: 'SECT_WANQIAO',
  },
  huangfengBackhill: {
    kind: 'node',
    nodeId: 'SAT_TN_04',
  },
} as const satisfies Record<string, WorldLocationRef>;

export const WORLD_ACTOR_REFS = {
  wanqiao: { kind: 'faction', id: BAISHUI_ACTOR_IDS.wanqiao },
  huangfeng: { kind: 'faction', id: BAISHUI_ACTOR_IDS.huangfeng },
  townPopulace: {
    kind: 'aggregate',
    id: BAISHUI_ACTOR_IDS.townPopulace,
  },
  ahe: { kind: 'npc', id: BAISHUI_ACTOR_IDS.ahe },
  changqi: { kind: 'npc', id: BAISHUI_ACTOR_IDS.changqi },
} as const satisfies Record<string, WorldActorRef>;

export const SOURCE_REFS = {
  areaTaiyue: contentRef('TN_YUE_01'),
  areaMineValley: contentRef('TN_MINE_VALLEY'),
  placeVillageFerry: contentRef('village-ferry'),
  placeFoothillPavilion: contentRef('foothill-pavilion'),
  placeBaishuiFerry: contentRef('baishui-ferry'),
  placeBaishuiTown: contentRef('baishui-town'),
  facilityPassengerBook: contentRef('passenger-book'),
  facilitySectArray: contentRef('sect-array'),
  facilityFoothillLanding: contentRef('foothill-landing'),
  facilityFerryBerth: contentRef('ferry-berth'),
  facilityReedBerth: contentRef('reed-berth'),
  facilityTownFerry: contentRef('town-ferry'),
  passageVillageToFoothill: contentRef('village-ferry-to-foothill'),
  passageSectGateToFoothill: contentRef('sect-gate-to-foothill'),
  passageFoothillToBaishui: contentRef('foothill-to-baishui'),
  passageFerryToTown: contentRef('baishui-ferry-to-town'),
  passageTownToFerry: contentRef('baishui-town-to-ferry'),
  passageBaishuiToFoothill: contentRef('baishui-to-foothill'),
  passageFoothillToOwnSect: contentRef('foothill-to-own-sect'),
  sectWanqiaoLandmark: contentRef('SECT_WANQIAO'),
  sectWanqiao: contentRef('wanqiao'),
  mapHuangfengBackhill: contentRef('SAT_TN_04'),
  mapHuangfengArchive: contentRef('SAT_TN_07'),
  npcAhe: contentRef('ahe'),
  npcCakeVendor: contentRef('cake-vendor'),
  npcPharmacyKeeper: contentRef('pharmacy-keeper'),
  performanceAheAsk: contentRef('mine-baishui-ask'),
  performanceWait: contentRef('mine-baishui-wait'),
  performanceAskBoatman: contentRef('mine-baishui-ask-boatman'),
  performanceSignal: contentRef('mine-baishui-signal'),
  performanceDeliver: contentRef('mine-baishui-deliver'),
  performanceMorning: contentRef('mine-baishui-morning'),
  materialNingxiRoot: contentRef('story.herb.ningxi-root'),
  storyDeparture: storyRef('mine-departure'),
  storyBaishui: storyRef('mine-baishui'),
  storyBaishuiLamp: storyRef('mine-baishui-lamp'),
  storyBaishuiNight: storyRef('mine-baishui-night'),
  storyBaishuiMedicine: storyRef('mine-baishui-medicine'),
  storyBaishuiRecovery: storyRef('mine-baishui-recovery'),
  storyFoundationPill: storyRef('mine-foundation-pill'),
} as const;

export const WORLD_SIMULATION_SOURCE_REFS: readonly WorldKnowledgeRef[] =
  Object.values(SOURCE_REFS);
