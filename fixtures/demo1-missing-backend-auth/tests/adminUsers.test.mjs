import test from 'node:test';
import assert from 'node:assert/strict';
import { dispatchAdminRequest, resetUserStore } from '../src/server/routes/adminUsers.ts';

test('unauthenticated request is rejected with 401', () => {
  resetUserStore();
  const res = dispatchAdminRequest({
    method: 'DELETE',
    path: '/api/admin/users/u-3',
    headers: {},
  });
  assert.equal(res.status, 401);
});

test('admin user can list and delete users', () => {
  resetUserStore();
  const listRes = dispatchAdminRequest({
    method: 'GET',
    path: '/api/admin/users',
    headers: { authorization: 'Bearer tok-admin-01' },
  });
  assert.equal(listRes.status, 200);

  const delRes = dispatchAdminRequest({
    method: 'DELETE',
    path: '/api/admin/users/u-3',
    headers: { authorization: 'Bearer tok-admin-01' },
  });
  assert.equal(delRes.status, 200);
});
