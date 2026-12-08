import { InkButton } from '@app/components/ui/InkButton';
import { InkChoiceButton } from '@app/components/ui/InkChoiceButton';
import {
  useWorldPlaceController,
  type WorldClaimReveal,
} from '@app/lib/resources/worldSimulation';
import type {
  WorldPlaceActionViewV1,
  WorldPlayerActionKey,
  WorldPlayerCacheViewV1,
  WorldPlayerPlaceId,
  WorldPlayerPlaceViewV1,
  WorldPlayerRelationViewV1,
  WorldPlayerStockViewV1,
} from '@daoyou/contracts/world-simulation';
import { useState } from 'react';

const HARVEST_FALLBACK_MAX = 3;

function numberText(value: string | number) {
  return <span className="font-mono tabular-nums">{value}</span>;
}

function afterHarvest(amount: string, harvest: number) {
  const parsed = Number(amount);
  return Number.isFinite(parsed)
    ? String(Math.max(0, parsed - harvest))
    : amount;
}

function stockAmount(stock: WorldPlayerStockViewV1 | undefined) {
  if (!stock) return 0;
  const amount = Number(stock.amount);
  return Number.isFinite(amount) ? amount : 0;
}

function stockPercent(stock: WorldPlayerStockViewV1) {
  const capacity = Number(stock.capacity);
  if (!Number.isFinite(capacity) || capacity <= 0) return 0;
  return Math.min(100, Math.max(0, (stockAmount(stock) / capacity) * 100));
}

const GROWTH_MODE_LABELS = {
  normal: '正常生长',
  recovering: '恢复中',
  dormant: '枯竭',
} as const;

function worldDayNumber(tick: number) {
  return tick + 1;
}

function clockHint(clock: WorldPlayerPlaceViewV1['clock']) {
  if (!clock?.nextTickAt) return undefined;
  const next = new Date(clock.nextTickAt);
  if (Number.isNaN(next.getTime())) return undefined;
  const time = new Intl.DateTimeFormat('zh-CN', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(next);
  return `下一日约 ${time}`;
}

function afterHarvestGrowthMode(
  stock: WorldPlayerStockViewV1,
  harvest: number,
) {
  if (!stock.growthMode || stock.recoverThresholdPercent === undefined) {
    return undefined;
  }
  const capacity = Number(stock.capacity);
  const after = Math.max(0, stockAmount(stock) - harvest);
  if (!Number.isFinite(capacity) || capacity <= 0) return undefined;
  if (after === 0) return 'dormant' as const;
  const threshold = (capacity * stock.recoverThresholdPercent) / 100;
  return after < threshold ? ('recovering' as const) : ('normal' as const);
}

function cacheDeadlineText(cache: WorldPlayerCacheViewV1, worldTick: number) {
  if (cache.status !== 'available' || cache.decayDueWorldTick === undefined) {
    return undefined;
  }
  const remaining = cache.decayDueWorldTick - worldTick;
  return remaining > 0
    ? `还剩 ${remaining} 个世界日；无人认领会朽坏或被镇民取走。`
    : '今日再无人认领，就会朽坏或被镇民取走。';
}

function cacheChangedText(cache: WorldPlayerCacheViewV1) {
  return cache.statusChangedWorldTick === undefined
    ? ''
    : `（世界第 ${worldDayNumber(cache.statusChangedWorldTick)} 日）`;
}

function actionFor(
  actions: readonly WorldPlaceActionViewV1[],
  key: WorldPlayerActionKey,
  cacheId?: string,
) {
  return actions.find(
    (action) =>
      action.key === key &&
      (cacheId === undefined || !action.cacheId || action.cacheId === cacheId),
  );
}

function gateAction(
  action: WorldPlaceActionViewV1 | undefined,
  readOnly: boolean,
): WorldPlaceActionViewV1 | undefined {
  return action && readOnly
    ? { ...action, enabled: false, disabledReason: undefined }
    : action;
}

function herbStock(view: WorldPlayerPlaceViewV1) {
  return (
    view.stocks.find((stock) => stock.resourceId === 'herb.baijie-root') ??
    view.stocks[0]
  );
}

function relationPercent(score: number) {
  return `${Math.round(score / 10_000)}%`;
}

function StockRow({ stock }: { stock: WorldPlayerStockViewV1 }) {
  return (
    <div>
      <p className="text-ink flex flex-wrap items-baseline gap-x-2 text-sm">
        <span>
          {stock.displayName} {numberText(stock.amount)}
          <span className="text-ink-secondary">
            {' / '}
            {numberText(stock.capacity)}
          </span>
        </span>
        {stock.growthMode ? (
          <span
            className={
              stock.growthMode === 'normal'
                ? 'text-ink-secondary text-xs'
                : 'text-crimson text-xs'
            }
          >
            {GROWTH_MODE_LABELS[stock.growthMode]}
          </span>
        ) : null}
      </p>
      <div
        aria-hidden="true"
        className="bg-ink/10 mt-1 h-1 w-full overflow-hidden"
      >
        <div
          className={
            stock.growthMode && stock.growthMode !== 'normal'
              ? 'bg-crimson h-1'
              : 'bg-teal h-1'
          }
          style={{ width: `${stockPercent(stock)}%` }}
        />
      </div>
    </div>
  );
}

function CacheSection({
  cache,
  worldTick,
  actions,
  pendingAction,
  readOnly,
  claimReveal,
  onClaim,
}: {
  cache: WorldPlayerCacheViewV1;
  worldTick: number;
  actions: readonly WorldPlaceActionViewV1[];
  pendingAction?: string;
  readOnly: boolean;
  claimReveal?: WorldClaimReveal;
  onClaim(): void;
}) {
  const claim = gateAction(
    actionFor(actions, 'claim', cache.cacheId),
    readOnly,
  );
  const deadline = cacheDeadlineText(cache, worldTick);
  const changed = cacheChangedText(cache);
  const revealed =
    claimReveal?.cacheId === cache.cacheId ? claimReveal : undefined;
  const openedItems = cache.claimedByCurrentPlayer
    ? (cache.items ?? revealed?.items)
    : undefined;
  const sourceName = cache.claimedByCurrentPlayer
    ? (cache.source?.displayName ?? revealed?.sourceName)
    : undefined;
  return (
    <section
      aria-label={cache.exterior.title}
      className="border-ink/10 border-t pt-3"
    >
      <h3 className="text-ink text-sm font-semibold">{cache.exterior.title}</h3>
      {cache.status === 'available' ? (
        <>
          <p className="text-ink-secondary mt-0.5 text-sm leading-6">
            {cache.exterior.description}
          </p>
          <div className="mt-1.5 space-y-0.5 text-xs leading-5">
            <p className="text-ink-secondary">
              取回时会一次取走全部物品，不能只挑一件。
            </p>
            <p className="text-ink-secondary">
              背包需有空位；腾不出手时，遗物会留在原处。
            </p>
          </div>
          {deadline ? (
            <p className="text-crimson mt-1 text-xs leading-5">{deadline}</p>
          ) : null}
          {claim ? (
            <InkButton
              className="mt-2 min-h-11 w-full whitespace-normal"
              variant="primary"
              pending={pendingAction === `claim:${cache.cacheId}`}
              disabled={Boolean(pendingAction) || !claim.enabled}
              onClick={onClaim}
            >
              {claim.label || '取回遗物'}
            </InkButton>
          ) : (
            <p className="text-ink-secondary mt-2 text-xs leading-5">
              此刻无法取回这处遗物。
            </p>
          )}
          {claim && !claim.enabled && claim.disabledReason ? (
            <p className="text-ink-secondary mt-1 text-xs leading-5">
              {claim.disabledReason}
            </p>
          ) : null}
        </>
      ) : cache.claimedByCurrentPlayer ? (
        <>
          <p className="text-teal mt-1 text-xs leading-5">
            已取回，清点所得已放入背包。
          </p>
          {sourceName ? (
            <p className="text-ink-secondary mt-0.5 text-xs leading-5">
              原主：{sourceName}
            </p>
          ) : null}
          {openedItems && openedItems.length > 0 ? (
            <ul className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1 text-sm leading-6">
              {openedItems.map((item) => (
                <li key={`${item.itemId}:${item.quantity}`}>
                  {item.displayName}{' '}
                  <span className="font-mono tabular-nums">
                    ×{item.quantity}
                  </span>
                </li>
              ))}
            </ul>
          ) : null}
        </>
      ) : (
        <p className="text-ink-secondary mt-1 text-sm leading-5">
          {cache.status === 'claimed'
            ? `遗物已被取走${changed}。`
            : `遗物已经朽坏散失${changed}。`}
        </p>
      )}
    </section>
  );
}

function HarvestSection({
  stock,
  action,
  pendingAction,
  primary,
  onHarvest,
}: {
  stock: WorldPlayerStockViewV1;
  action: WorldPlaceActionViewV1;
  pendingAction?: string;
  primary: boolean;
  onHarvest(amount: number): void;
}) {
  const amountAvailable = stockAmount(stock);
  const max = Math.max(
    1,
    Math.min(
      action.harvestMaxAmount ?? HARVEST_FALLBACK_MAX,
      HARVEST_FALLBACK_MAX,
      amountAvailable || 1,
    ),
  );
  const amounts = Array.from({ length: max }, (_, index) => index + 1);
  const [requestedAmount, setRequestedAmount] = useState(1);
  const amount = Math.min(Math.max(requestedAmount, 1), max);

  const remaining = Math.min(amount, amountAvailable);
  const after = afterHarvest(stock.amount, remaining);
  const afterMode = afterHarvestGrowthMode(stock, remaining);
  const modeChange =
    stock.growthMode !== undefined && afterMode !== stock.growthMode;
  const transitionText =
    modeChange && afterMode === 'dormant'
      ? `采空后将进入 ${stock.dormantDays} 日枯竭期，期间不再生长。`
      : modeChange && afterMode === 'recovering'
        ? `采后低于容量的 ${stock.recoverThresholdPercent}%，将转入恢复期，${stock.recoveringDays} 日内再生减半。`
        : stock.growthMode === 'recovering'
          ? `正在恢复：${stock.recoveringDays} 日内再生减半。`
          : stock.growthMode === 'dormant'
            ? `枯竭中：${stock.dormantDays} 日内不再生长。`
            : undefined;
  const anyPending = Boolean(pendingAction);
  const pending = pendingAction?.startsWith('harvest') === true;

  return (
    <section aria-label="采摘" className="border-ink/10 border-t pt-3">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <h3 className="text-ink text-sm font-semibold">
          采{stock.displayName}
        </h3>
        <span className="text-ink-secondary text-xs">
          单次最多 {numberText(max)} 份
        </span>
      </div>
      <p className="text-ink-secondary mt-1 text-xs leading-5">
        采后约剩 {numberText(after)} 份 · 背包需有空位，不足时不会扣除存量
      </p>
      {transitionText ? (
        <p
          className={
            modeChange
              ? 'text-crimson mt-1 text-xs leading-5'
              : 'text-ink-secondary mt-1 text-xs leading-5'
          }
        >
          {transitionText}
        </p>
      ) : null}
      {amountAvailable > 0 ? (
        <div
          role="group"
          aria-label="采摘份数"
          className="mt-2 flex flex-wrap gap-1.5"
        >
          {amounts.map((value) => (
            <InkChoiceButton
              key={value}
              selected={amount === value}
              disabled={anyPending || !action.enabled}
              onClick={() => setRequestedAmount(value)}
              className="min-h-11 min-w-11 text-center font-mono tabular-nums"
            >
              {value}份
            </InkChoiceButton>
          ))}
        </div>
      ) : null}
      <InkButton
        className="mt-2 min-h-11 w-full whitespace-normal"
        variant={primary ? 'primary' : 'outline'}
        pending={pending}
        disabled={anyPending || !action.enabled || amountAvailable <= 0}
        onClick={() => onHarvest(Math.min(amount, amountAvailable))}
      >
        {action.label}
      </InkButton>
      {!action.enabled && action.disabledReason ? (
        <p className="text-ink-secondary mt-1 text-xs leading-5">
          {action.disabledReason}
        </p>
      ) : !transitionText && stock.recoverThresholdPercent !== undefined ? (
        <p className="text-ink-secondary mt-1 text-xs leading-5">
          存量低于容量的 {numberText(stock.recoverThresholdPercent)}% 会转薄
          {stock.dormantDays === undefined ? (
            '。'
          ) : (
            <>
              {'；采空会进入 '}
              {numberText(stock.dormantDays)}
              {' 日枯竭期。'}
            </>
          )}
        </p>
      ) : null}
    </section>
  );
}

function RelationSummary({
  relation,
}: {
  relation: WorldPlayerRelationViewV1;
}) {
  return (
    <div className="mt-1.5 space-y-1">
      <p className="text-ink text-sm">
        熟悉 {numberText(relationPercent(relation.scores.familiarity))}
        <span className="text-ink-secondary mx-1.5">·</span>
        信任 {numberText(relationPercent(relation.scores.trust))}
      </p>
      {relation.scores.debt > 0 || relation.scores.fear > 0 ? (
        <p className="text-ink-secondary text-xs leading-5">
          {relation.scores.debt > 0
            ? `亏欠 ${relationPercent(relation.scores.debt)}`
            : null}
          {relation.scores.debt > 0 && relation.scores.fear > 0 ? ' · ' : null}
          {relation.scores.fear > 0
            ? `畏惧 ${relationPercent(relation.scores.fear)}`
            : null}
        </p>
      ) : null}
    </div>
  );
}

function AheSection({
  view,
  pendingAction,
  readOnly,
  showLocation,
  onRefresh,
}: {
  view: WorldPlayerPlaceViewV1;
  pendingAction?: string;
  readOnly: boolean;
  showLocation: boolean;
  onRefresh(): void;
}) {
  const ahe = view.ahe;
  const relation = ahe.relation;
  const action = gateAction(actionFor(view.actions, 'relation'), readOnly);
  const story = ahe.story;
  if (!ahe.present && !story && !action) return null;
  const statusLabel =
    ahe.status === 'active'
      ? undefined
      : ahe.status === 'dead'
        ? '已故'
        : ahe.status === 'missing'
          ? '失踪'
          : '已离开';
  return (
    <section
      aria-label={ahe.displayName}
      className="border-ink/10 border-t pt-3"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <h3 className="text-ink text-sm font-semibold">{ahe.displayName}</h3>
        {story ? (
          <span className="text-crimson text-xs">剧情中</span>
        ) : statusLabel ? (
          <span className="text-crimson text-xs">{statusLabel}</span>
        ) : ahe.present ? (
          <span className="text-ink-secondary text-xs">今日船期</span>
        ) : showLocation ? (
          <span className="text-ink-secondary text-xs">
            {ahe.location.displayName
              ? `在${ahe.location.displayName}`
              : '在别处'}
          </span>
        ) : null}
      </div>
      {story ? (
        <p className="text-ink-secondary mt-1 text-xs leading-5">
          {story.mode === 'pinned'
            ? '主线这一幕里阿禾在等，过了这一幕才谈日常。'
            : '主线剧情中，阿禾的日常船期与招呼暂不显示。'}
        </p>
      ) : ahe.present && ahe.route ? (
        <p className="text-ink-secondary mt-1 text-xs leading-5">
          今日船期：{ahe.route.text}
        </p>
      ) : null}
      {!story ? (
        relation.persisted ? (
          <RelationSummary relation={relation} />
        ) : (
          <p className="text-ink-secondary mt-1 text-xs leading-5">
            尚未结下交情。
          </p>
        )
      ) : null}
      {!story && action ? (
        <InkButton
          className="mt-2 min-h-11 whitespace-normal"
          variant="outline"
          pending={pendingAction === 'relation'}
          disabled={Boolean(pendingAction) || !action.enabled}
          onClick={onRefresh}
        >
          {action.label}
        </InkButton>
      ) : null}
      {!story && action && !action.enabled && action.disabledReason ? (
        <p className="text-ink-secondary mt-1 text-xs leading-5">
          {action.disabledReason}
        </p>
      ) : null}
    </section>
  );
}

export function WorldPlacePanel({
  placeId,
  readOnly = false,
}: {
  placeId: WorldPlayerPlaceId;
  readOnly?: boolean;
}) {
  const controller = useWorldPlaceController(placeId);
  const view = controller.data;

  if (controller.status === 'loading' && !view) {
    return (
      <p role="status" className="text-ink-secondary text-sm leading-6">
        正在辨认此地情形……
      </p>
    );
  }

  if (controller.status === 'error' && !view) {
    return (
      <div role="alert" className="space-y-2">
        <p className="text-crimson text-sm leading-6">
          {controller.error ?? '此地信息读取失败'}
        </p>
        <InkButton
          className="min-h-11"
          onClick={() => void controller.reload()}
        >
          重新查看
        </InkButton>
      </div>
    );
  }

  if (!view) {
    return (
      <p className="text-ink-secondary text-sm leading-6">
        此地暂时没有可查看的动态。
      </p>
    );
  }

  const stock = herbStock(view);
  const harvest = gateAction(actionFor(view.actions, 'harvest'), readOnly);
  const search = gateAction(actionFor(view.actions, 'search'), readOnly);
  const showSearch = Boolean(search) && view.caches.length === 0;
  const relationAction = gateAction(
    actionFor(view.actions, 'relation'),
    readOnly,
  );
  const claimableCache = view.caches.find(
    (cache) =>
      cache.status === 'available' &&
      Boolean(actionFor(view.actions, 'claim', cache.cacheId)),
  );
  const stockFact = (fact: WorldPlayerPlaceViewV1['facts'][number]) =>
    Boolean(stock && fact.text.includes(`${stock.amount}/${stock.capacity}`));
  const populationFact = (fact: WorldPlayerPlaceViewV1['facts'][number]) =>
    view.populations.some((population) =>
      fact.text.includes(`${population.size}/${population.capacity}`),
    );
  const aheFact = (fact: WorldPlayerPlaceViewV1['facts'][number]) =>
    fact.source === 'story' ||
    fact.text.startsWith(view.ahe.displayName) ||
    fact.text.startsWith('剧情中');
  const harvestRuleFact = (fact: WorldPlayerPlaceViewV1['facts'][number]) =>
    Boolean(
      harvest &&
      stock &&
      (fact.text.includes('最多采') ||
        (stock.recoverThresholdPercent !== undefined &&
          fact.text.includes(`${stock.recoverThresholdPercent}%`) &&
          fact.text.includes('容量'))),
    );
  const changeFact = view.facts.find((fact) => fact.emphasis === 'change');
  const insightFact = view.facts.find(
    (fact) => fact.source === 'content' && !aheFact(fact),
  );
  const leadFact = changeFact ?? insightFact;
  const leadTone =
    changeFact &&
    (changeFact.source === 'discovery' || changeFact.source === 'world')
      ? 'text-crimson'
      : 'text-ink';
  const aheLeadFact = leadFact !== undefined && aheFact(leadFact);
  const otherFacts = view.facts.filter((fact) => {
    if (fact === leadFact) return false;
    if (fact.source === 'relation' || fact.source === 'discovery') return false;
    if (fact.source === 'story' || aheFact(fact)) return false;
    if (stockFact(fact) || populationFact(fact)) return false;
    if (harvestRuleFact(fact)) return false;
    return true;
  });
  const hasActionSection = Boolean(
    (harvest && stock) || showSearch || claimableCache || relationAction,
  );
  const hasDetails =
    otherFacts.length > 0 || view.populations.length > 0 || !hasActionSection;
  const clock = clockHint(view.clock);

  return (
    <section aria-label="此地动态" className="space-y-4">
      <div className="space-y-2">
        <p className="text-ink-secondary text-xs leading-5">
          世界第 {numberText(worldDayNumber(view.worldTick))} 日
          {view.clock ? (
            <>
              {' · '}
              {clock ?? '世界时钟推进中'}
            </>
          ) : null}
        </p>
        <h3 className={`${leadTone} text-sm leading-6 font-semibold`}>
          {leadFact?.text ?? '此处暂无新的动静。'}
        </h3>
        {view.stocks.map((item) => (
          <StockRow key={item.resourceId} stock={item} />
        ))}
        {readOnly ? (
          <p className="text-ink-secondary text-xs leading-5">
            跟随主线解锁后可在此行动。
          </p>
        ) : null}
      </div>

      {controller.feedback ? (
        <p
          role={controller.feedback.tone === 'error' ? 'alert' : 'status'}
          className={
            controller.feedback.tone === 'success'
              ? 'border-teal/30 text-teal border p-2 text-sm leading-6'
              : controller.feedback.tone === 'error'
                ? 'border-crimson/30 text-crimson border p-2 text-sm leading-6'
                : 'border-ink/15 text-ink-secondary border p-2 text-sm leading-6'
          }
        >
          {controller.feedback.text}
        </p>
      ) : null}

      {controller.isRefreshing ? (
        <p role="status" className="text-ink-secondary text-xs">
          正在更新此地情形……
        </p>
      ) : null}

      {harvest && stock ? (
        <HarvestSection
          stock={stock}
          action={harvest}
          pendingAction={controller.pendingAction}
          primary={Boolean(harvest.enabled && !claimableCache)}
          onHarvest={(amount) => void controller.harvest(amount)}
        />
      ) : null}

      {showSearch && search ? (
        <section aria-label="搜查" className="border-ink/10 border-t pt-3">
          <InkButton
            className="min-h-11 w-full whitespace-normal"
            variant={
              claimableCache || (harvest && harvest.enabled)
                ? 'outline'
                : 'primary'
            }
            pending={controller.pendingAction === 'search'}
            disabled={Boolean(controller.pendingAction) || !search.enabled}
            onClick={() => void controller.search()}
          >
            {search.label}
          </InkButton>
          {!search.enabled && search.disabledReason ? (
            <p className="text-ink-secondary mt-1 text-xs leading-5">
              {search.disabledReason}
            </p>
          ) : null}
        </section>
      ) : null}

      {view.caches.map((cache) => (
        <CacheSection
          key={cache.cacheId}
          cache={cache}
          worldTick={view.worldTick}
          actions={view.actions}
          pendingAction={controller.pendingAction}
          readOnly={readOnly}
          claimReveal={controller.claimReveal}
          onClaim={() => void controller.claim(cache.cacheId)}
        />
      ))}

      <AheSection
        view={view}
        pendingAction={controller.pendingAction}
        readOnly={readOnly}
        showLocation={!aheLeadFact}
        onRefresh={() => void controller.refreshRelation()}
      />

      {hasDetails ? (
        <details className="border-ink/10 border-t pt-3">
          <summary className="text-ink-secondary min-h-11 cursor-pointer text-sm">
            此地详情
          </summary>
          <div className="mt-2 space-y-2 text-xs leading-5">
            {otherFacts.length > 0 ? (
              <div>
                <p className="text-ink-secondary">此地见闻</p>
                <ul className="mt-1 space-y-1">
                  {otherFacts.map((fact, index) => (
                    <li key={`${index}:${fact.text}`} className="text-ink">
                      {fact.text}
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
            {view.populations.length > 0 ? (
              <div>
                <p className="text-ink-secondary">人口</p>
                <ul className="mt-1 space-y-1">
                  {view.populations.map((population) => (
                    <li key={population.cohortId} className="text-ink">
                      {population.displayName}{' '}
                      <span className="font-mono tabular-nums">
                        {population.size} / {population.capacity}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
            {!hasActionSection ? (
              <p className="text-ink-secondary">此刻没有可执行的动作。</p>
            ) : null}
          </div>
        </details>
      ) : null}

      {controller.error && view ? (
        <div role="alert" className="flex flex-wrap items-center gap-2">
          <p className="text-crimson text-xs leading-5">{controller.error}</p>
          <InkButton
            className="min-h-11"
            onClick={() => void controller.reload()}
          >
            重新查看
          </InkButton>
        </div>
      ) : null}
    </section>
  );
}
