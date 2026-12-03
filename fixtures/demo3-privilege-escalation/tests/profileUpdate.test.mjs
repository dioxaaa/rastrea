import test from 'node:test';
import assert from 'node:assert/strict';
import { handlePatchMyProfile } from '../src/server/routes/profile.ts';
import { resetEmployeesStore } from '../src/db/userRepository.ts';

test('employee can update their displayName and title', () => {
  resetEmployeesStore();
  const res = handlePatchMyProfile({
    user: { id: 'emp-1' },
    body: { displayName: 'Maya L.', title: 'Senior Engineer' },
  });
  assert.equal(res.status, 200);
  assert.equal(res.body.user?.displayName, 'Maya L.');
  assert.equal(res.body.user?.title, 'Senior Engineer');
});
