import { randomUUID } from 'node:crypto';
import type { CrmLead, DeliveryLogEntry, SalesLeadInput } from './types.js';

const MAX_LEADS = 100;
const MAX_DELIVERIES = 200;

export class CrmStore {
  private readonly leads: CrmLead[] = [];
  private readonly deliveries: DeliveryLogEntry[] = [];
  private readonly byIdempotency = new Map<string, CrmLead>();
  private readonly listeners = new Set<() => void>();

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  snapshot(): { leads: CrmLead[]; deliveries: DeliveryLogEntry[] } {
    return {
      leads: [...this.leads],
      deliveries: [...this.deliveries],
    };
  }

  findByIdempotencyKey(key: string): CrmLead | undefined {
    return this.byIdempotency.get(key);
  }

  insertLead(
    input: SalesLeadInput & { idempotencyKey: string },
    adapter: string,
    externalId?: string,
  ): { lead: CrmLead; created: boolean } {
    const existing = this.byIdempotency.get(input.idempotencyKey);
    if (existing) {
      return { lead: existing, created: false };
    }
    if (this.leads.length >= MAX_LEADS) {
      throw new Error('The mock CRM inbox is full.');
    }
    const lead: CrmLead = {
      id: `lead_${randomUUID()}`,
      name: input.name,
      email: input.email,
      company: input.company,
      productInterest: input.productInterest,
      notes: input.notes,
      idempotencyKey: input.idempotencyKey,
      source: 'aiconnect-b2b-demo',
      receivedAt: new Date().toISOString(),
      adapter,
      ...(externalId ? { externalId } : {}),
    };
    this.leads.unshift(lead);
    this.byIdempotency.set(input.idempotencyKey, lead);
    this.emit();
    return { lead, created: true };
  }

  recordDelivery(entry: Omit<DeliveryLogEntry, 'id' | 'at'>): DeliveryLogEntry {
    const recorded: DeliveryLogEntry = {
      id: `dlv_${randomUUID()}`,
      at: new Date().toISOString(),
      ...entry,
    };
    this.deliveries.unshift(recorded);
    if (this.deliveries.length > MAX_DELIVERIES) {
      this.deliveries.length = MAX_DELIVERIES;
    }
    this.emit();
    return recorded;
  }

  reset(): void {
    this.leads.length = 0;
    this.deliveries.length = 0;
    this.byIdempotency.clear();
    this.emit();
  }

  private emit(): void {
    for (const listener of this.listeners) {
      listener();
    }
  }
}
