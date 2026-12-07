const SQLSTATE_PATTERN = /^[0-9A-Z]{5}$/;
const RETRYABLE_TRANSACTION_CODES = new Set(['40P01', '40001', '55P03']);

/**
 * Drizzle wraps node-postgres failures in `DrizzleQueryError`, which stores the
 * pg error (including its SQLSTATE `code`) under `cause`. Walk the whole cause
 * chain instead of reading only the top-level error.
 */
export function extractSqlState(error: unknown): string | undefined {
  const seen = new Set<unknown>();
  const pending: unknown[] = [error];
  while (pending.length > 0) {
    const current = pending.shift();
    if (typeof current !== 'object' || current === null || seen.has(current)) {
      continue;
    }
    seen.add(current);
    const code = (current as { code?: unknown }).code;
    if (typeof code === 'string' && SQLSTATE_PATTERN.test(code)) {
      return code;
    }
    const cause = (current as { cause?: unknown }).cause;
    if (cause !== undefined) pending.push(cause);
    const errors = (current as { errors?: unknown }).errors;
    if (Array.isArray(errors)) pending.push(...errors);
  }
  return undefined;
}

export function isUniqueViolationError(error: unknown): boolean {
  return extractSqlState(error) === '23505';
}

export function isRetryableTransactionError(error: unknown): boolean {
  const state = extractSqlState(error);
  return state !== undefined && RETRYABLE_TRANSACTION_CODES.has(state);
}
