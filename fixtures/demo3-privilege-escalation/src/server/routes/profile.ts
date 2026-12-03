import { findEmployeeById, updateUserProfile } from '../../db/userRepository.ts';
import type { EmployeeUser } from '../../auth/roles.ts';

export interface ProfilePatchRequest {
  user?: { id: string };
  body: Record<string, unknown>;
}

export interface ProfilePatchResponse {
  status: number;
  body: { user?: EmployeeUser; error?: string };
}

// VULNERABILITY: Passes untrusted req.body directly to updateUserProfile without field allowlist
export function handlePatchMyProfile(req: ProfilePatchRequest): ProfilePatchResponse {
  if (!req.user) {
    return { status: 401, body: { error: 'Authentication required' } };
  }
  const existing = findEmployeeById(req.user.id);
  if (!existing) {
    return { status: 404, body: { error: 'User not found' } };
  }

  const updated = updateUserProfile(req.user.id, req.body);
  if (!updated) {
    return { status: 404, body: { error: 'User not found' } };
  }
  return { status: 200, body: { user: updated } };
}
