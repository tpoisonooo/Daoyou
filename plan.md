# 万界道友：生存理念驱动的世界模拟计划

状态：P0–P1 已完成；P2–P6 的领域、执行器和白水纵切按 Tower M4–M33 合并，M34 完成计划同步，世界时钟、循环日程、NPC 移动、恢复/枯竭再生、满容量结算、遗藏台账和玩家端世界展示均已在 M22–M33 接线。M36–M40 正在执行、尚未合并；P7 已派发首个 adapter（M39 讨伐材料，在途），P8 未开始。维护者已就生产世界时钟与年/日尺度、LLM Agent 调度禁令、玩家永久死亡遗落、灵石账户账本和阿禾无预定结局作出裁定，见 §10.1。本文保留产品原则和非目标；已合并范围、未实施边界和仍待决定项分别见 §5.1、§5.2、§6、§10。未标注“已合并”或“已实现”的能力仍按后续工作处理，不得据本文宣称已经上线。

## 0. 本文目的

把近期讨论收敛成可执行、可审查、可分阶段合并的工程计划，目标不是一次性重写《万界道友》，而是在现有 NestJS、React、PostgreSQL、Redis、NATS、Drizzle 和 combat-v6 基础上，逐步增加一个能够支撑以下体验的世界模拟层：

- 修仙资源有来源、有去向，并受到总量、地点、再生、运输和控制权约束；
- 宗门、国家等组织是可演化的生存法则，不只是技能树和任务发布器；
- 核心 NPC 拥有自己的稳定价值、生存策略、知识边界、关系和人生后果；
- 门派 Agent 可以提出设计者未预先列举的高层行动；
- “天道”裁决精确提案，并且可以在受限 IR 内直接改写；原提案、裁决后的程序及改写理由都必须永久留痕；
- 所有被批准的变化最终通过受限 IR 和数据库事务落地；
- PostgreSQL 保存世界版本和状态机权威，NATS 只承担至少一次的事实投影与唤醒；
- 多人世界中的 NPC 和势力事实全局唯一，同时保留每个玩家独立的关系和知情状态。

后续使用 Tower 多代理执行，但每一阶段必须先有清晰接口、有限范围和可验证退出条件，不让多个 worker 同时重写同一批现有玩法文件。

## 1. 产品与叙事原则

### 1.1 核心命题

游戏要提供的不是“系统数量很多的修仙”，而是：

> 玩家生活在一个资源有限、信息不全、关系同时包含感情与利益的修仙世界中，选择一种活法，承担它的收益、代价和最终把自己变成什么人的风险。

### 1.2 第一性原则

比“所有资源共有一个总数”更基础的原则是：

> 任何获得都必须有来源，任何消失都必须有去向。

具体落实为：

- 可守恒实物使用来源、目的地和账本；
- 可再生资源具有地点存量、环境容量和恢复速度；
- 不可再生资源可以被真正采尽；
- 人口按出生、死亡、迁入、迁出和资源承载力变化；
- 知识可以复制，但载体、教师、解释能力和传承资格仍可稀缺；
- 修为、悟性、声望等个人或社会状态不强行伪装成实物；
- 死亡、交易、采集、炼制和战斗奖励不能在不同系统里各自凭空复制价值。

### 1.3 生存法则

门派不是“剑系、火系、音系”的同义词，而是一种对以下问题的持续回答：

- 世界为什么危险；
- 谁可以相信；
- 可以牺牲什么；
- 什么绝不能交出；
- 怎样分配庇护、资源和风险；
- 什么情况下允许改变祖训；
- 改变祖训会引发多少分裂、失信和内部代价。

个人与组织的变化机制不同：

- 个人的目标和策略可以较快变化；重大理念变化必须由亲历、关系、失败和证据推动；
- 组织变化还需要权力、程序、先例、成员支持、资源和合法性；
- 核心价值、公开宣称、实际策略和私人怀疑可以同时存在，不要求人物成为逻辑机器。

### 1.4 叙事约束

核心 NPC 或势力作出关键行动前，必须存在当时可获得、可回看的依据。不得：

- 使用作者或天道才知道的答案；
- 用省略必要信息冒充悬念；
- 让 LLM 的语气漂移伪装成人物成长；
- 让演出宣布玩法并未真正结算的奖励、死亡、背叛或胜负；
- 让最后一个对话者轻易覆盖 NPC 的长期目标和其他玩家已经造成的事实。

## 2. 当前仓库事实与改造边界

以下是从当前代码确认的起点。P1 三个只读 survey（SIM-SURVEY-EVENTS、SIM-SURVEY-RESOURCES、SIM-SURVEY-WORLD）和 M22 活化 survey 已合并；M4–M33 的世界模拟 mission 也已合并，其实施与验证边界见 §5.1 和 §7.3。本节保留仍然成立的现有系统事实，不重复列出已合并的新模块。

- 当前领域事件是已发生事实：业务事务写入 PostgreSQL 通用事务消息表，再由 NATS 投递给投影消费者；不是待执行源码队列。入口见 `apps/api/src/lib/mq/domainEventWriter.ts`、`apps/api/src/lib/mq/domainEventConsumer.ts` 和 `docs/nats-domain-events.md`。NATS 为至少一次投递且不保证顺序；PostgreSQL 中的业务行、世界 revision 和消费回执才是权威。published outbox 约保留 7 天、领域 stream 约 14 天、消费回执约 30 天，均不能当作永久审计。
- `SystemCommandExecutor` / `PlayerCommandExecutor` 已经提供事务、重试、锁、幂等和资源变更提交边界，见 `apps/api/src/player/application/state/CommandExecutors.ts`。玩家参与的扣减或发放必须走 `PlayerCommandExecutor.executeWithLock`，世界行与玩家行应复用同一个事务；`SystemCommandExecutor` 不提供角色行锁和玩家幂等，不能作为玩家动作入口。
- `ResourceEventCommitter` 管理资源作用域版本和客户端增量，不是通用世界资源账：`global` scope 虽然存在，但当前没有任何 `ResourceTopic` 映射到它；`resource_events` 与玩家 mutation 幂等记录只保留约 2 天。世界库存、账本和长期幂等必须使用独立永久表，见 `apps/api/src/player/application/state/ResourceEventCommitter.ts` 和 `packages/contracts/src/resources/registry.ts`。
- 地图节点和手写地点仍来自静态内容；M4–M33 已在白水三地点建立共享地点库存、NPC 持久位置、世界时钟和药草再生/消耗，但玩家仍没有持久位置、旅行时间或全地图自然资源消耗。当前有 23 个主节点、60 个附属节点和 8 个宗门地标，共 91 个可定位对象；只有 `TN_MINE_VALLEY`（5 个地点）和 `TN_YUE_01`（3 个地点）两个手写区域。见 `packages/game-content/src/world/data/map.json`、`packages/game-content/src/world/areas.ts`、`packages/game-domain/src/world/map.ts` 和 `docs/world-map-v2-proposal.md`。
- 现有经济基本是“无库存 faucet”：`item_library` 是无限只读样本池；坊市货架存在 Redis、按账号限购且不会因购买扣减；历练、讨伐、秘境按玩家/局铸造；讨伐首领按固定周期轮换。第一版不能声称全游戏灵石守恒，也不把这些系统当作首个 adapter。
- 当前角色“死亡/兵解”只更新人物状态和社会关系，不创建地点遗藏；物品、灵石、邮件、灵田和宗门成员资格仍保留，但因角色非 active 而不可访问。角色删除会级联销毁其背包、邮件、灵田、幂等记录、拍卖挂单等，未领取邮件价值随之消失。这与 §10.1 的玩家永久死亡目标规则冲突：实现时必须改为死亡即把全部携带物品落入真实地点遗藏，且角色删除不得级联销毁这些物品；该替换由 P7 的 `SIM-ADAPT-DEATH` 单独评审。V1 首切仍只接 NPC 死亡与遗藏，不接玩家永久死亡。
- 灵田已经证明“离线惰性结算、有限寿命、产量、幂等和版本校验”可落地，可作为地点资源再生结算的工程参考。
- 八个生产宗门已有稳定身份、组织表现和 combat-v6 内容，注册于 `packages/game-content/src/sect-organization/definitions.ts`。这些定义可引用世界势力身份，但不应直接承载运行时可变资产。黄枫谷只是 `TN_YUE_01` 地图、描述和秘境背景中的既有势力名，没有 `SectDefinition` 或稳定宗门 ID；首切需要新建 `huangfeng` FactionSeed，而不是新增可加入宗门。
- 地图 NPC 和演出 cast 仍保留各自的局部键；世界模拟已为阿禾建立独立世界主体和 alias 映射，M27/M30 让阿禾按每日船期在 `village-ferry`、`foothill-pavilion`、`baishui-ferry` 间移动；M32 已让玩家视图读取 story entry/performance cast，并按玩家范围钉住/抑制阿禾展示，但不改全局状态。主线引用的阿禾、药婆、药铺掌柜、路过弟子和咪咪在 V1 中受剧情保护，不能被杀死或永久搬离。

改造必须保持：

- 现有业务表和 Better Auth 迁移流分离；
- 活跃 combat-v6 继续以 Redis 为权威；
- 事务内使用同一个 `DbExecutor` / `DbTransaction`；
- 现有资源、库存、宗门成员资格和战斗不变量；
- NATS Outbox、消费幂等、重试和 DLQ 语义；
- PostgreSQL 世界 revision/状态机是世界顺序权威；NATS 只承载已发生事实、投影与唤醒，且可能乱序；
- 提案、裁决、执行回执和世界账本永久保存在 PostgreSQL，不能只存在于 NATS 或短期 `resource_events`；
- `ResourceEventCommitter` 只服务玩家可见增量，不作为世界库存或世界账本；
- 新 NATS subject 必须在第一个生产者提交前完成 JetStream stream 绑定；通用 outbox 没有终态隔离，不能让它成为永久事实的唯一副本；
- LLM 只提出或裁决程序，不能直接伪造世界事实；LLM/Agent 调用不得持有数据库事务；
- 非生产后台 LLM 任务默认关闭，除非维护者明确为某次运行启用。

## 3. 非目标

第一阶段不做以下事项：

- 不同时重写全部历练、秘境、讨伐、坊市、灵田和商店经济；
- 第一阶段不声称全游戏灵石守恒，也不把现有 faucet 改造成有库存经济；现有系统保持原样，P7 起按 §4.4/§10.1 的灵石账户设计逐个 adapter 接入；
- 不立即给所有地图节点、国家、NPC 和物品建立最高精度模拟；
- 不恢复 Hono、旧战斗系统或旧物品权威；
- 不让 LLM 直接执行任意 TypeScript、JavaScript 或 SQL 源码；
- 不把所有玩法 UI 一次改成自由文本输入；
- 不在 V1 立即引入玩家永久死亡；实现时按 §10.1 的永久死亡遗落规则执行（背包与已穿戴装备全部落入真实地点遗藏，系统不销毁、不自动继承）；
- 不建立新的通用测试框架或一次性 smoke/E2E 脚本；
- 不在未获明确许可时运行收费背景生成任务或访问生产数据。

## 4. 目标架构

### 4.1 总体循环

```text
PostgreSQL 世界快照/版本
  → 势力或核心 NPC Agent 提交 WorldTransitionProposal（originalProgram + originalProgramHash）
  → 确定性静态预检
  → 天道 Agent 审核；可批准原程序、拒绝，或在受限 IR 内生成 adjudicatedProgram
  → Verdict 永久保存 originalProgramHash、adjudicatedProgram/Hash、理由和差异
  → PostgreSQL 事务内锁定世界行，校验 worldRevision、程序 hash 和前置条件
  → WorldMutationExecutor 只执行 adjudicatedProgram
  → 写入世界事实、世界账本、玩家可见增量、AppliedFact/Outbox
  → NATS 至少一次投递已发生事实和投影/唤醒（不提供顺序权威）
  → 各主体只获得自己有资格知道的信息
```

上述循环是目标形态。M14–M31、M33 已实现显式提案→裁决→执行、Agent 手动运行、玩家动作，以及按现实时间推进的确定性 tick、due schedule 分发、每日 growth/standing flow 和遗藏第三方认领/衰减；LLM Agent 的 tick 内一次性提案仍未接线。按 §4.9 的硬规则，不存在也不应实现周期 LLM Agent 或 agent-authored 周期日程。

关键职责：

- 门派/NPC Agent：决定想做什么，并提交不可变的原始精确程序；
- 天道 Agent：判断程序是否符合现实；经维护者批准，可以直接改写受限 IR，但必须留下原程序、裁决后程序、理由和差异，不得静默修改；
- 规则层：对原程序和裁决后程序都验证权限、资源、信息、因果、数值边界和操作语义；
- 世界账本：在 PostgreSQL 中原子执行并保存现实，世界版本和状态机是唯一顺序权威；
- NATS：只传递已发生事实、投影和唤醒信号，至少一次且可能乱序，不承载待执行命令，也不作为世界顺序或审计权威。

### 4.2 WorldTransition 三段模型

建议至少区分：

```ts
type WorldTransitionProposalV1 = {
  id: string;
  kind: 'world.transition.proposed';
  version: 1;
  worldId: string;
  tick: number;
  baseWorldRevision: number;
  actor: WorldActorRef;
  intent: {
    summary: string;
    rationale: string;
    knowledgeRefs: string[];
  };
  originalProgram: WorldMutationProgramV1;
  originalProgramHash: string;
  idempotencyKey: string;
  createdAt: string;
};

type WorldTransitionVerdictV1 = {
  id: string;
  proposalId: string;
  originalProgramHash: string;
  decision: 'approved' | 'rejected' | 'revision_required';
  adjudicatedProgram: WorldMutationProgramV1 | null;
  adjudicatedProgramHash: string | null;
  rationale: string;
  diff: string[];
  decidedAt: string;
};

type WorldTransitionAppliedV1 = {
  proposalId: string;
  verdictId: string;
  originalProgramHash: string;
  adjudicatedProgramHash: string;
  fromWorldRevision: number;
  toWorldRevision: number;
  facts: WorldFact[];
};
```

要求：

- proposal、verdict 和 applied fact 永久保存在 PostgreSQL，分别可追溯；
- `originalProgram` 持久化后不可变，其 canonical hash 必须与 `originalProgramHash` 一致；
- 天道可以批准原程序、拒绝，或直接改写为 `adjudicatedProgram`。批准原程序时 `adjudicatedProgramHash` 与 `originalProgramHash` 相同；改写时必须同时保存裁决后程序、`adjudicatedProgramHash`、非空理由和可审计差异，原始程序不得被覆盖；
- `adjudicatedProgram` 必须重新通过同一套 schema、静态预检、权限、信息、守恒和数值上限校验；LLM 输出不会因为来自天道而获得豁免；
- 执行器只读取已持久化的 verdict，重新计算并比对 `adjudicatedProgramHash`，再锁定世界行、CAS `baseWorldRevision`、按 `(proposalId, verdictId, adjudicatedProgramHash)` 幂等执行；不得退回执行原程序，也不得信任 NATS payload；
- 任何拒绝或 revision_required 都不产生 AppliedFact；若 `baseWorldRevision` 已过期，整体标记 stale，不做部分执行；
- proposal、verdict、IR、信封和 AppliedFact 均版本化，未来部署仍需能解释历史版本。

### 4.3 World Mutation IR

IR 是“代码即数据”，不是任意源码字符串。初版只提供有限、白名单原语，例如：

- `assert`：断言实体版本、地点、资源或前置事实；
- `assert.worldRevision`：校验提案基准世界版本；
- `stock.grow`：按已注册自然增长规则增加地点库存，受容量和单次上限约束；
- `stock.transfer`：在合法世界账本之间转移已注册资源；
- `population.transition`：按出生、死亡、迁徙和 upkeep 规则改变聚合人口；
- `cache.create` / `cache.claim`：创建或唯一回收地点遗藏；
- `relation.upsert` / `doctrine.revise`：写入有权限修改的关系、承诺或 NPC 理念修订引用；
- `insert` / `patch` / `remove`：只操作白名单世界对象；
- `schedule`：在确定时间/tick 创建后续待裁决提案。

截至 M33，实际合并的 V1 operation 为 `assert.worldRevision`、`assert.stockRevision`、`assert.stockAtLeast`、`assert.cacheAvailable`、`stock.grow`、`stock.settle`、`stock.transfer`、`population.transition`、`cache.create`、`cache.claim`、`cache.decay`、`npc.move`、`npc.terminal`、`relation.upsert`、`doctrine.revise` 和 `schedule.create`；`insert`/`patch`/`remove`、通用 `invoke`、灵石转换和复杂生态均未实现。`stock.settle` 只在自然增长库存满容量时推进结算游标，不增减库存或账本。

第一纵切只启用药草、聚合人口、NPC 终结/遗藏、关系/理念修订和 schedule 所需操作；灵石、资源转换、通用 `invoke` 和复杂生态后置。IR 不支持：

- 任意表名和任意字段；
- `eval`；
- 文件、网络和环境变量访问；
- 无界循环；
- 无界 `updateMany`；
- 直接改派生字段；
- 直接宣布他方死亡、失败或服从。

权限原则：

- 主体可直接修改自己拥有权限的状态；
- 对共享状态只能建立主张、承诺或争议；
- 不能直接修改目标私有状态来伪造行动结果；
- 天道改写后的程序仍受同一权限矩阵约束，不能借裁决越权；
- 有争议结果必须进入谈判、谍报、战斗或其他规则结算；
- IR 总大小和单次影响范围必须有明确上限（wire 层按 256 KiB 量级控制）。

### 4.4 持久化与账本

PostgreSQL 是世界的版本与状态机权威。建议新增独立世界模拟表，而不是把代码塞进现有 `transactional_messages` 作为唯一历史，也不把 `resource_events` 当作世界账本：

- 世界实例和全局 `worldRevision`；
- 世界 Actor 与持久位置；
- 地点资源存量、容量、再生和 revision；
- 势力/NPC 资产与能力；
- 永久保存的世界提案、不可变裁决、执行回执和程序 Hash；
- 资源转移/增发/销毁账；
- 地点遗藏；
- NPC 全局状态、私人关系和理念修订历史。

每条世界变更在单个 PostgreSQL 事务内锁定世界行、CAS `worldRevision`、验证裁决 hash 和前置条件，再写入账本、库存、事实与 outbox。提案、裁决和应用回执使用永久唯一约束（例如 `(worldId, idempotencyKey)` 与 `(proposalId, verdictId, adjudicatedProgramHash)`），不能复用约 2 天即清理的玩家 mutation 幂等记录，也不能让世界账本随角色删除而级联消失。

`ResourceEventCommitter` 只负责玩家可见的背包、货币、条件等增量与版本；其 `global` scope 没有资源主题映射，`resource_events` 只是短期客户端重放日志。世界库存和世界账本必须使用独立永久表，否则无法证明守恒、审计或重放。

NATS 不保存世界权威顺序：AppliedFact 在事务提交后经通用 outbox 发布，消费者只把它当作投影或反应提示。stream 与 outbox 的保留期短于世界历史，且 outbox 没有终态隔离，因此永久事实必须留在 PostgreSQL，NATS 只承载可重建投影和唤醒。

`1e10` 已超过 PostgreSQL 32 位 `integer` 上限。世界总量、长期货币余额和大宗库存使用 `bigint` 或明确的定点表示，不继续依赖普通 `integer`；JSON 中使用字符串编码大整数，避免 JavaScript 精度丢失。

对纳入账本的资源维护可审计恒等式。V1 已合并账本仍只覆盖药草、聚合人口和 NPC 遗藏，不声称灵石守恒；灵石账按维护者授权（“灵石入账你自己定”）由本计划确定，P7 起接入：

- 初始世界供给为 `1e10`（100 亿），使用 `bigint` 或十进制字符串，不使用浮点；创世时按六类账户一次性记入并保存 opening 分录。
- 六类账户：地点矿脉/库存（未开采矿脉与地点库存）、势力金库、聚合民众（共同持有，不细分到个人）、NPC（个体持有）、玩家钱包、托管/遗藏仓储（坊市、拍卖、邮件附件、地点遗藏等代保管）。
- 唯一合法增发是每个游戏年 `+1e6` 灵石进入自然/矿脉账户，并写一条按游戏年编号的通胀账本分录；除此之外任何系统不得铸造灵石。按 `1e10` 基数即每游戏年约 0.01% 单利，现实一年约 3.6%。
- 恒等式：

```text
地点矿脉/库存 + 势力金库 + 聚合民众 + NPC + 玩家钱包 + 托管/遗藏仓储
= 1e10 + 1e6 × 已过游戏年数 - 有明确账本分录的永久销毁
```

- P7 每个 adapter 必须从真实账户扣付或收入：奖励、掉落、任务/邮件发放先冻结来源余额，再在同一事务写平衡账本腿；购买、兑换和手续费从钱包或托管扣除。余额不足时停止发放或购买并给出可理解提示，绝不允许临时铸造补足。
- 未接入的旧 faucet 继续留在守恒声明之外；接入时从 `1e10` 创世存量中补记 opening 分配，不额外增发，也不把历史铸造追认为有来源收入。若历史玩家余额超过可分配总量，必须先做显式封顶/兑换方案，不能悄悄 mint。

资源转换不要求不同单位机械相加，但必须记录输入、过程和输出，避免同一批材料被多个玩法重复使用。

### 4.5 资源分类

第一版资源注册表至少声明：

- `accounting`：conserved / renewable / depletable / capacity / informational / derived；
- 单位和可分割性；
- 是否可堆叠；
- 是否可转移；
- 是否可自然增长；
- 是否可销毁；
- 合法来源、目的地和转换过程；
- 数值上下限和数据库表示。

第一纵切只启用以下三类：

- 一种首切专用药草：世界资源 ID 为 `herb.baijie-root`（白节根），物品身份复用既有炼丹材料 `story.herb.ningxi-root`；世界账只记录地点存量、容量、再生和可采摘性，现有材料奖励不并入世界账；
- 聚合人口：`baishui-town-populace` 的出生、死亡、迁徙、承载力和 upkeep；
- 地点遗藏：离散物品容器，记录来源、可见性、状态、revision 和唯一回收。

灵石不在 V1 的严格守恒声明内：现有历练、秘境、讨伐、坊市、回收和邮件奖励都是按玩家/局铸造，坊市还是按账号限购的 Redis 货架。维护者授权本计划确定 §4.4 的六类账户、`1e10` 创世供给和每游戏年 `+1e6` 唯一增发；P7 adapter 逐个把真实余额接入，接入前不声称全游戏守恒。功法知识、复杂灵兽生态、装备耐久和完整物质循环后置。

### 4.6 地点、存在与遗藏

第一纵切复用已批准的稳定地图组合 ID，不新增节点、底画、锚点或路由：

- `TN_YUE_01:foothill-pavilion`（山脚接引亭）：万窍山接引阵、柳树渡埠与阿禾出现地；
- `TN_YUE_01:baishui-ferry`（白水渡）：客渡泊位、芦苇口旧泊位、人口流动与遗藏节点；
- `TN_YUE_01:baishui-town`（白水镇）：药铺、镇渡、药草需求与人口/贸易节点。

位置引用继续使用 `{ kind: 'area', areaId, placeId }` 形式，禁止裸 `placeId`；现有地图节点、地点、剧情引用和通路 ID 不改名、不复用。新增能力：

- Actor 当前所在组合地点；
- 地点资源 stock/capacity/regeneration/revision；
- 地点遗藏及可见性、来源、状态、revision；
- 惰性结算自然增长；
- 采摘、转移、发现、回收和衰减的原子事务；
- 信息传播和目击边界。

静默区 V1 仍按整个 `baishui-ferry` 地点生效，只有两个最小豁免：受剧情保护 NPC 沿批准足迹移动，以及 world 提案以 `harvest` 理由把库存移出静默地点。移入静默地点、`cache.create`/`cache.claim`/`cache.decay`、`npc.terminal` 和 `population.transition` 仍被拒绝；设施级静默区和库存粒度尚未实现。

死亡结算第一版只覆盖非剧情模拟 NPC：

- 魂缚/继承物与可遗落物分类；
- 可携带物从死者资产转移到地点遗藏；
- 目击者、击杀者、同门和后来者获得不同信息；
- NPC/势力 Agent 可以先于玩家回收；
- 衰减若发生，必须转化为明确的地点状态或账本 burn，而不是无记录消失。

阿禾和其他主线引用的地图 NPC 在 V1 中受剧情保护，不能被模拟杀死、永久搬离或替换身份；核心 NPC 的状态变化必须引用当时可见的事实。NPC 死亡、遗落、第三方回收和衰减由另一名非剧情模拟 NPC 证明。

玩家永久死亡不作为 V1 纵切前置；产品规则已由维护者裁定：永久死亡时背包物品与已穿戴装备全部落入死亡地点对应的真实地点遗藏，并写入世界账本与 `asset.world.cache-storage` 托管；死亡本身不销毁任何物品，也不自动继承给任何角色。战斗、秘境等死亡地点必须先映射到已注册世界地点，无法映射时 adapter 必须阻止或给出明确落点，不能创建无地点遗藏。玩家遗藏是否套用 NPC 的 5 日衰败需单独评审；默认不得在玩家离线时静默销毁，任何销毁都必须是显式账本分录。实现由 P7 的 `SIM-ADAPT-DEATH` 单独评审。

### 4.7 势力 Seed

稳定身份和世界初始状态分离：

- 现有 `SectDefinition` 继续管理玩家可见身份、传承和 combat-v6；
- 新 `FactionSeed` 管理生存法则、初始资产负债、持续收支、控制权、关系、义务和开局压力；
- 国家是独立政治主体，地图节点只是地理对象；
- 领土控制允许多个有强度的主张，不使用简单唯一 `ownerId` 表示全部现实。

第一纵切激活：

- `wanqiao`（万窍山）：引用现有生产宗门身份和 `SECT_WANQIAO` 地标，不复制或修改 `SectDefinition`；
- `huangfeng`（黄枫谷）：新的 FactionSeed-only 地方势力。黄枫谷已出现在 `TN_YUE_01` 的地图标签、描述和秘境背景中，但没有稳定宗门定义；记录 `sourceRefs`，不新增可加入宗门、combat-v6 内容或玩家入口；
- `baishui-town-populace`（白水镇民/船户）：地方聚合主体，只模拟人口、药草需求、渡运收入和 upkeep，不做 LLM 理念。它不等于阿禾个人；阿禾是受雇的渡工和独立核心 NPC。

每个激活势力的纵切配置至少包含：

1. 一项难替代优势；
2. 一项外部依赖；
3. 一笔持续支出；
4. 一项不能轻易背弃的义务；
5. 一个正在逼近的压力；
6. 至少一条与另一主体的关系；
7. 一条不愿承认但确实存在的退路。

世界初始化必须：

- 校验所有引用，包括地图/地点、宗门、NPC alias 和剧情保护标记；
- 按资源种类汇总分配，只分配已注册的 V1 资源；
- 检查不超过世界初始总量；
- 将剩余资源分配给自然、无主、民众、在途或隐藏库存；
- 事务内创建 revision 0 状态；
- 记录 seedVersion、seedHash、sourceRefs 和初始化事实；
- 灵石账启用时，初始化必须在六类账户中记入 `1e10` 创世存量并保存 opening 分录；V1 现有白水 seed 尚未启用灵石账，未接入的 faucet 继续留在守恒边界之外，不得把现有玩家余额伪装成已由世界账本覆盖。

### 4.8 核心 NPC

核心 NPC 不等于全量 NPC。只有对多个玩家或世界因果有持续影响的主体使用完整 Agent；普通 NPC 继续采用低成本规则或聚合模拟。

第一纵切的核心 NPC 为阿禾（ahe）。现有内容中阿禾同时出现在 `village-ferry`、`foothill-pavilion` 两个地图地点、story entry 和 performance cast；世界主体需要统一 ID 与 alias 映射（如 `ahe` / `he`），不能假设现有局部键全局唯一。

阿禾是剧情保护角色：V1 不得被模拟杀死、永久搬离、替换身份或改写已上线主线依赖的事实。其稳定核心、公开身份、生存策略、知识边界和关系容量由内容 brief 定义；不预写终点或遗产——主线保护期结束后，阿禾的去向由模拟中的可见事实、玩家行为和世界后果演化产生。策略和理念可以在可见证据下演化，但必须保留主线可用的身份与相遇地点。

另设一名非剧情模拟 NPC（内容简案命名为常青/changqi），专门用于证明死亡、地点遗藏、第三方回收和确定性终点；该 NPC 不受主线保护，可以死亡并留下遗藏。

核心 NPC 状态分三层：

1. 全球唯一事实：生命、位置、资源、身份、公开行为、当前策略和世界影响；
2. 每玩家关系事实：熟悉、信任、债务、恐惧、承诺、已知秘密和最近重要交互；
3. 区域公共信息：公开观察、公告、传闻和真假混合的二手消息。

人物模型区分：

- 稳定核心价值；
- 公开宣称；
- 实际生存策略；
- 私人怀疑；
- 当前目标；
- 知识、信念和信息来源；
- 义务、依赖和关系容量；
- 版本化理念历史。

理念变化流程：

```text
真实事件
→ 与当前理念预期冲突
→ 显著证据积累
→ 危机中必须重新选择
→ Agent 引用自己知道的事实提出修订
→ 天道校验信息边界与因果
→ 记录版本化 DoctrineRevision
```

禁止仅按对话次数或礼物数量改变人格。多人世界中需要注意力、时间、承诺数量和社会关系容量，避免被大量低价值交互机械刷动。

NPC 终点不预写单一好/坏结局。除剧情保护期内的角色外，终点可以是死亡、离界、退隐、囚禁、失去能力、建立组织、交接身份或失踪；终点必须留下遗藏、继承者、制度判例、债务、敌友、资源后果和各玩家不同的关系结局。阿禾不设 scripted ending，主线保护期后的走向由模拟产生；内容 brief 中现有的候选终点/预定遗产条目作废，需由后续文档同步删除。

### 4.9 LLM 与天道边界

- 所有模型输出视为不可信输入；
- Agent 只能看到自己亲历、听闻、查证或合理推断的信息；
- 天道可以看见完整事实，但不得替主体泄露信息；
- 天道可以直接改写 IR，但改写结果必须经过与原始程序相同的严格 schema、静态预检、权限、信息、守恒和数值边界校验；LLM 不得生成任意源码、表名或字段；
- 结构化输出先经 Zod 和业务约束校验；
- LLM 不直接改数据库；
- LLM/Agent 调用不得持有数据库事务；裁决与执行分离，执行器只读取已持久化的 verdict 和 hash；
- LLM 调用失败时，世界可退回固定规则，不阻塞基础状态推进；
- 非生产背景 LLM 任务继续遵守 `isBackgroundLlmEnabled()`；Tower worker 不得自行把 `BACKGROUND_LLM_JOBS` 设置为 `on`；
- 保存稳定 label、模型版本、输入快照引用、提案、裁决和执行结果，但不保存密钥；
- 未经维护者明确要求，不运行批量收费生成；
- LLM Agent 不得创建 cron job、系统定时器、自唤醒循环、延迟回调或任何周期日程，也不得用 `schedule.create` 安排自己未来的运行；调度权只属于世界时钟和确定性规则。Agent 只能在世界时钟到达 tick 时提交一次性、有界、可审计的提案，并等待天道/规则裁决；模型不能决定自己的运行间隔、重试或下一次唤醒。

## 5. 第一纵切范围

第一纵切只证明闭环，不追求完整世界，也不改造现有经济：

- 区域：`TN_YUE_01` 白水水路，3 个稳定地点：`foothill-pavilion`、`baishui-ferry`、`baishui-town`；
- 势力/主体：`wanqiao`、新的 `huangfeng` FactionSeed、聚合主体 `baishui-town-populace`；
- 核心 NPC：剧情保护的阿禾；另设常青/changqi 作为可死亡的非剧情模拟 NPC，用于死亡/遗藏；
- 账目：白节根（世界资源 `herb.baijie-root`）的地点库存、聚合人口、地点遗藏；V1 不声称灵石守恒，现有经济保持原样，灵石账设计见 §4.4；
- 自然增长、采摘、势力/主体转移或抽取、upkeep、NPC 死亡遗落、第三方回收；
- 按现实时间推进的世界时钟、每日结算、13 条白水日程、阿禾每日一步船期、恢复/枯竭再生、满容量结算和遗藏第 5 日第三方认领/衰败；
- 一份自由高层提案，经 originalProgram、天道裁决（可生成 adjudicatedProgram）、PostgreSQL 事务、AppliedFact 和事实投影完整跑通；
- 内部管理入口用于观察和受控验证；M19/M20 另在地图抽屉内开放三个地点的有限玩家动作，不替换普通玩家全部玩法；
- 暂不启用玩家永久死亡、玩家自由 IR 提交和现有 faucet adapter；永久死亡规则已定（§10.1），实现另行评审。

纵切退出条件（设计目标；当前达成与未达成项见 §5.1）：

- 已纳入账本的药草/人口/遗藏账目始终平衡或可解释；
- 地点过度采摘会影响后续存量和主体决策；
- NPC/势力不能知道未获知的玩家行为；
- verdict 同时保存 `originalProgramHash` 与 `adjudicatedProgramHash`，执行器只执行经 schema/预检的 `adjudicatedProgram`，原始程序永不被覆盖；
- stale revision、重复投递和事务失败不会重复结算；
- 世界时钟按现实间隔推进；due schedule 在 tick 推进前确定性结算，旧 revision 提案整体失效而不部分执行；
- 遗藏可由另一主体真实回收，物品不复制；
- 剧情保护的阿禾保持全球身份和主线相遇地点稳定；非剧情模拟 NPC 的死亡和遗藏产生真实、确定性的后果；
- 核心 NPC 的一次策略修订能引用真实事件，并在全球事实和每玩家关系上保持一致；
- 关闭 LLM 后，基础资源增长和既定计划仍可确定性推进；
- 玩家能从公开信息中理解决策依据，而不是只看到“天道改数”。

第一纵切按“1 tick = 1 世界日、30 分钟/tick、production 默认关闭”验收；维护者随后裁定了新的年/日尺度（§10.1），新尺度的实现与验收另行派工，不追溯改写 M22–M33 的合并结论。

### 5.1 已合并实现与未实施边界（M14–M33）

已合并（逐项交付和验证边界见 §7.3）：

- 执行器与内部 API：Baishui seed、catalog/state 组装、SHA-256 canonical 程序 hash、静态预检、内部 world/system proposal 路径、持久化裁决、世界行锁与 `worldRevision` CAS、stale/重放/并发回执、纯 reducer 计划、精确 delta 持久化、账本/事实配对、回滚和可重试 PostgreSQL SQLSTATE；compact AppliedFact 经通用 outbox 发布，`DAOYOU_WORLD_SIMULATION` 和 `daoyou.world-simulation.applied-fact.v1` 在第一个生产者前绑定。内部 `/internal/world-simulation/*` 仅由 `InternalCronGuard` 保护，提供 seed/state/proposals/system-proposals/adjudicate/apply；没有 proposal/verdict/application 列表读取。
- Agent：`wanqiao`、`huangfeng`、`ahe` 和天道的有界 actor view、证据/知识裁剪、叙事一致的 prompt、严格结构化输出；fake 模式可在无模型调用下完成提案→裁决→执行，native 模式使用 `AiService`、稳定 label 和 `isBackgroundLlmEnabled()` 门控。控制面 `/internal/world-simulation/agents/*` 只有手动 run/adjudicate/adjudicate-pending/views。
- 玩家状态与物品：迁移 `0104` 增加永久玩家 world action receipt 和 per-player discovery；strict player actor 用于玩家关系/遗藏身份，不进入 content catalog actor。`world.item.pharmacy-tally`（`quest_item`）和 `world.item.gatherer-knife`（`tool`）已注册为固定物品，stackLimit 1、无伪造战斗数值；白节根复用 `story.herb.ningxi-root` 并映射 `material.v1`。
- 玩家 API 与 UI：`api/world-simulation` 提供三个地点读取、仅 `foothill-pavilion` 的 bounded harvest、非静默地点 search、discovery 后的 cache claim、阿禾关系刷新；都使用 active cultivator、`StoryGate('map')`、UUID requestId 和 `PlayerCommandExecutor` 事务/锁，harvest/cache claim 另有永久 action replay/fingerprint。地图抽屉只在三个 Baishui 地点挂载 `WorldPlacePanel`，不新增路由、节点、底画或标记；剧情浏览模式为只读。
- 常青遗藏由内部 terminal-demo 幂等引导生成，玩家随后可 search/claim。这是确定性演示，不是通用 NPC 死亡调度器。
- 世界时钟（M24/M26/M30）：`WORLD_SIMULATION_CLOCK_ENABLED` 在 production 默认关闭、非 production 默认开启；`WORLD_SIMULATION_TICK_INTERVAL_MS` 默认 `1800000`（30 分钟/世界日）且必须为正整数；`WORLD_SIMULATION_MAX_CATCHUP_TICKS` 范围 1..24、默认 3。迁移 `0105` 为 worlds 增加 `clock_settled_at` 锚点，为 schedules 增加 `repeat_every_ticks` 和 `handler_key`。`WorldSimulationClockService` 使用 120 秒 Redis pass 锁、60 秒 schedule lease、DB now 初始锚点、每个推进步骤只走一个 tick 和 revision+1/tick+1 CAS；玩家地点读取触发 15 秒节流的 lazy 推进，生产由每分钟 `world-simulation.clock` 后台命令推进，内部 `GET /internal/world-simulation/clock` 与 `POST .../clock/advance` 只用于受控验证（强制 `now` 仅非 production）。
- 每日结算与 13 条日程（M27/M30）：确定性 handler 覆盖全部 13 个白水 schedule，先结算当日 growth（M25 模式感知、满容量用 `stock.settle`）再执行镇民采药 7/日和常青 3/2 的 standing flow；所有状态变更都走 `submitSystem → 规则裁决 → executor.apply`，不直接写世界表，不调用 LLM。阿禾每个世界日只按 `world.tick % 4` 走四步早渡路线的一步，同地点回船日不移动；镇渡、黄枫谷巡山和常青搜寻目前是 assert-only 的可见日程 marker，没有独立 NPC 或世界事实。人口检查只覆盖药铺周转/赤字的可观察子集。
- NPC 移动（M23/M28）：strict `npc.move`/`npc.moved`；校验 actor 权限、`expectedRevision`、`fromLocation`、注册地点、静默目的地和剧情保护足迹。受保护 NPC 只能在批准地点内移动，非保护 NPC 不得进入静默地点，终端仍不允许发生在静默地点。
- Seed 与静默区（M29）：迁移 `0106` 回填 13 条 seed schedule 的 repeat/handler，并允许 `catalogState.assertSeedStateDrift` 按 `repeatEveryTicks` 的精确倍数校验 dueTick；catalog 增加 `asset.world.cache-storage` 与 `asset.world.player-bags` runtime externals。静默区仍按整个 `baishui-ferry` 地点生效；最小豁免是受保护 NPC 批准足迹和 world 提案的 `harvest` 出站，移入静默地点、`cache.create`/`claim`/`decay`、`npc.terminal` 和 `population.transition` 仍被拒绝。
- 生长模式与满容量结算（M25/M33）：当前 provisional profile 下，容量低于 20% 进入 recovering，按 3 个世界日半速恢复；存量为 0 进入 dormant，5 个世界日零增长后按季节规则恢复；同一 tick 不重复结算。满容量自然增长库存用 `stock.settle` 只推进 `lastSettledTick` 并发 `stock.settled` 事实，不改变数量或账本，避免采后多日爆发补长。这些阈值和时长仍属首批校准（§10.2）。
- 遗藏台账与第三方认领（M27/M30/M31）：第 5 日按 `townPopulace → huangfeng → wanqiao` 顺序由第三方认领，阿禾从不认领；无可用认领者才 `cache.decay`。当前内容总有镇民认领，衰败分支只在构造的无认领者测试中验证。M31 用 `asset.world.cache-storage` 托管遗藏，玩家 harvest/claim、第三方认领和衰败各自在自己的执行事务内写平衡账本腿；旧的无托管遗藏只走显式回填，不铸造库存。
- 玩家端世界展示（M32；reviewed tip a8903f701，merge `ed6e5795`）：玩家合同/视图增加世界日与 next tick、生长模式、阿禾剧情钉住/抑制、关系刷新门槛、遗藏截止/状态日和 change-first facts；web 每 60 秒及窗口聚焦轮询；真实桌面/360px 浏览器在隔离 DB 验证，关系刷新只在阿禾在场且未被剧情钉住/抑制时启用。

未实施（不得在后续文档或验收中宣称完成）：

- 设施级静默区/静默库存：V1 仍按整个 `baishui-ferry` 地点保护，只有受保护 NPC 批准足迹和 world `harvest` 出站两个最小豁免。
- 镇渡、黄枫谷巡山和常青搜寻的持久可见事实：当前 handler 只提交 assert-only marker 程序，`WORLD_FACT_KINDS` 没有通用可见日程事实；M38 在途（`activity.observe`/`activity.observed` 与迁移 `0107`），合并前不得宣称已实现。
- 通用遗藏创建 tick：cache 行只保存 `createdWorldRevision`；M32 的截止日也使用常青遗藏的固定日程。新时间尺度下第 5 世界日只有约 20 分钟现实时间，未来在其他 tick 创建的遗藏必须持久化创建 tick 才能计算截止；M37 只改披露视图，不解决此问题。
- Agent 的 tick 内一次性提案与裁决参与：M30 时钟跳过 `handler_key = NULL` 的 agent-created 日程，M15 Agent 仍只能手动 run。按 §4.9 硬规则，不会实现 agent-authored 周期日程、自唤醒循环或 Agent 自行安排未来运行。
- 人口检查完整模型：聚合信任/恐惧/角色构成尚未持久化，当前只实现药铺周转/赤字子集。
- 原生付费 Agent 调用：M22–M33 未运行 native/批量 LLM；所有时钟 handler 在 `BACKGROUND_LLM_JOBS=off` 下零模型调用。
- 核心 NPC 的理念修订虽有 `doctrine.revise` IR，但没有证据积累、危机触发或自动提案流程；M40 在途，合并前不得宣称已实现。
- 完整资源/经济 adapter（P7）；M39 讨伐材料 adapter 在途；灵石账设计已定（§4.4），但 V1 seed 与运行时仍未接入，不得声称灵石已守恒。
- 新世界时钟尺度：现有实现仍是 1 pass = 1 世界日；生产开启、1 游戏年 = 现实 1 天、每 pass 交替 7/8 世界日、24 节气 × 15 天、遗藏/短计时器重校准和补算语义尚未实现（裁定见 §5.2/§10.1）。
- 玩家永久死亡遗落（规则已定，实现未开始）、玩家自由 IR 提交、更广的势力/国家/NPC 激活。
- P8 的多世界/多实例、领土/商路/继承等长期演化。
- M36–M40 在途且未合并：cache 披露（M36/M37）、可见活动事实（M38）、讨伐库存 adapter（M39）、阿禾理念演化（M40），边界见 §7.3a。

### 5.2 维护者产品裁定后的目标边界（未实现）

以下裁定于 2026-12 由维护者作出，不属于已合并的 M14–M33；未实现前不得在验收、发布说明或宣传中声称已生效：

- 时间尺度：生产环境开启世界时钟；1 游戏年 = 360 世界日 = 24 节气 × 15 日 = 现实 1 天。现实每 30 分钟一个 pass，每天 48 个 pass，每个 pass 交替推进 7 或 8 个完整世界日（24×7 + 24×8 = 360），每个世界日都独立结算 growth、due schedule、NPC 路线、药铺等每日 flow，不能把 7.5 日压成一次非整数或批量结算。每世界日约 4 分钟现实时间；遗藏第 5 世界日约 20 分钟，缓存衰减、短计时器、lazy 节流、pass 锁和补算上限都需按此重新校准。已合并实现仍是 1 tick = 1 世界日且 production 默认关闭。
- Agent 调度：LLM Agent 不得创建 cron、定时器、自唤醒循环或任何周期日程，也不得安排自己未来的运行；只能在世界时钟到达 tick 时提交一次性、有界提案，由天道/规则裁决。调度权属于世界时钟和确定性规则。
- 玩家永久死亡：永久死亡时背包与已穿戴装备全部落入死亡地点的真实地点遗藏，写入世界账本并托管；系统不销毁、不自动继承。V1 仍未启用，实现由 `SIM-ADAPT-DEATH` 单独评审。
- 灵石账：初始世界供给 `1e10`，六类账户；唯一合法增发为每游戏年 `+1e6` 进入自然/矿脉账户并写通胀账本分录；P7 adapter 从真实余额转移，余额不足停止发放/购买，不得铸造。
- 阿禾：不预写结局或遗产；主线保护期结束后由模拟中的可见事实、玩家行为和世界后果演化。

## 6. 分阶段实施

### P0：计划审阅与范围冻结（已完成）

交付：

- 审阅并修订本文；
- 确认纵切区域、主体、资源和玩家死亡边界；
- 确认哪些现有玩法在纵切后接入；
- 将世界时间尺度、首批数值等保留为显式待决项，不阻塞领域建模；时间尺度后由维护者裁定（§10.1）。

退出：维护者已批准白水水路第一纵切、资源范围和天道改写语义。

### P1：现状 Survey（已完成）

三份只读调查已完成并合并，未修改产品代码：

- `SIM-SURVEY-EVENTS`：事件/Outbox/NATS/事务边界；
- `SIM-SURVEY-RESOURCES`：资源、库存、奖励和死亡写路径；
- `SIM-SURVEY-WORLD`：地图、宗门内容、NPC 和前端入口。

关键结论：

1. PostgreSQL 是世界版本、状态机和幂等的权威；NATS 是至少一次、可能乱序的投影/唤醒，不能承载待执行命令或世界顺序。
2. 世界库存、账本、提案、裁决和执行回执需要独立永久表；`ResourceEventCommitter`、`transactional_messages` 和短期 `resource_events` 都不能充当世界账本。
3. 现有经济是无库存 faucet，第一纵切不声称灵石守恒，也不把这些系统当作 adapter 目标。
4. 白水水路是推荐区域：`foothill-pavilion`、`baishui-ferry`、`baishui-town` 三个既有地点，配合 `wanqiao`、新 `huangfeng` 和 `baishui-town-populace`。
5. 阿禾是唯一核心 NPC，但必须剧情保护；NPC 死亡/遗藏用另一名非剧情模拟 NPC 验证。

退出：survey 结论已合并，维护者已批准接口方向和第一纵切。

### P2：Domain 与 Contracts（已完成，M4/M7）

交付：

- 世界 Actor、资源、位置、遗藏、事实、提案、裁决和应用回执领域模型；
- 不可变 `originalProgram`/`originalProgramHash`，以及独立的 `adjudicatedProgram`/`adjudicatedProgramHash`、理由和差异；
- 第一版 `WorldMutationProgramV1` 判别联合和 canonical JSON/hash 约束；
- 严格 Zod schema；
- 版本化 NATS/HTTP 信封；
- 明确 named public exports，不增加 wildcard barrel；
- 纯 schema/合同测试。

退出：类型、版本、subject、非法输入、bigint 字符串、original/adjudicated 分离和 discriminated union 测试通过；包边界检查通过。

### P3：纯规则、数据库与 Seed 内容并行（已完成，M8/M9/M10；M13 补齐数据执行器）

三条独立工作线：

1. `game-rules`：资源权限、药草增长/容量、人口 transition/upkeep、遗藏唯一回收、世界 revision/stale 和 doctrine revision 纯规则；
2. API data：Drizzle schema、迁移、事务仓储、永久唯一约束、世界行锁、版本和账本查询；
3. `game-content`：白水水路地点、`wanqiao`/`huangfeng`/`baishui-town-populace`、专用药草、阿禾 alias/剧情保护和模拟 NPC 的 Seed 定义及内容校验。

退出：

- 纯规则测试覆盖边界、幂等输入和不变量；
- 检查生成 SQL、snapshot 和 journal；
- 世界提案/裁决/回执永久保存，`bigint` 或定点表示，世界账本不级联到角色；
- Seed 汇总不超过世界初始资源，地图/剧情引用和剧情保护校验通过；
- 不修改现有玩法行为。

已合并边界：迁移 `0102` 建初版 16 张 `wanjiedaoyou_world_simulation_*` 表；M13 的 `0103` 补 world/system proposal、growth ledger reason 和精确 revision writers；M17 的 `0104` 另增玩家 receipt/discovery；M26 的 `0105` 补时钟锚点与循环日程字段；M29 的 `0106` 回填 13 条白水 seed 日程并更新 `stock.settle`/`stock.settled` 的 DB CHECK。详细交付见 §7.2。

### P4：World Mutation Executor 与内部 API（已完成，M12/M13/M14）

交付：

- proposal 静态预检；
- `originalProgramHash` 与 `adjudicatedProgramHash` 校验、base revision、幂等和事务执行；
- 执行器只读取已持久化 verdict，只执行 `adjudicatedProgram`，不退回原程序；
- 世界行 `FOR UPDATE` + `worldRevision` CAS；玩家参与的动作复用 `PlayerCommandExecutor.executeWithLock`，世界行与玩家行同一事务；
- 与现有 `ResourceEventCommitter`（仅玩家可见腿）、`DomainEventWriter` 和 Outbox 的接线；
- 内部只读世界快照入口；提案、裁决和执行回执的列表读取尚未实现；
- 失败、stale、重复和回滚语义；
- LLM/Agent 调用不进入数据库事务。

退出：通过真实本地入口提交完整 proposal，分别验证原程序批准与天道改写两种路径，检查裁决 hash、事务提交值、后续读取、revision 边界、非法输入和 stale 重试。

已合并边界：内部 API 只有 seed/state/proposals/system-proposals/adjudicate/apply，没有 proposal/verdict/application 列表读取；执行器、stale、重放、并发和回滚已用真实本地入口验证；M14 当时未新增 V1 NATS consumer，也没有 tick/clock 或定时调度；时钟与循环日程在 M22–M30 另行实现。

### P5：Agent 编排（已完成，M15；仅内部手动触发）

交付：

- 势力 Agent、核心 NPC Agent、天道 Agent；
- 信息裁剪和 memory/fact 引用；
- 结构化输出 schema；
- 天道可批准原程序，或生成经 schema/预检的 `adjudicatedProgram` 并附理由/差异；原程序不被覆盖，执行器绑定裁决后 hash；
- 天道输出仍是不可信输入，不得绕过权限、信息、守恒或数值上限；
- LLM 不可用时的固定规则回退；
- 背景调用开关和稳定 usage label。

退出：不运行未授权批量调用；以受控单次调用验证完整提案—裁决—执行链；检查提示词不泄露其他主体私有状态，并确认 LLM 不持有事务、不能生成任意源码。

已合并边界：fake 模式在 `BACKGROUND_LLM_JOBS=off` 下完成受控提案→裁决→执行；native 适配器使用 `AiService`、稳定 label 和背景门控，但未运行付费/批量调用。没有按 tick/schedule 自动触发的 Agent 循环；M30 的时钟只执行带确定性 `handler_key` 的日程，agent-created `handler_key = NULL` 日程不参与 tick，也不阻塞时钟；`adjudicate-pending` 仍是内部手动入口。M22–M33 未新增周期 Agent，也未运行 native 付费调用。按 §4.9 硬规则，未来也不会引入 cron、自唤醒或周期 Agent；只允许时钟到达 tick 时的一次性有界提案。

### P6：玩家可见纵切与世界活化（M16–M33）

交付：

- 白水水路 3 个地点的有限资源状态；
- 采摘、发现遗藏、回收等少量正式操作；
- 阿禾的全球状态和玩家私人关系视图；常青 terminal-demo 的死亡/遗藏可见后果；
- 世界日、阿禾每日船期、生长模式、遗藏第 5 日截止与离开后被认领/衰败的展示（M32）；
- 决策前展示来源、费用、稀缺、风险和不可逆后果；
- 只在地点抽屉内追加区块，不新增地图节点、底画、锚点、路由或地图标记；
- 按现有地图/玩法 UI 规范接入，不全量铺开信息。

退出：lint、build、真实本地浏览器流程和多人关系隔离检查通过；同一地点库存/遗藏跨玩家一致，阿禾关系按玩家隔离；世界时钟、日程、生长和遗藏到期在真实本地入口可重复验证。

已合并边界：三个地点有玩家视图；采摘只开放 `foothill-pavilion`；search 在三地点均可用，但白水渡为剧情静默、白水镇当前没有可发现遗藏；遗藏 claim 必须先 discovery；阿禾关系按玩家隔离；常青遗藏由内部 terminal-demo 建立。M22–M33 已让世界按现实时间推进、阿禾每日移动、库存恢复/枯竭与满容量结算、遗藏第 5 日第三方认领/衰败和账本守恒进入运行时；M32 已把玩家端世界日、剧情钉住/抑制、关系刷新门槛、生长模式和遗藏截止展示接入（merge `ed6e5795`），其浏览器验证边界见 §7.3。未开放玩家死亡、自由 IR、通用 NPC 遗藏创建或经济 adapter；按 §4.9 也不会开放 LLM 周期 Agent/自唤醒。

### P7：逐步替换现有资源入口（M39 在途，其余未派工）

按系统逐项接入，不一次大改。顺序按 survey 调整：

1. 讨伐奖励（最贴近地点，首领节点绑定且奖励在战斗前冻结；M39 在途）；
2. 秘境奖励（节点绑定，已有 terminal CAS 和 cost/gain ledger）；
3. 历练灵石与材料（没有地点，需要先确定休息/采集地点策略）；
4. 坊市货架（需要把按账号限购改为真实库存和 CAS）；
5. 灵田与区域生态；
6. 商店、邮件和任务奖励；
7. 角色死亡与遗藏（按 §10.1 玩家永死遗落规则）。

每接一个 faucet，必须：

- 明确来源账；灵石收支从 §4.4 的六类真实账户转移，余额不足时停止发放或购买，不得铸造补足；
- 保持历史事件和已冻结奖励可重放；
- 保留幂等；
- 校准新供给与原经济预算；
- 通过真实客户端请求验证；
- 允许独立回滚，不影响其他系统。

### P8：扩大世界与长期演化（未开始）

- 激活更多宗门和政治主体；
- 增加领土主张、迁徙、商路和争端；
- 增加核心 NPC 的继承、组织改革与身后遗产结算，但由模拟产生，不预写任何核心 NPC 的结局；阿禾主线保护期后的走向同样由模拟决定，不设 scripted ending；
- 按距离和重要性分层模拟；
- 评估世界快照、归档、回放和多实例扩容。

## 7. Tower 多代理执行规划

P1 survey、M22 活化 survey 与 M4–M33 已完成/合并，M34 完成计划同步；M36–M40 在途、尚未合并，P7 首个 adapter（M39）在途，P8 未开始；M35 已放弃并由 M37 接替。以下按已合并、在途与未开始分组记录。正式派工仍以 Tower 实际 mission 为准，任何共享热文件不得并行。

### 7.1 P1 Survey（已完成）

| Mission | 状态 | 结论 |
| --- | --- | --- |
| `SIM-SURVEY-EVENTS` | 已合并 | PostgreSQL 世界 revision/状态机是权威；NATS 只做至少一次、可能乱序的事实投影和唤醒；Proposal/Verdict 是新 PG 状态机，AppliedFact 才是事实；`ResourceEventCommitter` 不能承载世界库存；LLM 不进入数据库事务 |
| `SIM-SURVEY-RESOURCES` | 已合并 | 没有全局资源面；玩家动作必须走 `PlayerCommandExecutor.executeWithLock`；世界幂等需永久唯一键；现有经济是无库存 faucet；首切采用 NPC-first 遗藏，不接玩家死亡 |
| `SIM-SURVEY-WORLD` | 已合并 | 推荐白水水路三点；`wanqiao` + 新 `huangfeng` + `baishui-town-populace`；阿禾核心 NPC 需 storyProtected 和 alias；另设非剧情模拟 NPC；地图/剧情 ID 不可改 |

三份 survey 均只读、未修改产品代码；详细证据保留在 Tower mission notes 和 completion reports。

### 7.2 基础构建与合同（已完成，M4–M13）

| Mission | 类型 | 状态 | 已合并交付 / 边界 |
| --- | --- | --- | --- |
| `SIM-DOMAIN-V1`（M4） | build | 已合并 | 世界 actor/stock/cache/population/proposal/verdict/application 模型、`WorldMutationProgramV1`、canonical hash 输入；纯包测试 |
| `SIM-PLAN-UPDATE`（M5） | artifact | 已合并 | 把 P1 survey 结论和首切批准范围写回本文件；未改产品代码 |
| `SIM-BAISHUI-BRIEF`（M6） | artifact | 已合并 | `docs/world-simulation-baishui-slice.md` 内容简案；未改产品代码 |
| `SIM-CONTRACTS-V1`（M7） | build | 已合并 | 版本化 proposal/verdict/application/read/publication 合同、subject/bounds、`@daoyou/contracts/world-simulation`；纯合同测试 |
| `SIM-RULES-V1`（M8） | build | 已合并 | 静态 IR 权限/预算/账号校验、增长/转移/人口/遗藏/剧情保护/理念证据纯规则与 reducer |
| `SIM-DATA-V1`（M9） | build | 已合并 | 初版 16 张世界表、迁移 `0102`、永久 ledger/唯一约束、锁与仓储；audit 不随角色级联 |
| `SIM-CONTENT-V1`（M10） | build | 已合并 | 白水 seed、三主体、阿禾/常青、白节根、遗藏与固定物品种子；内容校验 |
| `SIM-TERMINAL-IR-V1`（M11） | build | 已合并 | `npc.terminal`/`cache.decay` 及事实、reducer、剧情保护；1 tick = 1 世界日常量 |
| `SIM-EXECUTOR-SEAMS-V1`（M12） | survey | 已合并 | 只读 blueprint：seed 映射、锁/读取/reducer/写入顺序、outbox/stream 和 blocker；未改产品代码 |
| `SIM-DATA-EXECUTOR-V1`（M13） | build | 已合并 | 迁移 `0103`、有序 state readers、精确 revision writers、world/system proposal、growth ledger reason |

以上 mission 已按依赖顺序合并，共享文件冲突在派工时消除。后续新增工作仍须遵守 `schema.ts`/`drizzle`、`app.module.ts` 和共享 messaging 核心不并行的约束。

### 7.3 运行、玩家纵切与世界活化（M14–M33）

| Mission | 类型 | 状态 | 已合并交付与验证边界 |
| --- | --- | --- | --- |
| `SIM-EXECUTOR-RUNTIME-V1`（M14） | build | 已合并 | 幂等 35 行 Baishui seed（1 world / 6 locations / 2 resources / 5 actors / 2 NPC states / 2 doctrines / 3 stocks / 1 cohort / 13 schedules）、catalog/state 组装、SHA-256 hash、静态预检、内部 world/system proposal、持久化裁决执行器（世界行锁、CAS、stale/replay、回滚）、compact AppliedFact、`DAOYOU_WORLD_SIMULATION` stream 绑定；验证：API tsc/oxlint/nest build 与真实本地入口（seed 重放、批准/stale/并发、回滚、state/ledger/fact/outbox、stream），无 V1 consumer、无 LLM 调用 |
| `SIM-AGENTS-FAKE-V1`（M15） | build | 已合并 | 有界 actor view、知识裁剪、prompt、fake/native Agent、内部 run/adjudicate/adjudicate-pending/views；验证：`BACKGROUND_LLM_JOBS=off` 下 fake 提案→裁决→M14 apply；native 按门控与结构化 schema 接入，未运行付费调用 |
| `SIM-PLAYER-SLICE-SURVEY-V1`（M16） | survey | 已合并 | 只读 survey：AtlasArea/MapLocationDrawer、M14 读模型、inventory/grant、玩家动作/合同/UI blueprint；未改产品代码 |
| `SIM-PLAYER-STATE-DATA-V1`（M17） | build | 已合并 | strict player actor、迁移 `0104`（player_actions/discoveries）、幂等 action replay/fingerprint、player-scoped cache/relation/action 视图；验证：throwaway DB 全链 `0104` 两次、仓储/SQL probes、focused 69 tests、API/root lint+typecheck、turbo build 8/8；full vitest 仅一个无关 invasion-balance 30s timeout |
| `SIM-BAISHUI-ITEMS-V1`（M18） | build | 已合并 | 固定物品 `world.item.pharmacy-tally`（`quest_item`）/`world.item.gatherer-knife`（`tool`），stackLimit 1；inventory kind、inventory query、auction union 和 generic storyItemAdapter 同步；seed hash 更新；验证：focused vitest 94（含 baishui 50）、package typecheck/build、`InventoryItemSchema`/`ItemGrantSchema`/`addItems` 直接探针 |
| `SIM-PLAYER-API-V1`（M19） | build | 已合并 | 玩家合同与 `@Access('active')` + `StoryGate('map')` API：三地点读取、foothill harvest、search、cache claim、Ahe relation；内部 terminal-demo；`PlayerCommandExecutor` 锁序、overflow=false、harvest/claim 永久 receipt；验证：真实认证本地端点（`BACKGROUND_LLM_JOBS=off`）覆盖成功/重放/stale/非法/full-bag/silent/two-player 隔离，检查 DB 提交值与清理 |
| `SIM-PLAYER-WEB-V1`（M20） | build | 已合并 | `WorldPlacePanel` + `MapLocationDrawer` worldPanel slot，仅三个 Baishui 地点；resource hook/invalidation、story-only readOnly、无路由/节点/标记；验证：web lint/typecheck/build 与真实桌面/360px 浏览器（焦点/Esc/触控/键盘/无溢出、动作反馈和背包刷新、双玩家一致性/隔离） |
| `SIM-LIVING-CLOCK-SURVEY-V1`（M22） | survey | 已合并 | 只读 survey：tick/revision/提案/玩家动作交互、lazy+cron 算法、13 条日程到确定性 handler 的映射、遗藏守恒、增长模式、阿禾剧情优先级、文件/迁移蓝图与验收场景；未改产品代码 |
| `SIM-NPC-MOVEMENT-DOMAIN-V1`（M23） | build | 已合并 | strict `npc.move`（npc、expectedRevision、from/to、reason、1–16 evidenceRefs）与 `npc.moved` fact、canonical hash、named exports；game-domain focused tests |
| `SIM-WORLD-CLOCK-CONFIG-V1`（M24） | build | 已合并 | clock env + `AppConfigService.getWorldSimulationClock()`：production 默认关、非 production 默认开；默认 30 分钟/日；catch-up 1..24 默认 3；env 示例；与 `BACKGROUND_LLM_JOBS` 独立 |
| `SIM-GROWTH-RECOVERY-V1`（M25） | build | 已合并 | 解锁 recovering（<20% 容量、3 日半速）与 dormant（0、5 日零增长后按季节规则）；纯模式 helpers 与 focused tests；不改 schema/executor |
| `SIM-WORLD-CLOCK-DATA-V1`（M26） | build | 已合并 | 迁移 `0105`（worlds.clock_settled_at、schedules.repeat_every_ticks/handler_key）、clock 读取/claim、世界行锁与 tick/revision CAS 推进、循环日程完成重排；throwaway DB 两次迁移和并发/lease probes |
| `SIM-BAISHUI-LIVING-CONTENT-V1`（M27） | build | 已合并 | `BAISHUI_LIVING_ROUTINES`：阿禾四步早渡路线、黄枫谷巡山、两条 standing flow、13 个 handler 绑定、第 5 日认领顺序/衰败、Ahe 不认领；独立于 seed payload/hash；内容 focused tests |
| `SIM-NPC-MOVEMENT-RULES-V1`（M28） | build | 已合并 | `npc.move` 权限/地点/revision/静默/剧情保护校验、reducer 与 `npc.moved`、compact ref；focused pure tests 与 root gates |
| `SIM-LIVING-SEED-SILENT-V1`（M29） | build | 已合并 | 迁移 `0106` 回填 repeat/handler；drift 允许 repeat 精确倍数；runtime externals `asset.world.cache-storage`/`asset.world.player-bags`；静默区最小豁免（protected move、world harvest 出站）；throwaway DB 两次迁移与 focused gates |
| `SIM-WORLD-CLOCK-RUNTIME-V1`（M30） | build | 已合并 | clock service（15 秒 lazy 节流、production 每分钟 cron、120 秒 Redis pass 锁、60 秒 lease、有界 catch-up）、13 个确定性 handler + daily growth/standing flows、occurrence 幂等与崩溃恢复、stale sweep、内部 GET/POST；验证：`BACKGROUND_LLM_JOBS=off` 下强制 tick 0→6、阿禾移动、药铺流入/消耗/抽税、第 5 日镇民认领、stale、满容量 6→7、崩溃恢复；native 未运行 |
| `SIM-WORLD-CACHE-LEDGER-V1`（M31） | build | 已合并 | terminal demo 增加 changqi→cache-storage 3；player harvest/claim 写 location/cache-storage→player-bags；guarded legacy backfill；隔离 DB 验证 harvest 2 + claim 3 总账 108、满包回滚、重放、旧遗藏；lint/typecheck/build |
| `SIM-STOCK-SETTLE-V1`（M33） | build | 已合并 | `stock.settle`/`stock.settled` strict IR/fact、world-only、满容量/同 tick/预算校验、reducer 游标推进、outbox compact ref、growth 去重；focused tests 185 与 root gates |
| `SIM-LIVING-PLAYER-UI-V1`（M32） | build | 已合并（reviewed tip a8903f701；merge `ed6e5795`） | 玩家合同/视图增加 clock、growthMode、Ahe story pin/suppress、relation presence gate、cache deadline/status day、change-first facts；web 60 秒/聚焦轮询与面板；隔离 DB 桌面/360px 浏览器验证 |

上述 M22–M33 验证是各分支合并时的实际边界；未列出的场景不视为已验证。特别地，M30 的 visibility-only 日程（镇渡/巡山/搜寻）只写 assert-only marker，没有世界事实（AppliedFact）；M30 未运行 native 付费调用；M31 在隔离副本 DB 验证并恢复共享数据；M32 在隔离 DB 完成桌面/360px 浏览器验证后合并。M14–M20 的边界仍是历史记录；M15 未运行 native 付费调用。

### 7.3a 在途 mission（未合并，截至 2026-12）

以下 mission 正在其他 worktree 执行，未进入 master；不得把其 scope、实现或预期验收当作已合并。最终验证边界以各自 completion/review 为准。

| Mission | 类型 | 状态 | 在途范围 |
| --- | --- | --- | --- |
| `SIM-CACHE-DISCLOSURE-WEB-V1`（M36） | build | 执行中 | Web 遗藏面板：取回前只显示外观与决策信息，不显示物品或原主；取回成功后显示清点结果；被第三方取走/衰败的未打开遗藏只显示外观与结局 |
| `SIM-CACHE-DISCLOSURE-API-V2`（M37） | build | 执行中 | 玩家合同/视图增加必填 `exterior`，`source`/`items` 只在 `claimedByCurrentPlayer` 时出现；搜索不泄露未打开遗藏内容；认领事务与账本不变。M35 已放弃，由本 mission 接替 |
| `SIM-VISIBILITY-FACTS-V1`（M38） | build | 执行中 | 新增 world-only `activity.observe`/`activity.observed`，让镇渡、巡山、搜寻提交真实可见世界事实；迁移 `0107`；不改玩家视图（由 M37 负责） |
| `SIM-ADAPT-HUNT-V1`（M39） | build | 执行中 | P7 首个 adapter：讨伐材料奖励从真实地点库存冻结扣减并写平衡账本；库存不足时确定性减产/失败，不重掷冻结奖励；未模拟区域保持原行为 |
| `SIM-AHE-DOCTRINE-EVOLUTION-V1`（M40） | build | 执行中 | 阿禾理念演化的证据积累 → 危机阈值 → `doctrine.revise` 提案/裁决/执行与可见事实；保持剧情保护身份和主线相遇地点；`BACKGROUND_LLM_JOBS=off` 下确定性运行 |

### 7.4 现有玩法适配阶段（M39 在途，其余未派工）

现状：首切 executor、玩家入口和世界时钟已合并；M39 已派发为 P7 首个 adapter（讨伐材料，在途），其余 adapter 未派工；M22–M33 没有接入任何现有 faucet。每个 adapter 单独 mission，避免一个 worker 横扫 API。顺序按 survey 调整：

- `SIM-ADAPT-HUNT`（M39，在途）
- `SIM-ADAPT-DUNGEON`
- `SIM-ADAPT-YIELD`
- `SIM-ADAPT-MARKET`
- `SIM-ADAPT-GARDEN`
- `SIM-ADAPT-DEATH`

依赖与顺序：纵切 executor 已合并，P7 已由 M39（讨伐材料）启动；每次只启动一个或 scope 完全不相交的 adapter，共享 inventory/reward helper 的修改必须先单独合并。讨伐和秘境优先，因为节点绑定且已有冻结/CAS 结算；历练没有地点，先确定休息/采集地点策略；坊市需要先把按账号限购改成真实库存；死亡 adapter 必须按 §10.1 先落地遗落规则。

### 7.5 Review 规则

- 每个 build mission 完成后由独立 reviewer 审核；
- reviewer 对照 mission task、事务边界、包依赖和现有不变量；
- world/messaging mission 额外检查 PG revision/CAS 是否为唯一顺序权威、NATS 是否只承载事实/唤醒、新 subject 是否先绑定 stream；
- proposal/verdict/executor mission 额外检查 `originalProgram` 不可变、`adjudicatedProgramHash` 重算、执行器不退回原程序、stale 不部分执行、提案/裁决/回执永久保存；
- ledger mission 额外检查世界库存不使用 `ResourceEventCommitter` 或 `resource_events`、世界表不级联到角色、金额使用 bigint/定点；灵石账额外检查六类账户恒等式、`1e10` 创世存量、每游戏年仅 `+1e6` 唯一增发及通胀分录、余额不足时停止而非铸造；
- migration 额外检查生成 SQL、snapshot、journal、数据类型和回滚风险；
- Agent/LLM mission 额外检查信息隔离、结构化输出、天道改写校验、LLM 不持有事务、背景开关、label、成本和无模型回退；同时确认 Agent 不能创建 cron/定时器/自唤醒/周期日程，也不能用 `schedule.create` 安排自己未来的运行；
- 时钟/时间尺度 mission 额外检查 48 pass × 7.5 世界日的 7/8 交替是否完整逐日结算、旧 tick 数据换算、补算上限、遗藏/短计时器重校准，以及每世界日 daily flow 不被批量跳过；
- 死亡/遗藏 mission 额外检查永久死亡时背包与已穿戴装备全部进入真实地点遗藏、角色删除不级联销毁、系统不销毁也不自动继承；
- UI mission 额外检查玩法信息分级、地图布局、多人一致性和决策前风险提示；未取回的遗藏只显示外观，不泄露物品清单；
- review 不通过时返回原 worker 修改，不由 Tower 为方便直接 break-glass 通过；
- 文档/计划类 artifact 由维护者审阅整个 committed tip 后再记录 acceptance。

## 8. 验证策略

遵守仓库现有两层验证，不在 `apps/**` 新增单元测试。

### 8.1 纯包测试

只允许在 `packages/*/src` 为确定性逻辑添加测试，重点覆盖：

- IR schema 和版本；
- 权限矩阵；
- 药草存量/容量/再生与人口 upkeep；
- 遗藏唯一回收和数值边界；
- 世界 revision/stale；
- `stock.settle`/`stock.settled` 与 recovering/dormant 生长模式结算；
- `npc.move` 权限、静默目的地和剧情保护足迹；
- 循环日程 repeat/handler 与 seed drift 倍数；
- `originalProgram` 不可变与 `adjudicatedProgram` 分离；
- canonical hash 输入与 bigint 字符串；
- doctrine revision 证据引用；
- Seed 总量、引用和剧情保护校验；
- 世界时钟尺度换算：每 pass 7/8 世界日交替、48 pass = 360 日、24 节气 × 15 日（实现后）；
- 灵石六类账户恒等式、`1e10` 创世存量、每游戏年 `+1e6` 唯一增发与余额不足拒绝（实现后）；
- 玩家永久死亡时背包/已穿戴装备全部遗落、无销毁/继承的 reducer 规则（实现后）。

### 8.2 本地真实运行验证

后端和前端通过正式本地入口验证：

- 完整 proposal payload；
- 原程序批准与天道改写两条路径；
- 无权限、超额、过期版本和非法 operation；
- 执行器重算并绑定 `adjudicatedProgramHash`，stale 时不部分执行；
- 重放、重复 NATS 投递和事务失败；
- 提交后的数据库值与后续读取；
- 两名玩家看到同一 NPC 全球事实，但关系和知情状态不同；
- 并发回收同一遗藏只成功一次；
- 地图采摘真实减少共享库存；
- 关闭 LLM 后基础世界仍可推进；
- 世界时钟强制推进与 lazy/cron 不重复结算；
- 13 条 due schedule、阿禾每日一步、药铺 standing flow 与第 5 日第三方认领/衰败；
- 恢复期/枯竭期生长、满容量 `stock.settle` 与采后不爆发补长；
- 遗藏 `cache-storage`/`player-bags`/药铺/销毁账目守恒；
- 新时钟尺度实现后：连续 48 个 pass 合计 360 世界日，7/8 世界日交替，每个世界日都执行 growth/standing flow/due schedule，遗藏第 5 世界日约 20 分钟到期；
- 玩家永久死亡实现后：背包与已穿戴装备完整进入死亡地点遗藏，删除角色不复制、不销毁物品，其他主体可按规则取回；
- 灵石 adapter 实现后：六类账户总账恒等，余额不足时发放/购买停止且没有新增 mint，唯一年度通胀分录可按游戏年审计；
- 恢复所有临时本地准备数据。

### 8.3 标准命令

按变更范围运行：

```bash
pnpm run lint
pnpm run typecheck
pnpm run test
pnpm run build
```

数据变更额外检查 Drizzle 生成物；路由/布局变更额外进行本地浏览器检查。不得用“类型检查通过”替代真实事务和多人场景验证。

本地 worktree 首次完整构建 web 时，`cn-font-split` 的 Vite 插件会在缺少原生库时执行 CLI 下载；GitHub 直连超时会在 `@daoyou/web` 构建处失败。可在本地复用主 checkout 已缓存的 `cn-font-split/dist/libffi-*.so`，或通过 `ghfast.top` 等 GitHub 代理下载后放入 worktree 对应 `node_modules`；这只是本地环境与缓存操作，不提交二进制，也不写入产品配置。API 与 packages 构建不受影响。

## 9. 发布与回滚策略

- 所有新表和字段先 additive，不直接删除旧权威；
- 纵切先通过内部/管理入口验收；M19/M20 只在地图抽屉内开放三个 Baishui 地点，不新增路由、节点或标记；
- 现有玩法 adapter 逐个切换，历史冻结奖励不重新计算；
- 每次切换保留明确数据来源和回滚路径；
- 不在未审查目标数据库迁移历史时删除旧表；
- 不将本地测试凭据或写入用于 staging/production；
- 不在维护者批准前启用生产 LLM Agent 提案或付费调用；生产时钟的确定性 handler 不调用 LLM，LLM Agent 也不得创建 cron、定时器、自唤醒或周期日程；
- 生产环境开启世界时钟（维护者裁定）：生产部署必须设置 `WORLD_SIMULATION_CLOCK_ENABLED=on`，关闭只作为故障回退，不是默认运行态；代码默认是否从 production off 翻转为 on 由实现评审决定，但生产部署必须以 on 验收。启用前需按 §10.1 校准 pass 间隔、7/8 世界日交替、补算上限和旧 tick 换算，并完成回滚演练；
- 世界时钟尺度切换必须兼容旧 1 tick = 1 世界日的存量数据：切换前记录 world tick 锚点、遗藏创建/到期 tick、due schedule 和 growth 游标的换算，禁止把旧 tick 直接当新世界日重算；换算说明和回滚路径随 mission 提交；
- 灵石账上线前先冻结对应 faucet 的铸造路径并补记 opening 账；未完成 adapter 的系统不得声称守恒，余额不足时停止发放/购买而不是 mint；
- 玩家永久死亡遗落上线前验证死亡地点映射、`cache-storage` 托管、背包/装备完整转移和角色删除不级联销毁；回滚不得把已遗落物品复制回角色；
- `0105`/`0106` 保持 additive：旧 world 的 clock 锚点为空时只初始化不推进；schedule 的 repeat/handler 只回填已知 seed ID，未匹配行保持 NULL 并被时钟跳过；
- 世界初始化 seed、规则和 IR 版本固定，便于复盘和回放。

## 10. 已决定与仍待决定

### 10.1 已决定

1. 第一纵切区域：`TN_YUE_01` 白水水路，3 个既有地点 `foothill-pavilion`、`baishui-ferry`、`baishui-town`；不改地图/剧情 ID。
2. 势力/主体：`wanqiao`（引用现有宗门）、新的 `huangfeng` FactionSeed（地方势力，不新增可加入宗门）、`baishui-town-populace`（地方聚合）。
3. 资源：一种首切专用药草、聚合人口、地点遗藏；不声称灵石守恒，现有经济保持原样。
4. 核心 NPC：阿禾，剧情保护；另设非剧情模拟 NPC 验证死亡、遗藏和第三方回收。
5. 天道语义：允许直接修改 IR；`originalProgram` 和 `originalProgramHash` 不可变，`adjudicatedProgram`/`adjudicatedProgramHash` 独立保存并附理由/差异；执行器只执行裁决后程序。
6. 世界权威：PostgreSQL `worldRevision` 和状态机是唯一顺序与幂等权威；NATS 只承载 AppliedFact（已发生事实）、投影和唤醒。
7. 世界记录：提案、裁决、执行回执、账本和遗藏永久保存；`ResourceEventCommitter`、`resource_events` 和 `transactional_messages` 不能作为世界账本。
8. 玩家边界：V1 不启用玩家永久死亡；永久死亡的产品规则已定：死亡时背包物品与已穿戴装备全部落入死亡地点对应的真实地点遗藏，写入世界账本并托管，系统不销毁、不自动继承；实现由 P7 `SIM-ADAPT-DEATH` 单独评审。玩家参与的采药/回收必须走 `PlayerCommandExecutor.executeWithLock`，世界行与玩家行同一事务。
9. 内容 brief：白水水路地点、势力、阿禾与模拟 NPC 的详细设定由 `SIM-BAISHUI-BRIEF` 的 `docs/world-simulation-baishui-slice.md` 交付，作为 Seed 内容来源。
10. 世界时间（维护者裁定，尚未实现）：生产环境开启世界时钟；游戏 1 年 = 360 世界日 = 24 节气 × 15 日 = 现实 1 天。现实每 30 分钟一个 pass，每天 48 个 pass，每 pass 平均 7.5 世界日；按 7/8 世界日交替结算（24×7 + 24×8 = 360），每个世界日独立执行 growth、standing flow、due schedule、阿禾船期和药铺等每日 flow，不能把 7.5 日合并成一次非整数或批量结算。每世界日约 4 分钟现实时间、每世界时约 10 秒；遗藏第 5 世界日约 20 分钟现实时间，缓存衰减、短计时器、lazy 节流、pass 锁和补算上限均需按此重校准。已合并的 M24/M26/M30 仍是 1 tick = 1 世界日（`WORLD_SIMULATION_TICKS_PER_DAY = 1`）、默认 30 分钟/tick、production 默认关闭、补算 1..24 默认 3；新尺度、生产开启和旧 tick 换算尚未实现，未合并前不得声称已生效。
11. 玩家可见 V1：三地点读取、仅 `foothill-pavilion` 采摘、非静默地点搜寻、遗藏认领、阿禾关系刷新；不开放玩家自由 IR 或玩家永久死亡。
12. 遗藏固定物品：`world.item.pharmacy-tally`（`quest_item`）与 `world.item.gatherer-knife`（`tool`），stackLimit 1、无实例数据；白节根复用 `story.herb.ningxi-root` 并映射 `material.v1`。
13. Agent/schedule 分发与硬禁令：带 `handler_key` 的 due schedule 由确定性规则 handler 生成 world system proposal，经同一裁决/执行器结算，不调用 LLM；13 条白水日程全部绑定 handler。`handler_key = NULL` 的 agent-created 日程不参与时钟，也不阻塞 tick。LLM Agent 永远不得创建 cron、定时器、自唤醒循环、延迟回调或周期日程，也不得用 `schedule.create` 安排自己未来的运行；只能在世界时钟到达 tick 时提交一次性、有界提案并等待裁决。调度权属于世界时钟和确定性规则，周期 Agent 不作为产品能力引入。
14. 阿禾船期：四步早渡路线（村口渡→山脚接引亭→白水渡→村口渡），每个世界日只按 `world.tick % 4` 走一步；已在同地点时是回船日，不重复 `npc.move`；受剧情保护，只可在批准足迹内移动，从不进入芦苇口旧泊位。玩家级剧情钉住/抑制由 M32 实现（merge `ed6e5795`），不改变全局状态。
15. 遗藏到期：第 5 个世界日先按 `townPopulace → huangfeng → wanqiao` 顺序由第三方认领，阿禾从不认领；无可用认领者才 `cache.decay`。玩家在到期前 discovery + claim 优先；物品经 `asset.world.cache-storage` 托管，认领/衰败与玩家 harvest/claim 必须写平衡账本腿。
16. 恢复/枯竭与满容量：当前 provisional profile 下，容量低于 20% 进入 recovering（3 个世界日半速），存量为 0 进入 dormant（5 个世界日零增长后按季节规则恢复）；满容量自然增长库存用 `stock.settle` 只推进结算游标，不增加库存或账本。
17. 静默区 V1 临时口径：仍按整个 `baishui-ferry` 地点生效；只有受保护 NPC 批准足迹和 world 提案的 `harvest` 出站两个最小豁免；设施级静默区未实现。
18. 灵石账（维护者授权设计，P7 起接入）：初始世界供给 `1e10`，使用 bigint/十进制字符串；六类账户为地点矿脉/库存、势力金库、聚合民众、NPC、玩家钱包、托管/遗藏仓储；唯一合法增发为每游戏年 `+1e6` 进入自然/矿脉账户并写按游戏年编号的通胀分录；P7 adapter 从真实余额转移，余额不足时停止发放/购买，不得铸造补足。V1 现有 seed 和运行时尚未接入灵石账，不得声称守恒。
19. 阿禾结局：不预写终点或遗产。主线保护期结束后，阿禾的去向由模拟中的可见事实、玩家行为和世界后果演化产生；内容 brief、P8 和后续章节不得再提供 scripted ending 或预定遗产清单。

### 10.2 仍待决定

1. 新时钟尺度的工程落地：48 个 pass 的 7/8 日相位（哪些 pass 走 7 日或 8 日）、补算单位（按 pass 还是世界日）、lazy 节流与 Redis pass 锁参数、旧 tick 与遗藏/日程/growth 游标的一次性换算方案，待实现 mission 设计评审；裁定的时间比例本身不再讨论。
2. 首批数值：药草初始存量/容量/再生、白水镇人口、upkeep、遗藏内容和衰减参数；当前 provisional profile 已用于运行时，最终数值仍需维护者批准，并按新时间尺度重算时长。
3. 玩家动作扩展：V1 已开放三地点读取、foothill 采摘、搜寻/认领和关系刷新；是否把采摘或更多正式操作扩展到白水渡、白水镇，以及何时开放自由 IR，仍待后续评审。
4. 多世界/多实例：是否在第一阶段进入模型；推荐保留 `worldId` 但只运行一个世界。
5. 遗藏机制与文案一致性：运行时已按“第三方先认领、无认领者才衰败”执行，但内容文案仍写“无人认领则衰败”；是否保留镇民/巡山先取走的产品叙述、如何向玩家说明，待产品确认；M36/M37 正在改“未取回不显示具体物品”，合并后需复核文案。
6. 静默区粒度：V1 按整个 `baishui-ferry` 地点保护，仅有 protected move 与 world harvest 出站例外；是否改为设施级静默区/库存粒度，待评审。
7. 持久可见事实：镇渡、巡山和常青搜寻当前只提交 assert-only marker；M38 在途增加 `activity.observe`/`activity.observed`，合并后关闭本项并补充 UI 投影评审。
8. 通用遗藏创建 tick 与截止：cache 行只保存 `createdWorldRevision`；当前截止日依赖常青遗藏的固定日程。新尺度下第 5 世界日只有约 20 分钟现实时间，未来在其他 tick 创建的遗藏必须持久化创建 tick 才能计算截止；M37 只改披露视图，不解决此问题。
9. 人口检查完整性：聚合信任/恐惧/角色构成尚未持久化；是否增加最小聚合压力/关系模型，或继续只保留药铺周转/赤字子集。
10. 生长模式持久历史：当前模式从当前存量推导，不持久化模式事件；季节轮换、长时间停机与交错转移是否需要独立模式/结算历史，待后续评审。
11. 灵石 adapter 顺序与 opening 校准：六类账户与唯一增发已定，但哪个 faucet 先接、现有玩家/势力余额如何从 `1e10` 创世存量划 opening、历史余额封顶/兑换规则仍需按 adapter 逐个批准。
12. 永久死亡的范围细节：本次裁定只覆盖背包与已穿戴装备；邮件附件、灵田、宗门成员资格和拍卖挂单等非携带资产如何处理，以及玩家遗藏是否套用 NPC 的 5 日第三方认领/衰败，需在 `SIM-ADAPT-DEATH` 前单独评审；默认不得在玩家离线时静默销毁。

### 10.3 工程默认

- V1 使用一个全局世界行 + `worldId` 串行化，后续再评估按地点分片。
- 不执行原程序的任意子集；若天道只想接受部分，必须生成完整的 `adjudicatedProgram`。
- 不新增独立 NATS World Command Stream；世界推进由生产每分钟 `world-simulation.clock` 后台命令、非生产 lazy 地点读取或内部受控入口触发，AppliedFact 仍经通用 outbox。Redis pass 锁只是并发优化，DB 世界行锁/CAS 与 occurrence receipt 是权威，Redis 不可用时安全跳过。时钟 handler 全部确定性，`BACKGROUND_LLM_JOBS=off` 时零模型调用。
- 现实 pass 与世界日 tick 分离：新尺度下一次 pass 结算 7 或 8 个完整世界日，逐日走现有 growth/standing flow/due schedule 顺序；不能用一次 pass 直接改 world tick 7.5 或跳过任何每日 flow。
- LLM 不在调度路径上：cron、pass、due schedule、重试和唤醒只由世界时钟与确定性规则拥有；Agent 的提案只在 tick 到达时同步提交，失败不自动重试唤醒。
- 灵石账只允许两类入口：创世时从 `1e10` 划 opening 分配，以及每游戏年一次 `+1e6` 入自然/矿脉账户的通胀分录；其余全部是六类账户间的平衡转移。
- canonical JSON 和 programHash 算法由 domain/contracts 版本化定义；JSON 中 bigint 使用字符串。
- 通用 outbox 的毒行隔离和 stream 绑定属于 executor/运维边界，不能靠删除永久事实解决。

## 11. 维护者审阅清单

审阅本文时建议重点判断：

- 产品目标是否仍然是“真实修仙体验”，而不是为了模拟而模拟；
- IR 是否足够开放，又没有重新变成大型固定动作列表；
- 天道改写 IR 后，原程序、裁决后程序、理由和差异是否仍然可审计；
- 世界资源账是否只为纳入账本的资源声明守恒，而没有把现有经济假装成已守恒；
- 势力与 NPC 的理念是否具有不同变化机制；
- 多人全局事实和玩家私人关系是否分离清楚；
- 第一纵切是否仍过大；
- Tower mission scope 是否可并行且不互相覆盖；
- 世界时钟的生产开启、1 游戏年 = 现实 1 天、48 pass × 7/8 世界日与 24 节气 × 15 日是否逐日结算，缓存/短计时器是否已按遗藏第 5 日约 20 分钟重校准；
- LLM Agent 是否被完全排除在 cron、定时器、自唤醒和周期日程之外，只保留 tick 内一次性有界提案；
- 玩家永久死亡是否只把背包与已穿戴装备遗落至真实地点遗藏，不销毁、不自动继承；
- 灵石是否只有 `1e10` 创世存量和每游戏年 `1e6` 唯一增发，六类账户恒等式与余额不足停止是否可审计；
- 阿禾是否保持无预定结局，主线保护期后的去向由模拟产生；
- 静默区是否要从整地点收紧到设施级；
- 哪些现有玩法必须保持原样，直到纵切证明有效；
- 哪些待决策项需要现在拍板，哪些可以留给实现阶段。

当前 P0–P1 已完成；P2–P6 已按 Tower M4–M33 合并（验证边界见 §7.3），M34 完成计划同步；M36–M40 在途（见 §7.3a），P7 已由 M39 开始，P8 未开始。M21、M34 与 M41 已把本文状态、产品裁定和合并实现同步。维护者已裁定生产世界时钟与年/日尺度、LLM Agent 调度禁令、玩家永久死亡遗落、灵石账户账本和阿禾无预定结局（§10.1）；下一优先级是实现新时钟尺度并继续 P7 adapter，§10.2 仅保留仍需评审的数值、范围和实现细节。
