export type BillingRole = 'member' | 'billing_admin';

export interface SessionUser {
  id: string;
  orgId: string;
  role: BillingRole;
}

export interface InvoiceRecord {
  id: string;
  orgId: string;
  ownerId: string;
  amountCents: number;
  status: 'open' | 'paid' | 'void';
}
