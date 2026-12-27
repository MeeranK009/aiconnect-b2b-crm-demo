import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { startTestApp, stopTestApp } from './helpers.js';
import type { AppRuntime } from '../src/app.js';

const SITE = 'https://partner.example';
const PROBE_HEADERS = 'content-type,mcp-method,mcp-protocol-version';

let app: AppRuntime;

before(async () => {
  app = await startTestApp({ allowedOrigin: SITE });
});

after(async () => {
  await stopTestApp(app);
});

test('preflight from an allowed site is 204 and echoes AI Connect MCP headers', async () => {
  const response = await fetch(`${app.url}/api/mcp`, {
    method: 'OPTIONS',
    headers: {
      origin: SITE,
      'access-control-request-method': 'POST',
      'access-control-request-headers': PROBE_HEADERS,
    },
  });
  assert.equal(response.status, 204);
  assert.equal(response.headers.get('access-control-allow-origin'), SITE);
  assert.equal(response.headers.get('access-control-allow-methods'), 'POST');
  assert.equal(response.headers.get('access-control-allow-headers'), PROBE_HEADERS);
  assert.equal(response.headers.get('access-control-max-age'), '600');
  assert.equal(response.headers.get('access-control-expose-headers'), 'mcp-session-id');
});

test('a browser origin outside the allow list is refused with 403', async () => {
  const response = await fetch(`${app.url}/api/mcp`, {
    method: 'OPTIONS',
    headers: {
      origin: 'https://other.example',
      'access-control-request-method': 'POST',
      'access-control-request-headers': PROBE_HEADERS,
    },
  });
  assert.equal(response.status, 403);
  assert.equal(response.headers.get('access-control-allow-origin'), null);
});

test('same-origin browser POST is accepted without an allow list entry', async () => {
  const local = await startTestApp();
  try {
    const origin = local.url;
    const response = await fetch(`${local.url}/api/mcp`, {
      method: 'POST',
      headers: {
        origin,
        'content-type': 'application/json',
        accept: 'application/json, text/event-stream',
      },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 1,
        method: 'initialize',
        params: {
          protocolVersion: '2025-03-26',
          capabilities: {},
          clientInfo: { name: 'cors-test', version: '1.0.0' },
        },
      }),
    });
    assert.equal(response.status, 200);
  } finally {
    await stopTestApp(local);
  }
});
