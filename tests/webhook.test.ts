import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { signWebhook } from '../src/crm/hmac.js';
import { startTestApp, stopTestApp, TEST_SECRET } from './helpers.js';
import type { AppRuntime } from '../src/app.js';

let app: AppRuntime;

before(async () => {
  app = await startTestApp();
});

after(async () => {
  await stopTestApp(app);
});

const leadBody = JSON.stringify({
  name: 'Priya Shah',
  email: 'priya@northwind.example',
  company: 'Northwind Traders',
  productInterest: 'relay-ipaas',
  notes: 'Needs NetSuite invoice sync in Q1.',
});

async function postWebhook(options: {
  body?: string;
  timestamp?: string;
  signature?: string;
  idempotencyKey?: string;
  tamperBody?: boolean;
}) {
  const body = options.body ?? leadBody;
  const signed = signWebhook(TEST_SECRET, body, options.idempotencyKey ?? 'idem-valid-1');
  const payload = options.tamperBody ? body.replace('Northwind', 'Southwind') : body;
  return fetch(`${app.url}/api/crm/webhook`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'X-Webhook-Signature': options.signature ?? signed.signature,
      'X-Webhook-Timestamp': options.timestamp ?? signed.timestamp,
      'Idempotency-Key': options.idempotencyKey ?? signed.idempotencyKey,
    },
    body: payload,
  });
}

test('valid HMAC-SHA256 signature writes one CRM lead', async () => {
  app.store.reset();
  const response = await postWebhook({ idempotencyKey: 'idem-valid-1' });
  assert.equal(response.status, 200);
  const payload = (await response.json()) as { status: string };
  assert.equal(payload.status, 'accepted');
  assert.equal(app.store.snapshot().leads.length, 1);
  assert.equal(app.store.snapshot().deliveries[0]?.hmacVerified, true);
});

test('tampered body is rejected with 401 and writes no lead', async () => {
  app.store.reset();
  const response = await postWebhook({ idempotencyKey: 'idem-tamper', tamperBody: true });
  assert.equal(response.status, 401);
  assert.equal(app.store.snapshot().leads.length, 0);
  assert.equal(app.store.snapshot().deliveries[0]?.hmacVerified, false);
});

test('bad signature is rejected with 401', async () => {
  app.store.reset();
  const response = await postWebhook({
    idempotencyKey: 'idem-bad-sig',
    signature: 'sha256=aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
  });
  assert.equal(response.status, 401);
  assert.equal(app.store.snapshot().leads.length, 0);
});

test('stale timestamp is rejected', async () => {
  app.store.reset();
  const signed = signWebhook(TEST_SECRET, leadBody, 'idem-stale', Date.now() - 3600_000);
  const response = await fetch(`${app.url}/api/crm/webhook`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'X-Webhook-Signature': signed.signature,
      'X-Webhook-Timestamp': signed.timestamp,
      'Idempotency-Key': 'idem-stale',
    },
    body: leadBody,
  });
  assert.equal(response.status, 401);
  const payload = (await response.json()) as { reason: string };
  assert.equal(payload.reason, 'stale_timestamp');
  assert.equal(app.store.snapshot().leads.length, 0);
});

test('duplicate Idempotency-Key returns 200 deduplicated and does not create a second lead', async () => {
  app.store.reset();
  const first = await postWebhook({ idempotencyKey: 'idem-dup' });
  const second = await postWebhook({ idempotencyKey: 'idem-dup' });
  assert.equal(first.status, 200);
  assert.equal(second.status, 200);
  const payload = (await second.json()) as { status: string };
  assert.equal(payload.status, 'deduplicated');
  assert.equal(app.store.snapshot().leads.length, 1);
  assert.equal(app.store.snapshot().deliveries[0]?.status, 'deduplicated');
});
