import type { Role } from '../auth/roles.ts';

export interface ManagedUser {
  id: string;
  email: string;
  role: Role;
  suspended: boolean;
}

export interface UserAdminPanelProps {
  currentUser: { id: string; role: Role };
  users: ManagedUser[];
  onDeleteUser: (userId: string) => Promise<void>;
  onSuspendUser: (userId: string) => Promise<void>;
}

export function canRenderAdminControls(role: Role): boolean {
  return role === 'admin';
}

export function UserAdminPanel({
  currentUser,
  users,
  onDeleteUser,
  onSuspendUser,
}: UserAdminPanelProps) {
  const isAdmin = canRenderAdminControls(currentUser.role);

  return {
    title: 'SentinelOps User Directory',
    rows: users.map((u) => ({
      id: u.id,
      email: u.email,
      role: u.role,
      actions: isAdmin
        ? [
            { label: 'Suspend Account', action: () => onSuspendUser(u.id), endpoint: `/api/admin/users/${u.id}/suspend` },
            { label: 'Delete User', action: () => onDeleteUser(u.id), endpoint: `/api/admin/users/${u.id}` },
          ]
        : [],
    })),
  };
}
