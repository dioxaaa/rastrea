# RASTREA Judge Demonstration Script

## Scenario 1: Missing Backend Authorization (`SentinelOps Admin Portal`)
1. Open **Repositories** -> select **SentinelOps Admin Portal (Demo 1)** -> run semantic query `requireRole admin delete user` to inspect Superlinked SIE retrieval across `UserAdminPanel.tsx`, `middleware.ts`, and `adminUsers.ts`.
2. Click **Audit Repository** to launch **InvestigationAgent**. Observe the 4-step plan and tool executions (`find_api_routes`, `semantic_search`, `build_authorization_graph`, `analyze_access_consistency`, `generate_repair_plan`, `generate_patch`).
3. Open **Authorization Graph** to inspect the dashed red `MISSING_BACKEND_ENFORCEMENT` edge between `UserAdminPanel` and `DELETE /api/admin/users/:id`.
4. Open **Repair Center** -> review the diff adding `requireRole(['admin'])` and the 403 regression test -> click **Approve Patch** -> click **Apply in Isolated Workspace & Run Tests**.
5. Open **Verification** to confirm `node --test` exited `0` with all tests passing (including the new non-admin 403 assertion), while the original fixture directory remains unmodified.

## Scenario 2: Conflicting Database Policy (`VaultLedger Billing Service`)
1. Launch an investigation on **VaultLedger Billing Service (Demo 2)**.
2. Inspect **Findings** to see the SQL parser evidence showing `invoices_shared_org_override` (`FOR ALL TO authenticated USING (true)`) contradicting `handleGetInvoiceById` ownership enforcement.
3. Approve and verify the isolated patch replacing `USING (true)` with `org_id` + `owner_id` / `billing_admin` isolation and adding the RLS denial test.

## Scenario 3: Self-Service Privilege Escalation (`PulseHR Employee Directory`)
1. Launch an investigation on **PulseHR Employee Directory (Demo 3)**.
2. Inspect the `UNSANITIZED_PRIVILEGE_MUTATION` edge in **Authorization Graph** linking `PATCH /api/users/me` (`req.body`) to `updateUserProfile` object spread.
3. Approve and verify the allowlist + protected-field rejection patch and regression test proving an ordinary employee cannot escalate to `super_admin`.

## Safety & Benchmark Verification
1. Open **Audit Logs** -> click **Test Safety Probe (push_branch)** to verify `PermissionGuard` blocks prohibited operations and logs them immutably.
2. Open **Overview** -> click **Run 3-Fixture Benchmark** to view live measured precision, recall, evidence accuracy, and verification rates.
