CREATE TABLE "wanjiedaoyou_world_simulation_actors" (
	"world_id" text NOT NULL,
	"actor_key" text NOT NULL,
	"actor_kind" text NOT NULL,
	"actor_id" text NOT NULL,
	"display_name" text NOT NULL,
	"home_location" jsonb NOT NULL,
	"story_protected" boolean DEFAULT false NOT NULL,
	"npc_role" text,
	"sect_id" text,
	"aliases" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"source_refs" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"metadata" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"model_version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "world_sim_actors_pk" PRIMARY KEY("world_id","actor_key"),
	CONSTRAINT "world_simulation_actor_kind_valid" CHECK ("wanjiedaoyou_world_simulation_actors"."actor_kind" IN ('faction', 'npc', 'aggregate')),
	CONSTRAINT "world_simulation_actor_key_valid" CHECK ("wanjiedaoyou_world_simulation_actors"."actor_key" = "wanjiedaoyou_world_simulation_actors"."actor_kind" || ':' || "wanjiedaoyou_world_simulation_actors"."actor_id"),
	CONSTRAINT "world_simulation_actor_id_valid" CHECK ("wanjiedaoyou_world_simulation_actors"."actor_id" ~ '^[A-Za-z0-9][A-Za-z0-9._:-]{0,95}$'),
	CONSTRAINT "world_simulation_actor_npc_role_valid" CHECK (("wanjiedaoyou_world_simulation_actors"."actor_kind" = 'npc') = ("wanjiedaoyou_world_simulation_actors"."npc_role" IS NOT NULL) AND ("wanjiedaoyou_world_simulation_actors"."npc_role" IS NULL OR "wanjiedaoyou_world_simulation_actors"."npc_role" IN ('core', 'simulated'))),
	CONSTRAINT "world_simulation_actor_story_protection_valid" CHECK ("wanjiedaoyou_world_simulation_actors"."story_protected" = false OR "wanjiedaoyou_world_simulation_actors"."actor_kind" = 'npc'),
	CONSTRAINT "world_simulation_actor_home_location_valid" CHECK (CASE WHEN "wanjiedaoyou_world_simulation_actors"."home_location"->>'kind' = 'area' THEN "wanjiedaoyou_world_simulation_actors"."home_location"->>'areaId' IS NOT NULL AND "wanjiedaoyou_world_simulation_actors"."home_location"->>'placeId' IS NOT NULL ELSE "wanjiedaoyou_world_simulation_actors"."home_location"->>'kind' = 'node' AND "wanjiedaoyou_world_simulation_actors"."home_location"->>'nodeId' IS NOT NULL END IS TRUE),
	CONSTRAINT "world_simulation_actor_sect_valid" CHECK ("wanjiedaoyou_world_simulation_actors"."sect_id" IS NULL OR ("wanjiedaoyou_world_simulation_actors"."actor_kind" = 'faction' AND "wanjiedaoyou_world_simulation_actors"."sect_id" ~ '^[A-Za-z0-9][A-Za-z0-9._:-]{0,95}$'))
);
--> statement-breakpoint
CREATE TABLE "wanjiedaoyou_world_simulation_applications" (
	"application_id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"world_id" text NOT NULL,
	"proposal_id" uuid NOT NULL,
	"verdict_id" uuid NOT NULL,
	"status" text NOT NULL,
	"original_program_hash" text NOT NULL,
	"adjudicated_program_hash" text NOT NULL,
	"from_world_revision" bigint,
	"to_world_revision" bigint,
	"tick" bigint,
	"facts" jsonb,
	"ledger_refs" jsonb,
	"expected_world_revision" bigint,
	"actual_world_revision" bigint,
	"reason" text,
	"model_version" integer DEFAULT 1 NOT NULL,
	"applied_at" timestamp with time zone,
	"observed_at" timestamp with time zone,
	CONSTRAINT "world_simulation_application_world_identity_unique" UNIQUE("world_id","application_id"),
	CONSTRAINT "world_simulation_application_status_valid" CHECK ("wanjiedaoyou_world_simulation_applications"."status" IN ('applied', 'stale')),
	CONSTRAINT "world_simulation_application_status_shape_valid" CHECK (CASE WHEN "wanjiedaoyou_world_simulation_applications"."status" = 'applied' THEN "wanjiedaoyou_world_simulation_applications"."from_world_revision" IS NOT NULL AND "wanjiedaoyou_world_simulation_applications"."to_world_revision" IS NOT NULL AND "wanjiedaoyou_world_simulation_applications"."tick" IS NOT NULL AND "wanjiedaoyou_world_simulation_applications"."facts" IS NOT NULL AND "wanjiedaoyou_world_simulation_applications"."ledger_refs" IS NOT NULL AND "wanjiedaoyou_world_simulation_applications"."applied_at" IS NOT NULL AND "wanjiedaoyou_world_simulation_applications"."expected_world_revision" IS NULL AND "wanjiedaoyou_world_simulation_applications"."actual_world_revision" IS NULL AND "wanjiedaoyou_world_simulation_applications"."reason" IS NULL AND "wanjiedaoyou_world_simulation_applications"."observed_at" IS NULL WHEN "wanjiedaoyou_world_simulation_applications"."status" = 'stale' THEN "wanjiedaoyou_world_simulation_applications"."from_world_revision" IS NULL AND "wanjiedaoyou_world_simulation_applications"."to_world_revision" IS NULL AND "wanjiedaoyou_world_simulation_applications"."tick" IS NULL AND "wanjiedaoyou_world_simulation_applications"."facts" IS NULL AND "wanjiedaoyou_world_simulation_applications"."ledger_refs" IS NULL AND "wanjiedaoyou_world_simulation_applications"."applied_at" IS NULL AND "wanjiedaoyou_world_simulation_applications"."expected_world_revision" IS NOT NULL AND "wanjiedaoyou_world_simulation_applications"."actual_world_revision" IS NOT NULL AND "wanjiedaoyou_world_simulation_applications"."reason" IS NOT NULL AND "wanjiedaoyou_world_simulation_applications"."observed_at" IS NOT NULL ELSE false END IS TRUE),
	CONSTRAINT "world_simulation_application_revision_valid" CHECK (CASE WHEN "wanjiedaoyou_world_simulation_applications"."status" = 'applied' THEN "wanjiedaoyou_world_simulation_applications"."from_world_revision" >= 0 AND "wanjiedaoyou_world_simulation_applications"."to_world_revision" = "wanjiedaoyou_world_simulation_applications"."from_world_revision" + 1 AND "wanjiedaoyou_world_simulation_applications"."tick" >= 0 WHEN "wanjiedaoyou_world_simulation_applications"."status" = 'stale' THEN "wanjiedaoyou_world_simulation_applications"."expected_world_revision" >= 0 AND "wanjiedaoyou_world_simulation_applications"."actual_world_revision" > "wanjiedaoyou_world_simulation_applications"."expected_world_revision" ELSE false END IS TRUE),
	CONSTRAINT "world_simulation_application_hashes_valid" CHECK (("wanjiedaoyou_world_simulation_applications"."original_program_hash" ~ '^sha256:[0-9a-f]{64}$' AND "wanjiedaoyou_world_simulation_applications"."adjudicated_program_hash" ~ '^sha256:[0-9a-f]{64}$') IS TRUE),
	CONSTRAINT "world_simulation_application_facts_valid" CHECK (CASE WHEN "wanjiedaoyou_world_simulation_applications"."status" = 'stale' THEN true WHEN jsonb_typeof("wanjiedaoyou_world_simulation_applications"."facts") = 'array' AND jsonb_typeof("wanjiedaoyou_world_simulation_applications"."ledger_refs") = 'array' THEN jsonb_array_length("wanjiedaoyou_world_simulation_applications"."facts") <= 256 AND jsonb_array_length("wanjiedaoyou_world_simulation_applications"."ledger_refs") <= 256 AND NOT jsonb_path_exists("wanjiedaoyou_world_simulation_applications"."facts", '$[*] ? (@.type() != "object" || !exists(@.kind))') AND NOT jsonb_path_exists("wanjiedaoyou_world_simulation_applications"."ledger_refs", '$[*] ? (@.type() != "object" || !exists(@.entryId))') ELSE false END IS TRUE),
	CONSTRAINT "world_simulation_application_reason_valid" CHECK (("wanjiedaoyou_world_simulation_applications"."status" <> 'stale' OR char_length("wanjiedaoyou_world_simulation_applications"."reason") BETWEEN 1 AND 1000) IS TRUE),
	CONSTRAINT "world_simulation_application_model_version_valid" CHECK ("wanjiedaoyou_world_simulation_applications"."model_version" = 1)
);
--> statement-breakpoint
CREATE TABLE "wanjiedaoyou_world_simulation_applied_facts" (
	"fact_id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"world_id" text NOT NULL,
	"application_id" uuid NOT NULL,
	"fact_index" integer NOT NULL,
	"kind" text NOT NULL,
	"fact" jsonb NOT NULL,
	"world_revision" bigint NOT NULL,
	"tick" bigint NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "world_simulation_applied_fact_kind_valid" CHECK ("wanjiedaoyou_world_simulation_applied_facts"."kind" IN ('stock.grown', 'stock.transferred', 'population.transitioned', 'cache.created', 'cache.claimed', 'relation.updated', 'doctrine.revised', 'schedule.created')),
	CONSTRAINT "world_simulation_applied_fact_json_valid" CHECK (CASE WHEN jsonb_typeof("wanjiedaoyou_world_simulation_applied_facts"."fact") = 'object' THEN ("wanjiedaoyou_world_simulation_applied_facts"."fact"->>'kind') = "wanjiedaoyou_world_simulation_applied_facts"."kind" ELSE false END IS TRUE),
	CONSTRAINT "world_simulation_applied_fact_index_valid" CHECK (("wanjiedaoyou_world_simulation_applied_facts"."fact_index" BETWEEN 0 AND 255 AND "wanjiedaoyou_world_simulation_applied_facts"."world_revision" >= 0 AND "wanjiedaoyou_world_simulation_applied_facts"."tick" >= 0) IS TRUE)
);
--> statement-breakpoint
CREATE TABLE "wanjiedaoyou_world_simulation_caches" (
	"world_id" text NOT NULL,
	"cache_id" text NOT NULL,
	"location_key" text NOT NULL,
	"location" jsonb NOT NULL,
	"source_actor_key" text NOT NULL,
	"source_actor" jsonb NOT NULL,
	"items" jsonb NOT NULL,
	"status" text NOT NULL,
	"claimed_by_key" text,
	"claimed_by" jsonb,
	"revision" bigint NOT NULL,
	"created_world_revision" bigint NOT NULL,
	"model_version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"claimed_at" timestamp with time zone,
	"decayed_at" timestamp with time zone,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "world_sim_caches_pk" PRIMARY KEY("world_id","cache_id"),
	CONSTRAINT "world_simulation_cache_id_valid" CHECK ("wanjiedaoyou_world_simulation_caches"."cache_id" ~ '^[A-Za-z0-9][A-Za-z0-9._:-]{0,95}$'),
	CONSTRAINT "world_simulation_cache_status_valid" CHECK ("wanjiedaoyou_world_simulation_caches"."status" IN ('available', 'claimed', 'decayed')),
	CONSTRAINT "world_simulation_cache_claim_state_valid" CHECK ((("wanjiedaoyou_world_simulation_caches"."status" = 'available' AND "wanjiedaoyou_world_simulation_caches"."claimed_by_key" IS NULL AND "wanjiedaoyou_world_simulation_caches"."claimed_by" IS NULL AND "wanjiedaoyou_world_simulation_caches"."claimed_at" IS NULL AND "wanjiedaoyou_world_simulation_caches"."decayed_at" IS NULL) OR ("wanjiedaoyou_world_simulation_caches"."status" = 'claimed' AND "wanjiedaoyou_world_simulation_caches"."claimed_by_key" IS NOT NULL AND "wanjiedaoyou_world_simulation_caches"."claimed_by" IS NOT NULL AND "wanjiedaoyou_world_simulation_caches"."claimed_at" IS NOT NULL AND "wanjiedaoyou_world_simulation_caches"."decayed_at" IS NULL) OR ("wanjiedaoyou_world_simulation_caches"."status" = 'decayed' AND "wanjiedaoyou_world_simulation_caches"."claimed_by_key" IS NULL AND "wanjiedaoyou_world_simulation_caches"."claimed_by" IS NULL AND "wanjiedaoyou_world_simulation_caches"."claimed_at" IS NULL AND "wanjiedaoyou_world_simulation_caches"."decayed_at" IS NOT NULL)) IS TRUE),
	CONSTRAINT "world_simulation_cache_source_valid" CHECK ((jsonb_typeof("wanjiedaoyou_world_simulation_caches"."source_actor") = 'object' AND "wanjiedaoyou_world_simulation_caches"."source_actor_key" = ("wanjiedaoyou_world_simulation_caches"."source_actor"->>'kind') || ':' || ("wanjiedaoyou_world_simulation_caches"."source_actor"->>'id') AND ("wanjiedaoyou_world_simulation_caches"."source_actor"->>'kind') IN ('faction', 'npc', 'aggregate', 'player') AND ("wanjiedaoyou_world_simulation_caches"."claimed_by_key" IS NULL OR (jsonb_typeof("wanjiedaoyou_world_simulation_caches"."claimed_by") = 'object' AND "wanjiedaoyou_world_simulation_caches"."claimed_by_key" = ("wanjiedaoyou_world_simulation_caches"."claimed_by"->>'kind') || ':' || ("wanjiedaoyou_world_simulation_caches"."claimed_by"->>'id')))) IS TRUE),
	CONSTRAINT "world_simulation_cache_items_valid" CHECK (CASE WHEN jsonb_typeof("wanjiedaoyou_world_simulation_caches"."items") = 'array' THEN jsonb_array_length("wanjiedaoyou_world_simulation_caches"."items") BETWEEN 1 AND 64 AND NOT jsonb_path_exists("wanjiedaoyou_world_simulation_caches"."items", '$[*] ? (@.type() != "object" || !exists(@.itemId) || !exists(@.quantity))') ELSE false END IS TRUE),
	CONSTRAINT "world_simulation_cache_location_json_valid" CHECK (CASE WHEN "wanjiedaoyou_world_simulation_caches"."location"->>'kind' = 'area' THEN "wanjiedaoyou_world_simulation_caches"."location_key" = 'area/' || ("wanjiedaoyou_world_simulation_caches"."location"->>'areaId') || '/' || ("wanjiedaoyou_world_simulation_caches"."location"->>'placeId') WHEN "wanjiedaoyou_world_simulation_caches"."location"->>'kind' = 'node' THEN "wanjiedaoyou_world_simulation_caches"."location_key" = 'node/' || ("wanjiedaoyou_world_simulation_caches"."location"->>'nodeId') ELSE false END IS TRUE),
	CONSTRAINT "world_simulation_cache_revision_valid" CHECK ("wanjiedaoyou_world_simulation_caches"."revision" >= 0 AND "wanjiedaoyou_world_simulation_caches"."created_world_revision" >= 0)
);
--> statement-breakpoint
CREATE TABLE "wanjiedaoyou_world_simulation_doctrine_revisions" (
	"world_id" text NOT NULL,
	"revision_id" text NOT NULL,
	"npc_actor_key" text NOT NULL,
	"based_on_revision_id" text,
	"doctrine_ref" text NOT NULL,
	"evidence_refs" jsonb NOT NULL,
	"summary" text NOT NULL,
	"world_revision" bigint NOT NULL,
	"model_version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "world_sim_doctrine_pk" PRIMARY KEY("world_id","revision_id"),
	CONSTRAINT "world_simulation_doctrine_revision_id_valid" CHECK ("wanjiedaoyou_world_simulation_doctrine_revisions"."revision_id" ~ '^[A-Za-z0-9][A-Za-z0-9._:-]{0,95}$'),
	CONSTRAINT "world_simulation_doctrine_npc_key_valid" CHECK ("wanjiedaoyou_world_simulation_doctrine_revisions"."npc_actor_key" LIKE 'npc:%'),
	CONSTRAINT "world_simulation_doctrine_basis_valid" CHECK ("wanjiedaoyou_world_simulation_doctrine_revisions"."based_on_revision_id" IS NULL OR "wanjiedaoyou_world_simulation_doctrine_revisions"."based_on_revision_id" <> "wanjiedaoyou_world_simulation_doctrine_revisions"."revision_id"),
	CONSTRAINT "world_simulation_doctrine_evidence_valid" CHECK (CASE WHEN jsonb_typeof("wanjiedaoyou_world_simulation_doctrine_revisions"."evidence_refs") = 'array' THEN jsonb_array_length("wanjiedaoyou_world_simulation_doctrine_revisions"."evidence_refs") BETWEEN 1 AND 16 AND NOT jsonb_path_exists("wanjiedaoyou_world_simulation_doctrine_revisions"."evidence_refs", '$[*] ? (@.type() != "object" || !exists(@.source) || !exists(@.refId))') ELSE false END IS TRUE),
	CONSTRAINT "world_simulation_doctrine_summary_valid" CHECK (char_length("wanjiedaoyou_world_simulation_doctrine_revisions"."summary") BETWEEN 1 AND 1000),
	CONSTRAINT "world_simulation_doctrine_world_revision_valid" CHECK ("wanjiedaoyou_world_simulation_doctrine_revisions"."world_revision" >= 0)
);
--> statement-breakpoint
CREATE TABLE "wanjiedaoyou_world_simulation_ledger_entries" (
	"entry_id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"world_id" text NOT NULL,
	"application_id" uuid,
	"fact_index" integer,
	"world_revision" bigint NOT NULL,
	"resource_id" text NOT NULL,
	"from_account_kind" text NOT NULL,
	"from_account_key" text NOT NULL,
	"from_account_ref" jsonb NOT NULL,
	"to_account_kind" text NOT NULL,
	"to_account_key" text NOT NULL,
	"to_account_ref" jsonb NOT NULL,
	"amount" bigint NOT NULL,
	"reason" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "world_simulation_ledger_account_kinds_valid" CHECK (("wanjiedaoyou_world_simulation_ledger_entries"."from_account_kind" IN ('location', 'actor', 'escrow', 'external', 'mint', 'burn') AND "wanjiedaoyou_world_simulation_ledger_entries"."to_account_kind" IN ('location', 'actor', 'escrow', 'external', 'mint', 'burn')) IS TRUE),
	CONSTRAINT "world_simulation_ledger_account_refs_valid" CHECK ((jsonb_typeof("wanjiedaoyou_world_simulation_ledger_entries"."from_account_ref") = 'object' AND jsonb_typeof("wanjiedaoyou_world_simulation_ledger_entries"."to_account_ref") = 'object' AND ("wanjiedaoyou_world_simulation_ledger_entries"."from_account_ref"->>'kind') = "wanjiedaoyou_world_simulation_ledger_entries"."from_account_kind" AND ("wanjiedaoyou_world_simulation_ledger_entries"."to_account_ref"->>'kind') = "wanjiedaoyou_world_simulation_ledger_entries"."to_account_kind") IS TRUE),
	CONSTRAINT "world_simulation_ledger_endpoints_valid" CHECK (("wanjiedaoyou_world_simulation_ledger_entries"."from_account_ref" <> "wanjiedaoyou_world_simulation_ledger_entries"."to_account_ref" AND "wanjiedaoyou_world_simulation_ledger_entries"."from_account_kind" <> 'burn' AND "wanjiedaoyou_world_simulation_ledger_entries"."to_account_kind" <> 'mint' AND NOT ("wanjiedaoyou_world_simulation_ledger_entries"."from_account_kind" = 'mint' AND "wanjiedaoyou_world_simulation_ledger_entries"."to_account_kind" = 'burn')) IS TRUE),
	CONSTRAINT "world_simulation_ledger_canonical_keys_valid" CHECK (("wanjiedaoyou_world_simulation_ledger_entries"."from_account_key" = CASE "wanjiedaoyou_world_simulation_ledger_entries"."from_account_kind"
        WHEN 'location' THEN CASE WHEN "wanjiedaoyou_world_simulation_ledger_entries"."from_account_ref"->'location'->>'kind' = 'area' THEN 'location:area/' || ("wanjiedaoyou_world_simulation_ledger_entries"."from_account_ref"->'location'->>'areaId') || '/' || ("wanjiedaoyou_world_simulation_ledger_entries"."from_account_ref"->'location'->>'placeId') WHEN "wanjiedaoyou_world_simulation_ledger_entries"."from_account_ref"->'location'->>'kind' = 'node' THEN 'location:node/' || ("wanjiedaoyou_world_simulation_ledger_entries"."from_account_ref"->'location'->>'nodeId') ELSE NULL END
        WHEN 'actor' THEN 'actor:' || ("wanjiedaoyou_world_simulation_ledger_entries"."from_account_ref"->'actor'->>'kind') || ':' || ("wanjiedaoyou_world_simulation_ledger_entries"."from_account_ref"->'actor'->>'id')
        WHEN 'escrow' THEN 'escrow:' || ("wanjiedaoyou_world_simulation_ledger_entries"."from_account_ref"->>'escrowId')
        WHEN 'external' THEN 'external:' || ("wanjiedaoyou_world_simulation_ledger_entries"."from_account_ref"->>'externalId')
        WHEN 'mint' THEN 'mint'
        WHEN 'burn' THEN 'burn'
        ELSE NULL END
        AND "wanjiedaoyou_world_simulation_ledger_entries"."to_account_key" = CASE "wanjiedaoyou_world_simulation_ledger_entries"."to_account_kind"
        WHEN 'location' THEN CASE WHEN "wanjiedaoyou_world_simulation_ledger_entries"."to_account_ref"->'location'->>'kind' = 'area' THEN 'location:area/' || ("wanjiedaoyou_world_simulation_ledger_entries"."to_account_ref"->'location'->>'areaId') || '/' || ("wanjiedaoyou_world_simulation_ledger_entries"."to_account_ref"->'location'->>'placeId') WHEN "wanjiedaoyou_world_simulation_ledger_entries"."to_account_ref"->'location'->>'kind' = 'node' THEN 'location:node/' || ("wanjiedaoyou_world_simulation_ledger_entries"."to_account_ref"->'location'->>'nodeId') ELSE NULL END
        WHEN 'actor' THEN 'actor:' || ("wanjiedaoyou_world_simulation_ledger_entries"."to_account_ref"->'actor'->>'kind') || ':' || ("wanjiedaoyou_world_simulation_ledger_entries"."to_account_ref"->'actor'->>'id')
        WHEN 'escrow' THEN 'escrow:' || ("wanjiedaoyou_world_simulation_ledger_entries"."to_account_ref"->>'escrowId')
        WHEN 'external' THEN 'external:' || ("wanjiedaoyou_world_simulation_ledger_entries"."to_account_ref"->>'externalId')
        WHEN 'mint' THEN 'mint'
        WHEN 'burn' THEN 'burn'
        ELSE NULL END) IS TRUE),
	CONSTRAINT "world_simulation_ledger_application_fact_pairing_valid" CHECK ((("wanjiedaoyou_world_simulation_ledger_entries"."application_id" IS NULL) = ("wanjiedaoyou_world_simulation_ledger_entries"."fact_index" IS NULL)) IS TRUE),
	CONSTRAINT "world_simulation_ledger_amount_valid" CHECK (("wanjiedaoyou_world_simulation_ledger_entries"."amount" > 0 AND "wanjiedaoyou_world_simulation_ledger_entries"."amount" <= 999999999999999999) IS TRUE),
	CONSTRAINT "world_simulation_ledger_reason_valid" CHECK ("wanjiedaoyou_world_simulation_ledger_entries"."reason" IN ('harvest', 'transport', 'tribute', 'trade', 'upkeep', 'construction', 'other')),
	CONSTRAINT "world_simulation_ledger_fact_index_valid" CHECK (("wanjiedaoyou_world_simulation_ledger_entries"."fact_index" IS NULL OR "wanjiedaoyou_world_simulation_ledger_entries"."fact_index" BETWEEN 0 AND 255) IS TRUE),
	CONSTRAINT "world_simulation_ledger_revision_valid" CHECK ("wanjiedaoyou_world_simulation_ledger_entries"."world_revision" >= 0)
);
--> statement-breakpoint
CREATE TABLE "wanjiedaoyou_world_simulation_location_stocks" (
	"world_id" text NOT NULL,
	"location_key" text NOT NULL,
	"location" jsonb NOT NULL,
	"resource_id" text NOT NULL,
	"amount" bigint NOT NULL,
	"capacity" bigint NOT NULL,
	"revision" bigint NOT NULL,
	"last_settled_tick" bigint NOT NULL,
	"model_version" integer DEFAULT 1 NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "world_sim_stocks_pk" PRIMARY KEY("world_id","location_key","resource_id"),
	CONSTRAINT "world_simulation_stock_location_json_valid" CHECK (CASE WHEN "wanjiedaoyou_world_simulation_location_stocks"."location"->>'kind' = 'area' THEN "wanjiedaoyou_world_simulation_location_stocks"."location_key" = 'area/' || ("wanjiedaoyou_world_simulation_location_stocks"."location"->>'areaId') || '/' || ("wanjiedaoyou_world_simulation_location_stocks"."location"->>'placeId') WHEN "wanjiedaoyou_world_simulation_location_stocks"."location"->>'kind' = 'node' THEN "wanjiedaoyou_world_simulation_location_stocks"."location_key" = 'node/' || ("wanjiedaoyou_world_simulation_location_stocks"."location"->>'nodeId') ELSE false END IS TRUE),
	CONSTRAINT "world_simulation_stock_amounts_valid" CHECK ("wanjiedaoyou_world_simulation_location_stocks"."amount" >= 0 AND "wanjiedaoyou_world_simulation_location_stocks"."capacity" >= 0 AND "wanjiedaoyou_world_simulation_location_stocks"."amount" <= "wanjiedaoyou_world_simulation_location_stocks"."capacity" AND "wanjiedaoyou_world_simulation_location_stocks"."amount" <= 999999999999999999 AND "wanjiedaoyou_world_simulation_location_stocks"."capacity" <= 999999999999999999),
	CONSTRAINT "world_simulation_stock_revision_valid" CHECK ("wanjiedaoyou_world_simulation_location_stocks"."revision" >= 0 AND "wanjiedaoyou_world_simulation_location_stocks"."last_settled_tick" >= 0)
);
--> statement-breakpoint
CREATE TABLE "wanjiedaoyou_world_simulation_locations" (
	"world_id" text NOT NULL,
	"location_key" text NOT NULL,
	"kind" text NOT NULL,
	"area_id" text,
	"place_id" text,
	"node_id" text,
	"location" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "world_sim_locations_pk" PRIMARY KEY("world_id","location_key"),
	CONSTRAINT "world_simulation_location_stable_key_valid" CHECK (("wanjiedaoyou_world_simulation_locations"."kind" IN ('area', 'node') AND (("wanjiedaoyou_world_simulation_locations"."kind" = 'area' AND "wanjiedaoyou_world_simulation_locations"."area_id" IS NOT NULL AND "wanjiedaoyou_world_simulation_locations"."place_id" IS NOT NULL AND "wanjiedaoyou_world_simulation_locations"."node_id" IS NULL AND "wanjiedaoyou_world_simulation_locations"."location_key" = 'area/' || "wanjiedaoyou_world_simulation_locations"."area_id" || '/' || "wanjiedaoyou_world_simulation_locations"."place_id") OR ("wanjiedaoyou_world_simulation_locations"."kind" = 'node' AND "wanjiedaoyou_world_simulation_locations"."node_id" IS NOT NULL AND "wanjiedaoyou_world_simulation_locations"."area_id" IS NULL AND "wanjiedaoyou_world_simulation_locations"."place_id" IS NULL AND "wanjiedaoyou_world_simulation_locations"."location_key" = 'node/' || "wanjiedaoyou_world_simulation_locations"."node_id"))) IS TRUE),
	CONSTRAINT "world_simulation_location_json_valid" CHECK (CASE WHEN "wanjiedaoyou_world_simulation_locations"."kind" = 'area' THEN "wanjiedaoyou_world_simulation_locations"."location"->>'kind' = 'area' AND "wanjiedaoyou_world_simulation_locations"."location"->>'areaId' = "wanjiedaoyou_world_simulation_locations"."area_id" AND "wanjiedaoyou_world_simulation_locations"."location"->>'placeId' = "wanjiedaoyou_world_simulation_locations"."place_id" AND "wanjiedaoyou_world_simulation_locations"."location_key" = 'area/' || "wanjiedaoyou_world_simulation_locations"."area_id" || '/' || "wanjiedaoyou_world_simulation_locations"."place_id" WHEN "wanjiedaoyou_world_simulation_locations"."kind" = 'node' THEN "wanjiedaoyou_world_simulation_locations"."location"->>'kind' = 'node' AND "wanjiedaoyou_world_simulation_locations"."location"->>'nodeId' = "wanjiedaoyou_world_simulation_locations"."node_id" AND "wanjiedaoyou_world_simulation_locations"."location_key" = 'node/' || "wanjiedaoyou_world_simulation_locations"."node_id" ELSE false END IS TRUE)
);
--> statement-breakpoint
CREATE TABLE "wanjiedaoyou_world_simulation_npc_player_relations" (
	"world_id" text NOT NULL,
	"npc_actor_key" text NOT NULL,
	"player_id" uuid NOT NULL,
	"familiarity" integer NOT NULL,
	"trust" integer NOT NULL,
	"debt" integer NOT NULL,
	"fear" integer NOT NULL,
	"revision" bigint NOT NULL,
	"evidence_refs" jsonb NOT NULL,
	"model_version" integer DEFAULT 1 NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "world_sim_npc_relations_pk" PRIMARY KEY("world_id","npc_actor_key","player_id"),
	CONSTRAINT "world_simulation_npc_relation_npc_key_valid" CHECK ("wanjiedaoyou_world_simulation_npc_player_relations"."npc_actor_key" LIKE 'npc:%'),
	CONSTRAINT "world_simulation_npc_relation_scores_valid" CHECK ("wanjiedaoyou_world_simulation_npc_player_relations"."familiarity" BETWEEN 0 AND 1000000 AND "wanjiedaoyou_world_simulation_npc_player_relations"."trust" BETWEEN 0 AND 1000000 AND "wanjiedaoyou_world_simulation_npc_player_relations"."debt" BETWEEN 0 AND 1000000 AND "wanjiedaoyou_world_simulation_npc_player_relations"."fear" BETWEEN 0 AND 1000000),
	CONSTRAINT "world_simulation_npc_relation_revision_valid" CHECK ("wanjiedaoyou_world_simulation_npc_player_relations"."revision" >= 1),
	CONSTRAINT "world_simulation_npc_relation_evidence_valid" CHECK (CASE WHEN jsonb_typeof("wanjiedaoyou_world_simulation_npc_player_relations"."evidence_refs") = 'array' THEN jsonb_array_length("wanjiedaoyou_world_simulation_npc_player_relations"."evidence_refs") BETWEEN 1 AND 16 AND NOT jsonb_path_exists("wanjiedaoyou_world_simulation_npc_player_relations"."evidence_refs", '$[*] ? (@.type() != "object" || !exists(@.source) || !exists(@.refId))') ELSE false END IS TRUE)
);
--> statement-breakpoint
CREATE TABLE "wanjiedaoyou_world_simulation_npc_states" (
	"world_id" text NOT NULL,
	"npc_actor_key" text NOT NULL,
	"status" text NOT NULL,
	"location_key" text NOT NULL,
	"location" jsonb NOT NULL,
	"revision" bigint NOT NULL,
	"model_version" integer DEFAULT 1 NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "world_sim_npc_states_pk" PRIMARY KEY("world_id","npc_actor_key"),
	CONSTRAINT "world_simulation_npc_state_npc_key_valid" CHECK ("wanjiedaoyou_world_simulation_npc_states"."npc_actor_key" LIKE 'npc:%'),
	CONSTRAINT "world_simulation_npc_state_status_valid" CHECK ("wanjiedaoyou_world_simulation_npc_states"."status" IN ('active', 'dead', 'missing', 'departed')),
	CONSTRAINT "world_simulation_npc_state_revision_valid" CHECK ("wanjiedaoyou_world_simulation_npc_states"."revision" >= 0),
	CONSTRAINT "world_simulation_npc_state_location_json_valid" CHECK (CASE WHEN "wanjiedaoyou_world_simulation_npc_states"."location"->>'kind' = 'area' THEN "wanjiedaoyou_world_simulation_npc_states"."location_key" = 'area/' || ("wanjiedaoyou_world_simulation_npc_states"."location"->>'areaId') || '/' || ("wanjiedaoyou_world_simulation_npc_states"."location"->>'placeId') WHEN "wanjiedaoyou_world_simulation_npc_states"."location"->>'kind' = 'node' THEN "wanjiedaoyou_world_simulation_npc_states"."location_key" = 'node/' || ("wanjiedaoyou_world_simulation_npc_states"."location"->>'nodeId') ELSE false END IS TRUE)
);
--> statement-breakpoint
CREATE TABLE "wanjiedaoyou_world_simulation_population_cohorts" (
	"world_id" text NOT NULL,
	"cohort_id" text NOT NULL,
	"actor_key" text NOT NULL,
	"location_key" text NOT NULL,
	"location" jsonb NOT NULL,
	"resource_id" text NOT NULL,
	"size" bigint NOT NULL,
	"capacity" bigint NOT NULL,
	"revision" bigint NOT NULL,
	"model_version" integer DEFAULT 1 NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "world_sim_population_pk" PRIMARY KEY("world_id","cohort_id"),
	CONSTRAINT "world_simulation_population_actor_key_valid" CHECK ("wanjiedaoyou_world_simulation_population_cohorts"."actor_key" LIKE 'aggregate:%'),
	CONSTRAINT "world_simulation_population_location_json_valid" CHECK (CASE WHEN "wanjiedaoyou_world_simulation_population_cohorts"."location"->>'kind' = 'area' THEN "wanjiedaoyou_world_simulation_population_cohorts"."location_key" = 'area/' || ("wanjiedaoyou_world_simulation_population_cohorts"."location"->>'areaId') || '/' || ("wanjiedaoyou_world_simulation_population_cohorts"."location"->>'placeId') WHEN "wanjiedaoyou_world_simulation_population_cohorts"."location"->>'kind' = 'node' THEN "wanjiedaoyou_world_simulation_population_cohorts"."location_key" = 'node/' || ("wanjiedaoyou_world_simulation_population_cohorts"."location"->>'nodeId') ELSE false END IS TRUE),
	CONSTRAINT "world_simulation_population_amounts_valid" CHECK ("wanjiedaoyou_world_simulation_population_cohorts"."size" >= 0 AND "wanjiedaoyou_world_simulation_population_cohorts"."capacity" >= 0 AND "wanjiedaoyou_world_simulation_population_cohorts"."size" <= "wanjiedaoyou_world_simulation_population_cohorts"."capacity" AND "wanjiedaoyou_world_simulation_population_cohorts"."size" <= 999999999999999999 AND "wanjiedaoyou_world_simulation_population_cohorts"."capacity" <= 999999999999999999),
	CONSTRAINT "world_simulation_population_revision_valid" CHECK ("wanjiedaoyou_world_simulation_population_cohorts"."revision" >= 0)
);
--> statement-breakpoint
CREATE TABLE "wanjiedaoyou_world_simulation_proposals" (
	"proposal_id" uuid PRIMARY KEY NOT NULL,
	"world_id" text NOT NULL,
	"tick" bigint NOT NULL,
	"base_world_revision" bigint NOT NULL,
	"actor_kind" text NOT NULL,
	"actor_id" text NOT NULL,
	"actor_key" text NOT NULL,
	"actor" jsonb NOT NULL,
	"intent" jsonb NOT NULL,
	"original_program" jsonb NOT NULL,
	"original_program_hash" text NOT NULL,
	"idempotency_key" text NOT NULL,
	"model_version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"recorded_at" timestamp with time zone DEFAULT now() NOT NULL,
	"adjudication_claimed_by" text,
	"adjudication_claimed_at" timestamp with time zone,
	"adjudication_lease_until" timestamp with time zone,
	"adjudication_attempts" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "world_simulation_proposal_world_identity_unique" UNIQUE("world_id","proposal_id"),
	CONSTRAINT "world_simulation_proposal_tick_valid" CHECK ("wanjiedaoyou_world_simulation_proposals"."tick" >= 0 AND "wanjiedaoyou_world_simulation_proposals"."base_world_revision" >= 0),
	CONSTRAINT "world_simulation_proposal_actor_valid" CHECK (("wanjiedaoyou_world_simulation_proposals"."actor_kind" IN ('faction', 'npc', 'aggregate', 'player') AND "wanjiedaoyou_world_simulation_proposals"."actor_key" = "wanjiedaoyou_world_simulation_proposals"."actor_kind" || ':' || "wanjiedaoyou_world_simulation_proposals"."actor_id" AND ("wanjiedaoyou_world_simulation_proposals"."actor"->>'kind') = "wanjiedaoyou_world_simulation_proposals"."actor_kind" AND ("wanjiedaoyou_world_simulation_proposals"."actor"->>'id') = "wanjiedaoyou_world_simulation_proposals"."actor_id" AND jsonb_typeof("wanjiedaoyou_world_simulation_proposals"."actor") = 'object') IS TRUE),
	CONSTRAINT "world_simulation_proposal_hash_valid" CHECK ("wanjiedaoyou_world_simulation_proposals"."original_program_hash" ~ '^sha256:[0-9a-f]{64}$'),
	CONSTRAINT "world_simulation_proposal_idempotency_key_valid" CHECK ("wanjiedaoyou_world_simulation_proposals"."idempotency_key" ~ '^[A-Za-z0-9][A-Za-z0-9_.:-]{0,127}$'),
	CONSTRAINT "world_simulation_proposal_intent_valid" CHECK ((jsonb_typeof("wanjiedaoyou_world_simulation_proposals"."intent") = 'object' AND char_length("wanjiedaoyou_world_simulation_proposals"."intent"->>'summary') BETWEEN 1 AND 500 AND char_length("wanjiedaoyou_world_simulation_proposals"."intent"->>'rationale') BETWEEN 1 AND 2000 AND jsonb_typeof("wanjiedaoyou_world_simulation_proposals"."intent"->'knowledgeRefs') = 'array' AND NOT jsonb_path_exists("wanjiedaoyou_world_simulation_proposals"."intent"->'knowledgeRefs', '$[*] ? (@.type() != "object" || !exists(@.source) || !exists(@.refId))')) IS TRUE),
	CONSTRAINT "world_simulation_proposal_program_valid" CHECK (CASE WHEN jsonb_typeof("wanjiedaoyou_world_simulation_proposals"."original_program") = 'object' AND jsonb_typeof("wanjiedaoyou_world_simulation_proposals"."original_program"->'ops') = 'array' THEN ("wanjiedaoyou_world_simulation_proposals"."original_program"->>'version') = '1' AND ("wanjiedaoyou_world_simulation_proposals"."original_program"->>'kind') = 'world.mutation.program' AND jsonb_array_length("wanjiedaoyou_world_simulation_proposals"."original_program"->'ops') BETWEEN 1 AND 64 AND NOT jsonb_path_exists("wanjiedaoyou_world_simulation_proposals"."original_program"->'ops', '$[*] ? (@.type() != "object" || !exists(@.op) || !(@.op == "assert.worldRevision" || @.op == "assert.stockRevision" || @.op == "assert.stockAtLeast" || @.op == "assert.cacheAvailable" || @.op == "stock.grow" || @.op == "stock.transfer" || @.op == "population.transition" || @.op == "cache.create" || @.op == "cache.claim" || @.op == "relation.upsert" || @.op == "doctrine.revise" || @.op == "schedule.create"))') ELSE false END IS TRUE),
	CONSTRAINT "world_simulation_proposal_claim_valid" CHECK (("wanjiedaoyou_world_simulation_proposals"."adjudication_attempts" >= 0 AND (("wanjiedaoyou_world_simulation_proposals"."adjudication_claimed_by" IS NULL AND "wanjiedaoyou_world_simulation_proposals"."adjudication_claimed_at" IS NULL AND "wanjiedaoyou_world_simulation_proposals"."adjudication_lease_until" IS NULL) OR ("wanjiedaoyou_world_simulation_proposals"."adjudication_claimed_by" IS NOT NULL AND "wanjiedaoyou_world_simulation_proposals"."adjudication_claimed_at" IS NOT NULL AND "wanjiedaoyou_world_simulation_proposals"."adjudication_lease_until" IS NOT NULL))) IS TRUE)
);
--> statement-breakpoint
CREATE TABLE "wanjiedaoyou_world_simulation_resource_kinds" (
	"world_id" text NOT NULL,
	"resource_id" text NOT NULL,
	"display_name" text NOT NULL,
	"accounting" text NOT NULL,
	"unit" text NOT NULL,
	"divisible" boolean NOT NULL,
	"stackable" boolean NOT NULL,
	"transferable" boolean NOT NULL,
	"naturally_growing" boolean NOT NULL,
	"destructible" boolean NOT NULL,
	"max_amount" bigint NOT NULL,
	"definition" jsonb NOT NULL,
	"model_version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "world_sim_resource_kinds_pk" PRIMARY KEY("world_id","resource_id"),
	CONSTRAINT "world_simulation_resource_id_valid" CHECK ("wanjiedaoyou_world_simulation_resource_kinds"."resource_id" ~ '^[a-z][a-z0-9]*([._-][a-z0-9]+)*$'),
	CONSTRAINT "world_simulation_resource_accounting_valid" CHECK ("wanjiedaoyou_world_simulation_resource_kinds"."accounting" IN ('conserved', 'renewable', 'depletable', 'capacity', 'informational', 'derived')),
	CONSTRAINT "world_simulation_resource_amount_valid" CHECK ("wanjiedaoyou_world_simulation_resource_kinds"."max_amount" >= 0 AND "wanjiedaoyou_world_simulation_resource_kinds"."max_amount" <= 999999999999999999),
	CONSTRAINT "world_simulation_resource_definition_valid" CHECK (CASE WHEN jsonb_typeof("wanjiedaoyou_world_simulation_resource_kinds"."definition") = 'object' THEN ("wanjiedaoyou_world_simulation_resource_kinds"."definition"->>'version') = '1' AND ("wanjiedaoyou_world_simulation_resource_kinds"."definition"->>'resourceId') = "wanjiedaoyou_world_simulation_resource_kinds"."resource_id" AND ("wanjiedaoyou_world_simulation_resource_kinds"."definition"->>'displayName') = "wanjiedaoyou_world_simulation_resource_kinds"."display_name" AND ("wanjiedaoyou_world_simulation_resource_kinds"."definition"->>'accounting') = "wanjiedaoyou_world_simulation_resource_kinds"."accounting" AND ("wanjiedaoyou_world_simulation_resource_kinds"."definition"->>'unit') = "wanjiedaoyou_world_simulation_resource_kinds"."unit" AND ("wanjiedaoyou_world_simulation_resource_kinds"."definition"->>'divisible')::boolean = "wanjiedaoyou_world_simulation_resource_kinds"."divisible" AND ("wanjiedaoyou_world_simulation_resource_kinds"."definition"->>'stackable')::boolean = "wanjiedaoyou_world_simulation_resource_kinds"."stackable" AND ("wanjiedaoyou_world_simulation_resource_kinds"."definition"->>'transferable')::boolean = "wanjiedaoyou_world_simulation_resource_kinds"."transferable" AND ("wanjiedaoyou_world_simulation_resource_kinds"."definition"->>'naturallyGrowing')::boolean = "wanjiedaoyou_world_simulation_resource_kinds"."naturally_growing" AND ("wanjiedaoyou_world_simulation_resource_kinds"."definition"->>'destructible')::boolean = "wanjiedaoyou_world_simulation_resource_kinds"."destructible" AND ("wanjiedaoyou_world_simulation_resource_kinds"."definition"->>'maxAmount') = "wanjiedaoyou_world_simulation_resource_kinds"."max_amount"::text ELSE false END IS TRUE)
);
--> statement-breakpoint
CREATE TABLE "wanjiedaoyou_world_simulation_schedules" (
	"world_id" text NOT NULL,
	"schedule_id" text NOT NULL,
	"due_tick" bigint NOT NULL,
	"actor_kind" text NOT NULL,
	"actor_id" text NOT NULL,
	"actor_key" text NOT NULL,
	"actor" jsonb NOT NULL,
	"intent" jsonb NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"source_application_id" uuid,
	"source_world_revision" bigint,
	"claimed_by" text,
	"claimed_at" timestamp with time zone,
	"lease_until" timestamp with time zone,
	"lease_token" uuid,
	"completed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "world_sim_schedules_pk" PRIMARY KEY("world_id","schedule_id"),
	CONSTRAINT "world_simulation_schedule_id_valid" CHECK ("wanjiedaoyou_world_simulation_schedules"."schedule_id" ~ '^[A-Za-z0-9][A-Za-z0-9._:-]{0,95}$'),
	CONSTRAINT "world_simulation_schedule_tick_valid" CHECK (("wanjiedaoyou_world_simulation_schedules"."due_tick" >= 0 AND ("wanjiedaoyou_world_simulation_schedules"."source_world_revision" IS NULL OR "wanjiedaoyou_world_simulation_schedules"."source_world_revision" >= 0)) IS TRUE),
	CONSTRAINT "world_simulation_schedule_actor_valid" CHECK (("wanjiedaoyou_world_simulation_schedules"."actor_kind" IN ('faction', 'npc', 'aggregate', 'player', 'world') AND "wanjiedaoyou_world_simulation_schedules"."actor_key" = "wanjiedaoyou_world_simulation_schedules"."actor_kind" || ':' || "wanjiedaoyou_world_simulation_schedules"."actor_id" AND ("wanjiedaoyou_world_simulation_schedules"."actor"->>'kind') = "wanjiedaoyou_world_simulation_schedules"."actor_kind" AND ("wanjiedaoyou_world_simulation_schedules"."actor"->>'id') = "wanjiedaoyou_world_simulation_schedules"."actor_id" AND jsonb_typeof("wanjiedaoyou_world_simulation_schedules"."actor") = 'object') IS TRUE),
	CONSTRAINT "world_simulation_schedule_intent_valid" CHECK ((jsonb_typeof("wanjiedaoyou_world_simulation_schedules"."intent") = 'object' AND char_length("wanjiedaoyou_world_simulation_schedules"."intent"->>'summary') BETWEEN 1 AND 500 AND char_length("wanjiedaoyou_world_simulation_schedules"."intent"->>'rationale') BETWEEN 1 AND 2000 AND jsonb_typeof("wanjiedaoyou_world_simulation_schedules"."intent"->'knowledgeRefs') = 'array' AND NOT jsonb_path_exists("wanjiedaoyou_world_simulation_schedules"."intent"->'knowledgeRefs', '$[*] ? (@.type() != "object" || !exists(@.source) || !exists(@.refId))')) IS TRUE),
	CONSTRAINT "world_simulation_schedule_status_valid" CHECK ("wanjiedaoyou_world_simulation_schedules"."status" IN ('pending', 'claimed', 'completed', 'cancelled')),
	CONSTRAINT "world_simulation_schedule_claim_valid" CHECK ((("wanjiedaoyou_world_simulation_schedules"."status" = 'pending' AND "wanjiedaoyou_world_simulation_schedules"."claimed_by" IS NULL AND "wanjiedaoyou_world_simulation_schedules"."claimed_at" IS NULL AND "wanjiedaoyou_world_simulation_schedules"."lease_until" IS NULL AND "wanjiedaoyou_world_simulation_schedules"."lease_token" IS NULL AND "wanjiedaoyou_world_simulation_schedules"."completed_at" IS NULL) OR ("wanjiedaoyou_world_simulation_schedules"."status" = 'claimed' AND "wanjiedaoyou_world_simulation_schedules"."claimed_by" IS NOT NULL AND "wanjiedaoyou_world_simulation_schedules"."claimed_at" IS NOT NULL AND "wanjiedaoyou_world_simulation_schedules"."lease_until" IS NOT NULL AND "wanjiedaoyou_world_simulation_schedules"."lease_token" IS NOT NULL AND "wanjiedaoyou_world_simulation_schedules"."completed_at" IS NULL) OR ("wanjiedaoyou_world_simulation_schedules"."status" = 'completed' AND "wanjiedaoyou_world_simulation_schedules"."claimed_by" IS NULL AND "wanjiedaoyou_world_simulation_schedules"."claimed_at" IS NULL AND "wanjiedaoyou_world_simulation_schedules"."lease_until" IS NULL AND "wanjiedaoyou_world_simulation_schedules"."lease_token" IS NULL AND "wanjiedaoyou_world_simulation_schedules"."completed_at" IS NOT NULL) OR ("wanjiedaoyou_world_simulation_schedules"."status" = 'cancelled' AND "wanjiedaoyou_world_simulation_schedules"."claimed_by" IS NULL AND "wanjiedaoyou_world_simulation_schedules"."claimed_at" IS NULL AND "wanjiedaoyou_world_simulation_schedules"."lease_until" IS NULL AND "wanjiedaoyou_world_simulation_schedules"."lease_token" IS NULL AND "wanjiedaoyou_world_simulation_schedules"."completed_at" IS NULL)) IS TRUE)
);
--> statement-breakpoint
CREATE TABLE "wanjiedaoyou_world_simulation_verdicts" (
	"verdict_id" uuid PRIMARY KEY NOT NULL,
	"proposal_id" uuid NOT NULL,
	"world_id" text NOT NULL,
	"decided_by" text NOT NULL,
	"decided_at" timestamp with time zone NOT NULL,
	"decided_at_world_revision" bigint NOT NULL,
	"original_program_hash" text NOT NULL,
	"decision" text NOT NULL,
	"rationale" text NOT NULL,
	"changes" jsonb NOT NULL,
	"adjudicated_program" jsonb,
	"adjudicated_program_hash" text,
	"model_version" integer DEFAULT 1 NOT NULL,
	"recorded_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "world_simulation_verdict_world_chain_unique" UNIQUE("world_id","proposal_id","verdict_id"),
	CONSTRAINT "world_simulation_verdict_decision_valid" CHECK ("wanjiedaoyou_world_simulation_verdicts"."decision" IN ('approved', 'revised', 'rejected')),
	CONSTRAINT "world_simulation_verdict_authority_valid" CHECK ("wanjiedaoyou_world_simulation_verdicts"."decided_by" IN ('rules', 'heaven')),
	CONSTRAINT "world_simulation_verdict_revision_authority_valid" CHECK (("wanjiedaoyou_world_simulation_verdicts"."decision" <> 'revised' OR "wanjiedaoyou_world_simulation_verdicts"."decided_by" = 'heaven') IS TRUE),
	CONSTRAINT "world_simulation_verdict_hashes_valid" CHECK (("wanjiedaoyou_world_simulation_verdicts"."original_program_hash" ~ '^sha256:[0-9a-f]{64}$' AND ("wanjiedaoyou_world_simulation_verdicts"."adjudicated_program_hash" IS NULL OR "wanjiedaoyou_world_simulation_verdicts"."adjudicated_program_hash" ~ '^sha256:[0-9a-f]{64}$')) IS TRUE),
	CONSTRAINT "world_simulation_verdict_changes_valid" CHECK (CASE WHEN jsonb_typeof("wanjiedaoyou_world_simulation_verdicts"."changes") = 'array' THEN jsonb_array_length("wanjiedaoyou_world_simulation_verdicts"."changes") <= 32 AND NOT jsonb_path_exists("wanjiedaoyou_world_simulation_verdicts"."changes", '$[*] ? (@.type() != "object" || !exists(@.kind) || !(@.kind == "added" || @.kind == "removed" || @.kind == "replaced"))') ELSE false END IS TRUE),
	CONSTRAINT "world_simulation_verdict_outcome_valid" CHECK (CASE WHEN jsonb_typeof("wanjiedaoyou_world_simulation_verdicts"."changes") = 'array' THEN ("wanjiedaoyou_world_simulation_verdicts"."decision" = 'approved' AND "wanjiedaoyou_world_simulation_verdicts"."adjudicated_program" IS NOT NULL AND "wanjiedaoyou_world_simulation_verdicts"."adjudicated_program_hash" = "wanjiedaoyou_world_simulation_verdicts"."original_program_hash" AND jsonb_array_length("wanjiedaoyou_world_simulation_verdicts"."changes") = 0) OR ("wanjiedaoyou_world_simulation_verdicts"."decision" = 'revised' AND "wanjiedaoyou_world_simulation_verdicts"."adjudicated_program" IS NOT NULL AND "wanjiedaoyou_world_simulation_verdicts"."adjudicated_program_hash" IS NOT NULL AND "wanjiedaoyou_world_simulation_verdicts"."adjudicated_program_hash" <> "wanjiedaoyou_world_simulation_verdicts"."original_program_hash" AND jsonb_array_length("wanjiedaoyou_world_simulation_verdicts"."changes") > 0) OR ("wanjiedaoyou_world_simulation_verdicts"."decision" = 'rejected' AND "wanjiedaoyou_world_simulation_verdicts"."adjudicated_program" IS NULL AND "wanjiedaoyou_world_simulation_verdicts"."adjudicated_program_hash" IS NULL AND jsonb_array_length("wanjiedaoyou_world_simulation_verdicts"."changes") = 0) ELSE false END IS TRUE),
	CONSTRAINT "world_simulation_verdict_program_valid" CHECK (CASE WHEN "wanjiedaoyou_world_simulation_verdicts"."adjudicated_program" IS NULL THEN true WHEN jsonb_typeof("wanjiedaoyou_world_simulation_verdicts"."adjudicated_program") = 'object' AND jsonb_typeof("wanjiedaoyou_world_simulation_verdicts"."adjudicated_program"->'ops') = 'array' THEN ("wanjiedaoyou_world_simulation_verdicts"."adjudicated_program"->>'version') = '1' AND ("wanjiedaoyou_world_simulation_verdicts"."adjudicated_program"->>'kind') = 'world.mutation.program' AND jsonb_array_length("wanjiedaoyou_world_simulation_verdicts"."adjudicated_program"->'ops') BETWEEN 1 AND 64 AND NOT jsonb_path_exists("wanjiedaoyou_world_simulation_verdicts"."adjudicated_program"->'ops', '$[*] ? (@.type() != "object" || !exists(@.op) || !(@.op == "assert.worldRevision" || @.op == "assert.stockRevision" || @.op == "assert.stockAtLeast" || @.op == "assert.cacheAvailable" || @.op == "stock.grow" || @.op == "stock.transfer" || @.op == "population.transition" || @.op == "cache.create" || @.op == "cache.claim" || @.op == "relation.upsert" || @.op == "doctrine.revise" || @.op == "schedule.create"))') ELSE false END IS TRUE),
	CONSTRAINT "world_simulation_verdict_rationale_valid" CHECK (char_length("wanjiedaoyou_world_simulation_verdicts"."rationale") BETWEEN 1 AND 4000),
	CONSTRAINT "world_simulation_verdict_decided_revision_valid" CHECK ("wanjiedaoyou_world_simulation_verdicts"."decided_at_world_revision" >= 0 AND "wanjiedaoyou_world_simulation_verdicts"."decided_at_world_revision" <= 9007199254740991),
	CONSTRAINT "world_simulation_verdict_model_version_valid" CHECK ("wanjiedaoyou_world_simulation_verdicts"."model_version" = 1)
);
--> statement-breakpoint
CREATE TABLE "wanjiedaoyou_world_simulation_worlds" (
	"world_id" text PRIMARY KEY NOT NULL,
	"revision" bigint NOT NULL,
	"tick" bigint NOT NULL,
	"seed_version" integer NOT NULL,
	"seed_hash" text NOT NULL,
	"model_version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "world_simulation_world_id_valid" CHECK ("wanjiedaoyou_world_simulation_worlds"."world_id" ~ '^world[.][a-z0-9][a-z0-9._:-]{0,57}$'),
	CONSTRAINT "world_simulation_world_seed_hash_valid" CHECK ("wanjiedaoyou_world_simulation_worlds"."seed_hash" ~ '^sha256:[0-9a-f]{64}$'),
	CONSTRAINT "world_simulation_world_counters_valid" CHECK ("wanjiedaoyou_world_simulation_worlds"."revision" >= 0 AND "wanjiedaoyou_world_simulation_worlds"."tick" >= 0 AND "wanjiedaoyou_world_simulation_worlds"."seed_version" > 0 AND "wanjiedaoyou_world_simulation_worlds"."model_version" > 0)
);
--> statement-breakpoint
ALTER TABLE "wanjiedaoyou_world_simulation_actors" ADD CONSTRAINT "wanjiedaoyou_world_simulation_actors_world_id_wanjiedaoyou_world_simulation_worlds_world_id_fk" FOREIGN KEY ("world_id") REFERENCES "public"."wanjiedaoyou_world_simulation_worlds"("world_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "wanjiedaoyou_world_simulation_applications" ADD CONSTRAINT "wanjiedaoyou_world_simulation_applications_world_id_wanjiedaoyou_world_simulation_worlds_world_id_fk" FOREIGN KEY ("world_id") REFERENCES "public"."wanjiedaoyou_world_simulation_worlds"("world_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "wanjiedaoyou_world_simulation_applications" ADD CONSTRAINT "world_sim_applications_verdict_chain_fk" FOREIGN KEY ("world_id","proposal_id","verdict_id") REFERENCES "public"."wanjiedaoyou_world_simulation_verdicts"("world_id","proposal_id","verdict_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "wanjiedaoyou_world_simulation_applied_facts" ADD CONSTRAINT "wanjiedaoyou_world_simulation_applied_facts_world_id_wanjiedaoyou_world_simulation_worlds_world_id_fk" FOREIGN KEY ("world_id") REFERENCES "public"."wanjiedaoyou_world_simulation_worlds"("world_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "wanjiedaoyou_world_simulation_applied_facts" ADD CONSTRAINT "world_sim_applied_facts_application_chain_fk" FOREIGN KEY ("world_id","application_id") REFERENCES "public"."wanjiedaoyou_world_simulation_applications"("world_id","application_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "wanjiedaoyou_world_simulation_caches" ADD CONSTRAINT "wanjiedaoyou_world_simulation_caches_world_id_wanjiedaoyou_world_simulation_worlds_world_id_fk" FOREIGN KEY ("world_id") REFERENCES "public"."wanjiedaoyou_world_simulation_worlds"("world_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "wanjiedaoyou_world_simulation_caches" ADD CONSTRAINT "world_sim_caches_location_fk" FOREIGN KEY ("world_id","location_key") REFERENCES "public"."wanjiedaoyou_world_simulation_locations"("world_id","location_key") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "wanjiedaoyou_world_simulation_doctrine_revisions" ADD CONSTRAINT "wanjiedaoyou_world_simulation_doctrine_revisions_world_id_wanjiedaoyou_world_simulation_worlds_world_id_fk" FOREIGN KEY ("world_id") REFERENCES "public"."wanjiedaoyou_world_simulation_worlds"("world_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "wanjiedaoyou_world_simulation_ledger_entries" ADD CONSTRAINT "wanjiedaoyou_world_simulation_ledger_entries_world_id_wanjiedaoyou_world_simulation_worlds_world_id_fk" FOREIGN KEY ("world_id") REFERENCES "public"."wanjiedaoyou_world_simulation_worlds"("world_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "wanjiedaoyou_world_simulation_ledger_entries" ADD CONSTRAINT "world_sim_ledger_application_chain_fk" FOREIGN KEY ("world_id","application_id") REFERENCES "public"."wanjiedaoyou_world_simulation_applications"("world_id","application_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "wanjiedaoyou_world_simulation_ledger_entries" ADD CONSTRAINT "world_sim_ledger_resource_fk" FOREIGN KEY ("world_id","resource_id") REFERENCES "public"."wanjiedaoyou_world_simulation_resource_kinds"("world_id","resource_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "wanjiedaoyou_world_simulation_location_stocks" ADD CONSTRAINT "wanjiedaoyou_world_simulation_location_stocks_world_id_wanjiedaoyou_world_simulation_worlds_world_id_fk" FOREIGN KEY ("world_id") REFERENCES "public"."wanjiedaoyou_world_simulation_worlds"("world_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "wanjiedaoyou_world_simulation_location_stocks" ADD CONSTRAINT "world_sim_stocks_location_fk" FOREIGN KEY ("world_id","location_key") REFERENCES "public"."wanjiedaoyou_world_simulation_locations"("world_id","location_key") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "wanjiedaoyou_world_simulation_location_stocks" ADD CONSTRAINT "world_sim_stocks_resource_fk" FOREIGN KEY ("world_id","resource_id") REFERENCES "public"."wanjiedaoyou_world_simulation_resource_kinds"("world_id","resource_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "wanjiedaoyou_world_simulation_locations" ADD CONSTRAINT "wanjiedaoyou_world_simulation_locations_world_id_wanjiedaoyou_world_simulation_worlds_world_id_fk" FOREIGN KEY ("world_id") REFERENCES "public"."wanjiedaoyou_world_simulation_worlds"("world_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "wanjiedaoyou_world_simulation_npc_player_relations" ADD CONSTRAINT "wanjiedaoyou_world_simulation_npc_player_relations_world_id_wanjiedaoyou_world_simulation_worlds_world_id_fk" FOREIGN KEY ("world_id") REFERENCES "public"."wanjiedaoyou_world_simulation_worlds"("world_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "wanjiedaoyou_world_simulation_npc_player_relations" ADD CONSTRAINT "world_sim_npc_relations_actor_fk" FOREIGN KEY ("world_id","npc_actor_key") REFERENCES "public"."wanjiedaoyou_world_simulation_actors"("world_id","actor_key") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "wanjiedaoyou_world_simulation_npc_states" ADD CONSTRAINT "wanjiedaoyou_world_simulation_npc_states_world_id_wanjiedaoyou_world_simulation_worlds_world_id_fk" FOREIGN KEY ("world_id") REFERENCES "public"."wanjiedaoyou_world_simulation_worlds"("world_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "wanjiedaoyou_world_simulation_npc_states" ADD CONSTRAINT "world_sim_npc_states_actor_fk" FOREIGN KEY ("world_id","npc_actor_key") REFERENCES "public"."wanjiedaoyou_world_simulation_actors"("world_id","actor_key") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "wanjiedaoyou_world_simulation_npc_states" ADD CONSTRAINT "world_sim_npc_states_location_fk" FOREIGN KEY ("world_id","location_key") REFERENCES "public"."wanjiedaoyou_world_simulation_locations"("world_id","location_key") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "wanjiedaoyou_world_simulation_population_cohorts" ADD CONSTRAINT "wanjiedaoyou_world_simulation_population_cohorts_world_id_wanjiedaoyou_world_simulation_worlds_world_id_fk" FOREIGN KEY ("world_id") REFERENCES "public"."wanjiedaoyou_world_simulation_worlds"("world_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "wanjiedaoyou_world_simulation_population_cohorts" ADD CONSTRAINT "world_sim_population_actor_fk" FOREIGN KEY ("world_id","actor_key") REFERENCES "public"."wanjiedaoyou_world_simulation_actors"("world_id","actor_key") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "wanjiedaoyou_world_simulation_population_cohorts" ADD CONSTRAINT "world_sim_population_location_fk" FOREIGN KEY ("world_id","location_key") REFERENCES "public"."wanjiedaoyou_world_simulation_locations"("world_id","location_key") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "wanjiedaoyou_world_simulation_population_cohorts" ADD CONSTRAINT "world_sim_population_resource_fk" FOREIGN KEY ("world_id","resource_id") REFERENCES "public"."wanjiedaoyou_world_simulation_resource_kinds"("world_id","resource_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "wanjiedaoyou_world_simulation_proposals" ADD CONSTRAINT "wanjiedaoyou_world_simulation_proposals_world_id_wanjiedaoyou_world_simulation_worlds_world_id_fk" FOREIGN KEY ("world_id") REFERENCES "public"."wanjiedaoyou_world_simulation_worlds"("world_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "wanjiedaoyou_world_simulation_resource_kinds" ADD CONSTRAINT "wanjiedaoyou_world_simulation_resource_kinds_world_id_wanjiedaoyou_world_simulation_worlds_world_id_fk" FOREIGN KEY ("world_id") REFERENCES "public"."wanjiedaoyou_world_simulation_worlds"("world_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "wanjiedaoyou_world_simulation_schedules" ADD CONSTRAINT "wanjiedaoyou_world_simulation_schedules_world_id_wanjiedaoyou_world_simulation_worlds_world_id_fk" FOREIGN KEY ("world_id") REFERENCES "public"."wanjiedaoyou_world_simulation_worlds"("world_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "wanjiedaoyou_world_simulation_schedules" ADD CONSTRAINT "world_sim_schedules_application_chain_fk" FOREIGN KEY ("world_id","source_application_id") REFERENCES "public"."wanjiedaoyou_world_simulation_applications"("world_id","application_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "wanjiedaoyou_world_simulation_verdicts" ADD CONSTRAINT "wanjiedaoyou_world_simulation_verdicts_world_id_wanjiedaoyou_world_simulation_worlds_world_id_fk" FOREIGN KEY ("world_id") REFERENCES "public"."wanjiedaoyou_world_simulation_worlds"("world_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "wanjiedaoyou_world_simulation_verdicts" ADD CONSTRAINT "world_sim_verdicts_proposal_chain_fk" FOREIGN KEY ("world_id","proposal_id") REFERENCES "public"."wanjiedaoyou_world_simulation_proposals"("world_id","proposal_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "world_simulation_actor_identity_uidx" ON "wanjiedaoyou_world_simulation_actors" USING btree ("world_id","actor_kind","actor_id");--> statement-breakpoint
CREATE INDEX "world_simulation_actor_kind_idx" ON "wanjiedaoyou_world_simulation_actors" USING btree ("world_id","actor_kind");--> statement-breakpoint
CREATE UNIQUE INDEX "world_simulation_application_world_proposal_uidx" ON "wanjiedaoyou_world_simulation_applications" USING btree ("world_id","proposal_id");--> statement-breakpoint
CREATE UNIQUE INDEX "world_simulation_application_exactly_once_uidx" ON "wanjiedaoyou_world_simulation_applications" USING btree ("world_id","proposal_id","verdict_id","adjudicated_program_hash");--> statement-breakpoint
CREATE UNIQUE INDEX "world_simulation_application_revision_uidx" ON "wanjiedaoyou_world_simulation_applications" USING btree ("world_id","to_world_revision") WHERE "wanjiedaoyou_world_simulation_applications"."status" = 'applied' AND "wanjiedaoyou_world_simulation_applications"."to_world_revision" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "world_simulation_application_from_revision_idx" ON "wanjiedaoyou_world_simulation_applications" USING btree ("world_id","from_world_revision") WHERE "wanjiedaoyou_world_simulation_applications"."status" = 'applied';--> statement-breakpoint
CREATE INDEX "world_simulation_application_stale_idx" ON "wanjiedaoyou_world_simulation_applications" USING btree ("world_id","status","actual_world_revision");--> statement-breakpoint
CREATE UNIQUE INDEX "world_simulation_applied_fact_index_uidx" ON "wanjiedaoyou_world_simulation_applied_facts" USING btree ("application_id","fact_index");--> statement-breakpoint
CREATE INDEX "world_simulation_applied_fact_kind_idx" ON "wanjiedaoyou_world_simulation_applied_facts" USING btree ("world_id","kind","world_revision");--> statement-breakpoint
CREATE INDEX "world_simulation_applied_fact_revision_idx" ON "wanjiedaoyou_world_simulation_applied_facts" USING btree ("world_id","world_revision");--> statement-breakpoint
CREATE INDEX "world_simulation_cache_location_idx" ON "wanjiedaoyou_world_simulation_caches" USING btree ("world_id","location_key","status");--> statement-breakpoint
CREATE INDEX "world_simulation_doctrine_npc_idx" ON "wanjiedaoyou_world_simulation_doctrine_revisions" USING btree ("world_id","npc_actor_key","world_revision");--> statement-breakpoint
CREATE UNIQUE INDEX "world_simulation_ledger_application_fact_uidx" ON "wanjiedaoyou_world_simulation_ledger_entries" USING btree ("application_id","fact_index") WHERE "wanjiedaoyou_world_simulation_ledger_entries"."application_id" IS NOT NULL AND "wanjiedaoyou_world_simulation_ledger_entries"."fact_index" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "world_simulation_ledger_from_account_idx" ON "wanjiedaoyou_world_simulation_ledger_entries" USING btree ("world_id","resource_id","from_account_key");--> statement-breakpoint
CREATE INDEX "world_simulation_ledger_to_account_idx" ON "wanjiedaoyou_world_simulation_ledger_entries" USING btree ("world_id","resource_id","to_account_key");--> statement-breakpoint
CREATE INDEX "world_simulation_ledger_revision_idx" ON "wanjiedaoyou_world_simulation_ledger_entries" USING btree ("world_id","world_revision");--> statement-breakpoint
CREATE INDEX "world_simulation_ledger_application_idx" ON "wanjiedaoyou_world_simulation_ledger_entries" USING btree ("application_id");--> statement-breakpoint
CREATE INDEX "world_simulation_stock_resource_idx" ON "wanjiedaoyou_world_simulation_location_stocks" USING btree ("world_id","resource_id");--> statement-breakpoint
CREATE INDEX "world_simulation_npc_relation_player_idx" ON "wanjiedaoyou_world_simulation_npc_player_relations" USING btree ("world_id","player_id");--> statement-breakpoint
CREATE INDEX "world_simulation_npc_state_location_idx" ON "wanjiedaoyou_world_simulation_npc_states" USING btree ("world_id","status","location_key");--> statement-breakpoint
CREATE INDEX "world_simulation_population_actor_idx" ON "wanjiedaoyou_world_simulation_population_cohorts" USING btree ("world_id","actor_key");--> statement-breakpoint
CREATE UNIQUE INDEX "world_simulation_proposal_idempotency_uidx" ON "wanjiedaoyou_world_simulation_proposals" USING btree ("world_id","idempotency_key");--> statement-breakpoint
CREATE INDEX "world_simulation_proposal_queue_idx" ON "wanjiedaoyou_world_simulation_proposals" USING btree ("world_id","created_at");--> statement-breakpoint
CREATE INDEX "world_simulation_proposal_base_revision_idx" ON "wanjiedaoyou_world_simulation_proposals" USING btree ("world_id","base_world_revision");--> statement-breakpoint
CREATE INDEX "world_simulation_proposal_adjudication_lease_idx" ON "wanjiedaoyou_world_simulation_proposals" USING btree ("world_id","adjudication_lease_until") WHERE "wanjiedaoyou_world_simulation_proposals"."adjudication_lease_until" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "world_simulation_schedule_due_idx" ON "wanjiedaoyou_world_simulation_schedules" USING btree ("world_id","due_tick") WHERE "wanjiedaoyou_world_simulation_schedules"."status" IN ('pending', 'claimed');--> statement-breakpoint
CREATE INDEX "world_simulation_schedule_lease_idx" ON "wanjiedaoyou_world_simulation_schedules" USING btree ("world_id","lease_until") WHERE "wanjiedaoyou_world_simulation_schedules"."status" = 'claimed';--> statement-breakpoint
CREATE UNIQUE INDEX "world_simulation_verdict_proposal_uidx" ON "wanjiedaoyou_world_simulation_verdicts" USING btree ("proposal_id");--> statement-breakpoint
CREATE UNIQUE INDEX "world_simulation_verdict_adjudicated_hash_uidx" ON "wanjiedaoyou_world_simulation_verdicts" USING btree ("world_id","adjudicated_program_hash") WHERE "wanjiedaoyou_world_simulation_verdicts"."decision" <> 'rejected' AND "wanjiedaoyou_world_simulation_verdicts"."adjudicated_program_hash" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "world_simulation_verdict_world_decision_idx" ON "wanjiedaoyou_world_simulation_verdicts" USING btree ("world_id","decision");--> statement-breakpoint
CREATE INDEX "world_simulation_verdict_original_hash_idx" ON "wanjiedaoyou_world_simulation_verdicts" USING btree ("world_id","original_program_hash");--> statement-breakpoint
CREATE INDEX "world_simulation_verdict_decision_revision_idx" ON "wanjiedaoyou_world_simulation_verdicts" USING btree ("world_id","decided_at_world_revision");