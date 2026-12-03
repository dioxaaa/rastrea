import type { InvoiceRecord, SessionUser } from '../../auth/session.ts';

const INVOICES: InvoiceRecord[] = [
  { id: 'inv-101', orgId: 'org-alpha', ownerId: 'user-alice', amountCents: 42000, status: 'open' },
  { id: 'inv-202', orgId: 'org-beta', ownerId: 'user-bob', amountCents: 99000, status: 'paid' },
];

export function handleGetInvoiceById(
  user: SessionUser,
  invoiceId: string
): { status: number; body: Record<string, unknown> } {
  const invoice = INVOICES.find((inv) => inv.id === invoiceId);
  if (!invoice) {
    return { status: 404, body: { error: 'Invoice not found' } };
  }

  // Backend enforces strict ownership or billing_admin role
  if (invoice.ownerId !== user.id && user.role !== 'billing_admin') {
    return { status: 403, body: { error: 'Forbidden: invoice belongs to another owner' } };
  }

  return { status: 200, body: { invoice } };
}
