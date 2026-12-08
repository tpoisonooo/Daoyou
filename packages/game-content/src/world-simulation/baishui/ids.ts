export const WORLD_SIMULATION_WORLD_ID = 'world.baishui' as const;
export const WORLD_SIMULATION_SEED_VERSION = 1 as const;
export const WORLD_SIMULATION_INITIAL_REVISION = 0 as const;
export const WORLD_SIMULATION_INITIAL_TICK = 0 as const;

export const BAISHUI_RESOURCE_IDS = {
  herb: 'herb.baijie-root',
  population: 'population.residents',
} as const;

export const BAISHUI_GROWTH_PROFILE_ID = 'growth.baijie-root' as const;

export const BAISHUI_GROWTH_RULE_IDS = {
  spring: 'growth.baijie-root.spring',
  summer: 'growth.baijie-root.summer',
  autumn: 'growth.baijie-root.autumn',
  winter: 'growth.baijie-root.winter',
  recovering: 'growth.baijie-root.recovering',
  dormant: 'growth.baijie-root.dormant',
} as const;

export const BAISHUI_ACTOR_IDS = {
  wanqiao: 'wanqiao',
  huangfeng: 'huangfeng',
  townPopulace: 'baishui-town-populace',
  ahe: 'ahe',
  changqi: 'changqi',
} as const;

export const BAISHUI_DOCTRINE_IDS = {
  wanqiao: 'doctrine.wanqiao.listening',
  huangfeng: 'doctrine.huangfeng.territory',
  townPopulace: 'doctrine.baishui-town.survival',
  ahe: 'doctrine.ahe.ferry',
  changqi: 'doctrine.changqi.debt',
} as const;

export const BAISHUI_ITEM_IDS = {
  herb: 'story.herb.ningxi-root',
  pharmacyTally: 'world.item.pharmacy-tally',
  gathererKnife: 'world.item.gatherer-knife',
} as const;

export const BAISHUI_CACHE_IDS = {
  changqiFoothillSlope: 'cache.changqi.foothill-slope',
} as const;

export const BAISHUI_COHORT_ID = 'baishui-town.residents' as const;

export const BAISHUI_SEED_IDS = {
  wanqiao: 'faction-seed.wanqiao',
  huangfeng: 'faction-seed.huangfeng',
  townPopulace: 'aggregate-seed.baishui-town-populace',
  ahe: 'npc-seed.ahe',
  changqi: 'npc-seed.changqi',
} as const;

export const BAISHUI_TERMINAL_DEMO_ID = 'demo.changqi.foothill-slope' as const;
export const BAISHUI_STORY_GUARD_ID = 'story.protected.baishui-v1' as const;
export const BAISHUI_SILENT_ZONE_ID = 'silent-zone.reed-berth' as const;
export const BAISHUI_SILENT_ZONE_FACILITY_ID = 'reed-berth' as const;

export const BAISHUI_SCHEDULE_IDS = {
  aheDailyFerry: 'schedule.ahe.daily-ferry',
  townDawnFerry: 'schedule.baishui-town.dawn-ferry',
  huangfengPatrolFoothill: 'schedule.huangfeng.patrol.foothill',
  huangfengPatrolFerry: 'schedule.huangfeng.patrol.ferry',
  wanqiaoHerbOrder: 'schedule.wanqiao.herb-order',
  pharmacyConsumption: 'schedule.baishui-town.pharmacy-consumption',
  huangfengDrugTax: 'schedule.huangfeng.drug-tax',
  populationCheck: 'schedule.baishui-town.population-check',
  births: 'schedule.baishui-town.births',
  deaths: 'schedule.baishui-town.deaths',
  searchChangqi: 'schedule.baishui-town.search-changqi',
  changqiTerminalDemo: 'schedule.changqi.terminal-demo',
  cacheChangqiDecay: 'schedule.cache.changqi.decay',
} as const;
