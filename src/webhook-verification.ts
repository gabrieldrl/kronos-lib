import type { BillingUsageWebhookEvent } from "./types";

/**
 * Webhook verification utilities for Kronos triggers
 * Provides secure constant-time comparison for webhook secrets
 */

export const KRONOS_WEBHOOK_SIGNATURE_HEADER = "x-kronos-signature";
export const KRONOS_WEBHOOK_TIMESTAMP_HEADER = "x-kronos-timestamp";
export const KRONOS_WEBHOOK_EVENT_ID_HEADER = "x-kronos-event-id";
export const KRONOS_WEBHOOK_EVENT_TYPE_HEADER = "x-kronos-event-type";
export const BILLING_USAGE_UPDATED_EVENT = "billing.usage.updated";

export class KronosWebhookError extends Error {
  status: number;

  constructor(message: string, status = 400) {
    super(message);
    this.name = "KronosWebhookError";
    this.status = status;
  }
}

function hexFromBytes(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

export function buildKronosWebhookSignatureInput(
  timestamp: string,
  payload: string,
): string {
  return `${timestamp}.${payload}`;
}

export async function signKronosWebhookPayload(params: {
  payload: string;
  secret: string;
  timestamp: string;
}): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(params.secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );

  const signature = await crypto.subtle.sign(
    "HMAC",
    key,
    new TextEncoder().encode(
      buildKronosWebhookSignatureInput(params.timestamp, params.payload),
    ),
  );

  return hexFromBytes(new Uint8Array(signature));
}

export async function verifyKronosWebhookSignature(params: {
  payload: string;
  secret: string;
  timestamp: string | null | undefined;
  signature: string | null | undefined;
  toleranceSeconds?: number;
  now?: number;
}): Promise<boolean> {
  if (!params.timestamp || !params.signature || !params.secret) {
    return false;
  }

  const toleranceSeconds = params.toleranceSeconds ?? 300;
  const now = params.now ?? Math.floor(Date.now() / 1000);
  const timestampSeconds = Number(params.timestamp);

  if (!Number.isFinite(timestampSeconds)) {
    return false;
  }

  if (Math.abs(now - timestampSeconds) > toleranceSeconds) {
    return false;
  }

  const expected = await signKronosWebhookPayload({
    payload: params.payload,
    secret: params.secret,
    timestamp: params.timestamp,
  });

  return verifyWebhookSecret(params.signature, expected);
}

/**
 * Verify a webhook secret using constant-time comparison to prevent timing attacks.
 * 
 * @param receivedSecret - The secret received in the webhook header
 * @param storedSecret - The secret stored in the database for the trigger
 * @returns true if secrets match, false otherwise
 * 
 * @example
 * ```typescript
 * import { verifyWebhookSecret } from '@gdrl/kronos-lib/webhook-verification';
 * 
 * const isValid = verifyWebhookSecret(
 *   request.headers.get('X-Kronos-Webhook-Secret'),
 *   trigger.webhook_secret
 * );
 * 
 * if (!isValid) {
 *   return new Response('Unauthorized', { status: 401 });
 * }
 * ```
 */
export function verifyWebhookSecret(
  receivedSecret: string | null | undefined,
  storedSecret: string | null | undefined
): boolean {
  // If either is missing, they don't match
  if (!receivedSecret || !storedSecret) {
    return false;
  }

  // Constant-time comparison to prevent timing attacks
  if (receivedSecret.length !== storedSecret.length) {
    return false;
  }

  let result = 0;
  for (let i = 0; i < receivedSecret.length; i++) {
    result |= receivedSecret.charCodeAt(i) ^ storedSecret.charCodeAt(i);
  }

  return result === 0;
}

export function isBillingUsageWebhookEvent(
  value: unknown,
): value is BillingUsageWebhookEvent {
  if (!value || typeof value !== "object") {
    return false;
  }

  const event = value as Partial<BillingUsageWebhookEvent>;
  const data = event.data as BillingUsageWebhookEvent["data"] | undefined;

  return (
    event.type === BILLING_USAGE_UPDATED_EVENT &&
    typeof event.id === "string" &&
    typeof event.created_at === "string" &&
    !!data &&
    typeof data.app_id === "string" &&
    typeof data.tenant_user_id === "string" &&
    typeof data.total_cost_usd === "number" &&
    typeof data.latest_run_cost_usd === "number" &&
    typeof data.updated_at === "string"
  );
}
