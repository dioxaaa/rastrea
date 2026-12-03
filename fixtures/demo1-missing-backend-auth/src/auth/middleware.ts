import type { Role } from './roles.ts';

export interface AuthenticatedUser {
  id: string;
  email: string;
  role: Role;
}

export interface ApiRequest {
  method: string;
  path: string;
  headers: Record<string, string | undefined>;
  body?: Record<string, unknown>;
  user?: AuthenticatedUser;
}

export interface ApiResponse {
  status: number;
  body: Record<string, unknown>;
}

const VALID_TOKENS: Record<string, AuthenticatedUser> = {
  'tok-admin-01': { id: 'u-1', email: 'alice@sentinelops.io', role: 'admin' },
  'tok-operator-02': { id: 'u-2', email: 'bob@sentinelops.io', role: 'operator' },
  'tok-viewer-03': { id: 'u-3', email: 'carol@sentinelops.io', role: 'viewer' },
};

export function requireAuth(req: ApiRequest): ApiResponse | null {
  const authHeader = req.headers.authorization || '';
  const token = authHeader.replace(/^Bearer\s+/i, '').trim();
  const user = VALID_TOKENS[token];
  if (!user) {
    return { status: 401, body: { error: 'Authentication required' } };
  }
  req.user = user;
  return null;
}

export function requireRole(allowedRoles: Role[]) {
  return (req: ApiRequest): ApiResponse | null => {
    if (!req.user) {
      return { status: 401, body: { error: 'Authentication required' } };
    }
    if (!allowedRoles.includes(req.user.role)) {
      return {
        status: 403,
        body: { error: `Forbidden: requires role in [${allowedRoles.join(', ')}]` },
      };
    }
    return null;
  };
}
