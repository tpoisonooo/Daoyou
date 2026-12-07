CREATE TABLE "wanjiedaoyou_world_simulation_player_actions" (
	"action_id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"world_id" text NOT NULL,
	"player_id" uuid NOT NULL,
	"action_kind" text NOT NULL,
	"request_id" uuid NOT NULL,
	"fingerprint" text NOT NULL,
	"world_revision_before" bigint NOT NULL,
	"world_revision_after" bigint NOT NULL,
	"entity_kind" text NOT NULL,
	"entity_ref" jsonb NOT NULL,
	"entity_revision_before" bigint NOT NULL,
	"entity_revision_after" bigint NOT NULL,
	"result" jsonb NOT NULL,
	"evidence_refs" jsonb NOT NULL,
	"model_version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "world_simulation_player_action_kind_valid" CHECK ("wanjiedaoyou_world_simulation_player_actions"."action_kind" IN ('harvest', 'cache.claim')),
	CONSTRAINT "world_simulation_player_action_entity_kind_valid" CHECK ((("wanjiedaoyou_world_simulation_player_actions"."action_kind" = 'harvest' AND "wanjiedaoyou_world_simulation_player_actions"."entity_kind" = 'stock') OR ("wanjiedaoyou_world_simulation_player_actions"."action_kind" = 'cache.claim' AND "wanjiedaoyou_world_simulation_player_actions"."entity_kind" = 'cache')) IS TRUE),
	CONSTRAINT "world_simulation_player_action_fingerprint_valid" CHECK ("wanjiedaoyou_world_simulation_player_actions"."fingerprint" ~ '^sha256:[0-9a-f]{64}$'),
	CONSTRAINT "world_simulation_player_action_world_revision_valid" CHECK ("wanjiedaoyou_world_simulation_player_actions"."world_revision_before" >= 0 AND "wanjiedaoyou_world_simulation_player_actions"."world_revision_after" = "wanjiedaoyou_world_simulation_player_actions"."world_revision_before" + 1 AND "wanjiedaoyou_world_simulation_player_actions"."world_revision_after" <= 9007199254740991),
	CONSTRAINT "world_simulation_player_action_entity_revision_valid" CHECK ("wanjiedaoyou_world_simulation_player_actions"."entity_revision_before" >= 0 AND "wanjiedaoyou_world_simulation_player_actions"."entity_revision_after" = "wanjiedaoyou_world_simulation_player_actions"."entity_revision_before" + 1 AND "wanjiedaoyou_world_simulation_player_actions"."entity_revision_after" <= 9007199254740991),
	CONSTRAINT "world_simulation_player_action_entity_ref_valid" CHECK (CASE WHEN jsonb_typeof("wanjiedaoyou_world_simulation_player_actions"."entity_ref") = 'object' AND ("wanjiedaoyou_world_simulation_player_actions"."entity_ref"->>'version') = '1' AND ("wanjiedaoyou_world_simulation_player_actions"."entity_ref"->>'worldId') = "wanjiedaoyou_world_simulation_player_actions"."world_id" AND ("wanjiedaoyou_world_simulation_player_actions"."entity_ref"->>'kind') = "wanjiedaoyou_world_simulation_player_actions"."entity_kind" THEN CASE WHEN "wanjiedaoyou_world_simulation_player_actions"."entity_kind" = 'stock' THEN ("wanjiedaoyou_world_simulation_player_actions"."entity_ref"->>'resourceId') ~ '^[a-z][a-z0-9]*([._-][a-z0-9]+)*$' AND jsonb_typeof("wanjiedaoyou_world_simulation_player_actions"."entity_ref"->'location') = 'object' AND ("wanjiedaoyou_world_simulation_player_actions"."entity_ref"->'location'->>'kind') IN ('area', 'node') WHEN "wanjiedaoyou_world_simulation_player_actions"."entity_kind" = 'cache' THEN ("wanjiedaoyou_world_simulation_player_actions"."entity_ref"->>'cacheId') ~ '^[A-Za-z0-9][A-Za-z0-9._:-]{0,95}$' ELSE false END ELSE false END IS TRUE),
	CONSTRAINT "world_simulation_player_action_result_valid" CHECK (CASE WHEN jsonb_typeof("wanjiedaoyou_world_simulation_player_actions"."result") = 'object' AND ("wanjiedaoyou_world_simulation_player_actions"."result"->>'version') = '1' AND ("wanjiedaoyou_world_simulation_player_actions"."result"->>'kind') = "wanjiedaoyou_world_simulation_player_actions"."action_kind" THEN CASE WHEN "wanjiedaoyou_world_simulation_player_actions"."action_kind" = 'harvest' THEN jsonb_typeof("wanjiedaoyou_world_simulation_player_actions"."result"->'granted') = 'array' AND jsonb_array_length("wanjiedaoyou_world_simulation_player_actions"."result"->'granted') BETWEEN 1 AND 64 AND ("wanjiedaoyou_world_simulation_player_actions"."result"->>'stockAmountAfter') ~ '^(0|[1-9][0-9]{0,17})$' AND ("wanjiedaoyou_world_simulation_player_actions"."result"->>'stockCapacityAfter') ~ '^(0|[1-9][0-9]{0,17})$' WHEN "wanjiedaoyou_world_simulation_player_actions"."action_kind" = 'cache.claim' THEN jsonb_typeof("wanjiedaoyou_world_simulation_player_actions"."result"->'claimedItems') = 'array' AND jsonb_array_length("wanjiedaoyou_world_simulation_player_actions"."result"->'claimedItems') BETWEEN 1 AND 64 ELSE false END ELSE false END IS TRUE),
	CONSTRAINT "world_simulation_player_action_evidence_valid" CHECK (CASE WHEN jsonb_typeof("wanjiedaoyou_world_simulation_player_actions"."evidence_refs") = 'array' THEN jsonb_array_length("wanjiedaoyou_world_simulation_player_actions"."evidence_refs") BETWEEN 1 AND 16 AND NOT jsonb_path_exists("wanjiedaoyou_world_simulation_player_actions"."evidence_refs", '$[*] ? (@.type() != "object" || !exists(@.source) || !exists(@.refId))') ELSE false END IS TRUE),
	CONSTRAINT "world_simulation_player_action_model_version_valid" CHECK ("wanjiedaoyou_world_simulation_player_actions"."model_version" = 1)
);
--> statement-breakpoint
CREATE TABLE "wanjiedaoyou_world_simulation_player_discoveries" (
	"discovery_id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"world_id" text NOT NULL,
	"player_id" uuid NOT NULL,
	"subject_kind" text NOT NULL,
	"subject_id" text NOT NULL,
	"world_revision" bigint NOT NULL,
	"evidence_refs" jsonb NOT NULL,
	"model_version" integer DEFAULT 1 NOT NULL,
	"discovered_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "world_simulation_player_discovery_subject_kind_valid" CHECK ("wanjiedaoyou_world_simulation_player_discoveries"."subject_kind" IN ('cache', 'npc')),
	CONSTRAINT "world_simulation_player_discovery_subject_id_valid" CHECK ("wanjiedaoyou_world_simulation_player_discoveries"."subject_id" ~ '^[A-Za-z0-9][A-Za-z0-9._:-]{0,95}$'),
	CONSTRAINT "world_simulation_player_discovery_world_revision_valid" CHECK ("wanjiedaoyou_world_simulation_player_discoveries"."world_revision" >= 0 AND "wanjiedaoyou_world_simulation_player_discoveries"."world_revision" <= 9007199254740991),
	CONSTRAINT "world_simulation_player_discovery_evidence_valid" CHECK (CASE WHEN jsonb_typeof("wanjiedaoyou_world_simulation_player_discoveries"."evidence_refs") = 'array' THEN jsonb_array_length("wanjiedaoyou_world_simulation_player_discoveries"."evidence_refs") BETWEEN 1 AND 16 AND NOT jsonb_path_exists("wanjiedaoyou_world_simulation_player_discoveries"."evidence_refs", '$[*] ? (@.type() != "object" || !exists(@.source) || !exists(@.refId))') ELSE false END IS TRUE),
	CONSTRAINT "world_simulation_player_discovery_model_version_valid" CHECK ("wanjiedaoyou_world_simulation_player_discoveries"."model_version" = 1)
);
--> statement-breakpoint
ALTER TABLE "wanjiedaoyou_world_simulation_player_actions" ADD CONSTRAINT "wanjiedaoyou_world_simulation_player_actions_world_id_wanjiedaoyou_world_simulation_worlds_world_id_fk" FOREIGN KEY ("world_id") REFERENCES "public"."wanjiedaoyou_world_simulation_worlds"("world_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "wanjiedaoyou_world_simulation_player_discoveries" ADD CONSTRAINT "wanjiedaoyou_world_simulation_player_discoveries_world_id_wanjiedaoyou_world_simulation_worlds_world_id_fk" FOREIGN KEY ("world_id") REFERENCES "public"."wanjiedaoyou_world_simulation_worlds"("world_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "world_simulation_player_action_request_uidx" ON "wanjiedaoyou_world_simulation_player_actions" USING btree ("world_id","player_id","action_kind","request_id");--> statement-breakpoint
CREATE INDEX "world_simulation_player_action_player_idx" ON "wanjiedaoyou_world_simulation_player_actions" USING btree ("world_id","player_id","action_kind","created_at","action_id");--> statement-breakpoint
CREATE UNIQUE INDEX "world_simulation_player_discovery_subject_uidx" ON "wanjiedaoyou_world_simulation_player_discoveries" USING btree ("world_id","player_id","subject_kind","subject_id");--> statement-breakpoint
CREATE INDEX "world_simulation_player_discovery_player_idx" ON "wanjiedaoyou_world_simulation_player_discoveries" USING btree ("world_id","player_id","discovered_at","discovery_id");