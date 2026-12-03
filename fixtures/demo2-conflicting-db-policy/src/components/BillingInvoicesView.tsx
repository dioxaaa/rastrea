import type { InvoiceRecord, SessionUser } from '../auth/session.ts';

export function canViewInvoiceInUI(user: SessionUser, invoice: InvoiceRecord): boolean {
  return invoice.ownerId === user.id || user.role === 'billing_admin';
}

export function BillingInvoicesView(user: SessionUser, invoices: InvoiceRecord[]) {
  return {
    heading: 'Tenant Invoices',
    visibleInvoices: invoices.filter((inv) => canViewInvoiceInUI(user, inv)),
  };
}
