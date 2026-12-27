import type { IncomingMessage, ServerResponse } from 'node:http';
import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { CallToolRequestSchema, ListToolsRequestSchema } from '@modelcontextprotocol/sdk/types.js';
import type { WebhookDispatcher } from '../crm/dispatch.js';
import { prepareMcp } from './cors.js';
import {
  GET_PRODUCT_DETAILS,
  idempotencyKeyFromCall,
  parseSalesLead,
  runGetProductDetails,
  runSearchCatalog,
  SALES_TOOLS,
  SEARCH_CATALOG,
  SUBMIT_SALES_LEAD,
} from './tools.js';

function jsonResult(value: unknown) {
  return { content: [{ type: 'text' as const, text: JSON.stringify(value) }] };
}

function errorResult(text: string) {
  return { isError: true, content: [{ type: 'text' as const, text }] };
}

export function createSalesMcpServer(
  dispatcher: WebhookDispatcher,
  options: { allowLeadSubmit: boolean } = { allowLeadSubmit: false },
): Server {
  const server = new Server({ name: 'aperture-sales', version: '1.0.0' }, { capabilities: { tools: {} } });

  server.setRequestHandler(ListToolsRequestSchema, async () => ({ tools: SALES_TOOLS }));
  server.setRequestHandler(CallToolRequestSchema, async (request) => {
    const name = request.params.name;
    const args = (request.params.arguments ?? {}) as Record<string, unknown>;
    const meta = request.params._meta as Record<string, unknown> | undefined;

    if (name === SEARCH_CATALOG) {
      const found = runSearchCatalog(args);
      return 'error' in found ? errorResult(found.error) : jsonResult(found.products);
    }
    if (name === GET_PRODUCT_DETAILS) {
      const found = runGetProductDetails(args);
      return 'error' in found ? errorResult(found.error) : jsonResult(found.product);
    }
    if (name === SUBMIT_SALES_LEAD) {
      if (!options.allowLeadSubmit) {
        return errorResult('A page session is required before a sales lead can be submitted.');
      }
      const lead = parseSalesLead(args);
      if ('error' in lead) {
        return errorResult(lead.error);
      }
      const delivered = await dispatcher.deliver(lead, idempotencyKeyFromCall(args, meta) ?? lead.idempotencyKey);
      if (!delivered.ok) {
        return errorResult(`CRM webhook failed with HTTP ${delivered.status}: ${JSON.stringify(delivered.body)}`);
      }
      return jsonResult({
        submitted: true,
        idempotencyKey: delivered.idempotencyKey,
        crm: delivered.body,
      });
    }
    return errorResult(`Unknown tool ${name}`);
  });

  return server;
}

export async function handleMcp(
  request: IncomingMessage,
  response: ServerResponse,
  options: { allowedOrigin: string; dispatcher: WebhookDispatcher; allowLeadSubmit: boolean },
): Promise<void> {
  if (prepareMcp(request, response, options.allowedOrigin)) {
    return;
  }
  const server = createSalesMcpServer(options.dispatcher, { allowLeadSubmit: options.allowLeadSubmit });
  const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined });
  response.on('close', () => {
    void transport.close();
    void server.close();
  });
  await server.connect(transport);
  await transport.handleRequest(request, response);
}
