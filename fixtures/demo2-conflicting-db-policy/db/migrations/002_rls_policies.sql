-- Intended owner-scoped policy for invoice reads
CREATE POLICY invoices_owner_read ON invoices
  FOR SELECT TO authenticated
  USING (
    owner_id = current_setting('app.user_id')
    OR current_setting('app.user_role') = 'billing_admin'
  );

-- VULNERABILITY: Over-permissive policy conflicts with backend ownership checks
CREATE POLICY invoices_shared_org_override ON invoices
  FOR ALL TO authenticated
  USING (true);
