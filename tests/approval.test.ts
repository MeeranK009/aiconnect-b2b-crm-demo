import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { McpToolSource, runConversation, type ChatResponse, type ProviderSession } from '@tensorpass/aiconnect';
import { mcpPost, startTestApp, stopTestApp } from './helpers.js';
import type { AppRuntime } from '../src/app.js';

let app: AppRuntime;

before(async () => {
  app = await startTestApp();
});

after(async () => {
  await stopTestApp(app);
});

const leadArgs = {
  name: 'Alex Rivera',
  email: 'alex@contoso.example',
  company: 'Contoso',
  productInterest: 'identity-cloud',
  notes: 'Needs SCIM for 12 enterprise tenants.',
};

function scriptedSession(decision: 'decline' | 'approve'): ProviderSession {
  return {
    providerId: 'test',
    model: 'scripted',
    async chat(request): Promise<ChatResponse> {
      const last = request.messages.at(-1);
      if (last?.role === 'tool') {
        return {
          message: {
            role: 'assistant',
            content:
              decision === 'decline'
                ? 'The visitor declined the lead submission, so nothing was sent to the CRM.'
                : 'The lead was submitted to the CRM.',
          },
          finishReason: 'stop',
          model: 'scripted',
        };
      }
      return {
        message: {
          role: 'assistant',
          content: 'I will submit the sales lead for approval.',
          toolCalls: [{ id: 'call_lead_1', name: 'submit_sales_lead', arguments: leadArgs }],
        },
        finishReason: 'toolCalls',
        model: 'scripted',
      };
    },
  };
}

test('declined approval does not dispatch a webhook or write a CRM lead', async () => {
  app.store.reset();
  const tools = new McpToolSource(`${app.url}/api/mcp`, 'approval-test', { announce: false });
  await runConversation({
    session: scriptedSession('decline'),
    tools,
    messages: [
      { role: 'system', content: 'You submit sales leads only after approval.' },
      { role: 'user', content: 'Please have sales contact me.' },
    ],
    approval: {
      policy: {
        mode: 'ask',
        rules: [{ tool: 'submit_sales_lead', effect: 'ask' }],
      },
      ask: async () => 'decline',
    },
  });

  const inbox = app.store.snapshot();
  assert.equal(inbox.leads.length, 0);
  assert.equal(inbox.deliveries.length, 0);
});

test('approved submit_sales_lead signs a webhook and writes one mock CRM lead', async () => {
  app.store.reset();
  const call = await mcpPost(app.url, {
    jsonrpc: '2.0',
    id: 9,
    method: 'tools/call',
    params: {
      name: 'submit_sales_lead',
      arguments: { ...leadArgs, idempotencyKey: 'idem-approved-1' },
    },
  });
  assert.equal(call.response.status, 200);
  const inbox = app.store.snapshot();
  assert.equal(inbox.leads.length, 1);
  assert.equal(inbox.leads[0]?.email, 'alex@contoso.example');
  assert.equal(inbox.deliveries[0]?.hmacVerified, true);
  assert.equal(inbox.deliveries[0]?.idempotencyKey, 'idem-approved-1');
});
