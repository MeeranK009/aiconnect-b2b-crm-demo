import type { CrmStore } from './store.js';
import type { CrmAdapter, CrmLead, CrmWriteResult, SalesLeadInput } from './types.js';

export class MockCrmAdapter implements CrmAdapter {
  readonly name = 'mock';

  constructor(private readonly store: CrmStore) {}

  async createLead(input: SalesLeadInput & { idempotencyKey: string }): Promise<CrmWriteResult> {
    return this.store.insertLead(input, this.name);
  }

  async listLeads(): Promise<CrmLead[]> {
    return this.store.snapshot().leads;
  }
}
