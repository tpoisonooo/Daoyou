import { apiFetch } from '@app/lib/api/fetch';
import { consumeResourceMutation } from '@app/lib/resources/mutations';
import type { PlayerStateMutationResponse } from '@daoyou/contracts/player';
import {
  WORLD_PLAYER_PLACE_IDS,
  WorldAheRelationMutationDataV1Schema,
  WorldCacheClaimMutationDataV1Schema,
  WorldCacheSearchMutationDataV1Schema,
  WorldHarvestMutationDataV1Schema,
  WorldPlayerPlaceViewV1Schema,
  type WorldPlayerActionKey,
  type WorldPlayerPlaceId,
  type WorldPlayerPlaceViewV1,
} from '@daoyou/contracts/world-simulation';
import { useCallback, useEffect, useRef, useState } from 'react';

export function isWorldPlayerPlaceId(
  value: string,
): value is WorldPlayerPlaceId {
  return (WORLD_PLAYER_PLACE_IDS as readonly string[]).includes(value);
}

export type WorldActionFeedback = {
  tone: 'success' | 'info' | 'error';
  text: string;
  replayed?: boolean;
};

export class WorldSimulationRequestError extends Error {
  readonly status: number;
  readonly code?: string;

  constructor(message: string, status: number, code?: string) {
    super(message);
    this.name = 'WorldSimulationRequestError';
    this.status = status;
    this.code = code;
  }
}

function recordOf(value: unknown) {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;
}

function textOf(value: unknown) {
  return typeof value === 'string' && value.trim() ? value.trim() : undefined;
}

function requestErrorMessage(payload: unknown, status: number) {
  const record = recordOf(payload);
  return (
    textOf(record?.error) ??
    textOf(record?.message) ??
    `请求失败（HTTP ${status}）`
  );
}

function requestErrorCode(payload: unknown) {
  return textOf(recordOf(payload)?.code);
}

async function readWorldPayload<T>(response: Response): Promise<T> {
  const payload: unknown = await response.json().catch(() => null);
  if (!response.ok || recordOf(payload)?.success === false) {
    throw new WorldSimulationRequestError(
      requestErrorMessage(payload, response.status),
      response.status,
      requestErrorCode(payload),
    );
  }
  const record = recordOf(payload);
  return (record && 'data' in record ? record.data : payload) as T;
}

async function readWorldMutation<T>(
  response: Response,
): Promise<{ data: T; replayed: boolean }> {
  const payload: unknown = await response.json().catch(() => null);
  if (!response.ok || recordOf(payload)?.success === false) {
    throw new WorldSimulationRequestError(
      requestErrorMessage(payload, response.status),
      response.status,
      requestErrorCode(payload),
    );
  }
  const record = recordOf(payload);
  const state = recordOf(record?.state);
  if (record && Array.isArray(state?.changes)) {
    const data = await consumeResourceMutation<T>(
      payload as PlayerStateMutationResponse<T>,
    );
    return { data, replayed: state?.replayed === true };
  }
  return {
    data: (record && 'data' in record ? record.data : payload) as T,
    replayed: false,
  };
}

export async function fetchWorldPlace(
  placeId: WorldPlayerPlaceId,
  signal?: AbortSignal,
): Promise<WorldPlayerPlaceViewV1> {
  const response = await apiFetch(
    `/api/world-simulation/places/${encodeURIComponent(placeId)}`,
    { cache: 'no-store', signal },
  );
  const payload = await readWorldPayload<unknown>(response);
  return WorldPlayerPlaceViewV1Schema.parse(payload);
}

function mutationBody(fields: Record<string, unknown>) {
  return JSON.stringify({
    version: 1,
    requestId: crypto.randomUUID(),
    ...fields,
  });
}

async function postWorldMutation<T>(
  path: string,
  fields: Record<string, unknown>,
): Promise<{ data: T; replayed: boolean }> {
  const response = await apiFetch(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: mutationBody(fields),
  });
  return readWorldMutation<T>(response);
}

export async function harvestWorldPlace(
  placeId: WorldPlayerPlaceId,
  input: {
    amount: number;
    expectedWorldRevision: number;
    expectedStockRevision: number;
  },
): Promise<WorldActionFeedback> {
  const { data, replayed } = await postWorldMutation<unknown>(
    `/api/world-simulation/places/${encodeURIComponent(placeId)}/harvest`,
    {
      amount: input.amount,
      expectedWorldRevision: input.expectedWorldRevision,
      expectedStockRevision: input.expectedStockRevision,
    },
  );
  const result = WorldHarvestMutationDataV1Schema.parse(data);
  const summary = result.harvested
    .map((item) => `${item.displayName} ×${item.quantity}`)
    .join('、');
  return {
    tone: replayed ? 'info' : 'success',
    text: replayed
      ? '此前已采过这一笔，本次没有重复获得。'
      : summary
        ? `采得${summary}。`
        : '采摘完成。',
    replayed,
  };
}

export async function searchWorldPlace(
  placeId: WorldPlayerPlaceId,
  input: { expectedWorldRevision: number },
): Promise<WorldActionFeedback> {
  const { data, replayed } = await postWorldMutation<unknown>(
    `/api/world-simulation/places/${encodeURIComponent(placeId)}/search`,
    input,
  );
  const result = WorldCacheSearchMutationDataV1Schema.parse(data);
  return {
    tone: replayed ? 'info' : result.found ? 'success' : 'info',
    text: replayed
      ? '此前已搜查过这一笔，本次没有新的发现。'
      : result.found
        ? '搜查发现了新的遗物。'
        : '搜查一遍，没有新的发现。',
    replayed,
  };
}

export async function claimWorldCache(
  cacheId: string,
  input: {
    expectedWorldRevision: number;
    expectedCacheRevision: number;
  },
): Promise<WorldActionFeedback> {
  const { data, replayed } = await postWorldMutation<unknown>(
    `/api/world-simulation/caches/${encodeURIComponent(cacheId)}/claim`,
    input,
  );
  const result = WorldCacheClaimMutationDataV1Schema.parse(data);
  const summary = result.claimedItems
    .map((item) => `${item.displayName} ×${item.quantity}`)
    .join('、');
  return {
    tone: replayed ? 'info' : 'success',
    text: replayed
      ? '此前已认领过这处遗物，本次没有重复发放。'
      : summary
        ? `认领：${summary}。`
        : '遗物已认领。',
    replayed,
  };
}

export async function refreshWorldAheRelation(input: {
  expectedWorldRevision: number;
}): Promise<WorldActionFeedback> {
  const { data, replayed } = await postWorldMutation<unknown>(
    '/api/world-simulation/npcs/ahe/relation',
    input,
  );
  const result = WorldAheRelationMutationDataV1Schema.parse(data);
  return {
    tone: 'info',
    text: replayed
      ? '此前已更新过与阿禾的关系。'
      : result.relation.persisted
        ? '已按现有经历更新与阿禾的关系。'
        : '尚无新的经历，与阿禾仍只是点头之交。',
    replayed,
  };
}

export type WorldPlaceQuery = {
  status: 'idle' | 'loading' | 'ready' | 'error';
  data?: WorldPlayerPlaceViewV1;
  error?: string;
  isRefreshing: boolean;
  reload(): Promise<void>;
};

function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : '此地信息读取失败';
}

export function useWorldPlace(
  placeId: WorldPlayerPlaceId,
  enabled = true,
): WorldPlaceQuery {
  const [status, setStatus] = useState<WorldPlaceQuery['status']>('loading');
  const [data, setData] = useState<WorldPlayerPlaceViewV1>();
  const [error, setError] = useState<string>();
  const [isRefreshing, setIsRefreshing] = useState(false);
  const sequence = useRef(0);

  const fetchAndStore = useCallback(async () => {
    const current = ++sequence.current;
    try {
      const view = await fetchWorldPlace(placeId);
      if (current !== sequence.current) return;
      setData(view);
      setError(undefined);
      setStatus('ready');
    } catch (caught) {
      if (current !== sequence.current) return;
      setError(errorMessage(caught));
      setStatus('error');
    } finally {
      if (current === sequence.current) setIsRefreshing(false);
    }
  }, [placeId]);

  const reload = useCallback(() => {
    setStatus((previous) => (previous === 'error' ? 'loading' : previous));
    setError(undefined);
    setIsRefreshing(true);
    return fetchAndStore();
  }, [fetchAndStore]);

  useEffect(() => {
    if (!enabled) {
      sequence.current += 1;
      return;
    }
    queueMicrotask(() => {
      void fetchAndStore();
    });
    return () => {
      sequence.current += 1;
    };
  }, [enabled, fetchAndStore]);

  return { status, data, error, isRefreshing, reload };
}

function actionFor(
  view: WorldPlayerPlaceViewV1,
  key: WorldPlayerActionKey,
  cacheId?: string,
) {
  return view.actions.find(
    (action) =>
      action.key === key &&
      (cacheId === undefined || !action.cacheId || action.cacheId === cacheId),
  );
}

export function useWorldPlaceController(
  placeId: WorldPlayerPlaceId,
  enabled = true,
) {
  const query = useWorldPlace(placeId, enabled);
  const [pendingAction, setPendingAction] = useState<string>();
  const [feedback, setFeedback] = useState<WorldActionFeedback>();
  const pending = useRef(false);
  const mounted = useRef(true);
  const dataRef = useRef<WorldPlayerPlaceViewV1 | undefined>(query.data);
  const reloadRef = useRef(query.reload);

  useEffect(() => {
    dataRef.current = query.data;
  }, [query.data]);

  useEffect(() => {
    reloadRef.current = query.reload;
  }, [query.reload]);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const run = useCallback(
    async (
      pendingKey: string,
      action: (view: WorldPlayerPlaceViewV1) => Promise<WorldActionFeedback>,
    ) => {
      if (pending.current) return;
      const view = dataRef.current;
      if (!view) return;
      pending.current = true;
      setPendingAction(pendingKey);
      setFeedback(undefined);
      try {
        const result = await action(view);
        if (!mounted.current) return;
        setFeedback(result);
        await reloadRef.current();
      } catch (caught) {
        if (!mounted.current) return;
        const status =
          caught instanceof WorldSimulationRequestError
            ? caught.status
            : undefined;
        const code =
          caught instanceof WorldSimulationRequestError
            ? caught.code
            : undefined;
        setFeedback({ tone: 'error', text: errorMessage(caught) });
        if (
          status === 409 ||
          code === 'WORLD_STALE_REVISION' ||
          code === 'WORLD_CACHE_CLAIMED'
        ) {
          await reloadRef.current();
        }
      } finally {
        if (mounted.current) {
          pending.current = false;
          setPendingAction(undefined);
        }
      }
    },
    [],
  );

  return {
    ...query,
    feedback,
    pendingAction,
    harvest: (amount: number) => {
      const view = dataRef.current;
      const action = view ? actionFor(view, 'harvest') : undefined;
      const stock = view?.stocks.find(
        (item) => item.resourceId === 'herb.baijie-root',
      );
      if (!view || !action || !stock) return;
      return run(`harvest:${amount}`, () =>
        harvestWorldPlace(placeId, {
          amount,
          expectedWorldRevision: action.expectedWorldRevision,
          expectedStockRevision: action.expectedStockRevision ?? stock.revision,
        }),
      );
    },
    search: () => {
      const view = dataRef.current;
      const action = view ? actionFor(view, 'search') : undefined;
      if (!view || !action) return;
      return run('search', () =>
        searchWorldPlace(placeId, {
          expectedWorldRevision: action.expectedWorldRevision,
        }),
      );
    },
    claim: (cacheId: string) => {
      const view = dataRef.current;
      const action = view ? actionFor(view, 'claim', cacheId) : undefined;
      const cache = view?.caches.find((item) => item.cacheId === cacheId);
      if (!view || !action || !cache) return;
      return run(`claim:${cacheId}`, () =>
        claimWorldCache(cacheId, {
          expectedWorldRevision: action.expectedWorldRevision,
          expectedCacheRevision: action.expectedCacheRevision ?? cache.revision,
        }),
      );
    },
    refreshRelation: () => {
      const view = dataRef.current;
      const action = view ? actionFor(view, 'relation') : undefined;
      if (!view || !action) return;
      return run('relation', () =>
        refreshWorldAheRelation({
          expectedWorldRevision: action.expectedWorldRevision,
        }),
      );
    },
  };
}
