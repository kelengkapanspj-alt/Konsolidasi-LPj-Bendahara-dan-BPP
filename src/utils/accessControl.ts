import type {
  RegisteredUser,
  TreasuryUnit,
  UserApprovalStatus,
  UserSystemRole,
} from '../types/lpj';

export const DEFAULT_ADMIN_EMAIL = 'kelengkapanspj@gmail.com';
export const DEFAULT_ADMIN_NAME = 'Administrator Pengelola LPJ';

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function isValidEmail(email: string): boolean {
  const cleaned = normalizeEmail(email);
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleaned);
}

export function createDefaultAdminUser(): RegisteredUser {
  const now = '2026-11-01T00:00:00.000Z';
  return {
    id: 'user-admin-default',
    email: DEFAULT_ADMIN_EMAIL,
    nama: DEFAULT_ADMIN_NAME,
    role: 'ADMIN',
    assignedUnitId: 'ALL',
    approvalStatus: 'APPROVED',
    registeredAt: now,
    approvedAt: now,
    approvedBy: 'Sistem',
    catatan: 'Admin utama pengelola pendaftaran dan persetujuan email Bendahara & BPP',
  };
}

export function findUserByEmail(
  users: RegisteredUser[] | undefined,
  email: string | null | undefined,
): RegisteredUser | null {
  if (!users || !email) return null;
  const target = normalizeEmail(email);
  if (!target) return null;
  return users.find((u) => normalizeEmail(u.email) === target) ?? null;
}

export function isApprovedAdmin(user: RegisteredUser | null): boolean {
  return Boolean(
    user && user.approvalStatus === 'APPROVED' && user.role === 'ADMIN',
  );
}

/**
 * Only emails with role BENDAHARA or BPP that are APPROVED by Admin
 * can upload/link LPJ documents in Unggah/Tautkan LPJ and Matriks Kelengkapan.
 */
export function canUserUploadAny(user: RegisteredUser | null): boolean {
  if (!user || user.approvalStatus !== 'APPROVED') return false;
  return user.role === 'BENDAHARA' || user.role === 'BPP';
}

export function canUserUploadUnit(
  user: RegisteredUser | null,
  unitId: string,
): boolean {
  if (!canUserUploadAny(user) || !user) return false;
  if (!user.assignedUnitId || user.assignedUnitId === 'ALL') return true;
  return user.assignedUnitId === unitId;
}

export function canUserVerifyUnit(user: RegisteredUser | null): boolean {
  if (!user || user.approvalStatus !== 'APPROVED') return false;
  return user.role === 'ADMIN' || user.role === 'BENDAHARA';
}

export function getPermittedUnitsForUser(
  user: RegisteredUser | null,
  units: TreasuryUnit[],
): TreasuryUnit[] {
  if (!canUserUploadAny(user) || !user) return [];
  if (!user.assignedUnitId || user.assignedUnitId === 'ALL') return units;
  return units.filter((u) => u.id === user.assignedUnitId);
}

export function getRoleLabel(role: UserSystemRole): string {
  switch (role) {
    case 'ADMIN':
      return 'Admin';
    case 'BENDAHARA':
      return 'Bendahara Pengeluaran';
    case 'BPP':
      return 'BPP';
    case 'VIEWER':
      return 'Pemantau (Lihat Saja)';
    default:
      return role;
  }
}

export function getApprovalStatusLabel(status: UserApprovalStatus): string {
  switch (status) {
    case 'APPROVED':
      return 'Disetujui Admin';
    case 'PENDING':
      return 'Menunggu Persetujuan';
    case 'REJECTED':
      return 'Ditolak';
    default:
      return status;
  }
}

export function formatAssignedUnitLabel(
  assignedUnitId: string,
  units: TreasuryUnit[],
): string {
  if (!assignedUnitId || assignedUnitId === 'ALL') {
    return 'Semua Unit (BP + 10 BPP)';
  }
  const found = units.find((u) => u.id === assignedUnitId);
  return found ? `${found.kode} — ${found.namaUnit}` : assignedUnitId;
}

export function normalizeParentRoleLabel(role: unknown): string | null {
  if (typeof role !== 'string') return null;
  const trimmed = role.trim();
  return trimmed.length > 0 ? trimmed : null;
}

export function isParentAdminRole(role: unknown): boolean {
  const normalized = normalizeParentRoleLabel(role)?.toLowerCase();
  if (!normalized) return false;
  return (
    normalized === 'master admin' ||
    normalized === 'master_admin' ||
    normalized === 'masteradmin' ||
    normalized === 'admin' ||
    normalized === 'super admin' ||
    normalized === 'superadmin'
  );
}
