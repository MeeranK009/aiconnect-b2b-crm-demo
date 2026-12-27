import { randomUUID } from 'node:crypto';
import { IDEMPOTENCY_HEADER, SIGNATURE_HEADER, TIMESTAMP_HEADER, signWebhook } from './hmac.js';
import type { SalesLeadInput } from './types.js';

export interface DispatchResult {
  ok: boolean;
  status: number;
  body: unknown;
  idempotencyKey: string;
}

export interface LastSignedDelivery {
  url: string;
  body: string;
  timestamp: string;
  signature: string;
  idempotencyKey: string;
}

export class WebhookDispatcher {
  lastDelivery: LastSignedDelivery | undefined;

  constructor(
    private readonly secret: string,
    private readonly webhookUrl: () => string,
  ) {}

  async deliver(lead: SalesLeadInput, idempotencyKey = lead.idempotencyKey ?? randomUUID()): Promise<DispatchResult> {
    const body = JSON.stringify({
      name: lead.name,
      email: lead.email,
      company: lead.company,
      productInterest: lead.productInterest,
      notes: lead.notes,
    });
    const signed = signWebhook(this.secret, body, idempotencyKey);
    const url = this.webhookUrl();
    this.lastDelivery = { url, ...signed };
    return this.post(this.lastDelivery);
  }

  async redeliverLast(): Promise<DispatchResult> {
    if (!this.lastDelivery) {
      throw new Error('No signed webhook has been delivered yet.');
    }
    return this.post(this.lastDelivery);
  }

  private async post(delivery: LastSignedDelivery): Promise<DispatchResult> {
    const response = await fetch(delivery.url, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        [SIGNATURE_HEADER]: delivery.signature,
        [TIMESTAMP_HEADER]: delivery.timestamp,
        [IDEMPOTENCY_HEADER]: delivery.idempotencyKey,
      },
      body: delivery.body,
    });
    const text = await response.text();
    let parsed: unknown = text;
    try {
      parsed = JSON.parse(text) as unknown;
    } catch {
      parsed = text;
    }
    return {
      ok: response.ok,
      status: response.status,
      body: parsed,
      idempotencyKey: delivery.idempotencyKey,
    };
  }
}
