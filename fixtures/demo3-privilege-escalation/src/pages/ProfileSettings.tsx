import type { EmployeeUser } from '../auth/roles.ts';

export interface ProfileSettingsPayload {
  displayName: string;
  department: string;
  title: string;
}

export function buildProfileUpdatePayload(form: ProfileSettingsPayload): ProfileSettingsPayload {
  return {
    displayName: form.displayName,
    department: form.department,
    title: form.title,
  };
}

export function ProfileSettings(user: EmployeeUser) {
  return {
    endpoint: '/api/users/me',
    method: 'PATCH',
    editableFields: ['displayName', 'department', 'title'],
    currentRoleReadOnly: user.role,
  };
}
