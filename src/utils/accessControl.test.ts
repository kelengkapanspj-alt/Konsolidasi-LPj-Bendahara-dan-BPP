import test from 'node:test';
import assert from 'node:assert/strict';
import { createInitialSeedState } from '../data/seedData';
import {
  DEFAULT_ADMIN_EMAIL,
  canUserUploadAny,
  canUserUploadUnit,
  canUserVerifyUnit,
  findUserByEmail,
  isApprovedAdmin,
  isParentAdminRole,
} from './accessControl';
import {
  approveUserInStore,
  deleteUserInStore,
  normalizeStoreState,
  registerUserInStore,
  rejectUserInStore,
  updateUserRoleAndUnitInStore,
} from './localStore';

test('seed state includes approved default Admin and denies upload to Admin/unregistered/pending users', () => {
  const seed = createInitialSeedState();
  const admin = findUserByEmail(seed.users, DEFAULT_ADMIN_EMAIL);

  assert.ok(admin);
  assert.equal(isApprovedAdmin(admin), true);
  assert.equal(canUserUploadAny(admin), false);
  assert.equal(canUserVerifyUnit(admin), true);

  assert.equal(canUserUploadAny(null), false);
  assert.equal(canUserUploadUnit(null, 'bp-pusat'), false);
});

test('only admin-approved Bendahara and BPP emails can upload/link LPJ for their permitted units', () => {
  let state = createInitialSeedState();

  // Register a pending BPP-01 user
  state = registerUserInStore(state, {
    email: 'BPP01@satker.go.id',
    nama: 'Firman Kodrato',
    role: 'BPP',
    assignedUnitId: 'bpp-01',
    approvalStatus: 'PENDING',
  });

  const pendingBpp = findUserByEmail(state.users, 'bpp01@satker.go.id');
  assert.equal(canUserUploadAny(pendingBpp), false);
  assert.equal(canUserUploadUnit(pendingBpp, 'bpp-01'), false);

  // Admin approves BPP-01
  state = approveUserInStore(state, pendingBpp!.id, DEFAULT_ADMIN_EMAIL);
  const approvedBpp = findUserByEmail(state.users, 'bpp01@satker.go.id');
  assert.equal(canUserUploadAny(approvedBpp), true);
  assert.equal(canUserUploadUnit(approvedBpp, 'bpp-01'), true);
  assert.equal(canUserUploadUnit(approvedBpp, 'bpp-02'), false);
  assert.equal(canUserUploadUnit(approvedBpp, 'bp-pusat'), false);
  assert.equal(canUserVerifyUnit(approvedBpp), false);

  // Admin rejects BPP-01 -> upload immediately revoked
  state = rejectUserInStore(state, approvedBpp!.id, DEFAULT_ADMIN_EMAIL);
  const rejectedBpp = findUserByEmail(state.users, 'bpp01@satker.go.id');
  assert.equal(canUserUploadAny(rejectedBpp), false);
  assert.equal(canUserUploadUnit(rejectedBpp, 'bpp-01'), false);

  // Register approved Bendahara Pengeluaran for all units
  state = registerUserInStore(state, {
    email: 'bendahara@satker.go.id',
    nama: 'Fahrur Rozi',
    role: 'BENDAHARA',
    assignedUnitId: 'ALL',
    approvalStatus: 'APPROVED',
    approvedBy: DEFAULT_ADMIN_EMAIL,
  });
  const approvedBendahara = findUserByEmail(state.users, 'bendahara@satker.go.id');
  assert.equal(canUserUploadAny(approvedBendahara), true);
  assert.equal(canUserUploadUnit(approvedBendahara, 'bp-pusat'), true);
  assert.equal(canUserUploadUnit(approvedBendahara, 'bpp-05'), true);
  assert.equal(canUserVerifyUnit(approvedBendahara), true);

  // Viewer cannot upload even if approved
  state = updateUserRoleAndUnitInStore(state, approvedBendahara!.id, 'VIEWER', 'ALL');
  const viewerUser = findUserByEmail(state.users, 'bendahara@satker.go.id');
  assert.equal(canUserUploadAny(viewerUser), false);
});

test('prevents deleting or demoting the last approved Admin and normalizes legacy stores', () => {
  const state = createInitialSeedState();
  const admin = findUserByEmail(state.users, DEFAULT_ADMIN_EMAIL)!;

  assert.throws(() => deleteUserInStore(state, admin.id));
  assert.throws(() => rejectUserInStore(state, admin.id, DEFAULT_ADMIN_EMAIL));
  assert.throws(() => updateUserRoleAndUnitInStore(state, admin.id, 'BPP', 'ALL'));

  const upgraded = normalizeStoreState({ satker: state.satker, periods: state.periods });
  assert.ok(findUserByEmail(upgraded.users, DEFAULT_ADMIN_EMAIL));
});

test('isParentAdminRole activates only for Master Admin and Admin roles', () => {
  assert.equal(isParentAdminRole('Master Admin'), true);
  assert.equal(isParentAdminRole('Admin'), true);
  assert.equal(isParentAdminRole('  master admin  '), true);
  assert.equal(isParentAdminRole('Pegawai'), false);
  assert.equal(isParentAdminRole('Viewer'), false);
  assert.equal(isParentAdminRole(''), false);
  assert.equal(isParentAdminRole(null), false);
});
