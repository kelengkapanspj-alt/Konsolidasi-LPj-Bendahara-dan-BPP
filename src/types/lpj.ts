export type UnitRole = 'BENDAHARA_PENGELUARAN' | 'BPP';

export type DocTypeKey =
  | 'LPJ'
  | 'BKU'
  | 'REKENING_KORAN'
  | 'BP_UP'
  | 'KAS_TUNAI'
  | 'KAS_BANK'
  | 'BA_OPNAME_KAS'
  | 'BP_PAJAK'
  | 'LAINNYA';

export type UnitStatusLabel =
  | 'Lengkap'
  | 'Perlu Verifikasi'
  | 'Sebagian'
  | 'Belum Unggah';

export interface DocTypeDefinition {
  key: DocTypeKey;
  shortLabel: string;
  label: string;
  description: string;
  required: boolean;
}

export type DocumentSourceType = 'drive_link' | 'drive_upload' | 'local';

export interface UploadedDocument {
  id: string;
  docType: DocTypeKey;
  fileName: string;
  storedName: string;
  fileSize: number;
  mimeType: string;
  uploadedAt: string;
  keterangan?: string;
  externalUrl?: string;
  driveFileId?: string;
  sourceType?: DocumentSourceType;
}

export interface UnitFinancialData {
  saldoAwal: number;
  penerimaanUP: number;
  penerimaanGUTU: number;
  penerimaanLS: number;
  pengeluaranUPGU: number;
  pengeluaranLS: number;
  pungutanPajak: number;
  setoranPajak: number;
  kasTunai: number;
  kasBank: number;
  saldoRekeningKoran: number;
  saldoUP: number;
}

export interface TreasuryUnit {
  id: string;
  kode: string;
  namaUnit: string;
  namaBendahara: string;
  nip: string;
  role: UnitRole;
  financial: UnitFinancialData;
  documents: UploadedDocument[];
  catatan: string;
  verifiedByBP: boolean;
  updatedAt: string | null;
}

export interface SatkerConfig {
  namaSatker: string;
  kodeSatker: string;
  kementerian: string;
  kota: string;
  namaKPA: string;
  nipKPA: string;
  namaBendaharaPengeluaran: string;
  nipBendaharaPengeluaran: string;
  driveFolderId?: string;
}

export interface MonthlyPeriod {
  id: string;
  label: string;
  bulan: number;
  tahun: number;
  units: TreasuryUnit[];
}

export interface DriveDatabaseMeta {
  folderId: string;
  databaseFileId?: string;
  databaseFileName: string;
  lastSyncedAt?: string;
  spreadsheetId?: string;
  spreadsheetName?: string;
  spreadsheetUrl?: string;
  lastSheetSyncedAt?: string;
}

export type UserSystemRole = 'ADMIN' | 'BENDAHARA' | 'BPP' | 'VIEWER';

export type UserApprovalStatus = 'PENDING' | 'APPROVED' | 'REJECTED';

export interface RegisteredUser {
  id: string;
  email: string;
  nama: string;
  nip?: string;
  role: UserSystemRole;
  assignedUnitId: string;
  approvalStatus: UserApprovalStatus;
  registeredAt: string;
  approvedAt?: string;
  approvedBy?: string;
  catatan?: string;
}

export interface AppStoreState {
  satker: SatkerConfig;
  periods: MonthlyPeriod[];
  driveDatabase?: DriveDatabaseMeta;
  users?: RegisteredUser[];
  adminAccessCode?: string;
}
