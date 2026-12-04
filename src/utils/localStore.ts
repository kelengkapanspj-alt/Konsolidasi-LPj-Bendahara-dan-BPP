import {
  DEFAULT_DRIVE_DATABASE_FILENAME,
  DEFAULT_DRIVE_FOLDER_ID,
  createEmptyUnitsForPeriod,
  createInitialSeedState,
} from '../data/seedData';
import type {
  AppStoreState,
  DocTypeKey,
  RegisteredUser,
  SatkerConfig,
  UnitFinancialData,
  UploadedDocument,
  UserApprovalStatus,
  UserSystemRole,
} from '../types/lpj';
import {
  createDefaultAdminUser,
  isValidEmail,
  normalizeEmail,
} from './accessControl';
import { extractGoogleDriveFolderId } from './lpjLogic';

export const LOCAL_STORAGE_KEY = 'lpj_konsolidasi_store_v1';
export const LOCAL_SESSION_EMAIL_KEY = 'lpj_konsolidasi_active_email_v1';

const MONTH_NAMES_ID = [
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember',
];

function sanitizeFinancial(
  incoming: Partial<UnitFinancialData>,
  current: UnitFinancialData,
): UnitFinancialData {
  const pick = (key: keyof UnitFinancialData): number => {
    const v = incoming[key];
    if (typeof v === 'number' && Number.isFinite(v) && v >= 0) {
      return Math.round(v);
    }
    return current[key];
  };
  return {
    saldoAwal: pick('saldoAwal'),
    penerimaanUP: pick('penerimaanUP'),
    penerimaanGUTU: pick('penerimaanGUTU'),
    penerimaanLS: pick('penerimaanLS'),
    pengeluaranUPGU: pick('pengeluaranUPGU'),
    pengeluaranLS: pick('pengeluaranLS'),
    pungutanPajak: pick('pungutanPajak'),
    setoranPajak: pick('setoranPajak'),
    kasTunai: pick('kasTunai'),
    kasBank: pick('kasBank'),
    saldoRekeningKoran: pick('saldoRekeningKoran'),
    saldoUP: pick('saldoUP'),
  };
}

function sanitizeUserRole(raw: unknown): UserSystemRole {
  if (raw === 'ADMIN' || raw === 'BENDAHARA' || raw === 'BPP' || raw === 'VIEWER') {
    return raw;
  }
  return 'BPP';
}

function sanitizeApprovalStatus(raw: unknown): UserApprovalStatus {
  if (raw === 'APPROVED' || raw === 'PENDING' || raw === 'REJECTED') {
    return raw;
  }
  return 'PENDING';
}

function normalizeUsersList(rawUsers: unknown): RegisteredUser[] {
  const defaultAdmin = createDefaultAdminUser();
  if (!Array.isArray(rawUsers) || rawUsers.length === 0) {
    return [defaultAdmin];
  }

  const seenEmails = new Set<string>();
  const cleaned: RegisteredUser[] = [];

  for (const item of rawUsers) {
    if (!item || typeof item !== 'object') continue;
    const candidate = item as Partial<RegisteredUser>;
    const email = normalizeEmail(typeof candidate.email === 'string' ? candidate.email : '');
    if (!isValidEmail(email) || seenEmails.has(email)) continue;
    seenEmails.add(email);

    cleaned.push({
      id:
        typeof candidate.id === 'string' && candidate.id.trim()
          ? candidate.id.trim()
          : `usr-${Math.random().toString(36).slice(2, 9)}`,
      email,
      nama:
        typeof candidate.nama === 'string' && candidate.nama.trim()
          ? candidate.nama.trim()
          : email.split('@')[0],
      nip: typeof candidate.nip === 'string' ? candidate.nip.trim() : undefined,
      role: sanitizeUserRole(candidate.role),
      assignedUnitId:
        typeof candidate.assignedUnitId === 'string' && candidate.assignedUnitId.trim()
          ? candidate.assignedUnitId.trim()
          : 'ALL',
      approvalStatus: sanitizeApprovalStatus(candidate.approvalStatus),
      registeredAt:
        typeof candidate.registeredAt === 'string' && candidate.registeredAt
          ? candidate.registeredAt
          : new Date().toISOString(),
      approvedAt:
        typeof candidate.approvedAt === 'string' ? candidate.approvedAt : undefined,
      approvedBy:
        typeof candidate.approvedBy === 'string' ? candidate.approvedBy : undefined,
      catatan:
        typeof candidate.catatan === 'string' ? candidate.catatan.trim() : undefined,
    });
  }

  if (cleaned.length === 0) {
    return [defaultAdmin];
  }

  const hasApprovedAdmin = cleaned.some(
    (u) => u.role === 'ADMIN' && u.approvalStatus === 'APPROVED',
  );
  if (!hasApprovedAdmin) {
    const existingDefaultIdx = cleaned.findIndex(
      (u) => u.email === defaultAdmin.email,
    );
    if (existingDefaultIdx >= 0) {
      cleaned[existingDefaultIdx] = {
        ...cleaned[existingDefaultIdx],
        role: 'ADMIN',
        approvalStatus: 'APPROVED',
        approvedBy: cleaned[existingDefaultIdx].approvedBy ?? 'Sistem',
        approvedAt:
          cleaned[existingDefaultIdx].approvedAt ?? new Date().toISOString(),
      };
    } else {
      cleaned.unshift(defaultAdmin);
    }
  }

  return cleaned;
}

export function normalizeStoreState(raw: unknown): AppStoreState {
  const fallback = createInitialSeedState();
  if (!raw || typeof raw !== 'object') {
    return fallback;
  }
  const parsed = raw as Partial<AppStoreState>;
  const folderId =
    extractGoogleDriveFolderId(parsed.driveDatabase?.folderId ?? '') ??
    extractGoogleDriveFolderId(parsed.satker?.driveFolderId ?? '') ??
    DEFAULT_DRIVE_FOLDER_ID;

  const rawSatkerName = (parsed.satker?.namaSatker ?? '').trim();
  const normalizedSatkerName =
    !rawSatkerName ||
    rawSatkerName.toLowerCase() === 'pangkalan psdkp batam' ||
    rawSatkerName.toLowerCase() ===
      'balai besar pengelolaan keuangan & layanan operasional'
      ? fallback.satker.namaSatker
      : rawSatkerName;

  const normalizedSatker = {
    ...fallback.satker,
    ...(parsed.satker ?? {}),
    namaSatker: normalizedSatkerName,
    driveFolderId: folderId,
  };

  return {
    satker: normalizedSatker,
    periods:
      Array.isArray(parsed.periods) && parsed.periods.length > 0
        ? parsed.periods
        : fallback.periods,
    driveDatabase: {
      folderId,
      databaseFileName:
        parsed.driveDatabase?.databaseFileName || DEFAULT_DRIVE_DATABASE_FILENAME,
      databaseFileId: parsed.driveDatabase?.databaseFileId,
      lastSyncedAt: parsed.driveDatabase?.lastSyncedAt,
      spreadsheetId: parsed.driveDatabase?.spreadsheetId,
      spreadsheetName: parsed.driveDatabase?.spreadsheetName,
      spreadsheetUrl: parsed.driveDatabase?.spreadsheetUrl,
      lastSheetSyncedAt: parsed.driveDatabase?.lastSheetSyncedAt,
    },
    users: normalizeUsersList(parsed.users),
    adminAccessCode:
      typeof parsed.adminAccessCode === 'string' && parsed.adminAccessCode.trim()
        ? parsed.adminAccessCode.trim()
        : normalizedSatker.kodeSatker || fallback.satker.kodeSatker,
  };
}

export function loadLocalStore(): AppStoreState {
  if (typeof window === 'undefined' || !window.localStorage) {
    return createInitialSeedState();
  }
  try {
    const raw = window.localStorage.getItem(LOCAL_STORAGE_KEY);
    if (!raw) {
      const seed = createInitialSeedState();
      saveLocalStore(seed);
      return seed;
    }
    const parsed = JSON.parse(raw) as unknown;
    return normalizeStoreState(parsed);
  } catch {
    const seed = createInitialSeedState();
    saveLocalStore(seed);
    return seed;
  }
}

export function saveLocalStore(state: AppStoreState): AppStoreState {
  const normalized = normalizeStoreState(state);
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      window.localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(normalized));
    } catch {
      // Ignore quota exceeded errors gracefully; state still lives in React state
    }
  }
  return normalized;
}

export function createPeriodInStore(
  state: AppStoreState,
  bulan: number,
  tahun: number,
): AppStoreState {
  if (
    !Number.isInteger(bulan) ||
    bulan < 1 ||
    bulan > 12 ||
    !Number.isInteger(tahun) ||
    tahun < 2020 ||
    tahun > 2100
  ) {
    throw new Error('Bulan atau tahun periode tidak valid.');
  }

  const id = `${tahun}-${String(bulan).padStart(2, '0')}`;
  if (state.periods.some((p) => p.id === id)) {
    throw new Error(`Periode ${MONTH_NAMES_ID[bulan - 1]} ${tahun} sudah tersedia.`);
  }

  const newPeriod = {
    id,
    label: `${MONTH_NAMES_ID[bulan - 1]} ${tahun}`,
    bulan,
    tahun,
    units: createEmptyUnitsForPeriod(state.periods[0]?.units),
  };

  return {
    ...state,
    periods: [newPeriod, ...state.periods].sort((a, b) => b.id.localeCompare(a.id)),
  };
}

export function upsertDocumentInStore(
  state: AppStoreState,
  params: {
    periodId: string;
    unitId: string;
    doc: UploadedDocument;
    financial?: Partial<UnitFinancialData>;
    catatan?: string;
  },
): { nextState: AppStoreState; replacedStoredName?: string } {
  let replacedStoredName: string | undefined;
  let foundPeriod = false;
  let foundUnit = false;

  const nextPeriods = state.periods.map((period) => {
    if (period.id !== params.periodId) return period;
    foundPeriod = true;

    const nextUnits = period.units.map((unit) => {
      if (unit.id !== params.unitId) return unit;
      foundUnit = true;

      const nextDocs = [...unit.documents];
      if (params.doc.docType !== 'LAINNYA') {
        const existingIdx = nextDocs.findIndex((d) => d.docType === params.doc.docType);
        if (existingIdx !== -1) {
          const oldDoc = nextDocs[existingIdx];
          if (oldDoc.storedName) {
            replacedStoredName = oldDoc.storedName;
          }
          nextDocs.splice(existingIdx, 1, params.doc);
        } else {
          nextDocs.push(params.doc);
        }
      } else {
        nextDocs.push(params.doc);
      }

      return {
        ...unit,
        documents: nextDocs,
        financial: params.financial
          ? sanitizeFinancial(params.financial, unit.financial)
          : unit.financial,
        catatan:
          typeof params.catatan === 'string' ? params.catatan : unit.catatan,
        updatedAt: new Date().toISOString(),
      };
    });

    return { ...period, units: nextUnits };
  });

  if (!foundPeriod) throw new Error('Periode tidak ditemukan.');
  if (!foundUnit) throw new Error('Unit Bendahara/BPP tidak ditemukan.');

  return {
    nextState: { ...state, periods: nextPeriods },
    replacedStoredName,
  };
}

export function updateUnitInStore(
  state: AppStoreState,
  params: {
    periodId: string;
    unitId: string;
    financial?: Partial<UnitFinancialData>;
    catatan?: string;
    verifiedByBP?: boolean;
    namaUnit?: string;
    namaBendahara?: string;
    nip?: string;
  },
): AppStoreState {
  let foundPeriod = false;
  let foundUnit = false;

  const hasProfileUpdate =
    typeof params.namaUnit === 'string' ||
    typeof params.namaBendahara === 'string' ||
    typeof params.nip === 'string';

  const nextPeriods = state.periods.map((period) => {
    const isTargetPeriod = period.id === params.periodId;
    if (isTargetPeriod) foundPeriod = true;

    const nextUnits = period.units.map((unit) => {
      if (unit.id !== params.unitId) return unit;
      if (isTargetPeriod) foundUnit = true;

      if (!isTargetPeriod && !hasProfileUpdate) {
        return unit;
      }

      const updatedProfile = {
        namaUnit:
          typeof params.namaUnit === 'string' && params.namaUnit.trim()
            ? params.namaUnit.trim()
            : unit.namaUnit,
        namaBendahara:
          typeof params.namaBendahara === 'string' && params.namaBendahara.trim()
            ? params.namaBendahara.trim()
            : unit.namaBendahara,
        nip: typeof params.nip === 'string' ? params.nip.trim() : unit.nip,
      };

      if (!isTargetPeriod) {
        return { ...unit, ...updatedProfile };
      }

      return {
        ...unit,
        ...updatedProfile,
        financial: params.financial
          ? sanitizeFinancial(params.financial, unit.financial)
          : unit.financial,
        catatan:
          typeof params.catatan === 'string' ? params.catatan : unit.catatan,
        verifiedByBP:
          typeof params.verifiedByBP === 'boolean'
            ? params.verifiedByBP
            : unit.verifiedByBP,
        updatedAt: new Date().toISOString(),
      };
    });

    return { ...period, units: nextUnits };
  });

  if (!foundPeriod) throw new Error('Periode tidak ditemukan.');
  if (!foundUnit) throw new Error('Unit Bendahara/BPP tidak ditemukan.');

  return {
    ...state,
    periods: nextPeriods,
  };
}

export function deleteDocumentInStore(
  state: AppStoreState,
  params: {
    periodId: string;
    unitId: string;
    docId: string;
  },
): { nextState: AppStoreState; deletedDoc?: UploadedDocument } {
  let deletedDoc: UploadedDocument | undefined;
  let foundPeriod = false;
  let foundUnit = false;

  const nextPeriods = state.periods.map((period) => {
    if (period.id !== params.periodId) return period;
    foundPeriod = true;

    const nextUnits = period.units.map((unit) => {
      if (unit.id !== params.unitId) return unit;
      foundUnit = true;

      const idx = unit.documents.findIndex((d) => d.id === params.docId);
      if (idx === -1) {
        throw new Error('Dokumen tidak ditemukan.');
      }
      deletedDoc = unit.documents[idx];
      const nextDocs = unit.documents.filter((d) => d.id !== params.docId);
      return {
        ...unit,
        documents: nextDocs,
        updatedAt: new Date().toISOString(),
      };
    });

    return { ...period, units: nextUnits };
  });

  if (!foundPeriod) throw new Error('Periode tidak ditemukan.');
  if (!foundUnit) throw new Error('Unit Bendahara/BPP tidak ditemukan.');

  return {
    nextState: { ...state, periods: nextPeriods },
    deletedDoc,
  };
}

export function updateSatkerInStore(
  state: AppStoreState,
  incoming: SatkerConfig,
): AppStoreState {
  if (!incoming.namaSatker?.trim() || !incoming.kodeSatker?.trim()) {
    throw new Error('Nama Satker dan Kode Satker wajib diisi.');
  }

  const parsedFolderId =
    extractGoogleDriveFolderId(incoming.driveFolderId ?? '') ??
    state.driveDatabase?.folderId ??
    DEFAULT_DRIVE_FOLDER_ID;

  const nextSatker: SatkerConfig = {
    ...state.satker,
    ...incoming,
    namaSatker: incoming.namaSatker.trim(),
    kodeSatker: incoming.kodeSatker.trim(),
    kementerian: incoming.kementerian.trim(),
    kota: incoming.kota.trim(),
    namaKPA: incoming.namaKPA.trim(),
    nipKPA: incoming.nipKPA.trim(),
    namaBendaharaPengeluaran: incoming.namaBendaharaPengeluaran.trim(),
    nipBendaharaPengeluaran: incoming.nipBendaharaPengeluaran.trim(),
    driveFolderId: parsedFolderId,
  };

  return {
    ...state,
    satker: nextSatker,
    driveDatabase: {
      folderId: parsedFolderId,
      databaseFileName:
        state.driveDatabase?.databaseFileName ?? DEFAULT_DRIVE_DATABASE_FILENAME,
      databaseFileId:
        parsedFolderId === state.driveDatabase?.folderId
          ? state.driveDatabase?.databaseFileId
          : undefined,
      lastSyncedAt:
        parsedFolderId === state.driveDatabase?.folderId
          ? state.driveDatabase?.lastSyncedAt
          : undefined,
      spreadsheetId:
        parsedFolderId === state.driveDatabase?.folderId
          ? state.driveDatabase?.spreadsheetId
          : undefined,
      spreadsheetName:
        parsedFolderId === state.driveDatabase?.folderId
          ? state.driveDatabase?.spreadsheetName
          : undefined,
      spreadsheetUrl:
        parsedFolderId === state.driveDatabase?.folderId
          ? state.driveDatabase?.spreadsheetUrl
          : undefined,
      lastSheetSyncedAt:
        parsedFolderId === state.driveDatabase?.folderId
          ? state.driveDatabase?.lastSheetSyncedAt
          : undefined,
    },
  };
}

export function resetAllDataInStore(state: AppStoreState): AppStoreState {
  const templateUnits = state.periods[0]?.units;
  return {
    ...state,
    periods: state.periods.map((p) => ({
      ...p,
      units: createEmptyUnitsForPeriod(templateUnits),
    })),
  };
}

export function makeStoredName(originalName: string): string {
  const dotIdx = originalName.lastIndexOf('.');
  const rawExt = dotIdx >= 0 ? originalName.slice(dotIdx) : '';
  const safeExt = rawExt.replace(/[^a-zA-Z0-9.]/g, '');
  return `${Date.now()}-${Math.random().toString(36).slice(2, 8)}${safeExt}`;
}

export function isValidDocTypeKey(key: string): key is DocTypeKey {
  return (
    key === 'LPJ' ||
    key === 'BKU' ||
    key === 'REKENING_KORAN' ||
    key === 'BP_UP' ||
    key === 'KAS_TUNAI' ||
    key === 'KAS_BANK' ||
    key === 'BA_OPNAME_KAS' ||
    key === 'BP_PAJAK' ||
    key === 'LAINNYA'
  );
}

export function loadLocalSessionEmail(): string | null {
  if (typeof window === 'undefined' || !window.localStorage) return null;
  try {
    const val = window.localStorage.getItem(LOCAL_SESSION_EMAIL_KEY);
    return val ? normalizeEmail(val) : null;
  } catch {
    return null;
  }
}

export function saveLocalSessionEmail(email: string | null): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    if (!email) {
      window.localStorage.removeItem(LOCAL_SESSION_EMAIL_KEY);
    } else {
      window.localStorage.setItem(LOCAL_SESSION_EMAIL_KEY, normalizeEmail(email));
    }
  } catch {
    // Ignore storage error
  }
}

export function registerUserInStore(
  state: AppStoreState,
  params: {
    email: string;
    nama: string;
    nip?: string;
    role: UserSystemRole;
    assignedUnitId: string;
    approvalStatus: UserApprovalStatus;
    approvedBy?: string;
    catatan?: string;
  },
): AppStoreState {
  const email = normalizeEmail(params.email);
  if (!isValidEmail(email)) {
    throw new Error('Format alamat email tidak valid.');
  }
  const nama = params.nama.trim();
  if (!nama) {
    throw new Error('Nama lengkap pengguna wajib diisi.');
  }

  const users = state.users ?? [createDefaultAdminUser()];
  if (users.some((u) => normalizeEmail(u.email) === email)) {
    throw new Error(`Email "${email}" sudah terdaftar pada daftar pengguna.`);
  }

  const now = new Date().toISOString();
  const newUser: RegisteredUser = {
    id: `usr-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    email,
    nama,
    nip: params.nip?.trim() || undefined,
    role: params.role,
    assignedUnitId: params.assignedUnitId || 'ALL',
    approvalStatus: params.approvalStatus,
    registeredAt: now,
    approvedAt: params.approvalStatus === 'APPROVED' ? now : undefined,
    approvedBy:
      params.approvalStatus === 'APPROVED' ? params.approvedBy ?? 'Admin' : undefined,
    catatan: params.catatan?.trim() || undefined,
  };

  return {
    ...state,
    users: [newUser, ...users],
  };
}

function countRemainingApprovedAdmins(
  users: RegisteredUser[],
  excludeUserId?: string,
): number {
  return users.filter(
    (u) =>
      u.id !== excludeUserId &&
      u.role === 'ADMIN' &&
      u.approvalStatus === 'APPROVED',
  ).length;
}

export function approveUserInStore(
  state: AppStoreState,
  userId: string,
  approvedByEmail: string,
): AppStoreState {
  const users = state.users ?? [createDefaultAdminUser()];
  const exists = users.some((u) => u.id === userId);
  if (!exists) throw new Error('Pengguna tidak ditemukan.');

  const now = new Date().toISOString();
  return {
    ...state,
    users: users.map((u) =>
      u.id === userId
        ? {
            ...u,
            approvalStatus: 'APPROVED',
            approvedAt: now,
            approvedBy: approvedByEmail,
          }
        : u,
    ),
  };
}

export function rejectUserInStore(
  state: AppStoreState,
  userId: string,
  rejectedByEmail: string,
): AppStoreState {
  const users = state.users ?? [createDefaultAdminUser()];
  const target = users.find((u) => u.id === userId);
  if (!target) throw new Error('Pengguna tidak ditemukan.');
  if (
    target.role === 'ADMIN' &&
    target.approvalStatus === 'APPROVED' &&
    countRemainingApprovedAdmins(users, userId) === 0
  ) {
    throw new Error('Tidak dapat menolak satu-satunya Admin yang aktif.');
  }

  return {
    ...state,
    users: users.map((u) =>
      u.id === userId
        ? {
            ...u,
            approvalStatus: 'REJECTED',
            approvedAt: new Date().toISOString(),
            approvedBy: rejectedByEmail,
          }
        : u,
    ),
  };
}

export function updateUserRoleAndUnitInStore(
  state: AppStoreState,
  userId: string,
  role: UserSystemRole,
  assignedUnitId: string,
): AppStoreState {
  const users = state.users ?? [createDefaultAdminUser()];
  const target = users.find((u) => u.id === userId);
  if (!target) throw new Error('Pengguna tidak ditemukan.');
  if (
    target.role === 'ADMIN' &&
    target.approvalStatus === 'APPROVED' &&
    role !== 'ADMIN' &&
    countRemainingApprovedAdmins(users, userId) === 0
  ) {
    throw new Error('Harus ada minimal satu Admin yang disetujui.');
  }

  return {
    ...state,
    users: users.map((u) =>
      u.id === userId
        ? {
            ...u,
            role,
            assignedUnitId: assignedUnitId || 'ALL',
          }
        : u,
    ),
  };
}

export function deleteUserInStore(
  state: AppStoreState,
  userId: string,
): AppStoreState {
  const users = state.users ?? [createDefaultAdminUser()];
  const target = users.find((u) => u.id === userId);
  if (!target) throw new Error('Pengguna tidak ditemukan.');
  if (
    target.role === 'ADMIN' &&
    target.approvalStatus === 'APPROVED' &&
    countRemainingApprovedAdmins(users, userId) === 0
  ) {
    throw new Error('Tidak dapat menghapus satu-satunya Admin yang aktif.');
  }

  return {
    ...state,
    users: users.filter((u) => u.id !== userId),
  };
}

export function updateAdminAccessCodeInStore(
  state: AppStoreState,
  newCode: string,
): AppStoreState {
  const trimmed = newCode.trim();
  if (trimmed.length < 4) {
    throw new Error('Kode verifikasi Admin minimal 4 karakter.');
  }
  return {
    ...state,
    adminAccessCode: trimmed,
  };
}
