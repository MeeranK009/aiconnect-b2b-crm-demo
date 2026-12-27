import type { SalesforceConfig } from '../config.js';
import type { CrmStore } from './store.js';
import type { CrmAdapter, CrmLead, CrmWriteResult, SalesLeadInput } from './types.js';

interface SalesforceCreateResponse {
  id?: string;
  success?: boolean;
  errors?: unknown;
}

/**
 * Optional Salesforce Lead writer. This adapter is typed against the public
 * sObject Lead API and is not live-tested against a real Salesforce org in
 * this repository.
 */
export class SalesforceSandboxAdapter implements CrmAdapter {
  readonly name = 'salesforce';

  constructor(
    private readonly config: SalesforceConfig,
    private readonly store: CrmStore,
    private readonly fetchImpl: typeof fetch = fetch,
  ) {}

  async createLead(input: SalesLeadInput & { idempotencyKey: string }): Promise<CrmWriteResult> {
    const existing = this.store.findByIdempotencyKey(input.idempotencyKey);
    if (existing) {
      return { lead: existing, created: false };
    }

    const [firstName, ...rest] = input.name.trim().split(/\s+/);
    const lastName = rest.join(' ') || firstName || 'Unknown';
    const response = await this.fetchImpl(
      `${this.config.instanceUrl}/services/data/${this.config.apiVersion}/sobjects/Lead`,
      {
        method: 'POST',
        headers: {
          authorization: `Bearer ${this.config.accessToken}`,
          'content-type': 'application/json',
          'Sforce-Duplicate-Rule-Header': 'allowSave=true',
        },
        body: JSON.stringify({
          FirstName: rest.length > 0 ? firstName : undefined,
          LastName: lastName,
          Email: input.email,
          Company: input.company,
          Description: [
            `Product interest: ${input.productInterest}`,
            input.notes,
            `Idempotency-Key: ${input.idempotencyKey}`,
          ]
            .filter(Boolean)
            .join('\n'),
          LeadSource: 'AI Connect B2B demo',
        }),
      },
    );

    const payload = (await response.json().catch(() => ({}))) as SalesforceCreateResponse;
    if (!response.ok || !payload.id) {
      throw new Error(
        `Salesforce Lead create failed with HTTP ${response.status}: ${JSON.stringify(payload)}`,
      );
    }

    return this.store.insertLead(input, this.name, payload.id);
  }

  async listLeads(): Promise<CrmLead[]> {
    return this.store.snapshot().leads;
  }
}
