import type { IncomingMessage, ServerResponse } from 'node:http';

// Matches the TensorPass AI Connect web-components example: a browser on another
// origin is allowed only when ALLOWED_ORIGIN names it, the preflight echoes the
// headers the client asked for, and mcp-session-id is exposed.

const PREFLIGHT_MAX_AGE_SECONDS = '600';
export const MCP_EXPOSE_HEADERS = 'mcp-session-id';

function allowList(allowed: string): string[] {
  return allowed
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);
}

function hostOf(origin: string): string | null {
  try {
    return new URL(origin).host;
  } catch {
    return null;
  }
}

function ownOrigin(request: IncomingMessage, origin: string): boolean {
  const host = request.headers.host;
  return (
    request.headers['sec-fetch-site'] === 'same-origin' ||
    (typeof host === 'string' && hostOf(origin) === host)
  );
}

export function originAllowed(origin: string, allowed: string): boolean {
  const list = allowList(allowed);
  return list.includes('*') || list.includes(origin);
}

export function corsHeaders(options: {
  origin: string | undefined;
  allowed: string;
  requestedHeaders?: string | string[];
}): Record<string, string> {
  const { origin, allowed, requestedHeaders } = options;
  if (!origin || !originAllowed(origin, allowed)) {
    return {};
  }
  const anyOrigin = allowList(allowed).includes('*');
  const headersValue = Array.isArray(requestedHeaders) ? requestedHeaders.join(',') : requestedHeaders;
  return {
    'Access-Control-Allow-Origin': anyOrigin ? '*' : origin,
    ...(anyOrigin ? {} : { Vary: 'Origin' }),
    'Access-Control-Allow-Methods': 'POST',
    ...(headersValue ? { 'Access-Control-Allow-Headers': headersValue } : {}),
    'Access-Control-Max-Age': PREFLIGHT_MAX_AGE_SECONDS,
    'Access-Control-Expose-Headers': MCP_EXPOSE_HEADERS,
  };
}

export function prepareMcp(
  request: IncomingMessage,
  response: ServerResponse,
  allowed: string,
): boolean {
  const origin = typeof request.headers.origin === 'string' ? request.headers.origin : undefined;
  if (origin && !ownOrigin(request, origin) && !originAllowed(origin, allowed)) {
    response.writeHead(403).end();
    return true;
  }
  const requestedHeaders = request.headers['access-control-request-headers'];
  const headers = corsHeaders({ origin, allowed, requestedHeaders });
  if (request.method === 'OPTIONS') {
    response.writeHead(204, headers).end();
    return true;
  }
  if (request.method !== 'POST') {
    response.writeHead(405, { Allow: 'POST, OPTIONS', ...headers }).end();
    return true;
  }
  for (const [name, value] of Object.entries(headers)) {
    response.setHeader(name, value);
  }
  return false;
}
