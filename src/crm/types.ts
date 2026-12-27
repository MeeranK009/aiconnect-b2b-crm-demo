export interface SalesLeadInput {
  name: string;
  email: string;
  company: string;
  productInterest: string;
  notes: string;
  idempotencyKey?: string;
}

export interface CrmLead {
  id: string;
  name: string;
  email: string;
  company: string;
  productInterest: string;
  notes: string;
  idempotencyKey: string;
  source: string;
  receivedAt: string;
  adapter: string;
  externalId?: string;
}

export type DeliveryStatus =
  | 'accepted'
  | 'deduplicated'
  | 'rejected_signature'
  | 'rejected_timestamp'
  | 'rejected_payload'
  | 'adapter_error';

export interface DeliveryLogEntry {
  id: string;
  at: string;
  idempotencyKey: string | null;
  hmacVerified: boolean;
  hmacReason?: string;
  timestamp: string | null;
  status: DeliveryStatus;
  httpStatus: number;
  leadId?: string;
  detail: string;
}

export interface CrmWriteResult {
  lead: CrmLead;
  created: boolean;
}

export interface CrmAdapter {
  readonly name: string;
  createLead(input: SalesLeadInput & { idempotencyKey: string }): Promise<CrmWriteResult>;
  listLeads(): Promise<CrmLead[]>;
}
