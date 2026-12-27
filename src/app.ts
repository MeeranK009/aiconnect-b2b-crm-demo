import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize, relative } from 'node:path';
import { CATALOG } from './catalog.js';
import type { AppConfig } from './config.js';
import { createCrmAdapter } from './crm/adapter.js';
import { WebhookDispatcher } from './crm/dispatch.js';
import { CrmStore } from './crm/store.js';
import { handleCrmWebhook } from './crm/webhook.js';
import { serveDiscovery } from './mcp/discovery.js';
import { handleMcp } from './mcp/server.js';
import { ensureSession, requestHasSession, SessionStore } from './session.js';

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.json': 'application/json; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.ico': 'image/x-icon',
};

export interface AppRuntime {
  config: AppConfig;
  store: CrmStore;
  dispatcher: WebhookDispatcher;
  server: Server;
  publicDir: string;
  url: string;
}

function json(response: ServerResponse, status: number, body: unknown): void {
  response.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
  });
  response.end(`${JSON.stringify(body)}\n`);
}

async function serveStatic(
  request: IncomingMessage,
  response: ServerResponse,
  publicDir: string,
  pathname: string,
): Promise<void> {
  const relativePath = pathname === '/' ? '/index.html' : pathname;
  const resolved = normalize(join(publicDir, relativePath));
  if (relative(publicDir, resolved).startsWith('..')) {
    response.writeHead(403).end();
    return;
  }
  try {
    const body = await readFile(resolved);
    response.writeHead(200, { 'content-type': MIME[extname(resolved)] ?? 'application/octet-stream' });
    if (request.method === 'HEAD') {
      response.end();
    } else {
      response.end(body);
    }
  } catch {
    response.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' }).end('Not found');
  }
}

function injectSiteKey(html: string, siteKey: string | undefined): string {
  if (!siteKey) {
    return html;
  }
  return html.replace('data-site-key=""', `data-site-key="${siteKey.replace(/"/g, '')}"`);
}

export function createApp(options: { config: AppConfig; publicDir: string; store?: CrmStore }): AppRuntime {
  const store = options.store ?? new CrmStore();
  const sessions = new SessionStore();
  const adapter = createCrmAdapter(options.config, store);
  const runtime: AppRuntime = {
    config: options.config,
    store,
    dispatcher: undefined as unknown as WebhookDispatcher,
    server: undefined as unknown as Server,
    publicDir: options.publicDir,
    url: `http://${options.config.host}:${options.config.port}`,
  };

  runtime.dispatcher = new WebhookDispatcher(options.config.webhookSecret, () => {
    return options.config.crmWebhookUrl ?? `${runtime.url}/api/crm/webhook`;
  });

  const sseClients = new Set<ServerResponse>();
  store.subscribe(() => {
    const payload = `data: ${JSON.stringify({ type: 'crm' })}\n\n`;
    for (const client of sseClients) {
      client.write(payload);
    }
  });

  runtime.server = createServer((request, response) => {
    void handle(request, response).catch((error: unknown) => {
      console.error(error);
      if (!response.headersSent) {
        json(response, 500, { error: 'internal_error' });
      }
    });
  });

  async function handle(request: IncomingMessage, response: ServerResponse): Promise<void> {
    const host = request.headers.host ?? `${options.config.host}:${options.config.port}`;
    const url = new URL(request.url ?? '/', `http://${host}`);
    const { pathname } = url;

    if (serveDiscovery(request, response, pathname, options.config.port || 8787)) {
      return;
    }

    if (pathname === '/api/mcp') {
      await handleMcp(request, response, {
        allowedOrigin: options.config.allowedOrigin,
        dispatcher: runtime.dispatcher,
        allowLeadSubmit: requestHasSession(request, sessions),
      });
      return;
    }

    if (pathname === '/api/crm/webhook') {
      await handleCrmWebhook(request, response, { config: options.config, store, adapter });
      return;
    }

    if (pathname === '/api/health') {
      json(response, 200, {
        ok: true,
        adapter: adapter.name,
        leads: store.snapshot().leads.length,
      });
      return;
    }

    if (pathname === '/api/catalog') {
      json(response, 200, { products: CATALOG });
      return;
    }

    if (pathname === '/api/crm/inbox') {
      if (!requestHasSession(request, sessions)) {
        json(response, 401, { error: 'unauthorized' });
        return;
      }
      json(response, 200, store.snapshot());
      return;
    }

    if (pathname === '/api/crm/events') {
      if (!requestHasSession(request, sessions)) {
        json(response, 401, { error: 'unauthorized' });
        return;
      }
      response.writeHead(200, {
        'content-type': 'text/event-stream; charset=utf-8',
        'cache-control': 'no-cache',
        connection: 'keep-alive',
      });
      response.write(`data: ${JSON.stringify({ type: 'hello' })}\n\n`);
      sseClients.add(response);
      request.on('close', () => {
        sseClients.delete(response);
      });
      return;
    }

    if (pathname === '/api/demo/redeliver' && request.method === 'POST') {
      if (!requestHasSession(request, sessions)) {
        json(response, 401, { error: 'unauthorized' });
        return;
      }
      try {
        const result = await runtime.dispatcher.redeliverLast();
        json(response, 200, result);
      } catch (error) {
        json(response, 409, {
          error: error instanceof Error ? error.message : 'No delivery to replay.',
        });
      }
      return;
    }

    if (pathname === '/api/config') {
      json(response, 200, {
        adapter: adapter.name,
        approval: 'ask',
        mcp: '/api/mcp',
        siteKeyConfigured: Boolean(options.config.tensorpassSiteKey),
      });
      return;
    }

    if (request.method !== 'GET' && request.method !== 'HEAD') {
      json(response, 405, { error: 'Method not allowed' });
      return;
    }

    if (pathname === '/' || pathname === '/index.html') {
      const html = await readFile(join(options.publicDir, 'index.html'), 'utf8');
      ensureSession(request, response, sessions);
      response.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
      response.end(injectSiteKey(html, options.config.tensorpassSiteKey));
      return;
    }

    await serveStatic(request, response, options.publicDir, pathname);
  }

  return runtime;
}

export async function listenApp(runtime: AppRuntime): Promise<AppRuntime> {
  await new Promise<void>((resolve, reject) => {
    runtime.server.once('error', reject);
    runtime.server.listen(runtime.config.port, runtime.config.host, () => resolve());
  });
  const address = runtime.server.address();
  if (address && typeof address === 'object') {
    runtime.url = `http://${runtime.config.host}:${address.port}`;
    runtime.config.port = address.port;
  }
  return runtime;
}

export async function closeApp(runtime: AppRuntime): Promise<void> {
  runtime.server.closeAllConnections?.();
  await new Promise<void>((resolve, reject) => {
    runtime.server.close((error) => (error ? reject(error) : resolve()));
  });
}
