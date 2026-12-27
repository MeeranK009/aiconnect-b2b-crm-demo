import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { initializeMcp, mcpPost, startTestApp, stopTestApp } from './helpers.js';
import type { AppRuntime } from '../src/app.js';

let app: AppRuntime;

before(async () => {
  app = await startTestApp();
  await initializeMcp(app.url);
});

after(async () => {
  await stopTestApp(app);
});

test('MCP Streamable HTTP initialize returns server info', async () => {
  const init = await mcpPost(app.url, {
    jsonrpc: '2.0',
    id: 1,
    method: 'initialize',
    params: {
      protocolVersion: '2025-03-26',
      capabilities: {},
      clientInfo: { name: 'demo-test', version: '1.0.0' },
    },
  });
  assert.equal(init.response.status, 200);
  const result = init.message.result as { serverInfo: { name: string } };
  assert.equal(result.serverInfo.name, 'aperture-sales');
});

test('tools/list exposes catalog tools and approval-gated lead submission', async () => {
  const listed = await mcpPost(app.url, { jsonrpc: '2.0', id: 2, method: 'tools/list', params: {} });
  assert.equal(listed.response.status, 200);
  const tools = (listed.message.result as { tools: Array<{ name: string; annotations?: { readOnlyHint?: boolean } }> }).tools;
  const names = tools.map((tool) => tool.name).sort();
  assert.deepEqual(names, ['get_product_details', 'search_catalog', 'submit_sales_lead']);
  const search = tools.find((tool) => tool.name === 'search_catalog');
  const submit = tools.find((tool) => tool.name === 'submit_sales_lead');
  assert.equal(search?.annotations?.readOnlyHint, true);
  assert.equal(submit?.annotations?.readOnlyHint, false);
});

test('search_catalog and get_product_details return structured catalog data', async () => {
  const search = await mcpPost(app.url, {
    jsonrpc: '2.0',
    id: 3,
    method: 'tools/call',
    params: { name: 'search_catalog', arguments: { q: 'NetSuite' } },
  });
  const searchText = ((search.message.result as { content: Array<{ text: string }> }).content[0] ?? { text: '' }).text;
  const products = JSON.parse(searchText) as Array<{ id: string }>;
  assert.ok(products.some((product) => product.id === 'ledger-sync'));

  const details = await mcpPost(app.url, {
    jsonrpc: '2.0',
    id: 4,
    method: 'tools/call',
    params: { name: 'get_product_details', arguments: { id: 'relay-ipaas' } },
  });
  const detailText = ((details.message.result as { content: Array<{ text: string }> }).content[0] ?? { text: '' }).text;
  const product = JSON.parse(detailText) as { name: string; pricing: { startingAtUsd: number }; deployment: string[] };
  assert.equal(product.name, 'Aperture Relay');
  assert.equal(product.pricing.startingAtUsd, 2400);
  assert.ok(product.deployment.length > 0);
});

test('GET /api/mcp is refused so a browser stream is not opened on a stateless server', async () => {
  const response = await fetch(`${app.url}/api/mcp`);
  assert.equal(response.status, 405);
});

test('discovery documents advertise the Streamable HTTP endpoint', async () => {
  const card = await fetch(`${app.url}/mcp/server-card`);
  assert.equal(card.status, 200);
  const cardBody = (await card.json()) as { remotes: Array<{ type: string; url: string }> };
  assert.equal(cardBody.remotes[0]?.type, 'streamable-http');
  assert.match(cardBody.remotes[0]?.url ?? '', /\/api\/mcp$/);

  const catalog = await fetch(`${app.url}/.well-known/ai-catalog.json`);
  assert.equal(catalog.status, 200);
});
