import { createHmac, timingSafeEqual } from 'node:crypto';

export const SIGNATURE_HEADER = 'x-webhook-signature';
export const TIMESTAMP_HEADER = 'x-webhook-timestamp';
export const IDEMPOTENCY_HEADER = 'idempotency-key';

export interface SignedWebhook {
  body: string;
  timestamp: string;
  signature: string;
  idempotencyKey: string;
}

export function signPayload(secret: string, timestamp: string, body: string): string {
  const digest = createHmac('sha256', secret).update(`${timestamp}.${body}`).digest('hex');
  return `sha256=${digest}`;
}

export function signaturesMatch(expected: string, actual: string): boolean {
  const left = Buffer.from(expected);
  const right = Buffer.from(actual);
  if (left.length !== right.length) {
    return false;
  }
  return timingSafeEqual(left, right);
}

export function signWebhook(
  secret: string,
  body: string,
  idempotencyKey: string,
  nowMs = Date.now(),
): SignedWebhook {
  const timestamp = String(Math.floor(nowMs / 1000));
  return {
    body,
    timestamp,
    signature: signPayload(secret, timestamp, body),
    idempotencyKey,
  };
}

export type VerifyFailure = 'missing_headers' | 'bad_timestamp' | 'stale_timestamp' | 'bad_signature';

export interface VerifyResult {
  ok: boolean;
  reason?: VerifyFailure;
}

export function verifyWebhook(options: {
  secret: string;
  body: string;
  signature: string | undefined;
  timestamp: string | undefined;
  replayWindowSeconds: number;
  nowMs?: number;
}): VerifyResult {
  const { secret, body, signature, timestamp, replayWindowSeconds } = options;
  if (!signature || !timestamp) {
    return { ok: false, reason: 'missing_headers' };
  }
  if (!/^\d+$/.test(timestamp)) {
    return { ok: false, reason: 'bad_timestamp' };
  }
  const ts = Number(timestamp);
  const nowSeconds = Math.floor((options.nowMs ?? Date.now()) / 1000);
  if (Math.abs(nowSeconds - ts) > replayWindowSeconds) {
    return { ok: false, reason: 'stale_timestamp' };
  }
  const expected = signPayload(secret, timestamp, body);
  if (!signaturesMatch(expected, signature)) {
    return { ok: false, reason: 'bad_signature' };
  }
  return { ok: true };
}
