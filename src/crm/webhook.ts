import type { IncomingMessage, ServerResponse } from 'node:http';
import type { AppConfig } from '../config.js';
import { IDEMPOTENCY_HEADER, SIGNATURE_HEADER, TIMESTAMP_HEADER, verifyWebhook } from './hmac.js';
import type { CrmStore } from './store.js';
import type { CrmAdapter, SalesLeadInput } from './types.js';

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function readRawBody(request: IncomingMessage): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const chunk of request) {
    chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : chunk);
  }
  return Buffer.concat(chunks).toString('utf8');
}

function header(request: IncomingMessage, name: string): string | undefined {
  const value = request.headers[name];
  return typeof value === 'string' ? value : undefined;
}

function parseLead(body: string): SalesLeadInput | { error: string } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(body);
  } catch {
    return { error: 'Body must be JSON.' };
  }
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    return { error: 'Body must be a JSON object.' };
  }
  const record = parsed as Record<string, unknown>;
  const name = typeof record.name === 'string' ? record.name.trim() : '';
  const email = typeof record.email === 'string' ? record.email.trim() : '';
  const company = typeof record.company === 'string' ? record.company.trim() : '';
  const productInterest =
    typeof record.productInterest === 'string' ? record.productInterest.trim() : '';
  const notes = typeof record.notes === 'string' ? record.notes.trim() : '';
  if (!name || !email || !company || !productInterest) {
    return { error: 'name, email, company, and productInterest are required.' };
  }
  if (!EMAIL.test(email)) {
    return { error: 'email must be a valid address.' };
  }
  if (name.length > 120 || email.length > 200 || company.length > 160 || productInterest.length > 120 || notes.length > 2000) {
    return { error: 'One or more lead fields exceed the allowed length.' };
  }
  return { name, email, company, productInterest, notes };
}

function json(response: ServerResponse, status: number, body: unknown): void {
  const payload = `${JSON.stringify(body)}\n`;
  response.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
  });
  response.end(payload);
}

export async function handleCrmWebhook(
  request: IncomingMessage,
  response: ServerResponse,
  options: { config: AppConfig; store: CrmStore; adapter: CrmAdapter },
): Promise<void> {
  if (request.method !== 'POST') {
    json(response, 405, { error: 'Method not allowed' });
    return;
  }

  const body = await readRawBody(request);
  const signature = header(request, SIGNATURE_HEADER);
  const timestamp = header(request, TIMESTAMP_HEADER);
  const idempotencyKey = header(request, IDEMPOTENCY_HEADER)?.trim() ?? '';

  const verified = verifyWebhook({
    secret: options.config.webhookSecret,
    body,
    signature,
    timestamp,
    replayWindowSeconds: options.config.webhookReplayWindowSeconds,
  });

  if (!verified.ok) {
    const status = 401;
    const deliveryStatus =
      verified.reason === 'stale_timestamp' || verified.reason === 'bad_timestamp'
        ? 'rejected_timestamp'
        : 'rejected_signature';
    options.store.recordDelivery({
      idempotencyKey: idempotencyKey || null,
      hmacVerified: false,
      hmacReason: verified.reason,
      timestamp: timestamp ?? null,
      status: deliveryStatus,
      httpStatus: status,
      detail: `Webhook rejected: ${verified.reason ?? 'unverified'}.`,
    });
    json(response, status, { error: 'unauthorized', reason: verified.reason });
    return;
  }

  if (!idempotencyKey) {
    options.store.recordDelivery({
      idempotencyKey: null,
      hmacVerified: true,
      timestamp: timestamp ?? null,
      status: 'rejected_payload',
      httpStatus: 400,
      detail: 'Idempotency-Key header is required.',
    });
    json(response, 400, { error: 'Idempotency-Key header is required.' });
    return;
  }

  const lead = parseLead(body);
  if ('error' in lead) {
    options.store.recordDelivery({
      idempotencyKey,
      hmacVerified: true,
      timestamp: timestamp ?? null,
      status: 'rejected_payload',
      httpStatus: 400,
      detail: lead.error,
    });
    json(response, 400, { error: lead.error });
    return;
  }

  const existing = options.store.findByIdempotencyKey(idempotencyKey);
  if (existing) {
    options.store.recordDelivery({
      idempotencyKey,
      hmacVerified: true,
      timestamp: timestamp ?? null,
      status: 'deduplicated',
      httpStatus: 200,
      leadId: existing.id,
      detail: 'Duplicate Idempotency-Key; existing lead returned.',
    });
    json(response, 200, { status: 'deduplicated', lead: existing });
    return;
  }

  try {
    const written = await options.adapter.createLead({ ...lead, idempotencyKey });
    options.store.recordDelivery({
      idempotencyKey,
      hmacVerified: true,
      timestamp: timestamp ?? null,
      status: written.created ? 'accepted' : 'deduplicated',
      httpStatus: 200,
      leadId: written.lead.id,
      detail: written.created
        ? `Lead stored by ${options.adapter.name} adapter.`
        : 'Adapter reported an existing lead for this Idempotency-Key.',
    });
    json(response, 200, {
      status: written.created ? 'accepted' : 'deduplicated',
      lead: written.lead,
    });
  } catch (error) {
    const detail = error instanceof Error ? error.message : 'Adapter write failed.';
    options.store.recordDelivery({
      idempotencyKey,
      hmacVerified: true,
      timestamp: timestamp ?? null,
      status: 'adapter_error',
      httpStatus: 502,
      detail,
    });
    json(response, 502, { error: 'adapter_error', detail });
  }
}
