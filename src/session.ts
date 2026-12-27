import { randomBytes, timingSafeEqual } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';

export const SESSION_COOKIE = 'aperture_session';
const MAX_SESSIONS = 500;
const SESSION_TTL_MS = 12 * 60 * 60 * 1000;

interface SessionRecord {
  id: string;
  createdAt: number;
}

export class SessionStore {
  private readonly sessions = new Map<string, SessionRecord>();

  issue(): string {
    this.evictExpired();
    if (this.sessions.size >= MAX_SESSIONS) {
      const oldest = this.sessions.keys().next().value;
      if (oldest) {
        this.sessions.delete(oldest);
      }
    }
    const id = randomBytes(24).toString('hex');
    this.sessions.set(id, { id, createdAt: Date.now() });
    return id;
  }

  has(id: string | undefined): boolean {
    if (!id) {
      return false;
    }
    this.evictExpired();
    const record = this.sessions.get(id);
    if (!record) {
      return false;
    }
    const left = Buffer.from(record.id);
    const right = Buffer.from(id);
    return left.length === right.length && timingSafeEqual(left, right);
  }

  private evictExpired(): void {
    const cutoff = Date.now() - SESSION_TTL_MS;
    for (const [id, record] of this.sessions) {
      if (record.createdAt < cutoff) {
        this.sessions.delete(id);
      }
    }
  }
}

export function readCookie(request: IncomingMessage, name: string): string | undefined {
  const header = request.headers.cookie;
  if (!header) {
    return undefined;
  }
  for (const part of header.split(';')) {
    const [rawName, ...rest] = part.trim().split('=');
    if (rawName === name) {
      return rest.join('=');
    }
  }
  return undefined;
}

export function sessionIdOf(request: IncomingMessage): string | undefined {
  return readCookie(request, SESSION_COOKIE);
}

export function requestHasSession(request: IncomingMessage, store: SessionStore): boolean {
  return store.has(sessionIdOf(request));
}

function cookieSecure(request: IncomingMessage): boolean {
  const forwarded = request.headers['x-forwarded-proto'];
  if (typeof forwarded === 'string' && forwarded.split(',')[0]?.trim() === 'https') {
    return true;
  }
  return Boolean((request.socket as { encrypted?: boolean }).encrypted);
}

export function ensureSession(
  request: IncomingMessage,
  response: ServerResponse,
  store: SessionStore,
): string {
  const existing = sessionIdOf(request);
  if (store.has(existing) && existing) {
    return existing;
  }
  const id = store.issue();
  const parts = [
    `${SESSION_COOKIE}=${id}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${Math.floor(SESSION_TTL_MS / 1000)}`,
  ];
  if (cookieSecure(request)) {
    parts.push('Secure');
  }
  response.setHeader('Set-Cookie', parts.join('; '));
  return id;
}
