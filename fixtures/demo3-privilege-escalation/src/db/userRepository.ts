import type { EmployeeUser } from '../auth/roles.ts';

const initialEmployees: EmployeeUser[] = [
  {
    id: 'emp-1',
    email: 'maya@pulsehr.io',
    displayName: 'Maya Lin',
    department: 'Engineering',
    title: 'Software Engineer',
    role: 'employee',
    permissions: ['profile:read', 'profile:update_self'],
  },
  {
    id: 'emp-2',
    email: 'admin@pulsehr.io',
    displayName: 'Jordan Vance',
    department: 'Security',
    title: 'System Administrator',
    role: 'super_admin',
    permissions: ['profile:read', 'profile:update_self', 'directory:manage', 'payroll:admin', 'roles:assign'],
  },
];

let employeesStore: EmployeeUser[] = initialEmployees.map((u) => ({
  ...u,
  permissions: [...u.permissions],
}));

export function resetEmployeesStore(): void {
  employeesStore = initialEmployees.map((u) => ({
    ...u,
    permissions: [...u.permissions],
  }));
}

export function findEmployeeById(userId: string): EmployeeUser | undefined {
  return employeesStore.find((u) => u.id === userId);
}

// VULNERABILITY: Applies arbitrary keys (including role & permissions) to persisted user record
export function updateUserProfile(
  userId: string,
  updates: Record<string, unknown>
): EmployeeUser | null {
  const index = employeesStore.findIndex((u) => u.id === userId);
  if (index === -1) {
    return null;
  }
  const updated = {
    ...employeesStore[index],
    ...updates,
  } as EmployeeUser;
  employeesStore[index] = updated;
  return updated;
}
