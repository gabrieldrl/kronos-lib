/**
 * Webhook verification utilities for Kronos triggers
 * Provides secure constant-time comparison for webhook secrets
 */

/**
 * Verify a webhook secret using constant-time comparison to prevent timing attacks.
 * 
 * @param receivedSecret - The secret received in the webhook header
 * @param storedSecret - The secret stored in the database for the trigger
 * @returns true if secrets match, false otherwise
 * 
 * @example
 * ```typescript
 * import { verifyWebhookSecret } from 'kronos-lib/webhook-verification';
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
