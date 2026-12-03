export type EmployeeRole = 'employee' | 'hr_manager' | 'super_admin';

export interface EmployeeUser {
  id: string;
  email: string;
  displayName: string;
  department: string;
  title: string;
  role: EmployeeRole;
  permissions: string[];
}

export const ROLE_CAPABILITIES: Record<EmployeeRole, string[]> = {
  employee: ['profile:read', 'profile:update_self'],
  hr_manager: ['profile:read', 'profile:update_self', 'directory:manage'],
  super_admin: ['profile:read', 'profile:update_self', 'directory:manage', 'payroll:admin', 'roles:assign'],
};
