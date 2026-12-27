import type { AppConfig } from '../config.js';
import { MockCrmAdapter } from './mockAdapter.js';
import { SalesforceSandboxAdapter } from './salesforceAdapter.js';
import type { CrmStore } from './store.js';
import type { CrmAdapter } from './types.js';

export function createCrmAdapter(config: AppConfig, store: CrmStore): CrmAdapter {
  if (config.crmAdapter === 'salesforce') {
    if (!config.salesforce) {
      throw new Error('Salesforce adapter selected without credentials.');
    }
    return new SalesforceSandboxAdapter(config.salesforce, store);
  }
  return new MockCrmAdapter(store);
}
