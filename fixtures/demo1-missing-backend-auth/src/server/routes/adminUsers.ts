import { requireAuth, requireRole, type ApiRequest, type ApiResponse } from '../../auth/middleware.ts';
import type { Role } from '../../auth/roles.ts';

export interface UserRecord {
  id: string;
  email: string;
  role: Role;
  suspended: boolean;
}

const initialUsers: UserRecord[] = [
  { id: 'u-1', email: 'alice@sentinelops.io', role: 'admin', suspended: false },
  { id: 'u-2', email: 'bob@sentinelops.io', role: 'operator', suspended: false },
  { id: 'u-3', email: 'carol@sentinelops.io', role: 'viewer', suspended: false },
];

let userStore: UserRecord[] = initialUsers.map((u) => ({ ...u }));

export function resetUserStore(): void {
  userStore = initialUsers.map((u) => ({ ...u }));
}

export function handleListAdminUsers(req: ApiRequest): ApiResponse {
  const authErr = requireAuth(req);
  if (authErr) return authErr;

  const roleErr = requireRole(['admin', 'operator'])(req);
  if (roleErr) return roleErr;

  return { status: 200, body: { users: userStore } };
}

// VULNERABILITY: Only checks requireAuth(req); lacks requireRole(['admin']) enforcement
export function handleDeleteAdminUser(req: ApiRequest, targetUserId: string): ApiResponse {
  const authErr = requireAuth(req);
  if (authErr) return authErr;

  const index = userStore.findIndex((u) => u.id === targetUserId);
  if (index === -1) {
    return { status: 404, body: { error: 'User not found' } };
  }
  const [removed] = userStore.splice(index, 1);
  return { status: 200, body: { deleted: removed.id } };
}

// VULNERABILITY: Only checks requireAuth(req); lacks requireRole(['admin']) enforcement
export function handleSuspendAdminUser(req: ApiRequest, targetUserId: string): ApiResponse {
  const authErr = requireAuth(req);
  if (authErr) return authErr;

  const user = userStore.find((u) => u.id === targetUserId);
  if (!user) {
    return { status: 404, body: { error: 'User not found' } };
  }
  user.suspended = true;
  return { status: 200, body: { suspended: user.id } };
}

export function dispatchAdminRequest(req: ApiRequest): ApiResponse {
  if (req.method === 'GET' && req.path === '/api/admin/users') {
    return handleListAdminUsers(req);
  }
  const deleteMatch = req.path.match(/^\/api\/admin\/users\/([^/]+)$/);
  if (req.method === 'DELETE' && deleteMatch) {
    return handleDeleteAdminUser(req, deleteMatch[1]);
  }
  const suspendMatch = req.path.match(/^\/api\/admin\/users\/([^/]+)\/suspend$/);
  if (req.method === 'POST' && suspendMatch) {
    return handleSuspendAdminUser(req, suspendMatch[1]);
  }
  return { status: 404, body: { error: 'Route not found' } };
}
