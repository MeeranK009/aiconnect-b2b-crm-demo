import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { closeApp, createApp, listenApp, type AppRuntime } from '../src/app.js';
import type { AppConfig } from '../src/config.js';

export const TEST_SECRET = 'test-webhook-secret-value-32bytes!!';

export function testConfig(overrides: Partial<AppConfig> = {}): AppConfig {
  return {
    port: 0,
    host: '127.0.0.1',
    webhookSecret: TEST_SECRET,
    webhookReplayWindowSeconds: 300,
    crmAdapter: 'mock',
    crmWebhookUrl: undefined,
    allowedOrigin: '',
    tensorpassSiteKey: undefined,
    salesforce: undefined,
    generatedWebhookSecret: false,
    ...overrides,
  };
}

export async function startTestApp(overrides: Partial<AppConfig> = {}): Promise<AppRuntime> {
  const publicDir = join(process.cwd(), 'public');
  const runtime = createApp({ config: testConfig(overrides), publicDir });
  await listenApp(runtime);
  return runtime;
}

export async function stopTestApp(runtime: AppRuntime): Promise<void> {
  await closeApp(runtime);
}

export async function openSession(base: string): Promise<string> {
  const response = await fetch(`${base}/`);
  const cookie = response.headers.getSetCookie?.()[0] ?? response.headers.get('set-cookie') ?? '';
  const match = cookie.match(/aperture_session=([a-f0-9]+)/);
  if (!match?.[1]) {
    throw new Error(`Session cookie missing: ${cookie}`);
  }
  return `aperture_session=${match[1]}`;
}

export async function mcpPost(base: string, body: unknown, headers: Record<string, string> = {}) {
  const response = await fetch(`${base}/api/mcp`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      accept: 'application/json, text/event-stream',
      ...headers,
    },
    body: JSON.stringify(body),
  });
  const text = await response.text();
  return { response, text, message: parseMcpBody(text) };
}

export function parseMcpBody(text: string): Record<string, unknown> {
  const dataLine = text
    .split('\n')
    .map((line) => line.trim())
    .find((line) => line.startsWith('data:'));
  const jsonText = dataLine ? dataLine.slice(5).trim() : text;
  return JSON.parse(jsonText) as Record<string, unknown>;
}

export async function initializeMcp(base: string): Promise<void> {
  const init = await mcpPost(base, {
    jsonrpc: '2.0',
    id: 1,
    method: 'initialize',
    params: {
      protocolVersion: '2025-03-26',
      capabilities: {},
      clientInfo: { name: 'demo-test', version: '1.0.0' },
    },
  });
  if (init.response.status !== 200) {
    throw new Error(`MCP initialize failed: ${init.response.status} ${init.text}`);
  }
}

export { mkdtemp, tmpdir };
