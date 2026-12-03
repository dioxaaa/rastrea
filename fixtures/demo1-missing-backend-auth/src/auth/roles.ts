export type Role = 'viewer' | 'operator' | 'admin';

export interface RoleDefinition {
  role: Role;
  permissions: string[];
}

export const ROLE_DEFINITIONS: Record<Role, RoleDefinition> = {
  viewer: {
    role: 'viewer',
    permissions: ['users:read'],
  },
  operator: {
    role: 'operator',
    permissions: ['users:read', 'incidents:ack'],
  },
  admin: {
    role: 'admin',
    permissions: ['users:read', 'users:delete', 'users:suspend', 'audit:export'],
  },
};

export function hasPermission(role: Role, permission: string): boolean {
  return ROLE_DEFINITIONS[role]?.permissions.includes(permission) ?? false;
}
