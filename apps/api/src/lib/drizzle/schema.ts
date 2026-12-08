import type { DirectMessageExt } from '@daoyou/contracts/direct-messages';
import type { TradeSide, TradeStatus } from '@daoyou/contracts/trades';
import type { FormationId, FormationSelection, FormationSnapshot } from '@daoyou/game-domain/formations';
import type { InvasionCard, InvasionCards, InvasionMember, InvasionPhase, InvasionRewardSummary } from '@daoyou/game-domain/invasion';
import type { RealmStage, RealmType } from '@daoyou/constants/realms';
import type {
  BaixiaoAnswer, BaixiaoFinish, BaixiaoPaperSlot, BaixiaoQuestionData, BaixiaoResources, BaixiaoReward, BaixiaoScore,
} from '@daoyou/game-domain/baixiao/meet';
import type { BaixiaoQuestionStatus } from '@daoyou/contracts/baixiao/meet';
import type { ContestAttempt, ContestCompletionReward, ContestPaper, ContestStandingDetail } from '@daoyou/game-domain/alchemy/contest';
import type { PlayerJournalEvent } from '@daoyou/contracts/player/journal';
import type { AvatarFailure, AvatarJobStatus } from '@daoyou/contracts/player/avatar';
import type { AiUsageCredentialSource, AiUsagePricingSnapshot } from '@daoyou/contracts/admin/ai-usage';
import type { CultivatorManualStateV1 } from '@daoyou/game-domain/manuals';
import type { StoryStatus, StoryTrack } from '@daoyou/game-domain/story';
import type {
  SystemMailConditions,
  MailAttachment,
} from '@daoyou/game-domain/mail';
import type { RewardSelection } from '@daoyou/game-domain/rewards';
import type { ItemGrant } from '@daoyou/game-domain/inventory';
import type { StoredTowerWeek } from '@daoyou/game-domain/tower';
import type { TowerClaims } from '@daoyou/game-rules/tower';
import type { DivinationDice, DivinationDirection } from '@daoyou/game-domain/divination';
import type { WildEncounter } from '@daoyou/game-domain/wild';
import type { WildRuntime } from '@daoyou/contracts/combat/wild';
import type {
  AutoStrategy,
  AutoStrategyBook,
} from '@daoyou/game-domain/combat/auto';
import type { CombatV6ReplayV1 } from '@daoyou/game-domain/combat/replay';
import type {
  WorldActorRef,
  WorldCacheItem,
  WorldFactV1,
  WorldKnowledgeRef,
  WorldLedgerAccountRef,
  WorldLedgerRef,
  WorldLocationRef,
  WorldMutationProgramV1,
  WorldNpcAlias,
  WorldProgramChange,
  WorldResourceKindV1,
  WorldTransitionIntent,
} from '@daoyou/game-domain/world-simulation';
import type { MysteryCaseFile } from '@daoyou/game-domain/dungeon/mystery';
import type {
  ResourceChangeOperation,
  ResourceScopeKind,
  ResourceTopic,
} from '@daoyou/contracts/resources';
import type { BeastLineup, SummonedBeast } from '@daoyou/game-domain/beasts';
import type { LegacySpiritFieldPlotState } from '@daoyou/game-domain/legacy/spirit-field';
import type { SpiritGardenState } from '@daoyou/game-domain/spirit-field';
import type {
  ItemLibraryEditorConfig,
  ItemLibraryPayload,
} from '@daoyou/game-domain/items/catalog';
import type { SponsorshipTierId } from '@daoyou/game-domain/sponsorship';
import type { WorldChatMessageChannel, WorldChatMessageType, WorldChatPayload, WorldChatReply, WorldChatMessageDTO } from '@daoyou/contracts/world-chat';
import type {
  AlchemyFormulaBlueprint,
  AlchemyFormulaMastery,
  AlchemyFormulaPattern,
  PillFamily,
} from '@daoyou/game-domain/consumables';
import { sql, type SQLWrapper } from 'drizzle-orm';
import {
  bigint,
  bigserial,
  boolean,
  check,
  date,
  doublePrecision,
  foreignKey,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';

// ===== 新一代修仙游戏数据库 Schema =====
// 基于 basic.md 中的新 Cultivator 模型设计

export const aiUsageEvents = pgTable(
  'wanjiedaoyou_ai_usage_events',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    recordedAt: timestamp('recorded_at', { withTimezone: true }).notNull().defaultNow(),
    sceneId: varchar('scene_id', { length: 120 }).notNull(),
    credentialSource: varchar('credential_source', { length: 12 })
      .$type<AiUsageCredentialSource>()
      .notNull(),
    provider: varchar('provider', { length: 120 }).notNull(),
    modelId: varchar('model_id', { length: 240 }).notNull(),
    modelAlias: varchar('model_alias', { length: 120 }),
    step: integer('step').notNull(),
    attempt: integer('attempt').notNull(),
    fallback: boolean('fallback').notNull(),
    stream: boolean('stream').notNull(),
    inputTokens: bigint('input_tokens', { mode: 'number' }).notNull(),
    outputTokens: bigint('output_tokens', { mode: 'number' }).notNull(),
    totalTokens: bigint('total_tokens', { mode: 'number' }).notNull(),
    cachedInputTokens: bigint('cached_input_tokens', { mode: 'number' }).notNull(),
    reasoningTokens: bigint('reasoning_tokens', { mode: 'number' }).notNull(),
    durationMs: bigint('duration_ms', { mode: 'number' }).notNull(),
    finishReason: varchar('finish_reason', { length: 100 }).notNull(),
    estimatedCost: numeric('estimated_cost'),
    currency: varchar('currency', { length: 12 }),
    pricingSnapshot: jsonb('pricing_snapshot').$type<AiUsagePricingSnapshot>(),
  },
  (table) => [
    index('ai_usage_events_source_recorded_idx').on(table.credentialSource, table.recordedAt),
    index('ai_usage_events_scene_recorded_idx').on(table.sceneId, table.recordedAt),
    index('ai_usage_events_provider_model_recorded_idx').on(table.provider, table.modelId, table.recordedAt),
    index('ai_usage_events_recorded_idx').on(table.recordedAt),
    check('ai_usage_events_source_check', sql`${table.credentialSource} in ('server', 'byok')`),
    check('ai_usage_events_counts_check', sql`${table.step} >= 0 and ${table.attempt} >= 1 and ${table.inputTokens} >= 0 and ${table.outputTokens} >= 0 and ${table.totalTokens} >= 0 and ${table.cachedInputTokens} >= 0 and ${table.reasoningTokens} >= 0 and ${table.durationMs} >= 0`),
    check('ai_usage_events_cost_check', sql`(${table.estimatedCost} is null and ${table.currency} is null and ${table.pricingSnapshot} is null) or (${table.estimatedCost} is not null and ${table.estimatedCost} >= 0 and ${table.currency} is not null and ${table.pricingSnapshot} is not null)`),
  ],
);

export const cultivatorAvatars = pgTable(
  'wanjiedaoyou_cultivator_avatars',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id').notNull(),
    cultivatorId: uuid('cultivator_id').notNull(),
    requestId: uuid('request_id').notNull(),
    description: varchar('description', { length: 120 }).notNull(),
    reservedItem: jsonb('reserved_item').$type<ItemGrant>(),
    status: varchar('status', { length: 12 }).$type<AvatarJobStatus>().notNull().default('queued'),
    likeCount: integer('like_count').notNull().default(0),
    failure: varchar('failure', { length: 12 }).$type<AvatarFailure>(),
    refundLocation: varchar('refund_location', { length: 8 }).$type<'bag' | 'storage'>(),
    sourceUrl: text('source_url'),
    processingAttempts: integer('processing_attempts').notNull().default(0),
    cleanupPending: boolean('cleanup_pending').notNull().default(false),
    leaseUntil: timestamp('lease_until', { withTimezone: true }),
    deadlineAt: timestamp('deadline_at', { withTimezone: true }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    deletedAt: timestamp('deleted_at', { withTimezone: true }),
  },
  (table) => [
    uniqueIndex('cultivator_avatars_request_idx').on(table.userId, table.requestId),
    uniqueIndex('cultivator_avatars_pending_user_idx').on(table.userId)
      .where(sql`${table.status} in ('queued', 'generating', 'processing')`),
    index('cultivator_avatars_user_created_idx').on(table.userId, table.createdAt, table.id),
    index('cultivator_avatars_work_idx').on(table.status, table.leaseUntil, table.createdAt),
    index('cultivator_avatars_rank_idx')
      .on(table.likeCount.desc(), table.createdAt, table.id)
      .where(sql`${table.status} = 'ready' and ${table.deletedAt} is null and ${table.likeCount} > 0`),
    check('cultivator_avatars_like_count_valid', sql`${table.likeCount} >= 0`),
  ],
);

export const cultivatorAvatarLikes = pgTable(
  'wanjiedaoyou_cultivator_avatar_likes',
  {
    avatarId: uuid('avatar_id').notNull().references(() => cultivatorAvatars.id, { onDelete: 'cascade' }),
    voterUserId: uuid('voter_user_id').notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.avatarId, table.voterUserId] }),
    index('cultivator_avatar_likes_voter_idx').on(table.voterUserId, table.avatarId),
  ],
);

// 角色主表
export const cultivators = pgTable(
  'wanjiedaoyou_cultivators',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id').notNull(),
    avatarId: uuid('avatar_id').references(() => cultivatorAvatars.id, { onDelete: 'set null' }),
    name: varchar('name', { length: 100 }).notNull(),
    title: varchar('title', { length: 50 }),
    gender: varchar('gender', { length: 10 }), // 男 | 女 | 无
    origin: varchar('origin', { length: 100 }),
    personality: text('personality'),
    background: text('background'),
    prompt: text('prompt').notNull(), // 用户原始输入
    playerRace: varchar('player_race', { length: 32 })
      .notNull()
      .default('human'),
    raceNarrative: text('race_narrative'),

    // 境界相关
    realm: varchar('realm', { length: 20 }).notNull(), // 炼气 | 筑基 | 金丹 | ...
    realm_stage: varchar('realm_stage', { length: 10 }).notNull(), // 初期 | 中期 | 后期 | 圆满
    age: integer('age').notNull().default(18),
    lifespan: integer('lifespan').notNull().default(100),
    closedDoorYearsTotal: integer('closed_door_years_total').default(0),
    status: varchar('status', { length: 20 }).notNull().default('active'),
    diedAt: timestamp('died_at'),

    // 基础属性
    vitality: integer('vitality').notNull(),
    strength: integer('strength').notNull().default(10),
    spirit: integer('spirit').notNull(),
    endurance: integer('endurance').notNull().default(10),
    speed: integer('speed').notNull(),
    willpower: integer('willpower').notNull(),
    unallocatedAttributePoints: integer('unallocated_attribute_points')
      .notNull()
      .default(0),

    activeAttributePlanSlot: integer('active_attribute_plan_slot').notNull().default(1),

    spirit_stones: integer('spirit_stones').notNull().default(0), // 灵石
    reputation: integer('reputation').notNull().default(0), // 声望
    qi: integer('qi').notNull().default(200), // 天地灵气
    qiLastRefreshedAt: timestamp('qi_last_refreshed_at').notNull().defaultNow(),
    last_yield_at: timestamp('last_yield_at').defaultNow(),
    lastActiveAt: timestamp('last_active_at'),
    balance_notes: text('balance_notes'),

    // 角色当前状态（用于存储战斗/副本中产生的持久状态）
    condition: jsonb('condition').notNull().default({}),
    gameSettings: jsonb('game_settings').notNull().default({}),

    // 修为进度系统
    cultivation_progress: jsonb('cultivation_progress').default({}),

    createdAt: timestamp('created_at').defaultNow(),
    updatedAt: timestamp('updated_at')
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (table) => [
    check('cultivators_active_attribute_plan_slot_positive', sql`${table.activeAttributePlanSlot} > 0`),
    index('cultivators_user_status_updated_idx').on(
      table.userId,
      table.status,
      table.updatedAt,
    ),
    index('cultivators_status_created_idx').on(table.status, table.createdAt),
    index('cultivators_name_idx').on(table.name),
    index('cultivators_status_spirit_stones_idx').on(
      table.status,
      table.spirit_stones,
    ),
  ],
);

export const cultivatorAttributePlans = pgTable(
  'wanjiedaoyou_cultivator_attribute_plans',
  {
    cultivatorId: uuid('cultivator_id').notNull().references(() => cultivators.id, { onDelete: 'cascade' }),
    slot: integer('slot').notNull(),
    vitality: integer('vitality').notNull(),
    strength: integer('strength').notNull(),
    spirit: integer('spirit').notNull(),
    endurance: integer('endurance').notNull(),
    speed: integer('speed').notNull(),
    willpower: integer('willpower').notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.cultivatorId, table.slot] }),
    check('cultivator_attribute_plans_slot_positive', sql`${table.slot} > 0`),
    check(
      'cultivator_attribute_plans_points_nonnegative',
      sql`least(${table.vitality}, ${table.strength}, ${table.spirit}, ${table.endurance}, ${table.speed}, ${table.willpower}) >= 0`,
    ),
  ],
);

export const transferTrustedServers = pgTable('wanjiedaoyou_transfer_trusted_servers', {
  id: uuid('id').primaryKey().defaultRandom(),
  serverId: varchar('server_id', { length: 160 }).notNull().unique(),
  signingPublicKey: text('signing_public_key').notNull(),
  enabled: boolean('enabled').notNull().default(true),
  createdBy: uuid('created_by').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const transferImportRequests = pgTable('wanjiedaoyou_transfer_import_requests', {
  id: uuid('id').primaryKey().defaultRandom(),
  userId: uuid('user_id').notNull(),
  status: varchar('status', { length: 20 }).$type<'issued' | 'pending' | 'imported' | 'rejected'>().notNull().default('issued'),
  challenge: text('challenge').notNull(),
  package: text('package'),
  packageHash: varchar('package_hash', { length: 64 }),
  sourceServerId: varchar('source_server_id', { length: 160 }),
  sourceCultivatorId: uuid('source_cultivator_id'),
  preview: jsonb('preview'),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  submittedAt: timestamp('submitted_at', { withTimezone: true }),
  reviewedAt: timestamp('reviewed_at', { withTimezone: true }),
  reviewedBy: uuid('reviewed_by'),
  reviewNote: text('review_note'),
  importedCultivatorId: uuid('imported_cultivator_id').references(() => cultivators.id),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  index('transfer_import_status_created_idx').on(table.status, table.createdAt),
  uniqueIndex('transfer_import_source_character_unique').on(table.sourceServerId, table.sourceCultivatorId).where(sql`${table.status} = 'imported'`),
]);

export const transferExports = pgTable('wanjiedaoyou_transfer_exports', {
  id: uuid('id').primaryKey().defaultRandom(),
  cultivatorId: uuid('cultivator_id').notNull().references(() => cultivators.id),
  targetServerId: varchar('target_server_id', { length: 160 }).notNull(),
  targetRequestId: uuid('target_request_id').notNull(),
  challenge: text('challenge').notNull(),
  package: text('package').notNull(),
  status: varchar('status', { length: 20 }).$type<'pending' | 'imported' | 'rejected'>().notNull().default('pending'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  uniqueIndex('transfer_export_cultivator_unique').on(table.cultivatorId).where(sql`${table.status} <> 'rejected'`),
  uniqueIndex('transfer_export_target_request_unique').on(table.targetServerId, table.targetRequestId),
]);

export const cultivatorAutoStrategies = pgTable(
  'wanjiedaoyou_cultivator_auto_strategies',
  {
    cultivatorId: uuid('cultivator_id')
      .notNull()
      .references(() => cultivators.id, { onDelete: 'cascade' }),
    pathId: varchar('path_id', { length: 160 }).notNull(),
    strategy: jsonb('strategy')
      .$type<AutoStrategyBook | AutoStrategy>()
      .notNull(),
    updatedAt: timestamp('updated_at').notNull().defaultNow(),
  },
  (table) => [primaryKey({ columns: [table.cultivatorId, table.pathId] })],
);

// 个人灵田领域聚合：不再寄生 cultivators.game_settings。
export const spiritFields = pgTable(
  'wanjiedaoyou_spirit_fields',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    cultivatorId: uuid('cultivator_id')
      .references(() => cultivators.id, { onDelete: 'cascade' })
      .notNull(),
    selfHarvestCount: integer('self_harvest_count').notNull().default(0),
    totalCareCount: integer('total_care_count').notNull().default(0),
    starterClaimed: boolean('starter_claimed').notNull().default(false),
    plots: jsonb('plots').$type<LegacySpiritFieldPlotState[]>().notNull().default([]),
    // Null retains legacy plots; reads only project unknown occupants until an explicit write.
    garden: jsonb('garden').$type<SpiritGardenState>(),
    version: integer('version').notNull().default(1),
    createdAt: timestamp('created_at').notNull().defaultNow(),
    updatedAt: timestamp('updated_at')
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (table) => [
    uniqueIndex('spirit_fields_cultivator_uidx').on(table.cultivatorId),
    index('spirit_fields_updated_idx').on(table.updatedAt),
  ],
);

export type AccountDeletionStatus = 'pending' | 'completed';

// 账号注销留档：不关联 Better Auth 或角色外键，确保账号删除后仍可用于后续清理。
export const accountDeletionRecords = pgTable(
  'wanjiedaoyou_account_deletion_records',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id').notNull(),
    cultivatorIds: uuid('cultivator_ids').array().notNull(),
    status: varchar('status', { length: 20 })
      .$type<AccountDeletionStatus>()
      .notNull()
      .default('pending'),
    requestedAt: timestamp('requested_at').notNull().defaultNow(),
    completedAt: timestamp('completed_at'),
    socialCleanupStatus: varchar('social_cleanup_status', { length: 16 })
      .$type<'pending' | 'completed'>().notNull().default('pending'),
    socialCleanupAttempts: integer('social_cleanup_attempts').notNull().default(0),
    socialCleanupError: text('social_cleanup_error'),
    socialCleanupCompletedAt: timestamp('social_cleanup_completed_at'),
  },
  (table) => [
    uniqueIndex('account_deletion_records_user_uidx').on(table.userId),
    index('account_deletion_records_status_requested_idx').on(
      table.status,
      table.requestedAt,
    ),
  ],
);

export const playVerificationAccounts = pgTable('wanjiedaoyou_play_verification_accounts', {
  userId: uuid('user_id').primaryKey(),
  round: integer('round').notNull().default(1),
  elapsedMs: integer('elapsed_ms').notNull().default(0),
  checkpoint: bigint('checkpoint', { mode: 'number' }).notNull().default(0),
  liveUntil: bigint('live_until', { mode: 'number' }).notNull().default(0),
  failures: integer('failures').notNull().default(0),
  retryAt: bigint('retry_at', { mode: 'number' }).notNull().default(0),
  lastReceipt: jsonb('last_receipt').$type<{ challengeId: string; sessionId: string; gained: number }>(),
});

export const qiLogs = pgTable(
  'wanjiedaoyou_qi_logs',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    cultivatorId: uuid('cultivator_id')
      .references(() => cultivators.id, { onDelete: 'cascade' })
      .notNull(),
    action: varchar('action', { length: 64 }).notNull(),
    actionInstanceId: varchar('action_instance_id', { length: 128 }).notNull(),
    status: varchar('status', { length: 32 }).notNull(),
    qiCost: integer('qi_cost').notNull().default(0),
    qiGain: integer('qi_gain').notNull().default(0),
    qiBefore: integer('qi_before').notNull(),
    qiAfter: integer('qi_after').notNull(),
    source: varchar('source', { length: 64 }),
    metadata: jsonb('metadata').notNull().default({}),
    createdAt: timestamp('created_at').notNull().defaultNow(),
    updatedAt: timestamp('updated_at')
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (table) => [
    uniqueIndex('qi_logs_action_instance_uidx').on(table.actionInstanceId),
    index('qi_logs_cultivator_created_idx').on(
      table.cultivatorId,
      table.createdAt,
    ),
    index('qi_logs_status_created_idx').on(table.status, table.createdAt),
  ],
);

export const resourceScopes = pgTable(
  'wanjiedaoyou_resource_scopes',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    scopeKind: varchar('scope_kind', { length: 24 })
      .$type<ResourceScopeKind>()
      .notNull(),
    scopeKey: varchar('scope_key', { length: 128 }).notNull(),
    scopeVersion: bigint('scope_version', { mode: 'number' })
      .notNull()
      .default(0),
    updatedAt: timestamp('updated_at')
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [
    uniqueIndex('resource_scopes_kind_key_unique').on(
      table.scopeKind,
      table.scopeKey,
    ),
  ],
);

export const resourceVersions = pgTable(
  'wanjiedaoyou_resource_versions',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    scopeId: uuid('scope_id')
      .references(() => resourceScopes.id, { onDelete: 'cascade' })
      .notNull(),
    resourceKey: varchar('resource_key', { length: 96 })
      .$type<ResourceTopic>()
      .notNull(),
    version: bigint('version', { mode: 'number' }).notNull().default(0),
    updatedAt: timestamp('updated_at')
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [
    uniqueIndex('resource_versions_scope_key_unique').on(
      table.scopeId,
      table.resourceKey,
    ),
    index('resource_versions_resource_idx').on(table.resourceKey),
  ],
);

export const sectMemberships = pgTable(
  'wanjiedaoyou_sect_memberships',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    cultivatorId: uuid('cultivator_id')
      .references(() => cultivators.id, { onDelete: 'cascade' })
      .notNull(),
    sectId: varchar('sect_id', { length: 64 }).notNull(),
    status: varchar('status', { length: 16 }).notNull().default('prospect'),
    experiencedAt: timestamp('experienced_at'),
    joinedAt: timestamp('joined_at'),
    contribution: integer('contribution').notNull().default(0),
    lifetimeContribution: integer('lifetime_contribution').notNull().default(0),
    discipleRank: varchar('disciple_rank', { length: 16 })
      .notNull()
      .default('registered'),
    office: varchar('office', { length: 16 }).notNull().default('none'),
    promotedAt: timestamp('promoted_at'),
    configVersion: integer('config_version').notNull().default(2),
    createdAt: timestamp('created_at').notNull().defaultNow(),
    updatedAt: timestamp('updated_at')
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (table) => [
    uniqueIndex('sect_memberships_cultivator_sect_unique').on(
      table.cultivatorId,
      table.sectId,
    ),
    uniqueIndex('sect_memberships_active_cultivator_unique')
      .on(table.cultivatorId)
      .where(sql`${table.status} = 'active'`),
    index('sect_memberships_sect_status_idx').on(table.sectId, table.status),
  ],
);

export const sectFacilities = pgTable(
  'wanjiedaoyou_sect_facilities',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    sectId: varchar('sect_id', { length: 64 }).notNull(),
    facilityKey: varchar('facility_key', { length: 32 }).notNull(),
    level: integer('level').notNull().default(1),
    progress: integer('progress').notNull().default(0),
    createdAt: timestamp('created_at').notNull().defaultNow(),
    updatedAt: timestamp('updated_at')
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (table) => [
    uniqueIndex('sect_facilities_sect_key_unique').on(
      table.sectId,
      table.facilityKey,
    ),
  ],
);

export const transactionalMessages = pgTable(
  'wanjiedaoyou_transactional_messages',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    messageKey: varchar('message_key', { length: 128 }).notNull(),
    destination: varchar('destination', { length: 160 }).notNull(),
    payload: jsonb('payload').notNull(),
    deduplicationKey: varchar('deduplication_key', { length: 256 }),
    publishedAt: timestamp('published_at'),
    publishAttempts: integer('publish_attempts').notNull().default(0),
    lastPublishError: text('last_publish_error'),
    createdAt: timestamp('created_at').notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('transactional_messages_dedupe_unique')
      .on(table.messageKey, table.deduplicationKey)
      .where(sql`${table.deduplicationKey} is not null`),
    index('transactional_messages_pending_idx')
      .on(table.createdAt)
      .where(sql`${table.publishedAt} is null`),
  ],
);

// The single counter row is locked until commit, so its sequence is a safe replay watermark.
export const chatSequence = pgTable('wanjiedaoyou_chat_sequence', {
  key: varchar('key', { length: 16 }).primaryKey(),
  value: bigint('value', { mode: 'number' }).notNull().default(0),
});

export const chatMessages = pgTable('wanjiedaoyou_chat_messages', {
  id: varchar('id', { length: 160 }).primaryKey(),
  sequence: bigint('sequence', { mode: 'number' }).notNull(),
  channel: varchar('channel', { length: 16 }).$type<WorldChatMessageChannel>().notNull(),
  sectId: varchar('sect_id', { length: 64 }),
  senderUserId: varchar('sender_user_id', { length: 128 }).notNull(),
  senderCultivatorId: uuid('sender_cultivator_id'),
  senderName: varchar('sender_name', { length: 100 }).notNull(),
  senderRealm: varchar('sender_realm', { length: 32 }).notNull(),
  senderRealmStage: varchar('sender_realm_stage', { length: 16 }).notNull(),
  messageType: varchar('message_type', { length: 32 }).$type<WorldChatMessageType>().notNull(),
  textContent: text('text_content'),
  payload: jsonb('payload').$type<WorldChatPayload>().notNull(),
  reply: jsonb('reply').$type<WorldChatReply>(),
  clientMessageId: uuid('client_message_id'),
  requestFingerprint: varchar('request_fingerprint', { length: 64 }),
  status: varchar('status', { length: 16 }).$type<'active' | 'hidden' | 'deleted'>().notNull().default('active'),
  createdAt: timestamp('created_at').notNull().defaultNow(),
}, (table) => [
  uniqueIndex('chat_messages_sequence_unique').on(table.sequence),
  uniqueIndex('chat_messages_client_unique').on(table.senderUserId, table.clientMessageId).where(sql`${table.clientMessageId} is not null`),
  index('chat_messages_channel_sequence_idx').on(table.channel, table.sectId, table.sequence),
  index('chat_messages_created_idx').on(table.createdAt),
]);

// Account-owned financial receipts deliberately have no cascading character/message FK.
export const chatRedPackets = pgTable('wanjiedaoyou_chat_red_packets', {
  id: uuid('id').primaryKey().defaultRandom(),
  messageId: uuid('message_id').notNull(),
  messageSnapshot: jsonb('message_snapshot').$type<WorldChatMessageDTO>(),
  senderUserId: uuid('sender_user_id').notNull(),
  senderCultivatorId: uuid('sender_cultivator_id').notNull(),
  clientMessageId: uuid('client_message_id').notNull(),
  requestFingerprint: varchar('request_fingerprint', { length: 64 }).notNull(),
  channel: varchar('channel', { length: 16 }).$type<'world' | 'sect'>().notNull(),
  sectId: varchar('sect_id', { length: 64 }),
  amount: integer('amount').notNull(),
  count: integer('count').notNull(),
  amounts: jsonb('amounts').$type<number[]>().notNull(),
  mode: varchar('mode', { length: 16 }).$type<'random' | 'equal'>().notNull(),
  greeting: varchar('greeting', { length: 100 }).notNull(),
  remainingAmount: integer('remaining_amount').notNull(),
  remainingCount: integer('remaining_count').notNull(),
  status: varchar('status', { length: 16 }).$type<'open' | 'exhausted' | 'expired'>().notNull().default('open'),
  revision: integer('revision').notNull().default(0),
  refundStatus: varchar('refund_status', { length: 16 }).$type<'none' | 'pending' | 'refunded'>().notNull().default('none'),
  refundAmount: integer('refund_amount').notNull().default(0),
  refundCultivatorId: uuid('refund_cultivator_id'),
  refundedAt: timestamp('refunded_at'),
  createdAt: timestamp('created_at').notNull().defaultNow(),
  expiresAt: timestamp('expires_at').notNull(),
}, (table) => [
  uniqueIndex('chat_red_packets_request_unique').on(table.senderUserId, table.clientMessageId),
  index('chat_red_packets_expiry_idx').on(table.status, table.expiresAt),
  index('chat_red_packets_refunds_idx').on(table.senderUserId, table.refundStatus),
  check('chat_red_packets_amounts_check', sql`${table.amount} >= 50000 and ${table.amount} <= 10000000 and ${table.count} >= 1 and ${table.count} <= 100 and ${table.remainingAmount} >= 0 and ${table.remainingCount} >= 0 and ${table.remainingCount} <= ${table.count} and ${table.refundAmount} >= 0`),
]);

export const chatRedPacketClaims = pgTable('wanjiedaoyou_chat_red_packet_claims', {
  id: uuid('id').primaryKey().defaultRandom(),
  packetId: uuid('packet_id').notNull().references(() => chatRedPackets.id, { onDelete: 'restrict' }),
  claimerUserId: uuid('claimer_user_id').notNull(),
  cultivatorId: uuid('cultivator_id').notNull(),
  senderName: varchar('sender_name', { length: 100 }).notNull(),
  amount: integer('amount').notNull(),
  claimedAt: timestamp('claimed_at').notNull().defaultNow(),
}, (table) => [
  uniqueIndex('chat_red_packet_claims_account_unique').on(table.packetId, table.claimerUserId),
  check('chat_red_packet_claims_amount_check', sql`${table.amount} > 0`),
]);

export const messageConsumptions = pgTable(
  'wanjiedaoyou_message_consumptions',
  {
    consumerName: varchar('consumer_name', { length: 96 }).notNull(),
    messageId: uuid('message_id').notNull(),
    messageKey: varchar('message_key', { length: 128 }).notNull(),
    processedAt: timestamp('processed_at').notNull().defaultNow(),
  },
  (table) => [
    primaryKey({ columns: [table.consumerName, table.messageId] }),
    index('message_consumptions_processed_idx').on(table.processedAt),
  ],
);

export const sectTaskRecords = pgTable(
  'wanjiedaoyou_sect_task_records',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    membershipId: uuid('membership_id')
      .references(() => sectMemberships.id, { onDelete: 'cascade' })
      .notNull(),
    taskId: varchar('task_id', { length: 64 }).notNull(),
    kind: varchar('kind', { length: 16 }).notNull(),
    periodKey: varchar('period_key', { length: 16 }).notNull(),
    attempt: integer('attempt').notNull().default(1),
    status: varchar('status', { length: 16 }).notNull().default('active'),
    progress: integer('progress').notNull().default(0),
    payload: jsonb('payload').notNull().default({}),
    detailsExpired: boolean('details_expired').notNull().default(false),
    completedAt: timestamp('completed_at'),
    claimedAt: timestamp('claimed_at'),
    createdAt: timestamp('created_at').notNull().defaultNow(),
    updatedAt: timestamp('updated_at')
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (table) => [
    uniqueIndex('sect_task_membership_period_task_attempt_unique').on(
      table.membershipId,
      table.periodKey,
      table.taskId,
      table.attempt,
    ),
    index('sect_task_membership_kind_period_idx').on(
      table.membershipId,
      table.kind,
      table.periodKey,
    ),
    index('sect_task_unsettled_battle_idx')
      .on(table.membershipId)
      .where(sql`${table.payload}->'executorData'->>'activeBattleId' IS NOT NULL
        AND ${table.payload}->'executorData'->>'battleSettled' = 'false'`),
    index('sect_task_history_retention_idx')
      .on(table.updatedAt, table.id)
      .where(sql`NOT ${table.detailsExpired} AND ${table.kind} IN ('daily', 'weekly')
        AND (${table.status} = 'abandoned' OR (${table.status} = 'completed' AND ${table.claimedAt} IS NOT NULL))`),
  ],
);

export const sectStipendClaims = pgTable(
  'wanjiedaoyou_sect_stipend_claims',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    membershipId: uuid('membership_id')
      .references(() => sectMemberships.id, { onDelete: 'cascade' })
      .notNull(),
    weekKey: varchar('week_key', { length: 10 }).notNull(),
    spiritStones: integer('spirit_stones').notNull(),
    claimedAt: timestamp('claimed_at').notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('sect_stipend_member_week_unique').on(
      table.membershipId,
      table.weekKey,
    ),
    index('sect_stipend_claimed_idx').on(table.claimedAt),
  ],
);

// ===== 角色资产与宗门战斗进度 =====
export const cultivatorBeasts = pgTable(
  'wanjiedaoyou_cultivator_beasts',
  {
    id: uuid('id').primaryKey(),
    cultivatorId: uuid('cultivator_id')
      .notNull()
      .references(() => cultivators.id, { onDelete: 'cascade' }),
    individual: jsonb('individual')
      .$type<Omit<SummonedBeast, 'id' | 'ownerCultivatorId'>>()
      .notNull(),
    createdAt: timestamp('created_at', { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [index('cultivator_beasts_owner_idx').on(table.cultivatorId)],
);

export const cultivatorBeastFusions = pgTable(
  'wanjiedaoyou_cultivator_beast_fusions',
  {
    id: uuid('id').primaryKey(),
    cultivatorId: uuid('cultivator_id')
      .notNull()
      .references(() => cultivators.id, { onDelete: 'cascade' }),
    requestId: uuid('request_id').notNull(),
    fingerprint: varchar('fingerprint', { length: 64 }).notNull(),
    parents: jsonb('parents').$type<[SummonedBeast, SummonedBeast]>().notNull(),
    result: jsonb('result').$type<SummonedBeast>().notNull(),
    createdAt: timestamp('created_at', { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    uniqueIndex('cultivator_beast_fusions_request_unique').on(
      table.cultivatorId,
      table.requestId,
    ),
  ],
);

export const cultivatorBeastLineups = pgTable(
  'wanjiedaoyou_cultivator_beast_lineups',
  {
    cultivatorId: uuid('cultivator_id')
      .primaryKey()
      .references(() => cultivators.id, { onDelete: 'cascade' }),
    lineup: jsonb('lineup').$type<BeastLineup>().notNull(),
    starterClaimedAt: timestamp('starter_claimed_at', { withTimezone: true }),
  },
);

export const sectCombatStates = pgTable(
  'wanjiedaoyou_sect_combat_states',
  {
    membershipId: uuid('membership_id')
      .primaryKey()
      .references(() => sectMemberships.id, { onDelete: 'cascade' }),
    revision: integer('revision').notNull().default(0),
    activePathId: varchar('active_path_id', { length: 160 }),
    meridianDepth: integer('meridian_depth').notNull().default(0),
    updatedAt: timestamp('updated_at')
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (table) => [
    check(
      'sect_combat_progress_valid',
      sql`${table.revision} >= 0 AND ${table.meridianDepth} BETWEEN 0 AND 7`,
    ),
  ],
);

export const sectMethodProgress = pgTable(
  'wanjiedaoyou_sect_method_progress',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    membershipId: uuid('membership_id')
      .references(() => sectMemberships.id, { onDelete: 'cascade' })
      .notNull(),
    methodId: varchar('method_id', { length: 160 }).notNull(),
    level: integer('level').notNull().default(0),
  },
  (table) => [
    uniqueIndex('sect_method_membership_method_unique').on(
      table.membershipId,
      table.methodId,
    ),
  ],
);

export const sectMeridianLoadouts = pgTable(
  'wanjiedaoyou_sect_meridian_loadouts',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    membershipId: uuid('membership_id')
      .references(() => sectMemberships.id, { onDelete: 'cascade' })
      .notNull(),
    pathId: varchar('path_id', { length: 160 }).notNull(),
    revision: integer('revision').notNull().default(0),
  },
  (table) => [
    uniqueIndex('sect_meridian_membership_path_unique').on(
      table.membershipId,
      table.pathId,
    ),
  ],
);

export const sectMeridianNodes = pgTable(
  'wanjiedaoyou_sect_meridian_nodes',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    loadoutId: uuid('loadout_id')
      .references(() => sectMeridianLoadouts.id, { onDelete: 'cascade' })
      .notNull(),
    nodeId: varchar('node_id', { length: 160 }).notNull(),
    layer: integer('layer').notNull(),
  },
  (table) => [
    uniqueIndex('sect_meridian_loadout_node_unique').on(
      table.loadoutId,
      table.nodeId,
    ),
    uniqueIndex('sect_meridian_loadout_layer_unique').on(
      table.loadoutId,
      table.layer,
    ),
  ],
);

export const cultivatorManualStates = pgTable(
  'wanjiedaoyou_cultivator_manual_states',
  {
    cultivatorId: uuid('cultivator_id')
      .primaryKey()
      .references(() => cultivators.id, { onDelete: 'cascade' }),
    revision: integer('revision').notNull().default(0),
    learned: jsonb('learned')
      .$type<CultivatorManualStateV1['learned']>()
      .notNull()
      .default([]),
    updatedAt: timestamp('updated_at')
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (table) => [
    check('cultivator_manual_revision_valid', sql`${table.revision} >= 0`),
  ],
);

export const cultivatorManualSlots = pgTable(
  'wanjiedaoyou_cultivator_manual_slots',
  {
    cultivatorId: uuid('cultivator_id')
      .notNull()
      .references(() => cultivators.id, { onDelete: 'cascade' }),
    slot: integer('slot').notNull(),
    manualId: varchar('manual_id', { length: 160 }).notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.cultivatorId, table.slot] }),
    uniqueIndex('cultivator_manual_unique').on(
      table.cultivatorId,
      table.manualId,
    ),
  ],
);

export const inventoryItems = pgTable(
  'wanjiedaoyou_inventory_items',
  {
    id: varchar('id', { length: 160 }).primaryKey(),
    cultivatorId: uuid('cultivator_id')
      .references(() => cultivators.id, { onDelete: 'cascade' })
      .notNull(),
    location: varchar('location', { length: 16 })
      .$type<'bag' | 'storage' | 'equipped'>()
      .notNull(),
    slotIndex: integer('slot_index'),
    definitionId: varchar('definition_id', { length: 160 }).notNull(),
    stackKey: varchar('stack_key', { length: 200 }),
    quantity: integer('quantity').notNull(),
    instanceData: jsonb('instance_data'),
    revision: integer('revision').notNull().default(0),
    createdAt: timestamp('created_at').notNull().defaultNow(),
    updatedAt: timestamp('updated_at').notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('inventory_owner_id_unique').on(table.cultivatorId, table.id),
    index('inventory_owner_location_idx').on(
      table.cultivatorId,
      table.location,
    ),
    index('inventory_stack_lookup_idx').on(
      table.cultivatorId,
      table.location,
      table.definitionId,
      table.stackKey,
    ),
    uniqueIndex('inventory_bag_slot_unique')
      .on(table.cultivatorId, table.slotIndex)
      .where(sql`${table.location} = 'bag'`),
    check(
      'inventory_quantity_positive',
      sql`${table.quantity} > 0 AND ${table.revision} >= 0`,
    ),
    check(
      'inventory_slot_valid',
      sql`(${table.location} = 'bag' AND ${table.slotIndex} IS NOT NULL AND ${table.slotIndex} >= 0) OR (${table.location} = 'storage' AND ${table.slotIndex} IS NULL) OR (${table.location} = 'equipped' AND ${table.slotIndex} IS NULL AND ${table.definitionId} = 'equipment.v6')`,
    ),
  ],
);

export const cultivatorEquipmentSlots = pgTable(
  'wanjiedaoyou_cultivator_equipment_slots',
  {
    cultivatorId: uuid('cultivator_id')
      .notNull()
      .references(() => cultivators.id, { onDelete: 'cascade' }),
    slot: varchar('slot', { length: 32 }).notNull(),
    equipmentInstanceId: varchar('equipment_instance_id', {
      length: 160,
    }).notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.cultivatorId, table.slot] }),
    uniqueIndex('cultivator_equipment_instance_unique').on(
      table.equipmentInstanceId,
    ),
    foreignKey({
      columns: [table.cultivatorId, table.equipmentInstanceId],
      foreignColumns: [inventoryItems.cultivatorId, inventoryItems.id],
    }).onDelete('no action'),
  ],
);

export const resourceEvents = pgTable(
  'wanjiedaoyou_resource_events',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    scopeId: uuid('scope_id')
      .references(() => resourceScopes.id, { onDelete: 'cascade' })
      .notNull(),
    scopeVersion: bigint('scope_version', { mode: 'number' }).notNull(),
    resourceVersion: bigint('resource_version', { mode: 'number' }).notNull(),
    resourceKey: varchar('resource_key', { length: 96 })
      .$type<ResourceTopic>()
      .notNull(),
    operation: varchar('operation', { length: 24 })
      .$type<ResourceChangeOperation>()
      .notNull(),
    eventType: varchar('event_type', { length: 96 }).notNull(),
    payload: jsonb('payload'),
    actorCultivatorId: uuid('actor_cultivator_id').references(
      () => cultivators.id,
      { onDelete: 'set null' },
    ),
    actorUserId: uuid('actor_user_id'),
    source: varchar('source', { length: 96 }).notNull(),
    requestId: varchar('request_id', { length: 128 }),
    mutationOrdinal: integer('mutation_ordinal').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('resource_events_scope_version_ordinal_unique').on(
      table.scopeId,
      table.scopeVersion,
      table.mutationOrdinal,
    ),
    index('resource_events_scope_version_idx').on(
      table.scopeId,
      table.scopeVersion,
      table.mutationOrdinal,
    ),
    index('resource_events_replay_idx').on(
      table.actorCultivatorId,
      table.source,
      table.requestId,
      table.mutationOrdinal,
    ),
    index('resource_events_created_idx').on(table.createdAt),
  ],
);

// Journal rows are also execution receipts; do not age them out with replay events.
export const playerJournal = pgTable(
  'wanjiedaoyou_player_journal',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    cultivatorId: uuid('cultivator_id').notNull()
      .references(() => cultivators.id, { onDelete: 'cascade' }),
    operationKey: varchar('operation_key', { length: 160 }).notNull(),
    requestFingerprint: varchar('request_fingerprint', { length: 128 }),
    // Null only while the owning transaction is executing; never committed empty.
    event: jsonb('event').$type<PlayerJournalEvent>(),
    createdAt: timestamp('created_at', { precision: 3 }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('player_journal_operation_unique').on(table.cultivatorId, table.operationKey),
    index('player_journal_timeline_idx').on(table.cultivatorId, table.createdAt, table.id),
  ],
);

export const playerMutationRequests = pgTable(
  'wanjiedaoyou_player_mutation_requests',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    cultivatorId: uuid('cultivator_id')
      .references(() => cultivators.id, { onDelete: 'cascade' })
      .notNull(),
    source: varchar('source', { length: 96 }).notNull(),
    requestId: varchar('request_id', { length: 128 }).notNull(),
    requestFingerprint: varchar('request_fingerprint', {
      length: 128,
    }).notNull(),
    result: jsonb('result').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('player_mutation_requests_scope_unique').on(
      table.cultivatorId,
      table.source,
      table.requestId,
    ),
    index('player_mutation_requests_created_idx').on(table.createdAt),
  ],
);

// 灵根表（1对多）
export const spiritualRoots = pgTable(
  'wanjiedaoyou_spiritual_roots',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    cultivatorId: uuid('cultivator_id')
      .references(() => cultivators.id, { onDelete: 'cascade' })
      .notNull(),
    element: varchar('element', { length: 10 }).notNull(), // 金 | 木 | 水 | 火 | 土 | 风 | 雷 | 冰 | 无
    strength: integer('strength').notNull(), // 0-100
    marrowWashBonus: integer('marrow_wash_bonus').notNull().default(0),
    grade: varchar('grade', { length: 20 }), // 天灵根 | 真灵根 | 伪灵根 | 变异灵根
    createdAt: timestamp('created_at').defaultNow(),
  },
  (table) => [index('spiritual_roots_cultivator_idx').on(table.cultivatorId)],
);

// 先天命格表（1对多）
export const preHeavenFates = pgTable(
  'wanjiedaoyou_pre_heaven_fates',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    cultivatorId: uuid('cultivator_id')
      .references(() => cultivators.id, { onDelete: 'cascade' })
      .notNull(),
    name: varchar('name', { length: 100 }).notNull(),
    quality: varchar('quality', { length: 10 }), // 凡品 | 灵品 | 玄品 | 真品
    details: jsonb('details').default({}),
    description: text('description'),
    createdAt: timestamp('created_at').defaultNow(),
  },
  (table) => [index('pre_heaven_fates_cultivator_idx').on(table.cultivatorId)],
);

/** @deprecated 旧藏宝库材料；仅供历史查询和丢弃，当前背包使用 inventoryItems。保留表结构，后续单独退役。 */
export const materials = pgTable(
  'wanjiedaoyou_materials',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    cultivatorId: uuid('cultivator_id')
      .references(() => cultivators.id, { onDelete: 'cascade' })
      .notNull(),
    name: varchar('name', { length: 100 }).notNull(),
    type: varchar('type', { length: 20 }).notNull(), // herb | ore | monster | other
    rank: varchar('rank', { length: 20 }).notNull(), // 凡品 | 下品 | 中品 | 上品 | 极品 | 仙品 | 神品
    element: varchar('element', { length: 10 }),
    description: text('description'),
    details: jsonb('details').default({}), // 额外属性
    quantity: integer('quantity').notNull().default(1),
    createdAt: timestamp('created_at').defaultNow(),
  },
  (table) => [
    index('materials_cultivator_idx').on(table.cultivatorId),
    index('materials_cultivator_name_idx').on(table.cultivatorId, table.name),
    index('materials_cultivator_name_rank_idx').on(
      table.cultivatorId,
      table.name,
      table.rank,
    ),
  ],
);

/** @deprecated 旧藏宝库消耗品；不作为当前背包权威。保留历史查询和丢弃，后续单独退役。 */
export const consumables = pgTable(
  'wanjiedaoyou_consumables',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    cultivatorId: uuid('cultivator_id')
      .references(() => cultivators.id, { onDelete: 'cascade' })
      .notNull(),
    name: varchar('name', { length: 100 }).notNull(),
    type: varchar('type', { length: 20 }).notNull(), // 丹药 | 符箓
    prompt: varchar('prompt', { length: 200 }).notNull().default(''), // 提示词
    quality: varchar('quality', { length: 20 }).notNull().default('凡品'), // 凡品 | 下品 | 中品 | 上品 | 极品 | 仙品 | 神品
    spec: jsonb('spec').notNull().default({}),
    // 仅由新写入的消耗品填充；历史库存不回填，也不参与新堆叠合并。
    stackKey: varchar('stack_key', { length: 128 }),
    quantity: integer('quantity').notNull().default(1),
    description: text('description'),
    score: integer('score').notNull().default(0), // 评分
    createdAt: timestamp('created_at').defaultNow(),
  },
  (table) => [
    index('consumables_cultivator_idx').on(table.cultivatorId),
    index('consumables_cultivator_name_quality_idx').on(
      table.cultivatorId,
      table.name,
      table.quality,
    ),
    index('consumables_cultivator_stack_key_idx').on(
      table.cultivatorId,
      table.stackKey,
    ),
    uniqueIndex('consumables_cultivator_stack_unique')
      .on(
        table.cultivatorId,
        table.name,
        table.quality,
        table.type,
        table.stackKey,
      )
      .where(sql`${table.stackKey} is not null`),
    index('consumables_score_idx').on(table.score),
  ],
);

export const alchemyFormulas = pgTable(
  'wanjiedaoyou_alchemy_formulas',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    cultivatorId: uuid('cultivator_id')
      .references(() => cultivators.id, { onDelete: 'cascade' })
      .notNull(),
    name: varchar('name', { length: 100 }).notNull(),
    description: text('description').notNull().default(''),
    family: varchar('family', { length: 20 }).$type<PillFamily>().notNull(),
    pattern: jsonb('pattern').$type<AlchemyFormulaPattern>().notNull(),
    blueprint: jsonb('blueprint').$type<AlchemyFormulaBlueprint>().notNull(),
    mastery: jsonb('mastery')
      .$type<AlchemyFormulaMastery>()
      .notNull()
      .default({ level: 0, exp: 0 }),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at')
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [
    index('alchemy_formulas_cultivator_updated_idx').on(
      table.cultivatorId,
      table.updatedAt,
    ),
    index('alchemy_formulas_cultivator_family_idx').on(
      table.cultivatorId,
      table.family,
    ),
  ],
);

export const retreatRecords = pgTable(
  'wanjiedaoyou_retreat_records',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    cultivatorId: uuid('cultivator_id')
      .references(() => cultivators.id, { onDelete: 'cascade' })
      .notNull(),
    realm: varchar('realm', { length: 20 }).notNull(),
    realm_stage: varchar('realm_stage', { length: 10 }).notNull(),
    years: integer('years').notNull(),
    success: boolean('success').notNull().default(false),
    chance: doublePrecision('chance').notNull(),
    roll: doublePrecision('roll').notNull(),
    timestamp: timestamp('timestamp').defaultNow().notNull(),
    modifiers: jsonb('modifiers').notNull(),
  },
  (table) => [
    index('retreat_records_cultivator_timestamp_idx').on(
      table.cultivatorId,
      table.timestamp,
    ),
  ],
);

export const breakthroughHistory = pgTable(
  'wanjiedaoyou_breakthrough_history',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    cultivatorId: uuid('cultivator_id')
      .references(() => cultivators.id, { onDelete: 'cascade' })
      .notNull(),
    from_realm: varchar('from_realm', { length: 20 }).notNull(),
    from_stage: varchar('from_stage', { length: 10 }).notNull(),
    to_realm: varchar('to_realm', { length: 20 }).notNull(),
    to_stage: varchar('to_stage', { length: 10 }).notNull(),
    age: integer('age').notNull(),
    years_spent: integer('years_spent').notNull(),
    story: text('story'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('breakthrough_history_cultivator_created_idx').on(
      table.cultivatorId,
      table.createdAt,
    ),
  ],
);

export const cultivatorTasks = pgTable(
  'wanjiedaoyou_cultivator_tasks',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    cultivatorId: uuid('cultivator_id')
      .references(() => cultivators.id, { onDelete: 'cascade' })
      .notNull(),
    definitionId: varchar('definition_id', { length: 120 }).notNull(),
    category: varchar('category', { length: 40 }).notNull(),
    status: varchar('status', { length: 20 }).notNull().default('active'),
    currentStage: varchar('current_stage', { length: 120 }),
    objectives: jsonb('objectives').notNull().default([]),
    metadata: jsonb('metadata').notNull().default({}),
    completedAt: timestamp('completed_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at')
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (table) => [
    index('cultivator_tasks_cultivator_status_updated_idx').on(
      table.cultivatorId,
      table.status,
      table.updatedAt,
    ),
    uniqueIndex('cultivator_tasks_cultivator_definition_unique').on(
      table.cultivatorId,
      table.definitionId,
    ),
  ],
);

export const cultivatorStories = pgTable(
  'wanjiedaoyou_cultivator_stories',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    cultivatorId: uuid('cultivator_id')
      .references(() => cultivators.id, { onDelete: 'cascade' })
      .notNull(),
    track: varchar('track', { length: 32 }).$type<StoryTrack>().notNull(),
    storyId: varchar('story_id', { length: 80 }).notNull(),
    beatId: varchar('beat_id', { length: 80 }).notNull(),
    status: varchar('status', { length: 20 })
      .$type<StoryStatus>()
      .notNull()
      .default('active'),
    acks: jsonb('acks').$type<string[]>().notNull().default([]),
    grants: jsonb('grants').$type<string[]>().notNull().default([]),
    marks: jsonb('marks').$type<string[]>().notNull().default([]),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at')
      .defaultNow()
      .notNull()
      .$onUpdate(() => new Date()),
  },
  (table) => [
    uniqueIndex('cultivator_stories_owner_track_story_unique').on(
      table.cultivatorId,
      table.track,
      table.storyId,
    ),
    index('cultivator_stories_owner_track_status_idx').on(
      table.cultivatorId,
      table.track,
      table.status,
    ),
  ],
);

// combat-v6活动战局、指令与RNG仅存在Redis。
export const combatReplayArchives = pgTable(
  'wanjiedaoyou_combat_replay_archives',
  {
    battleId: uuid('battle_id').primaryKey(),
    metadataVersion: integer('metadata_version').notNull(),
    sourceType: varchar('source_type', { length: 64 }).notNull(),
    battleType: varchar('battle_type', { length: 64 }).notNull(),
    idempotencyKey: uuid('idempotency_key').notNull(),
    engineVersion: varchar('engine_version', { length: 40 }).notNull(),
    rulesetVersion: varchar('ruleset_version', { length: 60 }).notNull(),
    startedAt: timestamp('started_at').notNull(),
    finishedAt: timestamp('finished_at').notNull(),
    outcome: varchar('outcome', { length: 24 }).notNull(),
    // Non-competitive battles retain settlement receipts without replay payloads.
    replay: jsonb('replay').$type<CombatV6ReplayV1>(),
    shareCode: uuid('share_code'),
    shareViewerCultivatorId: uuid('share_viewer_cultivator_id'),
    roundCount: integer('round_count').notNull().default(0),
    sides: jsonb('sides')
      .$type<[string[], string[]]>()
      .notNull()
      .default([[], []]),
    archivedAt: timestamp('archived_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('combat_replay_source_idempotency_uidx').on(
      table.sourceType,
      table.idempotencyKey,
    ),
    index('combat_replay_finished_idx').on(table.finishedAt),
    index('combat_replay_unshared_retention_idx')
      .on(table.finishedAt, table.battleId)
      .where(sql`${table.replay} IS NOT NULL AND ${table.shareCode} IS NULL`),
    uniqueIndex('combat_replay_share_code_uidx').on(table.shareCode),
  ],
);

// 不关联角色生命周期：删除角色不应连带删除历史战斗及参与记录。
export const combatReplayParticipants = pgTable(
  'wanjiedaoyou_combat_replay_participants',
  {
    battleId: uuid('battle_id')
      .notNull()
      .references(() => combatReplayArchives.battleId, {
        onDelete: 'cascade',
      }),
    cultivatorId: uuid('cultivator_id').notNull(),
    side: integer('side').notNull().default(0),
  },
  (table) => [
    primaryKey({ columns: [table.battleId, table.cultivatorId] }),
    index('combat_replay_participant_cultivator_idx').on(
      table.cultivatorId,
      table.battleId,
    ),
  ],
);

// 邮件/传音玉简表
// Published campaigns are immutable; mails are the durable per-role delivery receipt.
export const systemMailCampaigns = pgTable(
  'wanjiedaoyou_system_mail_campaigns',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    creationFingerprint: text('creation_fingerprint').notNull(),
    title: varchar('title', { length: 200 }).notNull(),
    content: text('content').notNull(),
    rewardSelections: jsonb('reward_selections').$type<RewardSelection[]>().notNull(),
    conditions: jsonb('conditions').$type<SystemMailConditions>().notNull(),
    startsAt: timestamp('starts_at', { withTimezone: true }).notNull(),
    endsAt: timestamp('ends_at', { withTimezone: true }).notNull(),
    status: varchar('status', { length: 20 }).$type<'draft' | 'published' | 'stopped'>().notNull().default('draft'),
    revision: integer('revision').notNull().default(1),
    createdBy: uuid('created_by').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    publishedAt: timestamp('published_at', { withTimezone: true }),
  },
  table => [index('system_mail_campaigns_window_idx').on(table.status, table.endsAt, table.startsAt)],
);

export const mails = pgTable(
  'wanjiedaoyou_mails',
  {
    systemMailCampaignId: uuid('system_mail_campaign_id').references(() => systemMailCampaigns.id, { onDelete: 'restrict' }),
    id: uuid('id').primaryKey().defaultRandom(),
    cultivatorId: uuid('cultivator_id')
      .references(() => cultivators.id, { onDelete: 'cascade' })
      .notNull(),
    title: varchar('title', { length: 200 }).notNull(),
    content: text('content').notNull(),
    type: varchar('type', { length: 20 }).notNull().default('system'), // system | reward
    attachments: jsonb('attachments'), // Array of { type, id?, name, quantity, data? }
    isRead: boolean('is_read').notNull().default(false),
    isClaimed: boolean('is_claimed').notNull().default(false),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('mails_campaign_cultivator_unique').on(table.systemMailCampaignId, table.cultivatorId),
    index('mails_cultivator_created_idx').on(
      table.cultivatorId,
      table.createdAt,
    ),
    index('mails_cultivator_is_read_created_idx').on(
      table.cultivatorId,
      table.isRead,
      table.createdAt,
    ),
  ],
);

// 好友名录：双向好友会写入两条记录，便于按当前角色快速查询
export const cultivatorFriends = pgTable(
  'wanjiedaoyou_cultivator_friends',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    cultivatorId: uuid('cultivator_id')
      .references(() => cultivators.id, { onDelete: 'cascade' })
      .notNull(),
    friendCultivatorId: uuid('friend_cultivator_id')
      .references(() => cultivators.id, { onDelete: 'cascade' })
      .notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('cultivator_friends_pair_uidx').on(
      table.cultivatorId,
      table.friendCultivatorId,
    ),
    index('cultivator_friends_friend_idx').on(table.friendCultivatorId),
  ],
);

// 兑换码表
export const redeemCodes = pgTable(
  'wanjiedaoyou_redeem_codes',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    code: varchar('code', { length: 64 }).notNull(),
    rewardPresetId: varchar('reward_preset_id', { length: 100 }).notNull(),
    rewardAttachments: jsonb('reward_attachments').$type<MailAttachment[]>(),
    mailTitle: varchar('mail_title', { length: 200 }).notNull(),
    mailContent: text('mail_content').notNull(),
    status: varchar('status', { length: 20 }).notNull().default('active'), // active | disabled
    totalLimit: integer('total_limit'),
    claimedCount: integer('claimed_count').notNull().default(0),
    startsAt: timestamp('starts_at'),
    endsAt: timestamp('ends_at'),
    createdBy: uuid('created_by').notNull(),
    updatedBy: uuid('updated_by').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at')
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [
    uniqueIndex('redeem_codes_code_unique').on(table.code),
    index('redeem_codes_status_created_idx').on(table.status, table.createdAt),
    index('redeem_codes_created_idx').on(table.createdAt),
  ],
);

// 兑换记录表
export const redeemCodeClaims = pgTable(
  'wanjiedaoyou_redeem_code_claims',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    redeemCodeId: uuid('redeem_code_id')
      .references(() => redeemCodes.id, { onDelete: 'cascade' })
      .notNull(),
    userId: uuid('user_id').notNull(),
    cultivatorId: uuid('cultivator_id')
      .references(() => cultivators.id, { onDelete: 'cascade' })
      .notNull(),
    mailId: uuid('mail_id').references(() => mails.id, {
      onDelete: 'set null',
    }),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('redeem_code_claims_code_user_unique').on(
      table.redeemCodeId,
      table.userId,
    ),
    index('redeem_code_claims_user_idx').on(table.userId),
    index('redeem_code_claims_code_idx').on(table.redeemCodeId),
  ],
);

// 应用级键值配置（运营可改，避免发版）
export const appSettings = pgTable('wanjiedaoyou_app_settings', {
  key: varchar('key', { length: 128 }).primaryKey(),
  value: text('value').notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
  updatedBy: uuid('updated_by'),
});

export type SponsorshipVerificationStatus =
  | 'received'
  | 'signature_verified'
  | 'api_verifying'
  | 'verified'
  | 'rejected'
  | 'needs_attention';

export type SponsorshipFulfillmentStatus =
  | 'pending'
  | 'linked'
  | 'awaiting_claim'
  | 'fulfilling'
  | 'fulfilled'
  | 'retry_wait'
  | 'needs_attention'
  | 'revoked';

export const sponsorshipCheckoutIntents = pgTable(
  'wanjiedaoyou_sponsorship_checkout_intents',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    provider: varchar('provider', { length: 32 }).notNull(),
    userId: uuid('user_id'),
    cultivatorId: uuid('cultivator_id').references(() => cultivators.id, {
      onDelete: 'set null',
    }),
    tier: varchar('tier', { length: 32 }).$type<SponsorshipTierId>().notNull(),
    expectedPlanId: varchar('expected_plan_id', { length: 80 }),
    publicListing: boolean('public_listing').notNull().default(true),
    status: varchar('status', { length: 24 }).notNull().default('pending'),
    providerOrderId: varchar('provider_order_id', { length: 80 }),
    configSnapshot: jsonb('config_snapshot').notNull(),
    expiresAt: timestamp('expires_at').notNull(),
    createdAt: timestamp('created_at').notNull().defaultNow(),
    updatedAt: timestamp('updated_at').notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('sponsorship_checkout_provider_order_uidx').on(
      table.provider,
      table.providerOrderId,
    ),
    index('sponsorship_checkout_user_created_idx').on(
      table.userId,
      table.createdAt,
    ),
    index('sponsorship_checkout_status_expires_idx').on(
      table.status,
      table.expiresAt,
    ),
  ],
);

export const sponsorshipOrders = pgTable(
  'wanjiedaoyou_sponsorship_orders',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    provider: varchar('provider', { length: 32 }).notNull(),
    providerOrderId: varchar('provider_order_id', { length: 80 }).notNull(),
    customOrderId: varchar('custom_order_id', { length: 128 }),
    providerUserId: varchar('provider_user_id', { length: 80 }),
    planId: varchar('plan_id', { length: 80 }),
    skuId: varchar('sku_id', { length: 80 }),
    productType: integer('product_type'),
    totalAmountFen: integer('total_amount_fen'),
    showAmountFen: integer('show_amount_fen'),
    month: integer('month'),
    providerStatus: integer('provider_status'),
    providerCreatedAt: timestamp('provider_created_at'),
    verificationStatus: varchar('verification_status', { length: 24 })
      .$type<SponsorshipVerificationStatus>()
      .notNull()
      .default('received'),
    fulfillmentStatus: varchar('fulfillment_status', { length: 24 })
      .$type<SponsorshipFulfillmentStatus>()
      .notNull()
      .default('pending'),
    resolvedTier: varchar('resolved_tier', {
      length: 32,
    }).$type<SponsorshipTierId>(),
    checkoutIntentId: uuid('checkout_intent_id').references(
      () => sponsorshipCheckoutIntents.id,
      { onDelete: 'set null' },
    ),
    recipientCultivatorId: uuid('recipient_cultivator_id').references(
      () => cultivators.id,
      { onDelete: 'set null' },
    ),
    configSnapshot: jsonb('config_snapshot'),
    retryCount: integer('retry_count').notNull().default(0),
    lastErrorCode: varchar('last_error_code', { length: 80 }),
    lastErrorMessage: text('last_error_message'),
    signatureVerifiedAt: timestamp('signature_verified_at'),
    verifiedAt: timestamp('verified_at'),
    fulfilledAt: timestamp('fulfilled_at'),
    revokedAt: timestamp('revoked_at'),
    sensitivePurgedAt: timestamp('sensitive_purged_at'),
    createdAt: timestamp('created_at').notNull().defaultNow(),
    updatedAt: timestamp('updated_at').notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('sponsorship_orders_provider_order_uidx').on(
      table.provider,
      table.providerOrderId,
    ),
    index('sponsorship_orders_verification_created_idx').on(
      table.verificationStatus,
      table.createdAt,
    ),
    index('sponsorship_orders_fulfillment_created_idx').on(
      table.fulfillmentStatus,
      table.createdAt,
    ),
    index('sponsorship_orders_provider_user_idx').on(table.providerUserId),
  ],
);

export const sponsorshipOrderSnapshots = pgTable(
  'wanjiedaoyou_sponsorship_order_snapshots',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    orderId: uuid('order_id')
      .references(() => sponsorshipOrders.id, { onDelete: 'cascade' })
      .notNull(),
    source: varchar('source', { length: 24 }).notNull(),
    payload: jsonb('payload').notNull(),
    purgeAfter: timestamp('purge_after').notNull(),
    createdAt: timestamp('created_at').notNull().defaultNow(),
  },
  (table) => [
    index('sponsorship_snapshots_order_created_idx').on(
      table.orderId,
      table.createdAt,
    ),
    index('sponsorship_snapshots_purge_idx').on(table.purgeAfter),
  ],
);

export const sponsorshipMeritProfiles = pgTable(
  'wanjiedaoyou_sponsorship_merit_profiles',
  {
    cultivatorId: uuid('cultivator_id')
      .primaryKey()
      .references(() => cultivators.id, { onDelete: 'cascade' }),
    isPublic: boolean('is_public').notNull().default(true),
    highestTier: varchar('highest_tier', { length: 32 })
      .$type<SponsorshipTierId>()
      .notNull(),
    meritCount: integer('merit_count').notNull().default(0),
    firstSupportedAt: timestamp('first_supported_at').notNull(),
    lastSupportedAt: timestamp('last_supported_at').notNull(),
    createdAt: timestamp('created_at').notNull().defaultNow(),
    updatedAt: timestamp('updated_at').notNull().defaultNow(),
  },
  (table) => [
    index('sponsorship_merit_public_tier_first_idx').on(
      table.isPublic,
      table.highestTier,
      table.firstSupportedAt,
    ),
  ],
);

export const sponsorshipMeritRecords = pgTable(
  'wanjiedaoyou_sponsorship_merit_records',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    orderId: uuid('order_id').references(() => sponsorshipOrders.id, {
      onDelete: 'set null',
    }),
    cultivatorId: uuid('cultivator_id')
      .references(() => cultivators.id, { onDelete: 'cascade' })
      .notNull(),
    tier: varchar('tier', { length: 32 }).$type<SponsorshipTierId>().notNull(),
    source: varchar('source', { length: 32 }).notNull(),
    supportedAt: timestamp('supported_at').notNull(),
    mailId: uuid('mail_id').references(() => mails.id, {
      onDelete: 'set null',
    }),
    createdBy: uuid('created_by'),
    revokedAt: timestamp('revoked_at'),
    createdAt: timestamp('created_at').notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('sponsorship_merit_order_uidx').on(table.orderId),
    index('sponsorship_merit_cultivator_supported_idx').on(
      table.cultivatorId,
      table.supportedAt,
    ),
  ],
);

export const sponsorshipClaims = pgTable(
  'wanjiedaoyou_sponsorship_claims',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    orderId: uuid('order_id')
      .references(() => sponsorshipOrders.id, { onDelete: 'cascade' })
      .notNull(),
    codeHash: varchar('code_hash', { length: 64 }).notNull(),
    code: text('code').notNull(),
    publicListing: boolean('public_listing').notNull().default(true),
    version: integer('version').notNull().default(1),
    status: varchar('status', { length: 24 }).notNull().default('active'),
    expiresAt: timestamp('expires_at').notNull(),
    cultivatorId: uuid('cultivator_id').references(() => cultivators.id, {
      onDelete: 'set null',
    }),
    claimedAt: timestamp('claimed_at'),
    messageStatus: varchar('message_status', { length: 24 })
      .notNull()
      .default('pending'),
    messageAttempts: integer('message_attempts').notNull().default(0),
    lastMessageError: text('last_message_error'),
    createdAt: timestamp('created_at').notNull().defaultNow(),
    updatedAt: timestamp('updated_at').notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('sponsorship_claims_order_uidx').on(table.orderId),
    uniqueIndex('sponsorship_claims_code_hash_uidx').on(table.codeHash),
    index('sponsorship_claims_status_expires_idx').on(
      table.status,
      table.expiresAt,
    ),
  ],
);

export const sponsorshipAdminActions = pgTable(
  'wanjiedaoyou_sponsorship_admin_actions',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    adminUserId: uuid('admin_user_id').notNull(),
    action: varchar('action', { length: 64 }).notNull(),
    orderId: uuid('order_id').references(() => sponsorshipOrders.id, {
      onDelete: 'set null',
    }),
    metadata: jsonb('metadata').notNull().default({}),
    createdAt: timestamp('created_at').notNull().defaultNow(),
  },
  (table) => [
    index('sponsorship_admin_actions_admin_created_idx').on(
      table.adminUserId,
      table.createdAt,
    ),
    index('sponsorship_admin_actions_order_created_idx').on(
      table.orderId,
      table.createdAt,
    ),
  ],
);

export const sponsorshipProviderLinks = pgTable(
  'wanjiedaoyou_sponsorship_provider_links',
  {
    provider: varchar('provider', { length: 32 }).notNull(),
    providerUserId: varchar('provider_user_id', { length: 80 }).notNull(),
    cultivatorId: uuid('cultivator_id')
      .references(() => cultivators.id, { onDelete: 'cascade' })
      .notNull(),
    boundAt: timestamp('bound_at').notNull().defaultNow(),
    reboundBy: uuid('rebound_by'),
    updatedAt: timestamp('updated_at').notNull().defaultNow(),
  },
  (table) => [
    primaryKey({ columns: [table.provider, table.providerUserId] }),
    index('sponsorship_provider_links_cultivator_idx').on(table.cultivatorId),
  ],
);

export const sponsorshipSubscriptionTerms = pgTable(
  'wanjiedaoyou_sponsorship_subscription_terms',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    cultivatorId: uuid('cultivator_id').references(() => cultivators.id, {
      onDelete: 'set null',
    }),
    provider: varchar('provider', { length: 32 }).notNull(),
    providerUserId: varchar('provider_user_id', { length: 80 }).notNull(),
    planKey: varchar('plan_key', { length: 64 }).notNull(),
    level: integer('level').notNull(),
    afdianPlanId: varchar('afdian_plan_id', { length: 80 }).notNull(),
    startsAt: timestamp('starts_at').notNull(),
    endsAt: timestamp('ends_at'),
    provisional: boolean('provisional').notNull().default(false),
    lastSyncedAt: timestamp('last_synced_at'),
    sourceOrderId: uuid('source_order_id').references(
      () => sponsorshipOrders.id,
      {
        onDelete: 'set null',
      },
    ),
    createdAt: timestamp('created_at').notNull().defaultNow(),
    updatedAt: timestamp('updated_at').notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('sponsorship_terms_provider_user_plan_uidx').on(
      table.provider,
      table.providerUserId,
      table.afdianPlanId,
    ),
    index('sponsorship_terms_cultivator_idx').on(table.cultivatorId),
    index('sponsorship_terms_provider_user_idx').on(
      table.provider,
      table.providerUserId,
    ),
    index('sponsorship_terms_provisional_end_idx').on(
      table.provisional,
      table.endsAt,
    ),
  ],
);

export const sponsorshipDailyGrants = pgTable(
  'wanjiedaoyou_sponsorship_daily_grants',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    cultivatorId: uuid('cultivator_id').references(() => cultivators.id, {
      onDelete: 'set null',
    }),
    subscriptionTermId: uuid('subscription_term_id').references(
      () => sponsorshipSubscriptionTerms.id,
      { onDelete: 'restrict' },
    ),
    grantDate: date('grant_date', { mode: 'string' }).notNull(),
    planKey: varchar('plan_key', { length: 64 }).notNull(),
    level: integer('level').notNull(),
    mailId: uuid('mail_id').references(() => mails.id, {
      onDelete: 'set null',
    }),
    createdAt: timestamp('created_at').notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('sponsorship_daily_grants_cultivator_date_uidx').on(
      table.cultivatorId,
      table.grantDate,
    ),
    uniqueIndex('sponsorship_daily_grants_term_date_uidx').on(
      table.subscriptionTermId,
      table.grantDate,
    ),
  ],
);

export const itemLibrary = pgTable(
  'wanjiedaoyou_item_library',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    itemId: varchar('item_id', { length: 120 }).notNull(),
    type: varchar('type', { length: 20 }).notNull(), // Current authoring: material only; consumable/artifact are deprecated historical rows.
    status: varchar('status', { length: 20 }).notNull().default('published'),
    name: varchar('name', { length: 100 }).notNull(),
    description: text('description'),
    quality: varchar('quality', { length: 20 }),
    element: varchar('element', { length: 10 }),
    category: varchar('category', { length: 40 }),
    sampleKey: doublePrecision('sample_key').notNull().default(0),
    payload: jsonb('payload').$type<ItemLibraryPayload>().notNull(),
    editorConfig: jsonb('editor_config')
      .$type<ItemLibraryEditorConfig>()
      .notNull()
      .default({}),
    createdBy: uuid('created_by').notNull(),
    updatedBy: uuid('updated_by').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at')
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [
    uniqueIndex('item_library_item_id_unique').on(table.itemId),
    index('item_library_status_type_idx').on(table.status, table.type),
    index('item_library_material_sample_idx').on(
      table.type,
      table.status,
      table.category,
      table.quality,
      table.sampleKey,
    ),
    index('item_library_name_idx').on(table.name),
  ],
);

export const reputationShopItems = pgTable(
  'wanjiedaoyou_reputation_shop_items',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    itemLibraryItemId: varchar('item_library_item_id', { length: 120 })
      .references(() => itemLibrary.itemId),
    itemSnapshot: jsonb('item_snapshot').$type<Omit<ItemGrant, 'quantity'>>(),
    price: integer('price').notNull(),
    quantity: integer('quantity').notNull().default(1),
    perUserLimit: integer('per_user_limit'),
    status: varchar('status', { length: 20 }).notNull().default('active'),
    sortOrder: integer('sort_order').notNull().default(0),
    createdBy: uuid('created_by').notNull(),
    updatedBy: uuid('updated_by').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at')
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [
    index('reputation_shop_status_sort_idx').on(
      table.status,
      table.sortOrder,
      table.updatedAt,
    ),
  ],
);

export const sectShopItems = pgTable(
  'wanjiedaoyou_sect_shop_items',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    itemLibraryItemId: varchar('item_library_item_id', { length: 120 })
      .references(() => itemLibrary.itemId),
    itemSnapshot: jsonb('item_snapshot').$type<Omit<ItemGrant, 'quantity'>>(),
    price: integer('price').notNull(),
    quantity: integer('quantity').notNull().default(1),
    perUserLimit: integer('per_user_limit'),
    status: varchar('status', { length: 20 }).notNull().default('active'),
    sortOrder: integer('sort_order').notNull().default(0),
    createdBy: uuid('created_by').notNull(),
    updatedBy: uuid('updated_by').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at')
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [
    index('sect_shop_status_sort_idx').on(
      table.status,
      table.sortOrder,
      table.updatedAt,
    ),
  ],
);

export const sectShopPurchases = pgTable(
  'wanjiedaoyou_sect_shop_purchases',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    shopItemId: uuid('shop_item_id')
      .notNull()
      .references(() => sectShopItems.id, { onDelete: 'cascade' }),
    cultivatorId: uuid('cultivator_id')
      .notNull()
      .references(() => cultivators.id, { onDelete: 'cascade' }),
    membershipId: uuid('membership_id').references(() => sectMemberships.id, {
      onDelete: 'set null',
    }),
    itemLibraryItemId: varchar('item_library_item_id', {
      length: 120,
    }),
    quantity: integer('quantity').notNull(),
    contributionCost: integer('contribution_cost').notNull(),
    purchaseWeek: varchar('purchase_week', { length: 10 }).notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('sect_shop_purchases_cultivator_item_idx').on(
      table.cultivatorId,
      table.shopItemId,
    ),
    index('sect_shop_purchases_week_idx').on(
      table.cultivatorId,
      table.shopItemId,
      table.purchaseWeek,
    ),
    index('sect_shop_purchases_created_idx').on(table.createdAt),
  ],
);

export const reputationShopPurchases = pgTable(
  'wanjiedaoyou_reputation_shop_purchases',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    shopItemId: uuid('shop_item_id')
      .notNull()
      .references(() => reputationShopItems.id, { onDelete: 'cascade' }),
    cultivatorId: uuid('cultivator_id')
      .notNull()
      .references(() => cultivators.id, { onDelete: 'cascade' }),
    itemLibraryItemId: varchar('item_library_item_id', {
      length: 120,
    }),
    quantity: integer('quantity').notNull(),
    reputationCost: integer('reputation_cost').notNull(),
    purchaseWeek: varchar('purchase_week', { length: 10 }).notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('reputation_shop_purchases_cultivator_item_idx').on(
      table.cultivatorId,
      table.shopItemId,
    ),
    index('reputation_shop_purchases_week_idx').on(
      table.cultivatorId,
      table.shopItemId,
      table.purchaseWeek,
    ),
    index('reputation_shop_purchases_created_idx').on(table.createdAt),
  ],
);

// 单人副本历史记录表
export const dungeonHistories = pgTable(
  'wanjiedaoyou_dungeon_histories',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    cultivatorId: uuid('cultivator_id')
      .references(() => cultivators.id, { onDelete: 'cascade' })
      .notNull(),
    theme: varchar('theme', { length: 100 }).notNull(), // 副本主题
    result: jsonb('result').notNull(), // 副本结算结果 { ending_narrative, settlement: { reward_tier, potential_items, resource_loss } }
    log: text('log').notNull(), // 完整交互日志
    realGains: jsonb('real_gains'), // 实际发放的奖励 ResourceOperation[]
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('dungeon_histories_cultivator_created_idx').on(
      table.cultivatorId,
      table.createdAt,
    ),
  ],
);

// 进行中副本权威状态表
export const dungeonRuns = pgTable(
  'wanjiedaoyou_dungeon_runs',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    cultivatorId: uuid('cultivator_id')
      .references(() => cultivators.id, { onDelete: 'cascade' })
      .notNull(),
    mapNodeId: varchar('map_node_id', { length: 100 }).notNull(),
    status: varchar('status', { length: 30 }).notNull().default('EXPLORING'),
    currentRound: integer('current_round').notNull().default(1),
    maxRounds: integer('max_rounds').notNull().default(5),
    dangerScore: integer('danger_score').notNull().default(10),
    runState: jsonb('run_state').notNull(),
    costLedger: jsonb('cost_ledger').notNull().default([]),
    gainLedger: jsonb('gain_ledger').notNull().default([]),
    pendingAction: jsonb('pending_action'),
    activeBattleId: uuid('active_battle_id'),
    battlePayload: jsonb('battle_payload'),
    version: integer('version').notNull().default(1),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at')
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
    endedAt: timestamp('ended_at'),
  },
  (table) => [
    index('dungeon_runs_cultivator_status_updated_idx').on(
      table.cultivatorId,
      table.status,
      table.updatedAt,
    ),
    index('dungeon_runs_status_updated_idx').on(table.status, table.updatedAt),
    index('dungeon_runs_unfinished_cultivator_idx')
      .on(table.cultivatorId)
      .where(sql`${table.status} <> 'FINISHED'`),
    index('dungeon_runs_open_cultivator_updated_idx')
      .on(table.cultivatorId, table.updatedAt)
      .where(sql`${table.endedAt} IS NULL`),
  ],
);

// 解谜副本全服剧本库：开局只从这里选本，案卷含真相，仅服务端读取。
export const dungeonScenarios = pgTable(
  'wanjiedaoyou_dungeon_scenarios',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    mapNodeId: varchar('map_node_id', { length: 100 }).notNull(),
    templateId: varchar('template_id', { length: 60 }).notNull(),
    title: varchar('title', { length: 60 }).notNull(),
    caseFile: jsonb('case_file').$type<MysteryCaseFile>().notNull(),
    source: varchar('source', { length: 20 })
      .$type<'generated' | 'seed'>()
      .notNull(),
    generatorVersion: integer('generator_version').notNull(),
    status: varchar('status', { length: 20 })
      .$type<'active' | 'retired'>()
      .notNull()
      .default('active'),
    reviewIssueCount: integer('review_issue_count').notNull().default(0),
    generation: jsonb('generation').$type<Record<string, unknown>>(),
    playCount: integer('play_count').notNull().default(0),
    completionCount: integer('completion_count').notNull().default(0),
    scoreSum: integer('score_sum').notNull().default(0),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    retiredAt: timestamp('retired_at'),
  },
  (table) => [
    index('dungeon_scenarios_slot_status_idx').on(
      table.mapNodeId,
      table.templateId,
      table.status,
    ),
  ],
);

// 角色玩过哪些剧本；开局即写入，结案时更新是否看过真相与最好成绩。
export const dungeonScenarioPlays = pgTable(
  'wanjiedaoyou_dungeon_scenario_plays',
  {
    cultivatorId: uuid('cultivator_id')
      .references(() => cultivators.id, { onDelete: 'cascade' })
      .notNull(),
    scenarioId: uuid('scenario_id')
      .references(() => dungeonScenarios.id, { onDelete: 'cascade' })
      .notNull(),
    mapNodeId: varchar('map_node_id', { length: 100 }).notNull(),
    templateId: varchar('template_id', { length: 60 }).notNull(),
    playCount: integer('play_count').notNull().default(1),
    completed: boolean('completed').notNull().default(false),
    bestTotal: integer('best_total'),
    firstPlayedAt: timestamp('first_played_at').defaultNow().notNull(),
    lastPlayedAt: timestamp('last_played_at').defaultNow().notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.cultivatorId, table.scenarioId] }),
    index('dungeon_scenario_plays_cultivator_node_idx').on(
      table.cultivatorId,
      table.mapNodeId,
    ),
  ],
);

// 剧本生成任务，表即队列；同一槽同时只允许一个待生成任务。
export const dungeonScenarioJobs = pgTable(
  'wanjiedaoyou_dungeon_scenario_jobs',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    mapNodeId: varchar('map_node_id', { length: 100 }).notNull(),
    templateId: varchar('template_id', { length: 60 }).notNull(),
    status: varchar('status', { length: 20 })
      .$type<'queued' | 'running' | 'succeeded' | 'failed'>()
      .notNull()
      .default('queued'),
    reason: varchar('reason', { length: 20 })
      .$type<'exhausted' | 'low_stock' | 'cold_start' | 'warmup' | 'admin'>()
      .notNull(),
    requestedBy: uuid('requested_by'),
    attempts: integer('attempts').notNull().default(0),
    error: text('error'),
    scenarioId: uuid('scenario_id'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    startedAt: timestamp('started_at'),
    finishedAt: timestamp('finished_at'),
  },
  (table) => [
    index('dungeon_scenario_jobs_status_created_idx').on(
      table.status,
      table.createdAt,
    ),
    index('dungeon_scenario_jobs_slot_finished_idx').on(
      table.mapNodeId,
      table.templateId,
      table.status,
      table.finishedAt,
    ),
  ],
);

// 拍卖行表
export const auctionListings = pgTable(
  'wanjiedaoyou_auction_listings',
  {
    id: uuid('id').primaryKey().defaultRandom(),

    // 卖家信息
    sellerId: uuid('seller_id')
      .references(() => cultivators.id, { onDelete: 'cascade' })
      .notNull(),
    sellerName: varchar('seller_name', { length: 100 }).notNull(), // 冗余存储，方便展示

    // 物品信息
    itemType: varchar('item_type', { length: 20 }).notNull(), // ItemDefinition.kind 或 beast
    itemId: uuid('item_id').notNull(), // 原资产ID；灵兽交付保留此身份
    itemName: varchar('item_name', { length: 200 }).notNull().default(''),
    itemQuality: varchar('item_quality', { length: 20 }).notNull().default(''),
    itemCategory: varchar('item_category', { length: 50 })
      .notNull()
      .default(''),

    // 物品快照（完整数据，保证下架后仍能展示）
    itemSnapshot: jsonb('item_snapshot').notNull(),

    // 价格与状态
    price: integer('price').notNull(), // 单件一口价（灵石）
    initialQuantity: integer('initial_quantity').notNull().default(1),
    remainingQuantity: integer('remaining_quantity').notNull().default(1),
    status: varchar('status', { length: 20 }).notNull().default('active'), // active | sold | expired | cancelled
    visibility: varchar('visibility', { length: 20 })
      .notNull()
      .default('public'), // public | private
    targetCultivatorId: uuid('target_cultivator_id').references(
      () => cultivators.id,
      { onDelete: 'set null' },
    ),
    targetCultivatorName: varchar('target_cultivator_name', { length: 100 }),

    // 时间戳
    createdAt: timestamp('created_at').defaultNow().notNull(),
    expiresAt: timestamp('expires_at').notNull(), // 上架时间 + 48小时
    soldAt: timestamp('sold_at'), // 售出时间
  },
  (table) => [
    // 复合索引：用于筛选 active 并处理过期扫描
    index('auction_status_expires_created_idx').on(
      table.status,
      table.expiresAt,
      table.createdAt,
    ),
    // 复合索引：用于校验寄售位数量
    index('auction_seller_status_idx').on(table.sellerId, table.status),
    // 复合索引：用于 active 列表按价格排序/过滤
    index('auction_status_expires_price_idx').on(
      table.status,
      table.expiresAt,
      table.price,
    ),
    index('auction_status_type_expires_created_idx').on(
      table.status,
      table.itemType,
      table.expiresAt,
      table.createdAt,
    ),
    // 复合索引：用于 active 列表按类型筛选
    index('auction_status_expires_item_type_idx').on(
      table.status,
      table.expiresAt,
      table.itemType,
    ),
    index('auction_status_type_category_expires_created_idx').on(
      table.status,
      table.itemType,
      table.itemCategory,
      table.expiresAt,
      table.createdAt,
    ),
    index('auction_status_type_quality_expires_created_idx').on(
      table.status,
      table.itemType,
      table.itemQuality,
      table.expiresAt,
      table.createdAt,
    ),
    index('auction_status_item_name_expires_created_idx').on(
      table.status,
      table.itemName,
      table.expiresAt,
      table.createdAt,
    ),
    index('auction_status_seller_name_expires_created_idx').on(
      table.status,
      table.sellerName,
      table.expiresAt,
      table.createdAt,
    ),
    index('auction_visibility_target_status_idx').on(
      table.visibility,
      table.targetCultivatorId,
      table.status,
    ),
  ],
);

// 拍卖行收购单表：买家冻结灵石，卖家从背包供货
export const auctionBuyOrders = pgTable(
  'wanjiedaoyou_auction_buy_orders',
  {
    id: uuid('id').primaryKey().defaultRandom(),

    // 1 为旧定向供货订单，2 由新版撮合入口显式写入。
    bookVersion: integer('book_version').notNull().default(1),
    priority: bigserial('priority', { mode: 'number' }).notNull(),

    buyerId: uuid('buyer_id')
      .references(() => cultivators.id, { onDelete: 'cascade' })
      .notNull(),
    buyerName: varchar('buyer_name', { length: 100 }).notNull(),

    // 收购目标：精确堆叠，或材料品质／类型／五行条件
    targetMode: varchar('target_mode', { length: 20 })
      .notNull()
      .default('exact'), // exact | condition
    itemType: varchar('item_type', { length: 20 }).notNull(),
    itemName: varchar('item_name', { length: 200 }).notNull().default(''),
    itemQuality: varchar('item_quality', { length: 20 }).notNull().default(''),
    itemCategory: varchar('item_category', { length: 50 })
      .notNull()
      .default(''),
    targetDefinitionId: varchar('target_definition_id', {
      length: 160,
    }).notNull(),
    targetStackKey: varchar('target_stack_key', { length: 200 }),
    targetSnapshot: jsonb('target_snapshot'),
    targetConditions: jsonb('target_conditions'),

    // 价格与数量；冻结额可由剩余数量 × 单价推导
    price: integer('price').notNull(),
    initialQuantity: integer('initial_quantity').notNull(),
    remainingQuantity: integer('remaining_quantity').notNull(),
    status: varchar('status', { length: 20 }).notNull().default('active'), // active | filled | expired | cancelled

    createdAt: timestamp('created_at').defaultNow().notNull(),
    expiresAt: timestamp('expires_at').notNull(),
    filledAt: timestamp('filled_at'),
  },
  (table) => [
    index('auction_buy_order_exact_match_idx')
      .on(
        table.bookVersion,
        table.status,
        table.targetDefinitionId,
        table.targetStackKey,
        table.price.desc(),
        table.priority,
      )
      .where(sql`${table.targetMode} = 'exact'`),
    index('auction_buy_order_condition_match_idx')
      .on(
        table.bookVersion,
        table.status,
        table.itemQuality,
        table.price.desc(),
        table.priority,
      )
      .where(sql`${table.targetMode} = 'condition'`),
    index('auction_buy_order_status_expires_price_idx').on(
      table.status,
      table.expiresAt,
      table.price,
    ),
    index('auction_buy_order_status_expires_created_idx').on(
      table.status,
      table.expiresAt,
      table.createdAt,
    ),
    index('auction_buy_order_status_type_expires_created_idx').on(
      table.status,
      table.itemType,
      table.expiresAt,
      table.createdAt,
    ),
    index('auction_buy_order_status_name_expires_created_idx').on(
      table.status,
      table.itemName,
      table.expiresAt,
      table.createdAt,
    ),
    index('auction_buy_order_buyer_status_idx').on(
      table.buyerId,
      table.status,
    ),
  ],
);

// 成交明细保留双方和实物快照，角色删除后仍可复核市场交易。
export const auctionBuyOrderFills = pgTable(
  'wanjiedaoyou_auction_buy_order_fills',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    requestId: uuid('request_id').notNull(),
    buyOrderId: uuid('buy_order_id').notNull(),
    buyerId: uuid('buyer_id').notNull(),
    sellerId: uuid('seller_id').notNull(),
    item: jsonb('item').$type<ItemGrant>().notNull(),
    unitPrice: integer('unit_price').notNull(),
    feeAmount: integer('fee_amount').notNull(),
    sellerAmount: integer('seller_amount').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('auction_buy_order_fill_request_idx').on(
      table.sellerId,
      table.requestId,
      table.buyOrderId,
    ),
    index('auction_buy_order_fill_order_idx').on(table.buyOrderId),
    index('auction_buy_order_fill_time_idx').on(table.createdAt),
  ],
);

// 用户反馈表
export const feedbacks = pgTable(
  'wanjiedaoyou_feedbacks',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id').notNull(),
    cultivatorId: uuid('cultivator_id').references(() => cultivators.id, {
      onDelete: 'set null',
    }),
    type: varchar('type', { length: 20 }).notNull(), // bug | feature | balance | other
    content: text('content').notNull(),
    status: varchar('status', { length: 20 }).notNull().default('pending'), // pending | processing | resolved | closed
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at')
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [
    index('feedback_user_created_at_idx').on(table.userId, table.createdAt),
    index('feedback_status_type_created_at_idx').on(
      table.status,
      table.type,
      table.createdAt,
    ),
  ],
);

/** @deprecated 旧造物存档；仅供旧藏宝库及法宝、功法兑换。当前道装和功法使用独立 V6 模型。保留表结构。 */
export const creationProducts = pgTable(
  'wanjiedaoyou_creation_products',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    cultivatorId: uuid('cultivator_id')
      .references(() => cultivators.id, { onDelete: 'cascade' })
      .notNull(),
    productType: varchar('product_type', { length: 20 }).notNull(), // skill | artifact | gongfa
    name: varchar('name', { length: 100 }).notNull(),
    description: text('description'),
    element: varchar('element', { length: 10 }), // 主元素，从 abilityTags 提取
    quality: varchar('quality', { length: 20 }), // 品质等级，从 balanceMetrics 推算
    slot: varchar('slot', { length: 20 }), // 仅 artifact: weapon | armor | accessory
    score: integer('score').notNull().default(0), // 排行榜评分
    isEquipped: boolean('is_equipped').notNull().default(false), // 三类产物通用生效态；法宝表示装备状态
    productModel: jsonb('product_model').notNull(), // 完整 CreationProductModel 快照
    createdAt: timestamp('created_at').defaultNow(),
    updatedAt: timestamp('updated_at')
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (table) => [
    index('creation_products_cultivator_type_idx').on(
      table.cultivatorId,
      table.productType,
    ),
    index('creation_products_type_score_idx').on(
      table.productType,
      table.score,
    ),
    index('creation_products_equipped_idx').on(
      table.cultivatorId,
      table.isEquipped,
    ),
  ],
);

/** 一名角色只保留最近一次寻觅；扣费与替换结果在同一事务中提交。 */
export const wildSearches = pgTable('wanjiedaoyou_wild_searches', {
  cultivatorId: uuid('cultivator_id').primaryKey().references(() => cultivators.id, { onDelete: 'cascade' }),
  encounter: jsonb('encounter').$type<WildEncounter>().notNull(),
  // 开战意图先持久化，再发布 Redis 战局；中断后可原样重试，不能重抽或重复创建。
  preparedBattle: jsonb('prepared_battle').$type<WildRuntime>(),
  updatedAt: timestamp('updated_at').notNull().defaultNow(),
});

// 每角色只保留最近一次求签；新的一天仅覆盖已发奖的记录。
export const dailyDivinations = pgTable('wanjiedaoyou_daily_divinations', {
  // 逻辑关联角色；归属校验和删除清理由应用层负责，不创建数据库外键。
  cultivatorId: uuid('cultivator_id').primaryKey(),
  drawId: uuid('draw_id').notNull(),
  dayKey: varchar('day_key', { length: 10 }).notNull(),
  direction: varchar('direction', { length: 24 }).$type<DivinationDirection>().notNull(),
  dice: jsonb('dice').$type<DivinationDice>().notNull(),
  omenId: varchar('omen_id', { length: 32 }).notNull(),
  generationId: uuid('generation_id'),
  interpretation: text('interpretation'),
  fallback: boolean('fallback').notNull().default(false),
  rewardGrantedAt: timestamp('reward_granted_at'),
  updatedAt: timestamp('updated_at').notNull().defaultNow(),
});

// One current receipt per character; one immutable configuration per calendar week.
export const towerRewardStates = pgTable('wanjiedaoyou_tower_reward_states', {
  cultivatorId: uuid('cultivator_id')
    .primaryKey()
    .references(() => cultivators.id, { onDelete: 'cascade' }),
  seasonKey: varchar('season_key', { length: 40 }).notNull(),
  claims: jsonb('claims').$type<TowerClaims>().notNull().default({}),
  updatedAt: timestamp('updated_at').notNull().defaultNow(),
});
export const towerWeeks = pgTable('wanjiedaoyou_tower_weeks', {
  seasonKey: varchar('season_key', { length: 40 }).primaryKey(),
  schemaVersion: integer('schema_version').notNull(),
  contentVersion: varchar('content_version', { length: 60 }).notNull(),
  generatorVersion: varchar('generator_version', { length: 60 }).notNull(),
  config: jsonb('config').$type<StoredTowerWeek>().notNull(),
  createdAt: timestamp('created_at').notNull().defaultNow(),
});

/** @deprecated 随机上品传承灵印的旧销量表，保留供旧版本使用。新交易统一记入 wandererItemSales。 */
export const wandererBookSales = pgTable(
  'wanjiedaoyou_wanderer_book_sales',
  {
    windowId: varchar('window_id', { length: 40 }).primaryKey(),
    sales: integer('sales').notNull().default(0),
    updatedAt: timestamp('updated_at').notNull().defaultNow(),
  },
  (table) => [
    check('wanderer_book_sales_count_check', sql`${table.sales} >= 0`),
  ],
);

export const wandererItemSales = pgTable(
  'wanjiedaoyou_wanderer_item_sales',
  {
    windowId: varchar('window_id', { length: 40 }).notNull(),
    productId: varchar('product_id', { length: 160 }).notNull(),
    sales: integer('sales').notNull().default(0),
    updatedAt: timestamp('updated_at').notNull().defaultNow(),
  },
  (table) => [
    primaryKey({ columns: [table.windowId, table.productId] }),
    check('wanderer_item_sales_count_check', sql`${table.sales} >= 0`),
  ],
);

type SocialRequestStatus =
  'pending' | 'accepted' | 'rejected' | 'cancelled' | 'expired';

// Social identities survive character deletion. Account erasure anonymizes them explicitly.
export const socialAccounts = pgTable('wanjiedaoyou_social_accounts', {
  userId: uuid('user_id').primaryKey(),
  createdAt: timestamp('created_at', { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const friendRequests = pgTable(
  'wanjiedaoyou_friend_requests',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    pairKey: varchar('pair_key', { length: 80 }).notNull(),
    requesterCultivatorId: uuid('requester_cultivator_id').notNull(),
    recipientCultivatorId: uuid('recipient_cultivator_id').notNull(),
    requesterUserId: uuid('requester_user_id').notNull(),
    recipientUserId: uuid('recipient_user_id').notNull(),
    status: varchar('status', { length: 16 })
      .$type<SocialRequestStatus>()
      .notNull()
      .default('pending'),
    requestId: uuid('request_id').notNull(),
    revision: integer('revision').notNull().default(0),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  },
  (t) => [
    uniqueIndex('friend_requests_pending_pair_uidx')
      .on(t.pairKey)
      .where(sql`${t.status} = 'pending'`),
    uniqueIndex('friend_requests_request_uidx').on(
      t.requesterUserId,
      t.requestId,
    ),
    index('friend_requests_recipient_idx').on(
      t.recipientUserId,
      t.status,
      t.expiresAt,
    ),
    index('friend_requests_requester_idx').on(t.requesterUserId, t.createdAt),
  ],
);

export const socialBlocks = pgTable(
  'wanjiedaoyou_social_blocks',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id').notNull(),
    blockedUserId: uuid('blocked_user_id').notNull(),
    targetName: varchar('target_name', { length: 100 }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [uniqueIndex('social_blocks_pair_uidx').on(t.userId, t.blockedUserId)],
);

export const directConversations = pgTable(
  'wanjiedaoyou_direct_conversations',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    pairKey: varchar('pair_key', { length: 80 }).notNull().unique(),
    lastSequence: bigint('last_sequence', { mode: 'number' })
      .notNull()
      .default(0),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
);

export const directConversationMembers = pgTable(
  'wanjiedaoyou_direct_conversation_members',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    conversationId: uuid('conversation_id')
      .notNull()
      .references(() => directConversations.id, { onDelete: 'cascade' }),
    userId: uuid('user_id'),
    originalCultivatorId: uuid('original_cultivator_id'),
    name: varchar('name', { length: 100 }).notNull(),
    lastReadSequence: bigint('last_read_sequence', { mode: 'number' })
      .notNull()
      .default(0),
  },
  (t) => [
    uniqueIndex('direct_members_character_uidx').on(
      t.conversationId,
      t.originalCultivatorId,
    ),
    index('direct_members_user_idx').on(t.userId, t.conversationId),
  ],
);

export const directMessages = pgTable(
  'wanjiedaoyou_direct_messages',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    conversationId: uuid('conversation_id')
      .notNull()
      .references(() => directConversations.id, { onDelete: 'cascade' }),
    senderMemberId: uuid('sender_member_id')
      .notNull()
      .references(() => directConversationMembers.id),
    senderName: varchar('sender_name', { length: 100 }).notNull(),
    sequence: bigint('sequence', { mode: 'number' }).notNull(),
    textContent: text('text_content'),
    ext: jsonb('ext').$type<DirectMessageExt>(),
    clientMessageId: uuid('client_message_id').notNull(),
    requestFingerprint: varchar('request_fingerprint', {
      length: 64,
    }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
    expiredAt: timestamp('expired_at', { withTimezone: true }),
  },
  (t) => [
    uniqueIndex('direct_messages_sequence_uidx').on(
      t.conversationId,
      t.sequence,
    ),
    uniqueIndex('direct_messages_request_uidx').on(
      t.senderMemberId,
      t.clientMessageId,
    ),
    index('direct_messages_created_idx').on(t.createdAt),
  ],
);

export const mentorshipProfiles = pgTable('wanjiedaoyou_mentorship_profiles', {
  userId: uuid('user_id').primaryKey(),
  cultivatorId: uuid('cultivator_id'),
  open: boolean('open').notNull().default(false),
  directions: text('directions')
    .array()
    .notNull()
    .default(sql`'{}'::text[]`),
  availableTimes: text('available_times').notNull().default(''),
  introduction: text('introduction').notNull().default(''),
  revision: integer('revision').notNull().default(0),
  updatedAt: timestamp('updated_at', { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const mentorshipRequests = pgTable(
  'wanjiedaoyou_mentorship_requests',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    mentorUserId: uuid('mentor_user_id').notNull(),
    discipleUserId: uuid('disciple_user_id').notNull(),
    mentorCultivatorId: uuid('mentor_cultivator_id').notNull(),
    discipleCultivatorId: uuid('disciple_cultivator_id').notNull(),
    initiatorUserId: uuid('initiator_user_id').notNull(),
    requestId: uuid('request_id').notNull(),
    status: varchar('status', { length: 16 })
      .$type<SocialRequestStatus>()
      .notNull()
      .default('pending'),
    revision: integer('revision').notNull().default(0),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    uniqueIndex('mentorship_requests_pending_uidx')
      .on(t.mentorCultivatorId, t.discipleCultivatorId)
      .where(sql`${t.status} = 'pending'`),
    uniqueIndex('mentorship_requests_request_uidx').on(
      t.initiatorUserId,
      t.requestId,
    ),
    index('mentorship_requests_disciple_idx').on(t.discipleUserId, t.status),
    index('mentorship_requests_mentor_idx').on(t.mentorUserId, t.status),
  ],
);

export const mentorshipRelations = pgTable(
  'wanjiedaoyou_mentorship_relations',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    mentorUserId: uuid('mentor_user_id').notNull(),
    discipleUserId: uuid('disciple_user_id').notNull(),
    mentorCultivatorId: uuid('mentor_cultivator_id'),
    discipleCultivatorId: uuid('disciple_cultivator_id'),
    mentorOriginalCultivatorId: uuid('mentor_original_cultivator_id').notNull(),
    discipleOriginalCultivatorId: uuid(
      'disciple_original_cultivator_id',
    ).notNull(),
    mentorName: varchar('mentor_name', { length: 100 }).notNull(),
    discipleName: varchar('disciple_name', { length: 100 }).notNull(),
    status: varchar('status', { length: 16 })
      .$type<'active' | 'graduated' | 'dissolved'>()
      .notNull()
      .default('active'),
    mentorSeat: integer('mentor_seat').notNull(),
    revision: integer('revision').notNull().default(0),
    // Retired guidance watermarks remain only for historical data compatibility.
    guidanceSequence: bigint('guidance_sequence', { mode: 'number' })
      .notNull()
      .default(0),
    apprenticeSeenGuidanceSequence: bigint(
      'apprentice_seen_guidance_sequence',
      { mode: 'number' },
    )
      .notNull()
      .default(0),
    startedAt: timestamp('started_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
    endedAt: timestamp('ended_at', { withTimezone: true }),
    endReason: text('end_reason'),
    graduationRewardedAt: timestamp('graduation_rewarded_at', { withTimezone: true }),
    mentorReputationReward: integer('mentor_reputation_reward'),
    discipleReputationReward: integer('disciple_reputation_reward'),
  },
  (t) => [
    uniqueIndex('mentorship_active_disciple_uidx')
      .on(t.discipleUserId)
      .where(sql`${t.status} = 'active'`),
    uniqueIndex('mentorship_active_seat_uidx')
      .on(t.mentorUserId, t.mentorSeat)
      .where(sql`${t.status} = 'active'`),
    check('mentorship_seat_check', sql`${t.mentorSeat} in (1, 2)`),
    index('mentorship_relations_mentor_idx').on(t.mentorUserId, t.startedAt),
    index('mentorship_relations_disciple_idx').on(
      t.discipleUserId,
      t.startedAt,
    ),
  ],
);

export const mentorshipAccountStates = pgTable(
  'wanjiedaoyou_mentorship_account_states',
  {
    userId: uuid('user_id').primaryKey(),
    firstMentorUserId: uuid('first_mentor_user_id'),
    firstMentorCultivatorId: uuid('first_mentor_cultivator_id'),
    firstBoundAt: timestamp('first_bound_at', { withTimezone: true }),
    // Retired one-time cultivation supply; new graduations award reputation.
    supplyClaimedAt: timestamp('supply_claimed_at', { withTimezone: true }),
    supplyCultivatorId: uuid('supply_cultivator_id'),
    revision: integer('revision').notNull().default(0),
  },
);

/** Retired guidance archive, retained for account-erasure cleanup only. */
export const mentorshipGuidance = pgTable(
  'wanjiedaoyou_mentorship_guidance',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    relationId: uuid('relation_id')
      .notNull()
      .references(() => mentorshipRelations.id),
    mentorUserId: uuid('mentor_user_id').notNull(),
    discipleUserId: uuid('disciple_user_id').notNull(),
    milestoneKey: varchar('milestone_key', { length: 32 }).notNull(),
    content: text('content').notNull(),
    baselineValue: integer('baseline_value').notNull(),
    sequence: bigint('sequence', { mode: 'number' }).notNull(),
    creditedAt: timestamp('credited_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    uniqueIndex('mentorship_guidance_sequence_uidx').on(
      t.relationId,
      t.sequence,
    ),
    index('mentorship_guidance_relation_idx').on(t.relationId, t.createdAt),
  ],
);

export const achievementUnlocks = pgTable(
  'wanjiedaoyou_achievement_unlocks',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    cultivatorId: uuid('cultivator_id').notNull().references(() => cultivators.id, { onDelete: 'cascade' }),
    achievementId: varchar('achievement_id', { length: 160 }).notNull(),
    sourceKey: varchar('source_key', { length: 200 }).notNull(),
    metadata: jsonb('metadata').$type<Record<string, unknown>>().notNull().default({}),
    unlockedAt: timestamp('unlocked_at', { withTimezone: true }).notNull().defaultNow(),
    rewardClaimedAt: timestamp('reward_claimed_at', { withTimezone: true }),
    claimedReputation: integer('claimed_reputation'),
  },
  (t) => [
    uniqueIndex('achievement_unlocks_character_definition_uidx').on(t.cultivatorId, t.achievementId),
    index('achievement_unlocks_character_time_idx').on(t.cultivatorId, t.unlockedAt),
    check('achievement_unlocks_reward_valid', sql`(${t.rewardClaimedAt} is null and ${t.claimedReputation} is null) or (${t.rewardClaimedAt} is not null and ${t.claimedReputation} is not null and ${t.claimedReputation} between 5 and 80)`),
  ],
);

export const achievementMetrics = pgTable(
  'wanjiedaoyou_achievement_metrics',
  {
    cultivatorId: uuid('cultivator_id').notNull().references(() => cultivators.id, { onDelete: 'cascade' }),
    metric: varchar('metric', { length: 160 }).notNull(),
    value: integer('value').notNull().default(0),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.cultivatorId, t.metric] }),
    check('achievement_metrics_value_valid', sql`${t.value} >= 0`),
  ],
);


export const alchemyContestRounds = pgTable('wanjiedaoyou_alchemy_contest_rounds', {
  week: date('week').primaryKey(),
  closesAt: timestamp('closes_at', { withTimezone: true }).notNull(),
  paper: jsonb('paper').$type<ContestPaper>().notNull(),
  reserve: jsonb('reserve').$type<ContestPaper>(),
  rewardPool: jsonb('reward_pool').$type<{ version: 1; materials: ItemGrant[] }>().notNull(),
  announcedAt: timestamp('announced_at', { withTimezone: true }),
  settledAt: timestamp('settled_at', { withTimezone: true }),
}, (table) => [
  index('alchemy_contest_round_settlement_idx').on(table.closesAt).where(sql`${table.settledAt} is null`),
]);

export const alchemyContestEntries = pgTable('wanjiedaoyou_alchemy_contest_entries', {
  week: date('week').notNull().references(() => alchemyContestRounds.week),
  userId: uuid('user_id').notNull(),
  cultivatorId: uuid('cultivator_id').notNull(),
  name: text('name').notNull(),
  startedAt: timestamp('started_at', { withTimezone: true }).notNull(),
  finishedAt: timestamp('finished_at', { withTimezone: true }),
  attempts: jsonb('attempts').$type<(ContestAttempt & { requestId: string })[]>().notNull().default([]),
  standing: jsonb('standing').$type<ContestStandingDetail>(),
  rank: integer('rank'),
  reward: jsonb('reward').$type<{ reputation: number }>(),
  completionReward: jsonb('completion_reward').$type<ContestCompletionReward>(),
  mailedAt: timestamp('mailed_at', { withTimezone: true }),
}, (table) => [
  primaryKey({ columns: [table.week, table.userId] }),
  index('alchemy_contest_rank_idx').on(table.week, table.rank),
  index('alchemy_contest_mail_idx').on(table.week).where(sql`${table.reward} is not null and ${table.mailedAt} is null`),
]);


export function baixiaoSearchPrompt(question: SQLWrapper) {
  return sql`regexp_replace(lower(normalize(${question}->>'prompt', NFKC)), '[[:punct:][:space:]]', '', 'g')`;
}

export const baixiaoQuestions = pgTable('wanjiedaoyou_baixiao_questions', {
  id: uuid('id').primaryKey().defaultRandom(),
  knowledgeKey: text('knowledge_key').notNull(),
  question: jsonb('question').$type<BaixiaoQuestionData>().notNull(),
  sampleKey: doublePrecision('sample_key').notNull().default(sql`random()`),
  status: text('status').$type<BaixiaoQuestionStatus>().notNull().default('published'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  check('baixiao_question_status_valid', sql`${table.status} in ('published', 'retired')`),
  uniqueIndex('baixiao_published_knowledge_idx').on(table.knowledgeKey).where(sql`${table.status} = 'published'`),
  index('baixiao_published_sample_idx').on(
    sql`(${table.question}->>'category')`,
    sql`(${table.question}->>'difficulty')`,
    sql`(${table.question}->>'kind')`,
    table.sampleKey,
    table.id,
  ).where(sql`${table.status} = 'published'`),
  index('baixiao_question_prompt_search_idx').using(
    'gin',
    sql`(${baixiaoSearchPrompt(table.question)}) gin_trgm_ops`,
  ),
]);

export const baixiaoRounds = pgTable('wanjiedaoyou_baixiao_rounds', {
  week: date('week').primaryKey(),
  closesAt: timestamp('closes_at', { withTimezone: true }).notNull(),
  questionIds: uuid('question_ids').array().notNull().default(sql`'{}'::uuid[]`),
  materials: jsonb('materials').$type<ItemGrant[]>().notNull(),
  announcedAt: timestamp('announced_at', { withTimezone: true }),
  settledAt: timestamp('settled_at', { withTimezone: true }),
}, (table) => [
  index('baixiao_round_settlement_idx').on(table.closesAt).where(sql`${table.settledAt} is null`),
]);

export const baixiaoEntries = pgTable('wanjiedaoyou_baixiao_entries', {
  week: date('week').notNull().references(() => baixiaoRounds.week),
  userId: uuid('user_id').notNull(),
  cultivatorId: uuid('cultivator_id').notNull(),
  name: text('name').notNull(),
  title: text('title'),
  gender: text('gender'),
  realm: text('realm').$type<RealmType>().notNull(),
  endsAt: timestamp('ends_at', { withTimezone: true }).notNull(),
  issuedAt: timestamp('issued_at', { withTimezone: true }),
  challengeId: uuid('challenge_id'),
  paper: jsonb('paper').$type<BaixiaoPaperSlot[]>().notNull(),
  answers: jsonb('answers').$type<BaixiaoAnswer[]>().notNull().default([]),
  focusPenalties: integer('focus_penalties').notNull().default(0),
  status: text('status').$type<BaixiaoFinish>(),
  budget: jsonb('budget').$type<BaixiaoResources>().notNull(),
  earned: jsonb('earned').$type<BaixiaoResources>().notNull(),
  score: jsonb('score').$type<BaixiaoScore>(),
  rank: integer('rank'),
  reward: jsonb('reward').$type<BaixiaoReward>(),
}, (table) => [
  primaryKey({ columns: [table.week, table.userId] }),
  check('baixiao_entry_status_valid', sql`${table.status} in ('cleared', 'eliminated', 'expired')`),
  index('baixiao_entry_rank_idx').on(table.week, table.rank),
]);


export const invasionWeeks = pgTable('wanjiedaoyou_invasion_weeks', {
  week: date('week').primaryKey(),
  closesAt: timestamp('closes_at', { withTimezone: true }).notNull(),
  enemyContentRevision: text('enemy_content_revision'),
  materials: jsonb('materials').$type<ItemGrant[]>().notNull(),
  announcedAt: timestamp('announced_at', { withTimezone: true }),
  publishedAt: timestamp('published_at', { withTimezone: true }),
});

export const invasionRuns = pgTable('wanjiedaoyou_invasion_runs', {
  id: uuid('id').primaryKey().defaultRandom(),
  week: date('week').notNull().references(() => invasionWeeks.week),
  partyId: uuid('party_id').notNull(),
  partyRevision: integer('party_revision').notNull(),
  leaderId: uuid('leader_id').notNull(),
  realm: text('realm').$type<RealmType>().notNull(),
  members: jsonb('members').$type<InvasionMember[]>().notNull(),
  phase: text('phase').$type<Exclude<InvasionPhase, 'assembling'>>().notNull(),
  wave: integer('wave').notNull(),
  startedAt: bigint('started_at', { mode: 'number' }).notNull(),
  dueAt: bigint('due_at', { mode: 'number' }),
  battleId: uuid('battle_id'),
  launchId: uuid('launch_id').notNull(),
  ready: uuid('ready').array().notNull().default(sql`'{}'::uuid[]`),
  playerFormation: jsonb('player_formation').$type<FormationSnapshot>(),
  selectedCards: jsonb('selected_cards').$type<Record<string, InvasionCard>>().notNull().default({}),
}, (table) => [
  index('invasion_runs_due_idx').on(table.dueAt).where(sql`${table.dueAt} is not null`),
  index('invasion_runs_week_phase_idx').on(table.week, table.phase),
  check('invasion_runs_phase_valid', sql`${table.phase} in ('launching', 'battle', 'rest', 'finished')`),
  check('invasion_runs_wave_valid', sql`${table.wave} > 0`),
]);

export const invasionProgress = pgTable('wanjiedaoyou_invasion_progress', {
  week: date('week').notNull().references(() => invasionWeeks.week),
  userId: uuid('user_id').notNull(),
  cultivatorId: uuid('cultivator_id').notNull(),
  rewardRealm: text('reward_realm').$type<RealmType>().notNull(),
  rewardStage: text('reward_stage').$type<RealmStage>().notNull(),
  activeRunId: uuid('active_run_id').references(() => invasionRuns.id),
  completedWave: integer('completed_wave').notNull().default(0),
  lastRunId: uuid('last_run_id').references(() => invasionRuns.id),
  lastBattleId: uuid('last_battle_id'),
  cards: jsonb('cards').$type<InvasionCards & { selected?: InvasionCard }>().notNull().default({}),
  rewardedWave: integer('rewarded_wave').notNull().default(0),
  reward: jsonb('reward').$type<InvasionRewardSummary>(),
}, (table) => [
  primaryKey({ columns: [table.week, table.userId] }),
  index('invasion_progress_active_idx').on(table.activeRunId).where(sql`${table.activeRunId} is not null`),
  index('invasion_progress_cultivator_idx').on(table.cultivatorId).where(sql`${table.activeRunId} is not null`),
  index('invasion_progress_pending_idx').on(table.week, table.userId).where(sql`${table.rewardedWave} < ${table.completedWave}`),
  check('invasion_progress_waves_valid', sql`${table.rewardedWave} >= 0 and ${table.completedWave} >= ${table.rewardedWave}`),
  check('invasion_progress_score_valid', sql`(${table.completedWave} = 0 and ${table.lastRunId} is null) or (${table.completedWave} > 0 and ${table.lastRunId} is not null)`),
]);

export const cultivatorFormations = pgTable('wanjiedaoyou_cultivator_formations', {
  cultivatorId: uuid('cultivator_id').notNull().references(() => cultivators.id, { onDelete: 'cascade' }),
  formationId: text('formation_id').$type<FormationId>().notNull(),
}, (table) => [primaryKey({ columns: [table.cultivatorId, table.formationId] })]);

export const parties = pgTable('wanjiedaoyou_parties', {
  id: uuid('id').primaryKey().defaultRandom(),
  leaderId: uuid('leader_id').notNull(),
  revision: integer('revision').notNull().default(1),
  formation: jsonb('formation').$type<FormationSelection>(),
});

export const partyMembers = pgTable('wanjiedaoyou_party_members', {
  userId: uuid('user_id').primaryKey(),
  cultivatorId: uuid('cultivator_id').notNull(),
  partyId: uuid('party_id').notNull().references(() => parties.id, { onDelete: 'cascade' }),
  joinedAt: timestamp('joined_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  uniqueIndex('party_member_cultivator_idx').on(table.cultivatorId),
  index('party_member_party_idx').on(table.partyId),
]);

export const invasionRecruitments = pgTable('wanjiedaoyou_invasion_recruitments', {
  week: date('week').notNull().references(() => invasionWeeks.week),
  partyId: uuid('party_id').notNull().references(() => parties.id, { onDelete: 'cascade' }),
  partyRevision: integer('party_revision').notNull(),
  ready: uuid('ready').array().notNull().default(sql`'{}'::uuid[]`),
  advertised: boolean('advertised').notNull().default(false),
}, (table) => [
  primaryKey({ columns: [table.week, table.partyId] }),
]);

export const friendTrades = pgTable('wanjiedaoyou_friend_trades', {
  id: uuid('id').primaryKey(),
  senderId: uuid('sender_id').notNull(),
  recipientId: uuid('recipient_id').notNull(),
  sender: jsonb('sender').$type<TradeSide>().notNull(),
  recipient: jsonb('recipient').$type<TradeSide>().notNull(),
  status: text('status').$type<TradeStatus>().notNull(),
  revision: integer('revision').notNull().default(0),
  offerRevision: integer('offer_revision').notNull().default(0),
  notice: text('notice'),
  inviteReadAt: timestamp('invite_read_at', { withTimezone: true }),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  completedAt: timestamp('completed_at', { withTimezone: true }),
}, t => [
  index('friend_trades_live_recipient_idx').on(t.recipientId, t.expiresAt).where(sql`${t.status} IN ('invited', 'open')`),
  index('friend_trades_live_sender_idx').on(t.senderId, t.expiresAt).where(sql`${t.status} IN ('invited', 'open')`),
  index('friend_trades_sender_completed_idx').on(t.senderId, t.completedAt).where(sql`${t.completedAt} IS NOT NULL`),
  index('friend_trades_recipient_completed_idx').on(t.recipientId, t.completedAt).where(sql`${t.completedAt} IS NOT NULL`),
  index('friend_trades_live_expiry_idx').on(t.expiresAt).where(sql`${t.status} IN ('invited', 'open')`),
]);
export const friendTradeSeats = pgTable('wanjiedaoyou_friend_trade_seats', {
  cultivatorId: uuid('cultivator_id').primaryKey(),
  tradeId: uuid('trade_id').notNull().references(() => friendTrades.id, { onDelete: 'cascade' }),
}, t => [index('friend_trade_seats_trade_idx').on(t.tradeId)]);


// ===== 世界模拟：SIM-DATA-V1 =====
// 世界 revision、库存、提案、裁决、执行回执与账本均为永久记录；玩家/角色/认证表不参与外键级联。
// 金额使用 bigint 保存，应用层以十进制字符串与领域模型互转，避免 JavaScript 精度丢失。
//
// WRITER BOUNDARY: apps/api/src/lib/repositories/world-simulation/** is the only supported writer for
// these tables. It parses every nested JSON family with the owning domain/contract Zod schema before
// insert/update (see the README in that directory). The CHECK constraints below are defense-in-depth
// for top-level identities, enums, revisions, hashes and array element discriminators; they are not a
// second implementation of the strict nested schemas. Direct SQL writes outside those repositories are
// unsupported and can produce rows that the application readers reject.

export const worldSimulationWorlds = pgTable(
  'wanjiedaoyou_world_simulation_worlds',
  {
    worldId: text('world_id').primaryKey(),
    revision: bigint('revision', { mode: 'bigint' }).notNull(),
    tick: bigint('tick', { mode: 'bigint' }).notNull(),
    // Wall-clock anchor of the last settled clock pass. Null means a legacy
    // world that has not been initialized by the runtime clock yet.
    clockSettledAt: timestamp('clock_settled_at', { withTimezone: true }),
    seedVersion: integer('seed_version').notNull(),
    seedHash: text('seed_hash').notNull(),
    modelVersion: integer('model_version').notNull().default(1),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    check(
      'world_simulation_world_id_valid',
      sql`${table.worldId} ~ '^world[.][a-z0-9][a-z0-9._:-]{0,57}$'`,
    ),
    check(
      'world_simulation_world_seed_hash_valid',
      sql`${table.seedHash} ~ '^sha256:[0-9a-f]{64}$'`,
    ),
    check(
      'world_simulation_world_counters_valid',
      sql`${table.revision} >= 0 AND ${table.tick} >= 0 AND ${table.seedVersion} > 0 AND ${table.modelVersion} > 0`,
    ),
  ],
);

export const worldSimulationLocations = pgTable(
  'wanjiedaoyou_world_simulation_locations',
  {
    worldId: text('world_id')
      .notNull()
      .references(() => worldSimulationWorlds.worldId, { onDelete: 'restrict' }),
    locationKey: text('location_key').notNull(),
    kind: text('kind').$type<'area' | 'node'>().notNull(),
    areaId: text('area_id'),
    placeId: text('place_id'),
    nodeId: text('node_id'),
    location: jsonb('location').$type<WorldLocationRef>().notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    primaryKey({ name: 'world_sim_locations_pk', columns: [table.worldId, table.locationKey] }),
    check(
      'world_simulation_location_stable_key_valid',
      sql`(${table.kind} IN ('area', 'node') AND ((${table.kind} = 'area' AND ${table.areaId} IS NOT NULL AND ${table.placeId} IS NOT NULL AND ${table.nodeId} IS NULL AND ${table.locationKey} = 'area/' || ${table.areaId} || '/' || ${table.placeId}) OR (${table.kind} = 'node' AND ${table.nodeId} IS NOT NULL AND ${table.areaId} IS NULL AND ${table.placeId} IS NULL AND ${table.locationKey} = 'node/' || ${table.nodeId}))) IS TRUE`,
    ),
    check(
      'world_simulation_location_json_valid',
      sql`CASE WHEN ${table.kind} = 'area' THEN ${table.location}->>'kind' = 'area' AND ${table.location}->>'areaId' = ${table.areaId} AND ${table.location}->>'placeId' = ${table.placeId} AND ${table.locationKey} = 'area/' || ${table.areaId} || '/' || ${table.placeId} WHEN ${table.kind} = 'node' THEN ${table.location}->>'kind' = 'node' AND ${table.location}->>'nodeId' = ${table.nodeId} AND ${table.locationKey} = 'node/' || ${table.nodeId} ELSE false END IS TRUE`,
    ),
  ],
);

export const worldSimulationResourceKinds = pgTable(
  'wanjiedaoyou_world_simulation_resource_kinds',
  {
    worldId: text('world_id')
      .notNull()
      .references(() => worldSimulationWorlds.worldId, { onDelete: 'restrict' }),
    resourceId: text('resource_id').notNull(),
    displayName: text('display_name').notNull(),
    accounting: text('accounting')
      .$type<
        | 'conserved'
        | 'renewable'
        | 'depletable'
        | 'capacity'
        | 'informational'
        | 'derived'
      >()
      .notNull(),
    unit: text('unit').notNull(),
    divisible: boolean('divisible').notNull(),
    stackable: boolean('stackable').notNull(),
    transferable: boolean('transferable').notNull(),
    naturallyGrowing: boolean('naturally_growing').notNull(),
    destructible: boolean('destructible').notNull(),
    maxAmount: bigint('max_amount', { mode: 'bigint' }).notNull(),
    definition: jsonb('definition').$type<WorldResourceKindV1>().notNull(),
    modelVersion: integer('model_version').notNull().default(1),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    primaryKey({ name: 'world_sim_resource_kinds_pk', columns: [table.worldId, table.resourceId] }),
    check(
      'world_simulation_resource_id_valid',
      sql`${table.resourceId} ~ '^[a-z][a-z0-9]*([._-][a-z0-9]+)*$'`,
    ),
    check(
      'world_simulation_resource_accounting_valid',
      sql`${table.accounting} IN ('conserved', 'renewable', 'depletable', 'capacity', 'informational', 'derived')`,
    ),
    check(
      'world_simulation_resource_amount_valid',
      sql`${table.maxAmount} >= 0 AND ${table.maxAmount} <= 999999999999999999`,
    ),
    check(
      'world_simulation_resource_definition_valid',
      sql`CASE WHEN jsonb_typeof(${table.definition}) = 'object' THEN (${table.definition}->>'version') = '1' AND (${table.definition}->>'resourceId') = ${table.resourceId} AND (${table.definition}->>'displayName') = ${table.displayName} AND (${table.definition}->>'accounting') = ${table.accounting} AND (${table.definition}->>'unit') = ${table.unit} AND (${table.definition}->>'divisible')::boolean = ${table.divisible} AND (${table.definition}->>'stackable')::boolean = ${table.stackable} AND (${table.definition}->>'transferable')::boolean = ${table.transferable} AND (${table.definition}->>'naturallyGrowing')::boolean = ${table.naturallyGrowing} AND (${table.definition}->>'destructible')::boolean = ${table.destructible} AND (${table.definition}->>'maxAmount') = ${table.maxAmount}::text ELSE false END IS TRUE`,
    ),
  ],
);

export const worldSimulationActors = pgTable(
  'wanjiedaoyou_world_simulation_actors',
  {
    worldId: text('world_id')
      .notNull()
      .references(() => worldSimulationWorlds.worldId, { onDelete: 'restrict' }),
    actorKey: text('actor_key').notNull(),
    actorKind: text('actor_kind')
      .$type<'faction' | 'npc' | 'aggregate'>()
      .notNull(),
    actorId: text('actor_id').notNull(),
    displayName: text('display_name').notNull(),
    homeLocation: jsonb('home_location').$type<WorldLocationRef>().notNull(),
    storyProtected: boolean('story_protected').notNull().default(false),
    npcRole: text('npc_role').$type<'core' | 'simulated'>(),
    sectId: text('sect_id'),
    aliases: jsonb('aliases').$type<WorldNpcAlias[]>().notNull().default([]),
    sourceRefs: jsonb('source_refs').$type<WorldKnowledgeRef[]>().notNull().default([]),
    metadata: jsonb('metadata').$type<Record<string, unknown>>().notNull().default({}),
    modelVersion: integer('model_version').notNull().default(1),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    primaryKey({ name: 'world_sim_actors_pk', columns: [table.worldId, table.actorKey] }),
    uniqueIndex('world_simulation_actor_identity_uidx').on(
      table.worldId,
      table.actorKind,
      table.actorId,
    ),
    check(
      'world_simulation_actor_kind_valid',
      sql`${table.actorKind} IN ('faction', 'npc', 'aggregate')`,
    ),
    check(
      'world_simulation_actor_key_valid',
      sql`${table.actorKey} = ${table.actorKind} || ':' || ${table.actorId}`,
    ),
    check(
      'world_simulation_actor_id_valid',
      sql`${table.actorId} ~ '^[A-Za-z0-9][A-Za-z0-9._:-]{0,95}$'`,
    ),
    check(
      'world_simulation_actor_npc_role_valid',
      sql`(${table.actorKind} = 'npc') = (${table.npcRole} IS NOT NULL) AND (${table.npcRole} IS NULL OR ${table.npcRole} IN ('core', 'simulated'))`,
    ),
    check(
      'world_simulation_actor_story_protection_valid',
      sql`${table.storyProtected} = false OR ${table.actorKind} = 'npc'`,
    ),
    check(
      'world_simulation_actor_home_location_valid',
      sql`CASE WHEN ${table.homeLocation}->>'kind' = 'area' THEN ${table.homeLocation}->>'areaId' IS NOT NULL AND ${table.homeLocation}->>'placeId' IS NOT NULL ELSE ${table.homeLocation}->>'kind' = 'node' AND ${table.homeLocation}->>'nodeId' IS NOT NULL END IS TRUE`,
    ),
    check(
      'world_simulation_actor_sect_valid',
      sql`${table.sectId} IS NULL OR (${table.actorKind} = 'faction' AND ${table.sectId} ~ '^[A-Za-z0-9][A-Za-z0-9._:-]{0,95}$')`,
    ),
    index('world_simulation_actor_kind_idx').on(table.worldId, table.actorKind),
  ],
);

export const worldSimulationNpcStates = pgTable(
  'wanjiedaoyou_world_simulation_npc_states',
  {
    worldId: text('world_id')
      .notNull()
      .references(() => worldSimulationWorlds.worldId, { onDelete: 'restrict' }),
    npcActorKey: text('npc_actor_key').notNull(),
    status: text('status')
      .$type<'active' | 'dead' | 'missing' | 'departed'>()
      .notNull(),
    locationKey: text('location_key').notNull(),
    location: jsonb('location').$type<WorldLocationRef>().notNull(),
    revision: bigint('revision', { mode: 'bigint' }).notNull(),
    modelVersion: integer('model_version').notNull().default(1),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    primaryKey({ name: 'world_sim_npc_states_pk', columns: [table.worldId, table.npcActorKey] }),
    foreignKey({
      name: 'world_sim_npc_states_actor_fk',
      columns: [table.worldId, table.npcActorKey],
      foreignColumns: [worldSimulationActors.worldId, worldSimulationActors.actorKey],
    }).onDelete('restrict'),
    foreignKey({
      name: 'world_sim_npc_states_location_fk',
      columns: [table.worldId, table.locationKey],
      foreignColumns: [worldSimulationLocations.worldId, worldSimulationLocations.locationKey],
    }).onDelete('restrict'),
    check(
      'world_simulation_npc_state_npc_key_valid',
      sql`${table.npcActorKey} LIKE 'npc:%'`,
    ),
    check(
      'world_simulation_npc_state_status_valid',
      sql`${table.status} IN ('active', 'dead', 'missing', 'departed')`,
    ),
    check(
      'world_simulation_npc_state_revision_valid',
      sql`${table.revision} >= 0`,
    ),
    check(
      'world_simulation_npc_state_location_json_valid',
      sql`CASE WHEN ${table.location}->>'kind' = 'area' THEN ${table.locationKey} = 'area/' || (${table.location}->>'areaId') || '/' || (${table.location}->>'placeId') WHEN ${table.location}->>'kind' = 'node' THEN ${table.locationKey} = 'node/' || (${table.location}->>'nodeId') ELSE false END IS TRUE`,
    ),
    index('world_simulation_npc_state_location_idx').on(
      table.worldId,
      table.status,
      table.locationKey,
    ),
  ],
);

export const worldSimulationNpcPlayerRelations = pgTable(
  'wanjiedaoyou_world_simulation_npc_player_relations',
  {
    worldId: text('world_id')
      .notNull()
      .references(() => worldSimulationWorlds.worldId, { onDelete: 'restrict' }),
    npcActorKey: text('npc_actor_key').notNull(),
    playerId: uuid('player_id').notNull(),
    familiarity: integer('familiarity').notNull(),
    trust: integer('trust').notNull(),
    debt: integer('debt').notNull(),
    fear: integer('fear').notNull(),
    revision: bigint('revision', { mode: 'bigint' }).notNull(),
    evidenceRefs: jsonb('evidence_refs').$type<WorldKnowledgeRef[]>().notNull(),
    modelVersion: integer('model_version').notNull().default(1),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    primaryKey({ name: 'world_sim_npc_relations_pk', columns: [table.worldId, table.npcActorKey, table.playerId] }),
    foreignKey({
      name: 'world_sim_npc_relations_actor_fk',
      columns: [table.worldId, table.npcActorKey],
      foreignColumns: [worldSimulationActors.worldId, worldSimulationActors.actorKey],
    }).onDelete('restrict'),
    check(
      'world_simulation_npc_relation_npc_key_valid',
      sql`${table.npcActorKey} LIKE 'npc:%'`,
    ),
    check(
      'world_simulation_npc_relation_scores_valid',
      sql`${table.familiarity} BETWEEN 0 AND 1000000 AND ${table.trust} BETWEEN 0 AND 1000000 AND ${table.debt} BETWEEN 0 AND 1000000 AND ${table.fear} BETWEEN 0 AND 1000000`,
    ),
    check(
      'world_simulation_npc_relation_revision_valid',
      sql`${table.revision} >= 1`,
    ),
    check(
      'world_simulation_npc_relation_evidence_valid',
      sql`CASE WHEN jsonb_typeof(${table.evidenceRefs}) = 'array' THEN jsonb_array_length(${table.evidenceRefs}) BETWEEN 1 AND 16 AND NOT jsonb_path_exists(${table.evidenceRefs}, '$[*] ? (@.type() != "object" || !exists(@.source) || !exists(@.refId))') ELSE false END IS TRUE`,
    ),
    index('world_simulation_npc_relation_player_idx').on(
      table.worldId,
      table.playerId,
    ),
  ],
);

export const worldSimulationDoctrineRevisions = pgTable(
  'wanjiedaoyou_world_simulation_doctrine_revisions',
  {
    worldId: text('world_id')
      .notNull()
      .references(() => worldSimulationWorlds.worldId, { onDelete: 'restrict' }),
    revisionId: text('revision_id').notNull(),
    npcActorKey: text('npc_actor_key').notNull(),
    basedOnRevisionId: text('based_on_revision_id'),
    doctrineRef: text('doctrine_ref').notNull(),
    evidenceRefs: jsonb('evidence_refs').$type<WorldKnowledgeRef[]>().notNull(),
    summary: text('summary').notNull(),
    worldRevision: bigint('world_revision', { mode: 'bigint' }).notNull(),
    modelVersion: integer('model_version').notNull().default(1),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    primaryKey({ name: 'world_sim_doctrine_pk', columns: [table.worldId, table.revisionId] }),
    check(
      'world_simulation_doctrine_revision_id_valid',
      sql`${table.revisionId} ~ '^[A-Za-z0-9][A-Za-z0-9._:-]{0,95}$'`,
    ),
    check(
      'world_simulation_doctrine_npc_key_valid',
      sql`${table.npcActorKey} LIKE 'npc:%'`,
    ),
    check(
      'world_simulation_doctrine_basis_valid',
      sql`${table.basedOnRevisionId} IS NULL OR ${table.basedOnRevisionId} <> ${table.revisionId}`,
    ),
    check(
      'world_simulation_doctrine_evidence_valid',
      sql`CASE WHEN jsonb_typeof(${table.evidenceRefs}) = 'array' THEN jsonb_array_length(${table.evidenceRefs}) BETWEEN 1 AND 16 AND NOT jsonb_path_exists(${table.evidenceRefs}, '$[*] ? (@.type() != "object" || !exists(@.source) || !exists(@.refId))') ELSE false END IS TRUE`,
    ),
    check(
      'world_simulation_doctrine_summary_valid',
      sql`char_length(${table.summary}) BETWEEN 1 AND 1000`,
    ),
    check(
      'world_simulation_doctrine_world_revision_valid',
      sql`${table.worldRevision} >= 0`,
    ),
    index('world_simulation_doctrine_npc_idx').on(
      table.worldId,
      table.npcActorKey,
      table.worldRevision,
    ),
  ],
);

export const worldSimulationLocationStocks = pgTable(
  'wanjiedaoyou_world_simulation_location_stocks',
  {
    worldId: text('world_id')
      .notNull()
      .references(() => worldSimulationWorlds.worldId, { onDelete: 'restrict' }),
    locationKey: text('location_key').notNull(),
    location: jsonb('location').$type<WorldLocationRef>().notNull(),
    resourceId: text('resource_id').notNull(),
    amount: bigint('amount', { mode: 'bigint' }).notNull(),
    capacity: bigint('capacity', { mode: 'bigint' }).notNull(),
    revision: bigint('revision', { mode: 'bigint' }).notNull(),
    lastSettledTick: bigint('last_settled_tick', { mode: 'bigint' }).notNull(),
    modelVersion: integer('model_version').notNull().default(1),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    primaryKey({ name: 'world_sim_stocks_pk', columns: [table.worldId, table.locationKey, table.resourceId] }),
    foreignKey({
      name: 'world_sim_stocks_location_fk',
      columns: [table.worldId, table.locationKey],
      foreignColumns: [worldSimulationLocations.worldId, worldSimulationLocations.locationKey],
    }).onDelete('restrict'),
    foreignKey({
      name: 'world_sim_stocks_resource_fk',
      columns: [table.worldId, table.resourceId],
      foreignColumns: [worldSimulationResourceKinds.worldId, worldSimulationResourceKinds.resourceId],
    }).onDelete('restrict'),
    check(
      'world_simulation_stock_location_json_valid',
      sql`CASE WHEN ${table.location}->>'kind' = 'area' THEN ${table.locationKey} = 'area/' || (${table.location}->>'areaId') || '/' || (${table.location}->>'placeId') WHEN ${table.location}->>'kind' = 'node' THEN ${table.locationKey} = 'node/' || (${table.location}->>'nodeId') ELSE false END IS TRUE`,
    ),
    check(
      'world_simulation_stock_amounts_valid',
      sql`${table.amount} >= 0 AND ${table.capacity} >= 0 AND ${table.amount} <= ${table.capacity} AND ${table.amount} <= 999999999999999999 AND ${table.capacity} <= 999999999999999999`,
    ),
    check(
      'world_simulation_stock_revision_valid',
      sql`${table.revision} >= 0 AND ${table.lastSettledTick} >= 0`,
    ),
    index('world_simulation_stock_resource_idx').on(
      table.worldId,
      table.resourceId,
    ),
  ],
);

export const worldSimulationPopulationCohorts = pgTable(
  'wanjiedaoyou_world_simulation_population_cohorts',
  {
    worldId: text('world_id')
      .notNull()
      .references(() => worldSimulationWorlds.worldId, { onDelete: 'restrict' }),
    cohortId: text('cohort_id').notNull(),
    actorKey: text('actor_key').notNull(),
    locationKey: text('location_key').notNull(),
    location: jsonb('location').$type<WorldLocationRef>().notNull(),
    resourceId: text('resource_id').notNull(),
    size: bigint('size', { mode: 'bigint' }).notNull(),
    capacity: bigint('capacity', { mode: 'bigint' }).notNull(),
    revision: bigint('revision', { mode: 'bigint' }).notNull(),
    modelVersion: integer('model_version').notNull().default(1),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    primaryKey({ name: 'world_sim_population_pk', columns: [table.worldId, table.cohortId] }),
    foreignKey({
      name: 'world_sim_population_actor_fk',
      columns: [table.worldId, table.actorKey],
      foreignColumns: [worldSimulationActors.worldId, worldSimulationActors.actorKey],
    }).onDelete('restrict'),
    foreignKey({
      name: 'world_sim_population_location_fk',
      columns: [table.worldId, table.locationKey],
      foreignColumns: [worldSimulationLocations.worldId, worldSimulationLocations.locationKey],
    }).onDelete('restrict'),
    foreignKey({
      name: 'world_sim_population_resource_fk',
      columns: [table.worldId, table.resourceId],
      foreignColumns: [worldSimulationResourceKinds.worldId, worldSimulationResourceKinds.resourceId],
    }).onDelete('restrict'),
    check(
      'world_simulation_population_actor_key_valid',
      sql`${table.actorKey} LIKE 'aggregate:%'`,
    ),
    check(
      'world_simulation_population_location_json_valid',
      sql`CASE WHEN ${table.location}->>'kind' = 'area' THEN ${table.locationKey} = 'area/' || (${table.location}->>'areaId') || '/' || (${table.location}->>'placeId') WHEN ${table.location}->>'kind' = 'node' THEN ${table.locationKey} = 'node/' || (${table.location}->>'nodeId') ELSE false END IS TRUE`,
    ),
    check(
      'world_simulation_population_amounts_valid',
      sql`${table.size} >= 0 AND ${table.capacity} >= 0 AND ${table.size} <= ${table.capacity} AND ${table.size} <= 999999999999999999 AND ${table.capacity} <= 999999999999999999`,
    ),
    check(
      'world_simulation_population_revision_valid',
      sql`${table.revision} >= 0`,
    ),
    index('world_simulation_population_actor_idx').on(
      table.worldId,
      table.actorKey,
    ),
  ],
);

export const worldSimulationCaches = pgTable(
  'wanjiedaoyou_world_simulation_caches',
  {
    worldId: text('world_id')
      .notNull()
      .references(() => worldSimulationWorlds.worldId, { onDelete: 'restrict' }),
    cacheId: text('cache_id').notNull(),
    locationKey: text('location_key').notNull(),
    location: jsonb('location').$type<WorldLocationRef>().notNull(),
    sourceActorKey: text('source_actor_key').notNull(),
    sourceActor: jsonb('source_actor').$type<WorldActorRef>().notNull(),
    items: jsonb('items').$type<WorldCacheItem[]>().notNull(),
    status: text('status')
      .$type<'available' | 'claimed' | 'decayed'>()
      .notNull(),
    claimedByKey: text('claimed_by_key'),
    claimedBy: jsonb('claimed_by').$type<WorldActorRef>(),
    revision: bigint('revision', { mode: 'bigint' }).notNull(),
    createdWorldRevision: bigint('created_world_revision', { mode: 'bigint' }).notNull(),
    modelVersion: integer('model_version').notNull().default(1),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    claimedAt: timestamp('claimed_at', { withTimezone: true }),
    decayedAt: timestamp('decayed_at', { withTimezone: true }),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    primaryKey({ name: 'world_sim_caches_pk', columns: [table.worldId, table.cacheId] }),
    foreignKey({
      name: 'world_sim_caches_location_fk',
      columns: [table.worldId, table.locationKey],
      foreignColumns: [worldSimulationLocations.worldId, worldSimulationLocations.locationKey],
    }).onDelete('restrict'),
    check(
      'world_simulation_cache_id_valid',
      sql`${table.cacheId} ~ '^[A-Za-z0-9][A-Za-z0-9._:-]{0,95}$'`,
    ),
    check(
      'world_simulation_cache_status_valid',
      sql`${table.status} IN ('available', 'claimed', 'decayed')`,
    ),
    check(
      'world_simulation_cache_claim_state_valid',
      sql`((${table.status} = 'available' AND ${table.claimedByKey} IS NULL AND ${table.claimedBy} IS NULL AND ${table.claimedAt} IS NULL AND ${table.decayedAt} IS NULL) OR (${table.status} = 'claimed' AND ${table.claimedByKey} IS NOT NULL AND ${table.claimedBy} IS NOT NULL AND ${table.claimedAt} IS NOT NULL AND ${table.decayedAt} IS NULL) OR (${table.status} = 'decayed' AND ${table.claimedByKey} IS NULL AND ${table.claimedBy} IS NULL AND ${table.claimedAt} IS NULL AND ${table.decayedAt} IS NOT NULL)) IS TRUE`,
    ),
    check(
      'world_simulation_cache_source_valid',
      sql`(jsonb_typeof(${table.sourceActor}) = 'object' AND ${table.sourceActorKey} = (${table.sourceActor}->>'kind') || ':' || (${table.sourceActor}->>'id') AND (${table.sourceActor}->>'kind') IN ('faction', 'npc', 'aggregate', 'player') AND (${table.claimedByKey} IS NULL OR (jsonb_typeof(${table.claimedBy}) = 'object' AND ${table.claimedByKey} = (${table.claimedBy}->>'kind') || ':' || (${table.claimedBy}->>'id')))) IS TRUE`,
    ),
    check(
      'world_simulation_cache_items_valid',
      sql`CASE WHEN jsonb_typeof(${table.items}) = 'array' THEN jsonb_array_length(${table.items}) BETWEEN 1 AND 64 AND NOT jsonb_path_exists(${table.items}, '$[*] ? (@.type() != "object" || !exists(@.itemId) || !exists(@.quantity))') ELSE false END IS TRUE`,
    ),
    check(
      'world_simulation_cache_location_json_valid',
      sql`CASE WHEN ${table.location}->>'kind' = 'area' THEN ${table.locationKey} = 'area/' || (${table.location}->>'areaId') || '/' || (${table.location}->>'placeId') WHEN ${table.location}->>'kind' = 'node' THEN ${table.locationKey} = 'node/' || (${table.location}->>'nodeId') ELSE false END IS TRUE`,
    ),
    check(
      'world_simulation_cache_revision_valid',
      sql`${table.revision} >= 0 AND ${table.createdWorldRevision} >= 0`,
    ),
    index('world_simulation_cache_location_idx').on(
      table.worldId,
      table.locationKey,
      table.status,
    ),
  ],
);

export const worldSimulationProposals = pgTable(
  'wanjiedaoyou_world_simulation_proposals',
  {
    proposalId: uuid('proposal_id').primaryKey(),
    worldId: text('world_id')
      .notNull()
      .references(() => worldSimulationWorlds.worldId, { onDelete: 'restrict' }),
    tick: bigint('tick', { mode: 'bigint' }).notNull(),
    baseWorldRevision: bigint('base_world_revision', { mode: 'bigint' }).notNull(),
    actorKind: text('actor_kind')
      .$type<'faction' | 'npc' | 'aggregate' | 'player' | 'world'>()
      .notNull(),
    actorId: text('actor_id').notNull(),
    actorKey: text('actor_key').notNull(),
    actor: jsonb('actor').$type<WorldActorRef>().notNull(),
    intent: jsonb('intent').$type<WorldTransitionIntent>().notNull(),
    originalProgram: jsonb('original_program')
      .$type<WorldMutationProgramV1>()
      .notNull(),
    originalProgramHash: text('original_program_hash').notNull(),
    idempotencyKey: text('idempotency_key').notNull(),
    modelVersion: integer('model_version').notNull().default(1),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
    recordedAt: timestamp('recorded_at', { withTimezone: true }).notNull().defaultNow(),
    adjudicationClaimedBy: text('adjudication_claimed_by'),
    adjudicationClaimedAt: timestamp('adjudication_claimed_at', { withTimezone: true }),
    adjudicationLeaseUntil: timestamp('adjudication_lease_until', { withTimezone: true }),
    adjudicationAttempts: integer('adjudication_attempts').notNull().default(0),
  },
  (table) => [
    unique('world_simulation_proposal_world_identity_unique').on(
      table.worldId,
      table.proposalId,
    ),
    uniqueIndex('world_simulation_proposal_idempotency_uidx').on(
      table.worldId,
      table.idempotencyKey,
    ),
    index('world_simulation_proposal_queue_idx').on(
      table.worldId,
      table.createdAt,
    ),
    index('world_simulation_proposal_base_revision_idx').on(
      table.worldId,
      table.baseWorldRevision,
    ),
    index('world_simulation_proposal_adjudication_lease_idx')
      .on(table.worldId, table.adjudicationLeaseUntil)
      .where(sql`${table.adjudicationLeaseUntil} IS NOT NULL`),
    check(
      'world_simulation_proposal_tick_valid',
      sql`${table.tick} >= 0 AND ${table.baseWorldRevision} >= 0`,
    ),
    check(
      'world_simulation_proposal_actor_valid',
      sql`(${table.actorKind} IN ('faction', 'npc', 'aggregate', 'player', 'world') AND ${table.actorKey} = ${table.actorKind} || ':' || ${table.actorId} AND (${table.actor}->>'kind') = ${table.actorKind} AND (${table.actor}->>'id') = ${table.actorId} AND jsonb_typeof(${table.actor}) = 'object' AND (${table.actorKind} <> 'world' OR ${table.actorId} = ${table.worldId})) IS TRUE`,
    ),
    check(
      'world_simulation_proposal_hash_valid',
      sql`${table.originalProgramHash} ~ '^sha256:[0-9a-f]{64}$'`,
    ),
    check(
      'world_simulation_proposal_idempotency_key_valid',
      sql`${table.idempotencyKey} ~ '^[A-Za-z0-9][A-Za-z0-9_.:-]{0,127}$'`,
    ),
    check(
      'world_simulation_proposal_intent_valid',
      sql`(jsonb_typeof(${table.intent}) = 'object' AND char_length(${table.intent}->>'summary') BETWEEN 1 AND 500 AND char_length(${table.intent}->>'rationale') BETWEEN 1 AND 2000 AND jsonb_typeof(${table.intent}->'knowledgeRefs') = 'array' AND NOT jsonb_path_exists(${table.intent}->'knowledgeRefs', '$[*] ? (@.type() != "object" || !exists(@.source) || !exists(@.refId))')) IS TRUE`,
    ),
    check(
      'world_simulation_proposal_program_valid',
      sql`CASE WHEN jsonb_typeof(${table.originalProgram}) = 'object' AND jsonb_typeof(${table.originalProgram}->'ops') = 'array' THEN (${table.originalProgram}->>'version') = '1' AND (${table.originalProgram}->>'kind') = 'world.mutation.program' AND jsonb_array_length(${table.originalProgram}->'ops') BETWEEN 1 AND 64 AND NOT jsonb_path_exists(${table.originalProgram}->'ops', '$[*] ? (@.type() != "object" || !exists(@.op) || !(@.op == "assert.worldRevision" || @.op == "assert.stockRevision" || @.op == "assert.stockAtLeast" || @.op == "assert.cacheAvailable" || @.op == "stock.grow" || @.op == "stock.settle" || @.op == "stock.transfer" || @.op == "population.transition" || @.op == "cache.create" || @.op == "cache.claim" || @.op == "cache.decay" || @.op == "npc.move" || @.op == "npc.terminal" || @.op == "relation.upsert" || @.op == "doctrine.revise" || @.op == "schedule.create" || @.op == "activity.observe"))') ELSE false END IS TRUE`,
    ),
    check(
      'world_simulation_proposal_claim_valid',
      sql`(${table.adjudicationAttempts} >= 0 AND ((${table.adjudicationClaimedBy} IS NULL AND ${table.adjudicationClaimedAt} IS NULL AND ${table.adjudicationLeaseUntil} IS NULL) OR (${table.adjudicationClaimedBy} IS NOT NULL AND ${table.adjudicationClaimedAt} IS NOT NULL AND ${table.adjudicationLeaseUntil} IS NOT NULL))) IS TRUE`,
    ),
  ],
);

export const worldSimulationVerdicts = pgTable(
  'wanjiedaoyou_world_simulation_verdicts',
  {
    verdictId: uuid('verdict_id').primaryKey(),
    proposalId: uuid('proposal_id').notNull(),
    worldId: text('world_id')
      .notNull()
      .references(() => worldSimulationWorlds.worldId, { onDelete: 'restrict' }),
    decidedBy: text('decided_by').$type<'rules' | 'heaven'>().notNull(),
    decidedAt: timestamp('decided_at', { withTimezone: true }).notNull(),
    decidedAtWorldRevision: bigint('decided_at_world_revision', {
      mode: 'bigint',
    }).notNull(),
    originalProgramHash: text('original_program_hash').notNull(),
    decision: text('decision')
      .$type<'approved' | 'revised' | 'rejected'>()
      .notNull(),
    rationale: text('rationale').notNull(),
    changes: jsonb('changes').$type<WorldProgramChange[]>().notNull(),
    adjudicatedProgram: jsonb('adjudicated_program').$type<WorldMutationProgramV1>(),
    adjudicatedProgramHash: text('adjudicated_program_hash'),
    modelVersion: integer('model_version').notNull().default(1),
    recordedAt: timestamp('recorded_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    unique('world_simulation_verdict_world_chain_unique').on(
      table.worldId,
      table.proposalId,
      table.verdictId,
    ),
    foreignKey({
      name: 'world_sim_verdicts_proposal_chain_fk',
      columns: [table.worldId, table.proposalId],
      foreignColumns: [
        worldSimulationProposals.worldId,
        worldSimulationProposals.proposalId,
      ],
    }).onDelete('restrict'),
    uniqueIndex('world_simulation_verdict_proposal_uidx').on(table.proposalId),
    uniqueIndex('world_simulation_verdict_adjudicated_hash_uidx')
      .on(table.worldId, table.adjudicatedProgramHash)
      .where(
        sql`${table.decision} <> 'rejected' AND ${table.adjudicatedProgramHash} IS NOT NULL`,
      ),
    index('world_simulation_verdict_world_decision_idx').on(
      table.worldId,
      table.decision,
    ),
    index('world_simulation_verdict_original_hash_idx').on(
      table.worldId,
      table.originalProgramHash,
    ),
    index('world_simulation_verdict_decision_revision_idx').on(
      table.worldId,
      table.decidedAtWorldRevision,
    ),
    check(
      'world_simulation_verdict_decision_valid',
      sql`${table.decision} IN ('approved', 'revised', 'rejected')`,
    ),
    check(
      'world_simulation_verdict_authority_valid',
      sql`${table.decidedBy} IN ('rules', 'heaven')`,
    ),
    check(
      'world_simulation_verdict_revision_authority_valid',
      sql`(${table.decision} <> 'revised' OR ${table.decidedBy} = 'heaven') IS TRUE`,
    ),
    check(
      'world_simulation_verdict_hashes_valid',
      sql`(${table.originalProgramHash} ~ '^sha256:[0-9a-f]{64}$' AND (${table.adjudicatedProgramHash} IS NULL OR ${table.adjudicatedProgramHash} ~ '^sha256:[0-9a-f]{64}$')) IS TRUE`,
    ),
    check(
      'world_simulation_verdict_changes_valid',
      sql`CASE WHEN jsonb_typeof(${table.changes}) = 'array' THEN jsonb_array_length(${table.changes}) <= 32 AND NOT jsonb_path_exists(${table.changes}, '$[*] ? (@.type() != "object" || !exists(@.kind) || !(@.kind == "added" || @.kind == "removed" || @.kind == "replaced"))') ELSE false END IS TRUE`,
    ),
    check(
      'world_simulation_verdict_outcome_valid',
      sql`CASE WHEN jsonb_typeof(${table.changes}) = 'array' THEN (${table.decision} = 'approved' AND ${table.adjudicatedProgram} IS NOT NULL AND ${table.adjudicatedProgramHash} = ${table.originalProgramHash} AND jsonb_array_length(${table.changes}) = 0) OR (${table.decision} = 'revised' AND ${table.adjudicatedProgram} IS NOT NULL AND ${table.adjudicatedProgramHash} IS NOT NULL AND ${table.adjudicatedProgramHash} <> ${table.originalProgramHash} AND jsonb_array_length(${table.changes}) > 0) OR (${table.decision} = 'rejected' AND ${table.adjudicatedProgram} IS NULL AND ${table.adjudicatedProgramHash} IS NULL AND jsonb_array_length(${table.changes}) = 0) ELSE false END IS TRUE`,
    ),
    check(
      'world_simulation_verdict_program_valid',
      sql`CASE WHEN ${table.adjudicatedProgram} IS NULL THEN true WHEN jsonb_typeof(${table.adjudicatedProgram}) = 'object' AND jsonb_typeof(${table.adjudicatedProgram}->'ops') = 'array' THEN (${table.adjudicatedProgram}->>'version') = '1' AND (${table.adjudicatedProgram}->>'kind') = 'world.mutation.program' AND jsonb_array_length(${table.adjudicatedProgram}->'ops') BETWEEN 1 AND 64 AND NOT jsonb_path_exists(${table.adjudicatedProgram}->'ops', '$[*] ? (@.type() != "object" || !exists(@.op) || !(@.op == "assert.worldRevision" || @.op == "assert.stockRevision" || @.op == "assert.stockAtLeast" || @.op == "assert.cacheAvailable" || @.op == "stock.grow" || @.op == "stock.settle" || @.op == "stock.transfer" || @.op == "population.transition" || @.op == "cache.create" || @.op == "cache.claim" || @.op == "cache.decay" || @.op == "npc.move" || @.op == "npc.terminal" || @.op == "relation.upsert" || @.op == "doctrine.revise" || @.op == "schedule.create" || @.op == "activity.observe"))') ELSE false END IS TRUE`,
    ),
    check(
      'world_simulation_verdict_rationale_valid',
      sql`char_length(${table.rationale}) BETWEEN 1 AND 4000`,
    ),
    check(
      'world_simulation_verdict_decided_revision_valid',
      sql`${table.decidedAtWorldRevision} >= 0 AND ${table.decidedAtWorldRevision} <= 9007199254740991`,
    ),
    check(
      'world_simulation_verdict_model_version_valid',
      sql`${table.modelVersion} = 1`,
    ),
  ],
);

export const worldSimulationApplications = pgTable(
  'wanjiedaoyou_world_simulation_applications',
  {
    applicationId: uuid('application_id').primaryKey().defaultRandom(),
    worldId: text('world_id')
      .notNull()
      .references(() => worldSimulationWorlds.worldId, { onDelete: 'restrict' }),
    proposalId: uuid('proposal_id').notNull(),
    verdictId: uuid('verdict_id').notNull(),
    status: text('status').$type<'applied' | 'stale'>().notNull(),
    originalProgramHash: text('original_program_hash').notNull(),
    adjudicatedProgramHash: text('adjudicated_program_hash').notNull(),
    fromWorldRevision: bigint('from_world_revision', { mode: 'bigint' }),
    toWorldRevision: bigint('to_world_revision', { mode: 'bigint' }),
    tick: bigint('tick', { mode: 'bigint' }),
    facts: jsonb('facts').$type<WorldFactV1[]>(),
    ledgerRefs: jsonb('ledger_refs').$type<WorldLedgerRef[]>(),
    expectedWorldRevision: bigint('expected_world_revision', {
      mode: 'bigint',
    }),
    actualWorldRevision: bigint('actual_world_revision', { mode: 'bigint' }),
    reason: text('reason'),
    modelVersion: integer('model_version').notNull().default(1),
    appliedAt: timestamp('applied_at', { withTimezone: true }),
    observedAt: timestamp('observed_at', { withTimezone: true }),
  },
  (table) => [
    unique('world_simulation_application_world_identity_unique').on(
      table.worldId,
      table.applicationId,
    ),
    foreignKey({
      name: 'world_sim_applications_verdict_chain_fk',
      columns: [table.worldId, table.proposalId, table.verdictId],
      foreignColumns: [
        worldSimulationVerdicts.worldId,
        worldSimulationVerdicts.proposalId,
        worldSimulationVerdicts.verdictId,
      ],
    }).onDelete('restrict'),
    uniqueIndex('world_simulation_application_world_proposal_uidx').on(
      table.worldId,
      table.proposalId,
    ),
    uniqueIndex('world_simulation_application_exactly_once_uidx').on(
      table.worldId,
      table.proposalId,
      table.verdictId,
      table.adjudicatedProgramHash,
    ),
    uniqueIndex('world_simulation_application_revision_uidx')
      .on(table.worldId, table.toWorldRevision)
      .where(sql`${table.status} = 'applied' AND ${table.toWorldRevision} IS NOT NULL`),
    index('world_simulation_application_from_revision_idx')
      .on(table.worldId, table.fromWorldRevision)
      .where(sql`${table.status} = 'applied'`),
    index('world_simulation_application_stale_idx').on(
      table.worldId,
      table.status,
      table.actualWorldRevision,
    ),
    check(
      'world_simulation_application_status_valid',
      sql`${table.status} IN ('applied', 'stale')`,
    ),
    check(
      'world_simulation_application_status_shape_valid',
      sql`CASE WHEN ${table.status} = 'applied' THEN ${table.fromWorldRevision} IS NOT NULL AND ${table.toWorldRevision} IS NOT NULL AND ${table.tick} IS NOT NULL AND ${table.facts} IS NOT NULL AND ${table.ledgerRefs} IS NOT NULL AND ${table.appliedAt} IS NOT NULL AND ${table.expectedWorldRevision} IS NULL AND ${table.actualWorldRevision} IS NULL AND ${table.reason} IS NULL AND ${table.observedAt} IS NULL WHEN ${table.status} = 'stale' THEN ${table.fromWorldRevision} IS NULL AND ${table.toWorldRevision} IS NULL AND ${table.tick} IS NULL AND ${table.facts} IS NULL AND ${table.ledgerRefs} IS NULL AND ${table.appliedAt} IS NULL AND ${table.expectedWorldRevision} IS NOT NULL AND ${table.actualWorldRevision} IS NOT NULL AND ${table.reason} IS NOT NULL AND ${table.observedAt} IS NOT NULL ELSE false END IS TRUE`,
    ),
    check(
      'world_simulation_application_revision_valid',
      sql`CASE WHEN ${table.status} = 'applied' THEN ${table.fromWorldRevision} >= 0 AND ${table.toWorldRevision} = ${table.fromWorldRevision} + 1 AND ${table.tick} >= 0 WHEN ${table.status} = 'stale' THEN ${table.expectedWorldRevision} >= 0 AND ${table.actualWorldRevision} > ${table.expectedWorldRevision} ELSE false END IS TRUE`,
    ),
    check(
      'world_simulation_application_hashes_valid',
      sql`(${table.originalProgramHash} ~ '^sha256:[0-9a-f]{64}$' AND ${table.adjudicatedProgramHash} ~ '^sha256:[0-9a-f]{64}$') IS TRUE`,
    ),
    check(
      'world_simulation_application_facts_valid',
      sql`CASE WHEN ${table.status} = 'stale' THEN true WHEN jsonb_typeof(${table.facts}) = 'array' AND jsonb_typeof(${table.ledgerRefs}) = 'array' THEN jsonb_array_length(${table.facts}) <= 256 AND jsonb_array_length(${table.ledgerRefs}) <= 256 AND NOT jsonb_path_exists(${table.facts}, '$[*] ? (@.type() != "object" || !exists(@.kind))') AND NOT jsonb_path_exists(${table.ledgerRefs}, '$[*] ? (@.type() != "object" || !exists(@.entryId))') ELSE false END IS TRUE`,
    ),
    check(
      'world_simulation_application_reason_valid',
      sql`(${table.status} <> 'stale' OR char_length(${table.reason}) BETWEEN 1 AND 1000) IS TRUE`,
    ),
    check(
      'world_simulation_application_model_version_valid',
      sql`${table.modelVersion} = 1`,
    ),
  ],
);

export const worldSimulationLedgerEntries = pgTable(
  'wanjiedaoyou_world_simulation_ledger_entries',
  {
    entryId: uuid('entry_id').primaryKey().defaultRandom(),
    worldId: text('world_id')
      .notNull()
      .references(() => worldSimulationWorlds.worldId, { onDelete: 'restrict' }),
    applicationId: uuid('application_id'),
    factIndex: integer('fact_index'),
    worldRevision: bigint('world_revision', { mode: 'bigint' }).notNull(),
    resourceId: text('resource_id').notNull(),
    fromAccountKind: text('from_account_kind')
      .$type<'location' | 'actor' | 'escrow' | 'external' | 'mint' | 'burn'>()
      .notNull(),
    fromAccountKey: text('from_account_key').notNull(),
    fromAccountRef: jsonb('from_account_ref').$type<WorldLedgerAccountRef>().notNull(),
    toAccountKind: text('to_account_kind')
      .$type<'location' | 'actor' | 'escrow' | 'external' | 'mint' | 'burn'>()
      .notNull(),
    toAccountKey: text('to_account_key').notNull(),
    toAccountRef: jsonb('to_account_ref').$type<WorldLedgerAccountRef>().notNull(),
    amount: bigint('amount', { mode: 'bigint' }).notNull(),
    reason: text('reason')
      .$type<
        | 'harvest'
        | 'transport'
        | 'tribute'
        | 'trade'
        | 'upkeep'
        | 'construction'
        | 'other'
        | 'growth'
      >()
      .notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    foreignKey({
      name: 'world_sim_ledger_application_chain_fk',
      columns: [table.worldId, table.applicationId],
      foreignColumns: [
        worldSimulationApplications.worldId,
        worldSimulationApplications.applicationId,
      ],
    }).onDelete('restrict'),
    foreignKey({
      name: 'world_sim_ledger_resource_fk',
      columns: [table.worldId, table.resourceId],
      foreignColumns: [
        worldSimulationResourceKinds.worldId,
        worldSimulationResourceKinds.resourceId,
      ],
    }).onDelete('restrict'),
    uniqueIndex('world_simulation_ledger_application_fact_uidx')
      .on(table.applicationId, table.factIndex)
      .where(sql`${table.applicationId} IS NOT NULL AND ${table.factIndex} IS NOT NULL`),
    index('world_simulation_ledger_from_account_idx').on(
      table.worldId,
      table.resourceId,
      table.fromAccountKey,
    ),
    index('world_simulation_ledger_to_account_idx').on(
      table.worldId,
      table.resourceId,
      table.toAccountKey,
    ),
    index('world_simulation_ledger_revision_idx').on(
      table.worldId,
      table.worldRevision,
    ),
    index('world_simulation_ledger_application_idx').on(table.applicationId),
    check(
      'world_simulation_ledger_account_kinds_valid',
      sql`(${table.fromAccountKind} IN ('location', 'actor', 'escrow', 'external', 'mint', 'burn') AND ${table.toAccountKind} IN ('location', 'actor', 'escrow', 'external', 'mint', 'burn')) IS TRUE`,
    ),
    check(
      'world_simulation_ledger_account_refs_valid',
      sql`(jsonb_typeof(${table.fromAccountRef}) = 'object' AND jsonb_typeof(${table.toAccountRef}) = 'object' AND (${table.fromAccountRef}->>'kind') = ${table.fromAccountKind} AND (${table.toAccountRef}->>'kind') = ${table.toAccountKind}) IS TRUE`,
    ),
    check(
      'world_simulation_ledger_endpoints_valid',
      sql`(${table.fromAccountRef} <> ${table.toAccountRef} AND ${table.fromAccountKind} <> 'burn' AND ${table.toAccountKind} <> 'mint' AND NOT (${table.fromAccountKind} = 'mint' AND ${table.toAccountKind} = 'burn')) IS TRUE`,
    ),
    check(
      'world_simulation_ledger_canonical_keys_valid',
      sql`(${table.fromAccountKey} = CASE ${table.fromAccountKind}
        WHEN 'location' THEN CASE WHEN ${table.fromAccountRef}->'location'->>'kind' = 'area' THEN 'location:area/' || (${table.fromAccountRef}->'location'->>'areaId') || '/' || (${table.fromAccountRef}->'location'->>'placeId') WHEN ${table.fromAccountRef}->'location'->>'kind' = 'node' THEN 'location:node/' || (${table.fromAccountRef}->'location'->>'nodeId') ELSE NULL END
        WHEN 'actor' THEN 'actor:' || (${table.fromAccountRef}->'actor'->>'kind') || ':' || (${table.fromAccountRef}->'actor'->>'id')
        WHEN 'escrow' THEN 'escrow:' || (${table.fromAccountRef}->>'escrowId')
        WHEN 'external' THEN 'external:' || (${table.fromAccountRef}->>'externalId')
        WHEN 'mint' THEN 'mint'
        WHEN 'burn' THEN 'burn'
        ELSE NULL END
        AND ${table.toAccountKey} = CASE ${table.toAccountKind}
        WHEN 'location' THEN CASE WHEN ${table.toAccountRef}->'location'->>'kind' = 'area' THEN 'location:area/' || (${table.toAccountRef}->'location'->>'areaId') || '/' || (${table.toAccountRef}->'location'->>'placeId') WHEN ${table.toAccountRef}->'location'->>'kind' = 'node' THEN 'location:node/' || (${table.toAccountRef}->'location'->>'nodeId') ELSE NULL END
        WHEN 'actor' THEN 'actor:' || (${table.toAccountRef}->'actor'->>'kind') || ':' || (${table.toAccountRef}->'actor'->>'id')
        WHEN 'escrow' THEN 'escrow:' || (${table.toAccountRef}->>'escrowId')
        WHEN 'external' THEN 'external:' || (${table.toAccountRef}->>'externalId')
        WHEN 'mint' THEN 'mint'
        WHEN 'burn' THEN 'burn'
        ELSE NULL END) IS TRUE`,
    ),
    check(
      'world_simulation_ledger_application_fact_pairing_valid',
      sql`((${table.applicationId} IS NULL) = (${table.factIndex} IS NULL)) IS TRUE`,
    ),
    check(
      'world_simulation_ledger_amount_valid',
      sql`(${table.amount} > 0 AND ${table.amount} <= 999999999999999999) IS TRUE`,
    ),
    check(
      'world_simulation_ledger_reason_valid',
      sql`${table.reason} IN ('harvest', 'transport', 'tribute', 'trade', 'upkeep', 'construction', 'other', 'growth')`,
    ),
    check(
      'world_simulation_ledger_growth_endpoints_valid',
      sql`(${table.reason} <> 'growth' OR (${table.fromAccountKind} = 'mint' AND ${table.toAccountKind} = 'location')) IS TRUE`,
    ),
    check(
      'world_simulation_ledger_fact_index_valid',
      sql`(${table.factIndex} IS NULL OR ${table.factIndex} BETWEEN 0 AND 255) IS TRUE`,
    ),
    check(
      'world_simulation_ledger_revision_valid',
      sql`${table.worldRevision} >= 0`,
    ),
  ],
);

export const worldSimulationAppliedFacts = pgTable(
  'wanjiedaoyou_world_simulation_applied_facts',
  {
    factId: uuid('fact_id').primaryKey().defaultRandom(),
    worldId: text('world_id')
      .notNull()
      .references(() => worldSimulationWorlds.worldId, { onDelete: 'restrict' }),
    applicationId: uuid('application_id').notNull(),
    factIndex: integer('fact_index').notNull(),
    kind: text('kind').$type<WorldFactV1['kind']>().notNull(),
    fact: jsonb('fact').$type<WorldFactV1>().notNull(),
    worldRevision: bigint('world_revision', { mode: 'bigint' }).notNull(),
    tick: bigint('tick', { mode: 'bigint' }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    foreignKey({
      name: 'world_sim_applied_facts_application_chain_fk',
      columns: [table.worldId, table.applicationId],
      foreignColumns: [
        worldSimulationApplications.worldId,
        worldSimulationApplications.applicationId,
      ],
    }).onDelete('restrict'),
    uniqueIndex('world_simulation_applied_fact_index_uidx').on(
      table.applicationId,
      table.factIndex,
    ),
    index('world_simulation_applied_fact_kind_idx').on(
      table.worldId,
      table.kind,
      table.worldRevision,
    ),
    index('world_simulation_applied_fact_revision_idx').on(
      table.worldId,
      table.worldRevision,
    ),
    check(
      'world_simulation_applied_fact_kind_valid',
      sql`${table.kind} IN ('stock.grown', 'stock.settled', 'stock.transferred', 'population.transitioned', 'cache.created', 'cache.claimed', 'cache.decayed', 'npc.moved', 'npc.terminated', 'relation.updated', 'doctrine.revised', 'schedule.created', 'activity.observed')`,
    ),
    check(
      'world_simulation_applied_fact_json_valid',
      sql`CASE WHEN jsonb_typeof(${table.fact}) = 'object' THEN (${table.fact}->>'kind') = ${table.kind} ELSE false END IS TRUE`,
    ),
    check(
      'world_simulation_applied_fact_index_valid',
      sql`(${table.factIndex} BETWEEN 0 AND 255 AND ${table.worldRevision} >= 0 AND ${table.tick} >= 0) IS TRUE`,
    ),
  ],
);

export const worldSimulationSchedules = pgTable(
  'wanjiedaoyou_world_simulation_schedules',
  {
    worldId: text('world_id')
      .notNull()
      .references(() => worldSimulationWorlds.worldId, { onDelete: 'restrict' }),
    scheduleId: text('schedule_id').notNull(),
    dueTick: bigint('due_tick', { mode: 'bigint' }).notNull(),
    // Null means a one-shot schedule; positive values reschedule the next
    // occurrence by that many ticks after the previous due tick.
    repeatEveryTicks: integer('repeat_every_ticks'),
    actorKind: text('actor_kind')
      .$type<'faction' | 'npc' | 'aggregate' | 'player' | 'world'>()
      .notNull(),
    actorId: text('actor_id').notNull(),
    actorKey: text('actor_key').notNull(),
    actor: jsonb('actor').$type<WorldActorRef>().notNull(),
    intent: jsonb('intent').$type<WorldTransitionIntent>().notNull(),
    // Stable deterministic handler routing key for runtime schedule execution.
    // Null is valid for legacy rows and for schedules handled manually.
    handlerKey: text('handler_key'),
    status: text('status')
      .$type<'pending' | 'claimed' | 'completed' | 'cancelled'>()
      .notNull()
      .default('pending'),
    sourceApplicationId: uuid('source_application_id'),
    sourceWorldRevision: bigint('source_world_revision', { mode: 'bigint' }),
    claimedBy: text('claimed_by'),
    claimedAt: timestamp('claimed_at', { withTimezone: true }),
    leaseUntil: timestamp('lease_until', { withTimezone: true }),
    leaseToken: uuid('lease_token'),
    completedAt: timestamp('completed_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    primaryKey({ name: 'world_sim_schedules_pk', columns: [table.worldId, table.scheduleId] }),
    foreignKey({
      name: 'world_sim_schedules_application_chain_fk',
      columns: [table.worldId, table.sourceApplicationId],
      foreignColumns: [
        worldSimulationApplications.worldId,
        worldSimulationApplications.applicationId,
      ],
    }).onDelete('restrict'),
    index('world_simulation_schedule_due_idx')
      .on(table.worldId, table.dueTick)
      .where(sql`${table.status} IN ('pending', 'claimed')`),
    index('world_simulation_schedule_lease_idx')
      .on(table.worldId, table.leaseUntil)
      .where(sql`${table.status} = 'claimed'`),
    check(
      'world_simulation_schedule_id_valid',
      sql`${table.scheduleId} ~ '^[A-Za-z0-9][A-Za-z0-9._:-]{0,95}$'`,
    ),
    check(
      'world_simulation_schedule_tick_valid',
      sql`(${table.dueTick} >= 0 AND (${table.sourceWorldRevision} IS NULL OR ${table.sourceWorldRevision} >= 0)) IS TRUE`,
    ),
    check(
      'world_simulation_schedule_repeat_valid',
      sql`${table.repeatEveryTicks} IS NULL OR (${table.repeatEveryTicks} >= 1 AND ${table.repeatEveryTicks} <= 3650)`,
    ),
    check(
      'world_simulation_schedule_handler_key_valid',
      sql`${table.handlerKey} IS NULL OR ${table.handlerKey} ~ '^[A-Za-z0-9][A-Za-z0-9._:-]{0,95}$'`,
    ),
    check(
      'world_simulation_schedule_actor_valid',
      sql`(${table.actorKind} IN ('faction', 'npc', 'aggregate', 'player', 'world') AND ${table.actorKey} = ${table.actorKind} || ':' || ${table.actorId} AND (${table.actor}->>'kind') = ${table.actorKind} AND (${table.actor}->>'id') = ${table.actorId} AND jsonb_typeof(${table.actor}) = 'object') IS TRUE`,
    ),
    check(
      'world_simulation_schedule_intent_valid',
      sql`(jsonb_typeof(${table.intent}) = 'object' AND char_length(${table.intent}->>'summary') BETWEEN 1 AND 500 AND char_length(${table.intent}->>'rationale') BETWEEN 1 AND 2000 AND jsonb_typeof(${table.intent}->'knowledgeRefs') = 'array' AND NOT jsonb_path_exists(${table.intent}->'knowledgeRefs', '$[*] ? (@.type() != "object" || !exists(@.source) || !exists(@.refId))')) IS TRUE`,
    ),
    check(
      'world_simulation_schedule_status_valid',
      sql`${table.status} IN ('pending', 'claimed', 'completed', 'cancelled')`,
    ),
    check(
      'world_simulation_schedule_claim_valid',
      sql`((${table.status} = 'pending' AND ${table.claimedBy} IS NULL AND ${table.claimedAt} IS NULL AND ${table.leaseUntil} IS NULL AND ${table.leaseToken} IS NULL AND ${table.completedAt} IS NULL) OR (${table.status} = 'claimed' AND ${table.claimedBy} IS NOT NULL AND ${table.claimedAt} IS NOT NULL AND ${table.leaseUntil} IS NOT NULL AND ${table.leaseToken} IS NOT NULL AND ${table.completedAt} IS NULL) OR (${table.status} = 'completed' AND ${table.claimedBy} IS NULL AND ${table.claimedAt} IS NULL AND ${table.leaseUntil} IS NULL AND ${table.leaseToken} IS NULL AND ${table.completedAt} IS NOT NULL) OR (${table.status} = 'cancelled' AND ${table.claimedBy} IS NULL AND ${table.claimedAt} IS NULL AND ${table.leaseUntil} IS NULL AND ${table.leaseToken} IS NULL AND ${table.completedAt} IS NULL)) IS TRUE`,
    ),
  ],
);

// 玩家世界状态（M17）：玩家身份为 cultivatorId，仅作为协议 actor，不写入内容 actor 表。
// 这两张表是永久审计记录：不绑定 cultivators 外键，角色删除不会级联删除玩家发现或动作回执；
// 世界删除同样被 restrict 阻止。玩家背包与资源事件不在这里落库，动作结果只保存物品标识与十进制数量字符串。

export const worldSimulationPlayerDiscoveries = pgTable(
  'wanjiedaoyou_world_simulation_player_discoveries',
  {
    discoveryId: uuid('discovery_id').primaryKey().defaultRandom(),
    worldId: text('world_id')
      .notNull()
      .references(() => worldSimulationWorlds.worldId, { onDelete: 'restrict' }),
    playerId: uuid('player_id').notNull(),
    subjectKind: text('subject_kind').$type<'cache' | 'npc'>().notNull(),
    subjectId: text('subject_id').notNull(),
    worldRevision: bigint('world_revision', { mode: 'bigint' }).notNull(),
    evidenceRefs: jsonb('evidence_refs').$type<WorldKnowledgeRef[]>().notNull(),
    modelVersion: integer('model_version').notNull().default(1),
    discoveredAt: timestamp('discovered_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('world_simulation_player_discovery_subject_uidx').on(
      table.worldId,
      table.playerId,
      table.subjectKind,
      table.subjectId,
    ),
    index('world_simulation_player_discovery_player_idx').on(
      table.worldId,
      table.playerId,
      table.discoveredAt,
      table.discoveryId,
    ),
    check(
      'world_simulation_player_discovery_subject_kind_valid',
      sql`${table.subjectKind} IN ('cache', 'npc')`,
    ),
    check(
      'world_simulation_player_discovery_subject_id_valid',
      sql`${table.subjectId} ~ '^[A-Za-z0-9][A-Za-z0-9._:-]{0,95}$'`,
    ),
    check(
      'world_simulation_player_discovery_world_revision_valid',
      sql`${table.worldRevision} >= 0 AND ${table.worldRevision} <= 9007199254740991`,
    ),
    check(
      'world_simulation_player_discovery_evidence_valid',
      sql`CASE WHEN jsonb_typeof(${table.evidenceRefs}) = 'array' THEN jsonb_array_length(${table.evidenceRefs}) BETWEEN 1 AND 16 AND NOT jsonb_path_exists(${table.evidenceRefs}, '$[*] ? (@.type() != "object" || !exists(@.source) || !exists(@.refId))') ELSE false END IS TRUE`,
    ),
    check(
      'world_simulation_player_discovery_model_version_valid',
      sql`${table.modelVersion} = 1`,
    ),
  ],
);

export const worldSimulationPlayerActions = pgTable(
  'wanjiedaoyou_world_simulation_player_actions',
  {
    actionId: uuid('action_id').primaryKey().defaultRandom(),
    worldId: text('world_id')
      .notNull()
      .references(() => worldSimulationWorlds.worldId, { onDelete: 'restrict' }),
    playerId: uuid('player_id').notNull(),
    actionKind: text('action_kind').$type<'harvest' | 'cache.claim'>().notNull(),
    requestId: uuid('request_id').notNull(),
    fingerprint: text('fingerprint').notNull(),
    worldRevisionBefore: bigint('world_revision_before', { mode: 'bigint' }).notNull(),
    worldRevisionAfter: bigint('world_revision_after', { mode: 'bigint' }).notNull(),
    entityKind: text('entity_kind').$type<'stock' | 'cache'>().notNull(),
    entityRef: jsonb('entity_ref').$type<Record<string, unknown>>().notNull(),
    entityRevisionBefore: bigint('entity_revision_before', { mode: 'bigint' }).notNull(),
    entityRevisionAfter: bigint('entity_revision_after', { mode: 'bigint' }).notNull(),
    result: jsonb('result').$type<Record<string, unknown>>().notNull(),
    evidenceRefs: jsonb('evidence_refs').$type<WorldKnowledgeRef[]>().notNull(),
    modelVersion: integer('model_version').notNull().default(1),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('world_simulation_player_action_request_uidx').on(
      table.worldId,
      table.playerId,
      table.actionKind,
      table.requestId,
    ),
    index('world_simulation_player_action_player_idx').on(
      table.worldId,
      table.playerId,
      table.actionKind,
      table.createdAt,
      table.actionId,
    ),
    check(
      'world_simulation_player_action_kind_valid',
      sql`${table.actionKind} IN ('harvest', 'cache.claim')`,
    ),
    check(
      'world_simulation_player_action_entity_kind_valid',
      sql`((${table.actionKind} = 'harvest' AND ${table.entityKind} = 'stock') OR (${table.actionKind} = 'cache.claim' AND ${table.entityKind} = 'cache')) IS TRUE`,
    ),
    check(
      'world_simulation_player_action_fingerprint_valid',
      sql`${table.fingerprint} ~ '^sha256:[0-9a-f]{64}$'`,
    ),
    check(
      'world_simulation_player_action_world_revision_valid',
      sql`${table.worldRevisionBefore} >= 0 AND ${table.worldRevisionAfter} = ${table.worldRevisionBefore} + 1 AND ${table.worldRevisionAfter} <= 9007199254740991`,
    ),
    check(
      'world_simulation_player_action_entity_revision_valid',
      sql`${table.entityRevisionBefore} >= 0 AND ${table.entityRevisionAfter} = ${table.entityRevisionBefore} + 1 AND ${table.entityRevisionAfter} <= 9007199254740991`,
    ),
    check(
      'world_simulation_player_action_entity_ref_valid',
      sql`CASE WHEN jsonb_typeof(${table.entityRef}) = 'object' AND (${table.entityRef}->>'version') = '1' AND (${table.entityRef}->>'worldId') = ${table.worldId} AND (${table.entityRef}->>'kind') = ${table.entityKind} THEN CASE WHEN ${table.entityKind} = 'stock' THEN (${table.entityRef}->>'resourceId') ~ '^[a-z][a-z0-9]*([._-][a-z0-9]+)*$' AND jsonb_typeof(${table.entityRef}->'location') = 'object' AND (${table.entityRef}->'location'->>'kind') IN ('area', 'node') WHEN ${table.entityKind} = 'cache' THEN (${table.entityRef}->>'cacheId') ~ '^[A-Za-z0-9][A-Za-z0-9._:-]{0,95}$' ELSE false END ELSE false END IS TRUE`,
    ),
    check(
      'world_simulation_player_action_result_valid',
      sql`CASE WHEN jsonb_typeof(${table.result}) = 'object' AND (${table.result}->>'version') = '1' AND (${table.result}->>'kind') = ${table.actionKind} THEN CASE WHEN ${table.actionKind} = 'harvest' THEN jsonb_typeof(${table.result}->'granted') = 'array' AND jsonb_array_length(${table.result}->'granted') BETWEEN 1 AND 64 AND (${table.result}->>'stockAmountAfter') ~ '^(0|[1-9][0-9]{0,17})$' AND (${table.result}->>'stockCapacityAfter') ~ '^(0|[1-9][0-9]{0,17})$' WHEN ${table.actionKind} = 'cache.claim' THEN jsonb_typeof(${table.result}->'claimedItems') = 'array' AND jsonb_array_length(${table.result}->'claimedItems') BETWEEN 1 AND 64 ELSE false END ELSE false END IS TRUE`,
    ),
    check(
      'world_simulation_player_action_evidence_valid',
      sql`CASE WHEN jsonb_typeof(${table.evidenceRefs}) = 'array' THEN jsonb_array_length(${table.evidenceRefs}) BETWEEN 1 AND 16 AND NOT jsonb_path_exists(${table.evidenceRefs}, '$[*] ? (@.type() != "object" || !exists(@.source) || !exists(@.refId))') ELSE false END IS TRUE`,
    ),
    check(
      'world_simulation_player_action_model_version_valid',
      sql`${table.modelVersion} = 1`,
    ),
  ],
);
