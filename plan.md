# 万界道友：生存理念驱动的世界模拟计划

状态：草案，等待维护者审阅。本文只规划后续工作，不表示任何运行时代码已经实施。

## 0. 本文目的

把近期讨论收敛成可执行、可审查、可分阶段合并的工程计划，目标不是一次性重写《万界道友》，而是在现有 NestJS、React、PostgreSQL、Redis、NATS、Drizzle 和 combat-v6 基础上，逐步增加一个能够支撑以下体验的世界模拟层：

- 修仙资源有来源、有去向，并受到总量、地点、再生、运输和控制权约束；
- 宗门、国家等组织是可演化的生存法则，不只是技能树和任务发布器；
- 核心 NPC 拥有自己的稳定价值、生存策略、知识边界、关系和人生后果；
- 门派 Agent 可以提出设计者未预先列举的高层行动；
- “天道”只裁决精确提案，不替门派重新编写代码；
- 所有被批准的变化最终通过受限 IR 和数据库事务落地；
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

以下是从当前代码确认的起点，后续 survey 仍需复核：

- 当前领域事件是已发生事实：业务事务写入 PostgreSQL 通用事务消息表，再由 NATS 投递给投影消费者；不是待执行源码队列。入口见 `apps/api/src/lib/mq/domainEventWriter.ts`、`apps/api/src/lib/mq/domainEventConsumer.ts` 和 `docs/nats-domain-events.md`。
- `SystemCommandExecutor` / `PlayerCommandExecutor` 已经提供事务、重试、锁、幂等和资源变更提交边界，见 `apps/api/src/player/application/state/CommandExecutors.ts`。
- `ResourceEventCommitter` 管理资源作用域版本和客户端增量，不是通用世界资源账，见 `apps/api/src/player/application/state/ResourceEventCommitter.ts`。
- 地图节点来自静态内容，当前没有共享地点库存、角色持久位置、旅行时间或自然资源消耗，见 `packages/game-content/src/world/data/map.json`、`packages/game-domain/src/world/map.ts` 和 `docs/world-map-v2-proposal.md`。
- 野外遭遇按玩家请求生成；讨伐按固定周期轮换；历练、秘境和坊市仍分别通过公式、奖池或周期货架产生资源。
- 当前角色“死亡/兵解”只更新人物状态和社会关系，不创建地点遗藏；物品仍属于人物。
- 灵田已经证明“离线惰性结算、有限寿命、产量、幂等和版本校验”可落地，可作为地点资源再生结算的工程参考。
- 八个宗门已有稳定身份、组织表现和 combat-v6 内容，注册于 `packages/game-content/src/sect-organization/definitions.ts`。这些定义可引用世界势力身份，但不应直接承载运行时可变资产。
- 当前地图 NPC 主要是静态对话入口。核心 NPC 需要独立的持久主体模型，地图只负责相遇地点。

改造必须保持：

- 现有业务表和 Better Auth 迁移流分离；
- 活跃 combat-v6 继续以 Redis 为权威；
- 事务内使用同一个 `DbExecutor` / `DbTransaction`；
- 现有资源、库存、宗门成员资格和战斗不变量；
- NATS Outbox、消费幂等、重试和 DLQ 语义；
- LLM 只提出意图/程序，不能直接伪造世界事实；
- 非生产后台 LLM 任务默认关闭，除非维护者明确为某次运行启用。

## 3. 非目标

第一阶段不做以下事项：

- 不同时重写全部历练、秘境、讨伐、坊市、灵田和商店经济；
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
世界快照/增量事实
  → 势力或核心 NPC Agent 提交 WorldTransitionProposal
  → 确定性静态预检
  → 天道 Agent 对精确 programHash 作语义裁决
  → PostgreSQL 事务内重新校验世界版本和前置条件
  → WorldMutationExecutor 执行受限 IR
  → 写入世界事实、资源账、现有 DomainEvent/ResourceChange/Outbox
  → NATS 投递事实和投影提示
  → 各主体只获得自己有资格知道的信息
```

关键职责：

- 门派/NPC Agent：决定想做什么，并直接提交精确程序；
- 天道 Agent：判断这份程序是否符合现实，不替提案者重写程序；
- 规则层：验证权限、资源、信息、因果和操作语义；
- 世界账本：原子执行并保存现实；
- NATS：可靠传递结果和唤醒 Worker，不作为世界顺序的唯一权威。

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
  program: WorldMutationProgramV1;
  idempotencyKey: string;
  createdAt: string;
};

type WorldTransitionVerdictV1 = {
  proposalId: string;
  programHash: string;
  decision: 'approved' | 'rejected' | 'revision_required';
  reasons: string[];
};

type WorldTransitionAppliedV1 = {
  proposalId: string;
  programHash: string;
  fromWorldRevision: number;
  toWorldRevision: number;
  facts: WorldFact[];
};
```

要求：

- proposal、verdict 和 applied fact 分别可追溯；
- 天道批准必须绑定精确 `programHash`；
- 天道不能静默修改资源数量、目标或影响范围；
- 需要修改时由原提案 Agent 提交新版本；
- 执行时再次验证 `baseWorldRevision` 和条件，失败则整体回滚或标记 stale；
- IR 和信封均版本化，未来部署仍需能解释历史版本。

### 4.3 World Mutation IR

IR 是“代码即数据”，不是任意源码字符串。初版只提供有限原语，例如：

- `assert`：断言实体版本或前置事实；
- `insert` / `patch` / `remove`：操作白名单世界对象；
- `stock.transfer`：在合法账本之间转移守恒资源；
- `stock.grow`：按已注册自然增长规则增加地点库存；
- `resource.transform`：通过已注册过程消耗输入并生成输出；
- `cache.create` / `cache.claim`：创建或回收地点遗藏；
- `relation.upsert`：改变有权限修改的关系或承诺；
- `invoke`：调用受保护的现有业务能力，如战斗、库存或邮件；
- `schedule`：在确定时间/ tick 创建后续待裁决提案。

IR 初版不支持：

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
- 有争议结果必须进入谈判、谍报、战斗或其他规则结算。

### 4.4 持久化与账本

建议新增独立世界模拟表，而不是把代码塞进现有 `transactional_messages` 作为唯一历史：

- 世界实例和世界版本；
- 世界 Actor；
- 地点资源存量；
- 势力/NPC 资产与能力；
- 世界提案、裁决、执行回执和程序 Hash；
- 资源转移/增发/销毁账；
- 地点遗藏；
- Actor 持久位置；
- NPC 全球状态、私人关系和理念修订历史。

`1e10` 已超过 PostgreSQL 32 位 `integer` 上限。世界总量、长期货币余额和大宗库存使用 `bigint` 或明确的定点表示，不继续依赖普通 `integer`。

对每种守恒资源维护可审计恒等式：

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

纵切建议只启用：

- 灵石：守恒货币/实物；
- 一种普通药草：地点可再生库存；
- 聚合人口：出生、死亡、迁徙和 upkeep；
- 地点遗藏：离散物品容器。

功法知识、复杂灵兽生态、装备耐久和完整物质循环后置。

### 4.6 地点、存在与遗藏

第一阶段复用稳定地图节点 ID 作为粗粒度地点，不立即建立无限细分坐标世界。

新增能力：

- Actor 当前位置；
- 地点资源 stock/capacity/regeneration/revision；
- 地点遗藏及可见性、来源、状态、revision；
- 惰性结算自然增长；
- 采摘、转移、发现、回收和衰减的原子事务；
- 信息传播和目击边界。

死亡结算建议先覆盖模拟 NPC：

- 魂缚/继承物与可遗落物分类；
- 可携带物从死者资产转移到地点遗藏；
- 目击者、击杀者、同门和后来者获得不同信息；
- NPC/势力 Agent 可以先于玩家回收；
- 衰减若发生，必须转化为明确的地点状态，而不是无记录消失。

玩家永久死亡和全背包掉落待单独评审，不作为纵切前置。

### 4.7 势力 Seed

稳定身份和世界初始状态分离：

- 现有 `SectDefinition` 继续管理玩家可见身份、传承和 combat-v6；
- 新 `FactionSeed` 管理生存法则、初始资产负债、持续收支、控制权、关系、义务和开局压力；
- 国家是独立政治主体，地图节点只是地理对象；
- 领土控制允许多个有强度的主张，不使用简单唯一 `ownerId` 表示全部现实。

每个激活势力的纵切配置至少包含：

1. 一项难替代优势；
2. 一项外部依赖；
3. 一笔持续支出；
4. 一项不能轻易背弃的义务；
5. 一个正在逼近的压力；
6. 至少一条与另一主体的关系；
7. 一条不愿承认但确实存在的退路。

世界初始化必须：

- 校验所有引用；
- 按资源种类汇总分配；
- 检查不超过世界初始总量；
- 将剩余资源分配给自然、无主、民众、在途或隐藏库存；
- 事务内创建 revision 0 状态；
- 记录 seedVersion、seedHash 和初始化事实。

### 4.8 核心 NPC

核心 NPC 不等于全量 NPC。只有对多个玩家或世界因果有持续影响的主体使用完整 Agent；普通 NPC 继续采用低成本规则或聚合模拟。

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

NPC 终点不预写单一好/坏结局。终点可以是死亡、离界、退隐、囚禁、失去能力、建立组织、交接身份或失踪；终点必须留下遗藏、继承者、制度判例、债务、敌友、资源后果和各玩家不同的关系结局。

### 4.9 LLM 与天道边界

- 所有模型输出视为不可信输入；
- Agent 只能看到自己亲历、听闻、查证或合理推断的信息；
- 天道可以看见完整事实，但不得替主体泄露信息；
- 结构化输出先经 Zod 和业务约束校验；
- LLM 不直接改数据库；
- LLM 调用失败时，世界可退回固定规则，不阻塞基础状态推进；
- 非生产背景 LLM 任务继续遵守 `isBackgroundLlmEnabled()`；Tower worker 不得自行把 `BACKGROUND_LLM_JOBS` 设置为 `on`；
- 保存稳定 label、模型版本、输入快照引用、提案、裁决和执行结果，但不保存密钥；
- 未经维护者明确要求，不运行批量收费生成。

## 5. 第一纵切范围

建议第一纵切只证明闭环，不追求完整世界：

- 一个小型现有地图区域，使用 3 个稳定节点；
- 2 个宗门势力和 1 个地方聚合主体；
- 1 名核心 NPC；
- 灵石、一种药草、聚合人口、地点遗藏四类账；
- 自然增长、采摘、势力转移、 upkeep、NPC 死亡遗落、第三方回收；
- 一份自由高层提案，经 IR、天道裁决、事务执行和事实投影完整跑通；
- 只读/内部管理入口观察世界，不立即替换普通玩家全部玩法；
- 暂不启用玩家永久死亡。

纵切退出条件：

- 守恒资源账始终平衡；
- 地点过度采摘会影响后续存量和主体决策；
- NPC/势力不能知道未获知的玩家行为；
- 天道批准绑定精确 programHash；
- stale revision、重复投递和事务失败不会重复结算；
- 遗藏可由另一主体真实回收，物品不复制；
- 核心 NPC 的一次策略修订能引用真实事件，并在全球事实和每玩家关系上保持一致；
- 关闭 LLM 后，基础资源增长和既定计划仍可确定性推进；
- 玩家能从公开信息中理解决策依据，而不是只看到“天道改数”。

## 6. 分阶段实施

### P0：计划审阅与范围冻结

交付：

- 审阅并修订本文；
- 确认纵切区域、主体、资源和玩家死亡边界；
- 确认世界时间尺度；
- 确认哪些现有玩法在纵切后接入。

退出：维护者明确批准某一版本计划。

### P1：现状 Survey 与接口草案

并行只读调查：

- 事件/Outbox/NATS/事务边界；
- 资源、库存、奖励和死亡写路径；
- 地图、宗门内容、NPC 和前端入口。

交付：

- 当前调用图和不可破坏不变量；
- 新包/API 命名与依赖方向；
- 第一版 IR operation catalog；
- 数据库表草案和迁移风险；
- Tower build mission 的最终 scope/deps。

退出：主代理合并 survey 结论，维护者批准接口方向。

### P2：Domain 与 Contracts

交付：

- 世界 Actor、资源、位置、遗藏、事实、提案、裁决和 IR 领域模型；
- 严格 Zod schema；
- 版本化 NATS/HTTP 信封；
- 明确 named public exports，不增加 wildcard barrel；
- 纯 schema/合同测试。

退出：类型、版本、subject、非法输入和 discriminated union 测试通过；包边界检查通过。

### P3：纯规则、数据库与 Seed 内容并行

三条独立工作线：

1. `game-rules`：资源守恒、权限、增长、转换、遗藏、世界 revision 和 doctrine revision 纯规则；
2. API data：Drizzle schema、迁移、事务仓储、唯一约束、版本和账本查询；
3. `game-content`：纵切地点、势力、资源和核心 NPC 的 Seed 定义及内容校验。

退出：

- 纯规则测试覆盖边界、幂等输入和不变量；
- 检查生成 SQL、snapshot 和 journal；
- Seed 汇总不超过世界初始资源；
- 不修改现有玩法行为。

### P4：World Mutation Executor 与内部 API

交付：

- proposal 静态预检；
- programHash、base revision、幂等和事务执行；
- 与现有 ResourceEventCommitter、DomainEventWriter、Outbox 的接线；
- 内部只读世界快照、提案、裁决和执行结果入口；
- 失败、stale、重复和回滚语义。

退出：通过真实本地入口提交完整 proposal，检查事务提交值、后续读取、预算/revision 边界和非法输入。

### P5：Agent 编排

交付：

- 势力 Agent、核心 NPC Agent、天道 Agent；
- 信息裁剪和 memory/fact 引用；
- 结构化输出 schema；
- 天道只签 programHash，不重写 IR；
- LLM 不可用时的固定规则回退；
- 背景调用开关和稳定 usage label。

退出：不运行未授权批量调用；以受控单次调用验证完整提案—裁决—执行链；检查提示词不泄露其他主体私有状态。

### P6：玩家可见纵切

交付：

- 地图节点的有限资源状态；
- 采摘、发现遗藏、回收等少量正式操作；
- 核心 NPC 的全球状态和玩家私人关系视图；
- 决策前展示来源、费用、稀缺、风险和不可逆后果；
- 按现有地图/玩法 UI 规范接入，不全量铺开信息。

退出：lint、build、真实本地浏览器流程和多人关系隔离检查通过。

### P7：逐步替换现有资源入口

按系统逐项接入，不一次大改：

1. 历练灵石与材料；
2. 秘境奖励；
3. 讨伐奖励；
4. 坊市货架；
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

以下是建议 mission 拆分。正式 `tower.plan` 前，主代理应根据 P1 survey 调整精确 glob，避免 scope 重叠。

### 7.1 Survey 阶段，可并行

| Mission | 类型 | 只读范围 | 输出 |
| --- | --- | --- | --- |
| `SIM-SURVEY-EVENTS` | survey | `apps/api/src/lib/mq/**`, `apps/api/src/runtime/messaging/**`, `packages/contracts/src/domainEvents.ts`, `docs/nats-domain-events.md` | 事件、Outbox、Command、NATS 拓扑和可复用边界 |
| `SIM-SURVEY-RESOURCES` | survey | `apps/api/src/player/application/state/**`, `apps/api/src/inventory/**`, 奖励/市场/死亡相关文件 | 所有主要资源 faucet/sink、事务和幂等路径 |
| `SIM-SURVEY-WORLD` | survey | `packages/game-{domain,content,rules}/src/world/**`, `packages/game-content/src/sect-organization/**`, 地图/NPC/Web 入口 | 地点、势力和 NPC 身份/展示边界 |

Survey 不改产品代码。主代理合并结论后再冻结 build scope。

### 7.2 基础构建阶段

| Mission | 类型 | 建议 scope | 依赖 |
| --- | --- | --- | --- |
| `SIM-DOMAIN-V1` | build | `packages/game-domain/src/world-simulation/**`, 对应显式 public export 和 package metadata | P1 |
| `SIM-CONTRACTS-V1` | build | `packages/contracts/src/world-simulation/**`, 对应显式 public export、合同测试和 package metadata | `SIM-DOMAIN-V1` |
| `SIM-RULES-V1` | build | `packages/game-rules/src/world-simulation/**`, 对应显式 public export、纯测试和 package metadata | `SIM-DOMAIN-V1` |
| `SIM-DATA-V1` | build | `apps/api/src/lib/drizzle/schema.ts`, 新世界模拟 repositories、`drizzle/**` 新迁移 | `SIM-DOMAIN-V1` |
| `SIM-CONTENT-V1` | build | `packages/game-content/src/world-simulation/**`, 对应显式 public export、Seed 数据/校验测试 | `SIM-DOMAIN-V1` |

`SIM-CONTRACTS-V1`、`SIM-RULES-V1`、`SIM-DATA-V1` 和 `SIM-CONTENT-V1` 在 domain 接口稳定后可并行。任何共享 package export 文件冲突由 Tower scope/deps 提前消除，而不是 merge 后临时争抢。

### 7.3 运行阶段

| Mission | 类型 | 建议 scope | 依赖 |
| --- | --- | --- | --- |
| `SIM-EXECUTOR-V1` | build | `apps/api/src/world-simulation/application/**`, `infrastructure/**`, 专用 messaging 接线 | contracts + rules + data |
| `SIM-AGENTS-V1` | build | `apps/api/src/world-simulation/agents/**`, `apps/api/src/prompts/world-*.md` | executor + content |
| `SIM-INTERNAL-API-V1` | build | 世界模拟 controller/module/read model 和 `app.module.ts` 的明确接线 | executor |
| `SIM-WEB-SLICE-V1` | build | 经 P1 确定的地图、世界资源、遗藏和 NPC UI 文件 | contracts + internal API |

Agents 与内部 API 可在 executor 接口稳定后并行；Web 必须等待实际 API 合同，不能按想象构造 payload。

### 7.4 现有玩法适配阶段

每个 adapter 单独 mission，避免一个 worker 横扫 API：

- `SIM-ADAPT-YIELD`
- `SIM-ADAPT-DUNGEON`
- `SIM-ADAPT-HUNT`
- `SIM-ADAPT-MARKET`
- `SIM-ADAPT-GARDEN`
- `SIM-ADAPT-DEATH`

依赖：纵切 executor 已合并并验收。每次只启动一个或 scope 完全不相交的 adapter；共享 inventory/reward helper 的修改必须先单独合并。

### 7.5 Review 规则

- 每个 build mission 完成后由独立 reviewer 审核；
- reviewer 对照 mission task、事务边界、包依赖和现有不变量；
- migration 额外检查生成 SQL、snapshot、journal、数据类型和回滚风险；
- Agent/LLM mission 额外检查信息隔离、结构化输出、背景开关、label、成本和无模型回退；
- UI mission 额外检查玩法信息分级、地图布局、多人一致性和决策前风险提示；
- review 不通过时返回原 worker 修改，不由 Tower 为方便直接 break-glass 通过；
- 文档/计划类 artifact 由维护者审阅整个 committed tip 后再记录 acceptance。

## 8. 验证策略

遵守仓库现有两层验证，不在 `apps/**` 新增单元测试。

### 8.1 纯包测试

只允许在 `packages/*/src` 为确定性逻辑添加测试，重点覆盖：

- IR schema 和版本；
- 权限矩阵；
- 资源守恒；
- 增长容量和时间边界；
- 转换输入输出；
- 世界 revision/stale；
- 遗藏唯一回收；
- 人口 upkeep；
- doctrine revision 证据引用；
- Seed 总量和引用校验。

### 8.2 本地真实运行验证

后端和前端通过正式本地入口验证：

- 完整 proposal payload；
- 合法批准和执行；
- 无权限、超额、过期版本和非法 operation；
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

## 10. 待维护者决策

以下问题不阻碍本文审阅，但会阻碍 P1 结束和 build mission 启动：

1. 第一纵切使用哪个现有区域和哪三个节点？
2. 第一批激活哪两个宗门和一个地方主体？
3. 灵石既是货币又是可消耗实物时，消耗后的灵气如何回到世界循环？
4. 一游戏年对应多少现实时间，世界基础 tick 多长？
5. 纵切是否只模拟 NPC 死亡，何时引入玩家永久死亡？
6. 玩家死亡时哪些物品魂缚、继承、遗落或销毁？
7. 核心 NPC 第一人是宗主、师父、地方人物还是新势力创建者？
8. 天道是否允许“部分批准”，还是只能批准/拒绝精确程序并要求重提？
9. 第一版是否需要独立 NATS World Command Stream，还是 PostgreSQL 权威队列加唤醒信号即可？
10. 多服务器/多世界实例是否在第一阶段进入模型，还是先保留 `worldId` 但只运行一个世界？
11. 哪些现有经济 faucet 是纵切后的第一接入对象？
12. 玩家在第一纵切中是观察者、采集者、关系参与者，还是也能提交 WorldTransitionProposal？

建议默认：单世界、粗粒度节点、NPC 死亡先行、天道只批准/拒绝精确程序、PostgreSQL 保存权威顺序、先让玩家作为采集与关系参与者，暂不开放自由 IR 编写。

## 11. 维护者审阅清单

审阅本文时建议重点判断：

- 产品目标是否仍然是“真实修仙体验”，而不是为了模拟而模拟；
- IR 是否足够开放，又没有重新变成大型固定动作列表；
- 世界资源账是否足以支撑 scarcity，同时不会让所有系统过度繁琐；
- 势力与 NPC 的理念是否具有不同变化机制；
- 多人全局事实和玩家私人关系是否分离清楚；
- 第一纵切是否仍过大；
- Tower mission scope 是否可并行且不互相覆盖；
- 哪些现有玩法必须保持原样，直到纵切证明有效；
- 哪些待决策项需要现在拍板，哪些可以留给 P1 survey。

维护者批准后，再由 Tower 初始化 survey missions；在批准前不启动 build workers、不生成迁移、不调用收费背景模型。
