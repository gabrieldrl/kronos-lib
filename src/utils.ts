/**
 * Generate an idempotency key for ingest requests.
 * Uses crypto.randomUUID() when available; falls back to a timestamp-based value.
 * Callers can pass their own key via the ingest options to achieve true idempotency.
 */
export function generateIdempotencyKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `idem_${Date.now()}_${Math.random().toString(36).slice(2, 11)}`;
}
