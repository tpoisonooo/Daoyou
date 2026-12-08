-- Backfill the 13 Baishui seed schedules with their content recurrence and M27
-- handler routing. The seed payload and its hash are unchanged; handler keys are
-- derived from the separate living-routine content export.
UPDATE "wanjiedaoyou_world_simulation_schedules" AS s
SET "repeat_every_ticks" = v."repeat_every_ticks",
	"handler_key" = v."handler_key",
	"updated_at" = now()
FROM (VALUES
	('schedule.ahe.daily-ferry', 1, 'ahe.daily-ferry'),
	('schedule.baishui-town.dawn-ferry', 1, 'baishui-town.dawn-ferry'),
	('schedule.huangfeng.patrol.foothill', 2, 'huangfeng.patrol.foothill'),
	('schedule.huangfeng.patrol.ferry', 2, 'huangfeng.patrol.ferry'),
	('schedule.wanqiao.herb-order', 7, 'wanqiao.herb-order'),
	('schedule.baishui-town.pharmacy-consumption', 1, 'baishui-town.pharmacy-consumption'),
	('schedule.huangfeng.drug-tax', 1, 'huangfeng.drug-tax'),
	('schedule.baishui-town.population-check', 7, 'baishui-town.population-check'),
	('schedule.baishui-town.births', 60, 'baishui-town.births'),
	('schedule.baishui-town.deaths', 45, 'baishui-town.deaths'),
	('schedule.baishui-town.search-changqi', NULL::integer, 'baishui-town.search-changqi'),
	('schedule.changqi.terminal-demo', NULL::integer, 'changqi.terminal-demo'),
	('schedule.cache.changqi.decay', NULL::integer, 'cache.changqi.decay')
) AS v("schedule_id", "repeat_every_ticks", "handler_key")
WHERE s."world_id" = 'world.baishui'
	AND s."schedule_id" = v."schedule_id";--> statement-breakpoint
ALTER TABLE "wanjiedaoyou_world_simulation_proposals" DROP CONSTRAINT "world_simulation_proposal_program_valid";--> statement-breakpoint
ALTER TABLE "wanjiedaoyou_world_simulation_verdicts" DROP CONSTRAINT "world_simulation_verdict_program_valid";--> statement-breakpoint
ALTER TABLE "wanjiedaoyou_world_simulation_applied_facts" DROP CONSTRAINT "world_simulation_applied_fact_kind_valid";--> statement-breakpoint
ALTER TABLE "wanjiedaoyou_world_simulation_applied_facts" ADD CONSTRAINT "world_simulation_applied_fact_kind_valid" CHECK ("wanjiedaoyou_world_simulation_applied_facts"."kind" IN ('stock.grown', 'stock.settled', 'stock.transferred', 'population.transitioned', 'cache.created', 'cache.claimed', 'cache.decayed', 'npc.moved', 'npc.terminated', 'relation.updated', 'doctrine.revised', 'schedule.created'));--> statement-breakpoint
ALTER TABLE "wanjiedaoyou_world_simulation_proposals" ADD CONSTRAINT "world_simulation_proposal_program_valid" CHECK (CASE WHEN jsonb_typeof("wanjiedaoyou_world_simulation_proposals"."original_program") = 'object' AND jsonb_typeof("wanjiedaoyou_world_simulation_proposals"."original_program"->'ops') = 'array' THEN ("wanjiedaoyou_world_simulation_proposals"."original_program"->>'version') = '1' AND ("wanjiedaoyou_world_simulation_proposals"."original_program"->>'kind') = 'world.mutation.program' AND jsonb_array_length("wanjiedaoyou_world_simulation_proposals"."original_program"->'ops') BETWEEN 1 AND 64 AND NOT jsonb_path_exists("wanjiedaoyou_world_simulation_proposals"."original_program"->'ops', '$[*] ? (@.type() != "object" || !exists(@.op) || !(@.op == "assert.worldRevision" || @.op == "assert.stockRevision" || @.op == "assert.stockAtLeast" || @.op == "assert.cacheAvailable" || @.op == "stock.grow" || @.op == "stock.settle" || @.op == "stock.transfer" || @.op == "population.transition" || @.op == "cache.create" || @.op == "cache.claim" || @.op == "cache.decay" || @.op == "npc.move" || @.op == "npc.terminal" || @.op == "relation.upsert" || @.op == "doctrine.revise" || @.op == "schedule.create"))') ELSE false END IS TRUE);--> statement-breakpoint
ALTER TABLE "wanjiedaoyou_world_simulation_verdicts" ADD CONSTRAINT "world_simulation_verdict_program_valid" CHECK (CASE WHEN "wanjiedaoyou_world_simulation_verdicts"."adjudicated_program" IS NULL THEN true WHEN jsonb_typeof("wanjiedaoyou_world_simulation_verdicts"."adjudicated_program") = 'object' AND jsonb_typeof("wanjiedaoyou_world_simulation_verdicts"."adjudicated_program"->'ops') = 'array' THEN ("wanjiedaoyou_world_simulation_verdicts"."adjudicated_program"->>'version') = '1' AND ("wanjiedaoyou_world_simulation_verdicts"."adjudicated_program"->>'kind') = 'world.mutation.program' AND jsonb_array_length("wanjiedaoyou_world_simulation_verdicts"."adjudicated_program"->'ops') BETWEEN 1 AND 64 AND NOT jsonb_path_exists("wanjiedaoyou_world_simulation_verdicts"."adjudicated_program"->'ops', '$[*] ? (@.type() != "object" || !exists(@.op) || !(@.op == "assert.worldRevision" || @.op == "assert.stockRevision" || @.op == "assert.stockAtLeast" || @.op == "assert.cacheAvailable" || @.op == "stock.grow" || @.op == "stock.settle" || @.op == "stock.transfer" || @.op == "population.transition" || @.op == "cache.create" || @.op == "cache.claim" || @.op == "cache.decay" || @.op == "npc.move" || @.op == "npc.terminal" || @.op == "relation.upsert" || @.op == "doctrine.revise" || @.op == "schedule.create"))') ELSE false END IS TRUE);
