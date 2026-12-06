# 万界道友：生存理念驱动的世界模拟计划

状态：P0 范围冻结与 P1 现状 survey 已完成；第一纵切已经维护者批准，P2 领域模型正在实施（SIM-DOMAIN-V1）。除明确标注的在途 mission 外，本文只规划后续工作，不表示相应运行时代码已经实施。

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

以下是从当前代码确认的起点。P1 三个只读 survey（SIM-SURVEY-EVENTS、SIM-SURVEY-RESOURCES、SIM-SURVEY-WORLD）已合并；本节已按实测结论替换早期假设。

- 当前领域事件是已发生事实：业务事务写入 PostgreSQL 通用事务消息表，再由 NATS 投递给投影消费者；不是待执行源码队列。入口见 `apps/api/src/lib/mq/domainEventWriter.ts`、`apps/api/src/lib/mq/domainEventConsumer.ts` 和 `docs/nats-domain-events.md`。NATS 为至少一次投递且不保证顺序；PostgreSQL 中的业务行、世界 revision 和消费回执才是权威。published outbox 约保留 7 天、领域 stream 约 14 天、消费回执约 30 天，均不能当作永久审计。
- `SystemCommandExecutor` / `PlayerCommandExecutor` 已经提供事务、重试、锁、幂等和资源变更提交边界，见 `apps/api/src/player/application/state/CommandExecutors.ts`。玩家参与的扣减或发放必须走 `PlayerCommandExecutor.executeWithLock`，世界行与玩家行应复用同一个事务；`SystemCommandExecutor` 不提供角色行锁和玩家幂等，不能作为玩家动作入口。
- `ResourceEventCommitter` 管理资源作用域版本和客户端增量，不是通用世界资源账：`global` scope 虽然存在，但当前没有任何 `ResourceTopic` 映射到它；`resource_events` 与玩家 mutation 幂等记录只保留约 2 天。世界库存、账本和长期幂等必须使用独立永久表，见 `apps/api/src/player/application/state/ResourceEventCommitter.ts` 和 `packages/contracts/src/resources/registry.ts`。
- 地图节点和手写地点来自静态内容，当前没有共享地点库存、角色持久位置、旅行时间或自然资源消耗。当前有 23 个主节点、60 个附属节点和 8 个宗门地标，共 91 个可定位对象；只有 `TN_MINE_VALLEY`（5 个地点）和 `TN_YUE_01`（3 个地点）两个手写区域。见 `packages/game-content/src/world/data/map.json`、`packages/game-content/src/world/areas.ts`、`packages/game-domain/src/world/map.ts` 和 `docs/world-map-v2-proposal.md`。
- 现有经济基本是“无库存 faucet”：`item_library` 是无限只读样本池；坊市货架存在 Redis、按账号限购且不会因购买扣减；历练、讨伐、秘境按玩家/局铸造；讨伐首领按固定周期轮换。第一版不能声称全游戏灵石守恒，也不把这些系统当作首个 adapter。
- 当前角色“死亡/兵解”只更新人物状态和社会关系，不创建地点遗藏；物品、灵石、邮件、灵田和宗门成员资格仍保留，但因角色非 active 而不可访问。角色删除会级联销毁其背包、邮件、灵田、幂等记录、拍卖挂单等，未领取邮件价值随之消失。因此首切采用 NPC 死亡与遗藏，不接玩家永久死亡。
- 灵田已经证明“离线惰性结算、有限寿命、产量、幂等和版本校验”可落地，可作为地点资源再生结算的工程参考。
- 八个生产宗门已有稳定身份、组织表现和 combat-v6 内容，注册于 `packages/game-content/src/sect-organization/definitions.ts`。这些定义可引用世界势力身份，但不应直接承载运行时可变资产。黄枫谷只是 `TN_YUE_01` 地图、描述和秘境背景中的既有势力名，没有 `SectDefinition` 或稳定宗门 ID；首切需要新建 `huangfeng` FactionSeed，而不是新增可加入宗门。
- 当前地图 NPC 和演出 cast 都是静态展示：同一人物没有全局 ID，阿禾在 `village-ferry`、`foothill-pavilion` 两个地图地点、story entry 和 performance cast 中使用不同局部键。世界模拟必须建立独立 NPC 主体和 alias 映射；主线引用的阿禾、药婆、药铺掌柜、路过弟子和咪咪在 V1 中受剧情保护，不能被杀死或永久搬离。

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
- 不声称全游戏灵石守恒，也不把现有 faucet 改造成有库存经济；现有系统保持原样，后续 adapter 另行评审；
- 不立即给所有地图节点、国家、NPC 和物品建立最高精度模拟；
- 不恢复 Hono、旧战斗系统或旧物品权威；
- 不让 LLM 直接执行任意 TypeScript、JavaScript 或 SQL 源码；
- 不把所有玩法 UI 一次改成自由文本输入；
- 不立即引入玩家永久死亡和全背包掉落；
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

第一纵切只启用药草、聚合人口和 NPC 遗藏所需操作；灵石、资源转换、通用 `invoke` 和复杂生态后置。IR 不支持：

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

对纳入第一版账本的资源维护可审计恒等式。灵石在现有 faucet 接入前不满足全游戏守恒，因此 V1 不声称灵石守恒；药草、聚合人口和 NPC 遗藏分别使用存量/容量/再生、出生/死亡/迁徙/upkeep、遗藏唯一回收的账目。未来接入灵石守恒时使用：

```text
玩家余额
+ NPC/势力金库
+ 坊市托管
+ 地点库存
+ 地面遗藏
+ 在途托管
= 初始总量 + 合法增发 - 永久销毁
```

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

- 一种首切专用药草（建议新资源/物品定义，例如 `world.herb.baishui`，避免与宗门药田、炼丹材料和现有奖励重复计量）：地点可再生库存、容量、再生速度和可采摘性；
- 聚合人口：`baishui-town-populace` 的出生、死亡、迁徙、承载力和 upkeep；
- 地点遗藏：离散物品容器，记录来源、可见性、状态、revision 和唯一回收。

灵石不在 V1 的严格守恒声明内：现有历练、秘境、讨伐、坊市、回收和邮件奖励都是按玩家/局铸造，坊市还是按账号限购的 Redis 货架。灵石可在后续以世界侧账户加 external/opening bucket 接入，但在完成现有 faucet adapter 前不能声称全游戏守恒。功法知识、复杂灵兽生态、装备耐久和完整物质循环后置。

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

死亡结算第一版只覆盖非剧情模拟 NPC：

- 魂缚/继承物与可遗落物分类；
- 可携带物从死者资产转移到地点遗藏；
- 目击者、击杀者、同门和后来者获得不同信息；
- NPC/势力 Agent 可以先于玩家回收；
- 衰减若发生，必须转化为明确的地点状态或账本 burn，而不是无记录消失。

阿禾和其他主线引用的地图 NPC 在 V1 中受剧情保护，不能被模拟杀死、永久搬离或替换身份；核心 NPC 的状态变化必须引用当时可见的事实。NPC 死亡、遗落、第三方回收和衰减由另一名非剧情模拟 NPC 证明。

玩家永久死亡和全背包掉落待单独评审，不作为纵切前置。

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
- 不把灵石总量伪装成已被世界账本覆盖；未接入的 faucet 继续留在 V1 守恒边界之外。

### 4.8 核心 NPC

核心 NPC 不等于全量 NPC。只有对多个玩家或世界因果有持续影响的主体使用完整 Agent；普通 NPC 继续采用低成本规则或聚合模拟。

第一纵切的核心 NPC 为阿禾（ahe）。现有内容中阿禾同时出现在 `village-ferry`、`foothill-pavilion` 两个地图地点、story entry 和 performance cast；世界主体需要统一 ID 与 alias 映射（如 `ahe` / `he`），不能假设现有局部键全局唯一。

阿禾是剧情保护角色：V1 不得被模拟杀死、永久搬离、替换身份或改写已上线主线依赖的事实。其稳定核心、公开身份、生存策略、知识边界、关系容量和终点/遗产由内容 brief 定义；策略和理念可以在可见证据下演化，但必须保留主线可用的身份与相遇地点。

另设一名非剧情模拟 NPC，专门用于证明死亡、地点遗藏、第三方回收和确定性终点；该 NPC 不受主线保护，可以死亡并留下遗藏。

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

NPC 终点不预写单一好/坏结局。除剧情保护期内的角色外，终点可以是死亡、离界、退隐、囚禁、失去能力、建立组织、交接身份或失踪；终点必须留下遗藏、继承者、制度判例、债务、敌友、资源后果和各玩家不同的关系结局。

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
- 未经维护者明确要求，不运行批量收费生成。

## 5. 第一纵切范围

第一纵切只证明闭环，不追求完整世界，也不改造现有经济：

- 区域：`TN_YUE_01` 白水水路，3 个稳定地点：`foothill-pavilion`、`baishui-ferry`、`baishui-town`；
- 势力/主体：`wanqiao`、新的 `huangfeng` FactionSeed、聚合主体 `baishui-town-populace`；
- 核心 NPC：剧情保护的阿禾；另设一名非剧情模拟 NPC 用于死亡/遗藏；
- 账目：一种首切专用药草的地点库存、聚合人口、地点遗藏；不声称灵石守恒，现有经济保持原样；
- 自然增长、采摘、势力/主体转移或抽取、upkeep、NPC 死亡遗落、第三方回收；
- 一份自由高层提案，经 originalProgram、天道裁决（可生成 adjudicatedProgram）、PostgreSQL 事务、AppliedFact 和事实投影完整跑通；
- 只读/内部管理入口观察世界，不立即替换普通玩家全部玩法；
- 暂不启用玩家永久死亡、玩家自由 IR 提交和现有 faucet adapter。

纵切退出条件：

- 已纳入账本的药草/人口/遗藏账目始终平衡或可解释；
- 地点过度采摘会影响后续存量和主体决策；
- NPC/势力不能知道未获知的玩家行为；
- verdict 同时保存 `originalProgramHash` 与 `adjudicatedProgramHash`，执行器只执行经 schema/预检的 `adjudicatedProgram`，原始程序永不被覆盖；
- stale revision、重复投递和事务失败不会重复结算；
- 遗藏可由另一主体真实回收，物品不复制；
- 剧情保护的阿禾保持全球身份和主线相遇地点稳定；非剧情模拟 NPC 的死亡和遗藏产生真实、确定性的后果；
- 核心 NPC 的一次策略修订能引用真实事件，并在全球事实和每玩家关系上保持一致；
- 关闭 LLM 后，基础资源增长和既定计划仍可确定性推进；
- 玩家能从公开信息中理解决策依据，而不是只看到“天道改数”。

## 6. 分阶段实施

### P0：计划审阅与范围冻结（已完成）

交付：

- 审阅并修订本文；
- 确认纵切区域、主体、资源和玩家死亡边界；
- 确认哪些现有玩法在纵切后接入；
- 将世界时间尺度、首批数值等保留为显式待决项，不阻塞领域建模。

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

### P2：Domain 与 Contracts（进行中）

交付：

- 世界 Actor、资源、位置、遗藏、事实、提案、裁决和应用回执领域模型；
- 不可变 `originalProgram`/`originalProgramHash`，以及独立的 `adjudicatedProgram`/`adjudicatedProgramHash`、理由和差异；
- 第一版 `WorldMutationProgramV1` 判别联合和 canonical JSON/hash 约束；
- 严格 Zod schema；
- 版本化 NATS/HTTP 信封；
- 明确 named public exports，不增加 wildcard barrel；
- 纯 schema/合同测试。

退出：类型、版本、subject、非法输入、bigint 字符串、original/adjudicated 分离和 discriminated union 测试通过；包边界检查通过。

### P3：纯规则、数据库与 Seed 内容并行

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

### P4：World Mutation Executor 与内部 API

交付：

- proposal 静态预检；
- `originalProgramHash` 与 `adjudicatedProgramHash` 校验、base revision、幂等和事务执行；
- 执行器只读取已持久化 verdict，只执行 `adjudicatedProgram`，不退回原程序；
- 世界行 `FOR UPDATE` + `worldRevision` CAS；玩家参与的动作复用 `PlayerCommandExecutor.executeWithLock`，世界行与玩家行同一事务；
- 与现有 `ResourceEventCommitter`（仅玩家可见腿）、`DomainEventWriter` 和 Outbox 的接线；
- 内部只读世界快照、提案、裁决和执行结果入口；
- 失败、stale、重复和回滚语义；
- LLM/Agent 调用不进入数据库事务。

退出：通过真实本地入口提交完整 proposal，分别验证原程序批准与天道改写两种路径，检查裁决 hash、事务提交值、后续读取、revision 边界、非法输入和 stale 重试。

### P5：Agent 编排

交付：

- 势力 Agent、核心 NPC Agent、天道 Agent；
- 信息裁剪和 memory/fact 引用；
- 结构化输出 schema；
- 天道可批准原程序，或生成经 schema/预检的 `adjudicatedProgram` 并附理由/差异；原程序不被覆盖，执行器绑定裁决后 hash；
- 天道输出仍是不可信输入，不得绕过权限、信息、守恒或数值上限；
- LLM 不可用时的固定规则回退；
- 背景调用开关和稳定 usage label。

退出：不运行未授权批量调用；以受控单次调用验证完整提案—裁决—执行链；检查提示词不泄露其他主体私有状态，并确认 LLM 不持有事务、不能生成任意源码。

### P6：玩家可见纵切

交付：

- 白水水路 3 个地点的有限资源状态；
- 采摘、发现遗藏、回收等少量正式操作；
- 阿禾的全球状态和玩家私人关系视图；非剧情模拟 NPC 的死亡/遗藏可见后果；
- 决策前展示来源、费用、稀缺、风险和不可逆后果；
- 只在地点抽屉内追加区块，不新增地图节点、底画、锚点、路由或地图标记；
- 按现有地图/玩法 UI 规范接入，不全量铺开信息。

退出：lint、build、真实本地浏览器流程和多人关系隔离检查通过；同一地点库存/遗藏跨玩家一致，阿禾关系按玩家隔离。

### P7：逐步替换现有资源入口

按系统逐项接入，不一次大改。顺序按 survey 调整：

1. 讨伐奖励（最贴近地点，首领节点绑定且奖励在战斗前冻结）；
2. 秘境奖励（节点绑定，已有 terminal CAS 和 cost/gain ledger）；
3. 历练灵石与材料（没有地点，需要先确定休息/采集地点策略）；
4. 坊市货架（需要把按账号限购改为真实库存和 CAS）；
5. 灵田与区域生态；
6. 商店、邮件和任务奖励；
7. 角色死亡与遗藏。

每接一个 faucet，必须：

- 明确来源账；
- 保持历史事件和已冻结奖励可重放；
- 保留幂等；
- 校准新供给与原经济预算；
- 通过真实客户端请求验证；
- 允许独立回滚，不影响其他系统。

### P8：扩大世界与长期演化

- 激活更多宗门和政治主体；
- 增加领土主张、迁徙、商路和争端；
- 增加核心 NPC 的继承、组织改革和遗产；
- 按距离和重要性分层模拟；
- 评估世界快照、归档、回放和多实例扩容。

## 7. Tower 多代理执行规划

P1 survey 已完成，以下 scope 已按 survey 结论收紧；正式派工以 Tower 实际 mission 为准，任何共享热文件不得并行。

### 7.1 P1 Survey（已完成）

| Mission | 状态 | 结论 |
| --- | --- | --- |
| `SIM-SURVEY-EVENTS` | 已合并 | PostgreSQL 世界 revision/状态机是权威；NATS 只做至少一次、可能乱序的事实投影和唤醒；Proposal/Verdict 是新 PG 状态机，AppliedFact 才是事实；`ResourceEventCommitter` 不能承载世界库存；LLM 不进入数据库事务 |
| `SIM-SURVEY-RESOURCES` | 已合并 | 没有全局资源面；玩家动作必须走 `PlayerCommandExecutor.executeWithLock`；世界幂等需永久唯一键；现有经济是无库存 faucet；首切采用 NPC-first 遗藏，不接玩家死亡 |
| `SIM-SURVEY-WORLD` | 已合并 | 推荐白水水路三点；`wanqiao` + 新 `huangfeng` + `baishui-town-populace`；阿禾核心 NPC 需 storyProtected 和 alias；另设非剧情模拟 NPC；地图/剧情 ID 不可改 |

三份 survey 均只读、未修改产品代码；详细证据保留在 Tower mission notes 和 completion reports。

### 7.2 基础构建阶段

| Mission | 类型 | 建议 scope | 依赖 |
| --- | --- | --- | --- |
| `SIM-DOMAIN-V1` | build | `packages/game-domain/src/world-simulation/**`, `packages/game-domain/src/public/world-simulation.ts`, `packages/game-domain/package.json` | 无（进行中） |
| `SIM-CONTRACTS-V1` | build | `packages/contracts/src/world-simulation/**`, `packages/contracts/src/public/world-simulation.ts`, `packages/contracts/package.json`, 纯合同测试 | `SIM-DOMAIN-V1` |
| `SIM-RULES-V1` | build | `packages/game-rules/src/world-simulation/**`, `packages/game-rules/src/public/world-simulation.ts`, `packages/game-rules/package.json`, 纯规则测试 | `SIM-DOMAIN-V1` |
| `SIM-DATA-V1` | build | `apps/api/src/lib/drizzle/schema.ts`, `apps/api/src/world-simulation/infrastructure/persistence/**`, `drizzle/0102_*`（下一个迁移） | `SIM-DOMAIN-V1`；独占 schema.ts 与 drizzle |
| `SIM-CONTENT-V1` | build | `packages/game-content/src/world-simulation/**`, `packages/game-content/src/public/world-simulation.ts`, `packages/game-content/src/public/authoring/world-simulation.ts`, `packages/game-content/package.json`, Seed/内容校验测试 | `SIM-DOMAIN-V1`；可与 rules/data 并行 |

`SIM-CONTRACTS-V1`、`SIM-RULES-V1`、`SIM-DATA-V1` 和 `SIM-CONTENT-V1` 在 domain 接口稳定后可并行，但 `SIM-DATA-V1` 必须独占 `schema.ts` 和迁移 journal。任何共享 package export 文件冲突由 Tower scope/deps 提前消除，而不是 merge 后临时争抢。

### 7.3 运行阶段

| Mission | 类型 | 建议 scope | 依赖 |
| --- | --- | --- | --- |
| `SIM-EXECUTOR-V1` | build | `apps/api/src/world-simulation/application/**`, `apps/api/src/world-simulation/messaging/**`, `apps/api/src/world-simulation/infrastructure/runtime/**`, `apps/api/src/world-simulation/world-simulation.module.ts` providers | contracts + rules + data + content |
| `SIM-INTERNAL-API-V1` | build | `apps/api/src/world-simulation/api/**`, `apps/api/src/world-simulation/world-simulation-api.module.ts`, `apps/api/src/app.module.ts` 唯一接线点 | executor |
| `SIM-AGENTS-V1` | build | `apps/api/src/world-simulation/agents/**`, `apps/api/src/prompts/world-*.md` | executor + content |
| `SIM-WEB-SLICE-V1` | build | `apps/web/src/components/feature/world-simulation/**`, 可选 `apps/web/src/lib/world-simulation.ts`, 最小改动 `AtlasArea.tsx` 和 `MapLocationDrawer.tsx` | contracts + internal API |

Agents 与内部 API 可在 executor 接口稳定后并行；Web 必须等待实际 API 合同，不能按想象构造 payload。不要并行化 `schema.ts`/`drizzle`、`app.module.ts` 或共享 messaging 核心；新 subject 必须在第一个生产者提交前完成 stream 绑定。

### 7.4 现有玩法适配阶段

每个 adapter 单独 mission，避免一个 worker 横扫 API。顺序按 survey 调整：

- `SIM-ADAPT-HUNT`
- `SIM-ADAPT-DUNGEON`
- `SIM-ADAPT-YIELD`
- `SIM-ADAPT-MARKET`
- `SIM-ADAPT-GARDEN`
- `SIM-ADAPT-DEATH`

依赖：纵切 executor 已合并并验收。每次只启动一个或 scope 完全不相交的 adapter；共享 inventory/reward helper 的修改必须先单独合并。讨伐和秘境优先，因为节点绑定且已有冻结/CAS 结算；历练没有地点，先确定休息/采集地点策略；坊市需要先把按账号限购改成真实库存。

### 7.5 Review 规则

- 每个 build mission 完成后由独立 reviewer 审核；
- reviewer 对照 mission task、事务边界、包依赖和现有不变量；
- world/messaging mission 额外检查 PG revision/CAS 是否为唯一顺序权威、NATS 是否只承载事实/唤醒、新 subject 是否先绑定 stream；
- proposal/verdict/executor mission 额外检查 `originalProgram` 不可变、`adjudicatedProgramHash` 重算、执行器不退回原程序、stale 不部分执行、提案/裁决/回执永久保存；
- ledger mission 额外检查世界库存不使用 `ResourceEventCommitter` 或 `resource_events`、世界表不级联到角色、金额使用 bigint/定点；
- migration 额外检查生成 SQL、snapshot、journal、数据类型和回滚风险；
- Agent/LLM mission 额外检查信息隔离、结构化输出、天道改写校验、LLM 不持有事务、背景开关、label、成本和无模型回退；
- UI mission 额外检查玩法信息分级、地图布局、多人一致性和决策前风险提示；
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
- `originalProgram` 不可变与 `adjudicatedProgram` 分离；
- canonical hash 输入与 bigint 字符串；
- doctrine revision 证据引用；
- Seed 总量、引用和剧情保护校验。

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

## 9. 发布与回滚策略

- 所有新表和字段先 additive，不直接删除旧权威；
- 纵切先通过内部/管理入口开放；
- 现有玩法 adapter 逐个切换，历史冻结奖励不重新计算；
- 每次切换保留明确数据来源和回滚路径；
- 不在未审查目标数据库迁移历史时删除旧表；
- 不将本地测试凭据或写入用于 staging/production；
- 不在维护者批准前运行生产世界 Agent；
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
8. 玩家边界：V1 不启用玩家永久死亡；玩家参与的采药/回收必须走 `PlayerCommandExecutor.executeWithLock`，世界行与玩家行同一事务。
9. 内容 brief：白水水路地点、势力、阿禾与模拟 NPC 的详细设定由 `SIM-BAISHUI-BRIEF` 的 `docs/world-simulation-baishui-slice.md` 交付，作为 Seed 内容来源。

### 10.2 仍待决定

1. 世界时间尺度：一游戏年对应多少现实时间、基础 tick 长度、惰性结算的推进频率。V1 可以先用惰性结算和测试值，避免依赖固定 tick，但长期数值必须在 P4/P6 前确定。
2. 首批数值：药草初始存量/容量/再生、白水镇人口、upkeep、遗藏内容和衰减参数；由内容 brief 提议，维护者批准。
3. 玩家可见范围：V1 是否就开放采摘/回收，还是先只做内部只读观察；推荐玩家作为观察者、采集者和关系参与者，不开放自由 IR 提案。
4. 玩家永久死亡：死亡时哪些物品魂缚、继承、遗落或销毁，何时引入。
5. 灵石口径：世界账本是否使用 external/opening bucket，以及现有 faucet 的 adapter 顺序和校准。
6. 多世界/多实例：是否在第一阶段进入模型；推荐保留 `worldId` 但只运行一个世界。
7. NPC 遗藏衰减：是否在 V1 启用；若启用必须走显式账本 burn/transfer，不能无记录删除。
8. 阿禾的终点与遗产：内容 brief 给出候选，需与已上线主线和后续章节一起审阅。

### 10.3 工程默认

- V1 使用一个全局世界行 + `worldId` 串行化，后续再评估按地点分片。
- 不执行原程序的任意子集；若天道只想接受部分，必须生成完整的 `adjudicatedProgram`。
- 不新增独立 NATS World Command Stream；PostgreSQL 轮询/队列加唤醒即可，后续再评估延迟优化。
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
- 哪些现有玩法必须保持原样，直到纵切证明有效；
- 哪些待决策项需要现在拍板，哪些可以留给实现阶段。

当前 P1 已完成，P2 领域模型与白水水路内容 brief 正在并行；其余 build workers 在接口和依赖满足后再启动。
