import * as XLSX from 'xlsx';
import {
  DEFAULT_DRIVE_DATABASE_FILENAME,
  DEFAULT_DRIVE_FOLDER_ID,
} from '../data/seedData';
import type {
  AppStoreState,
  DocTypeKey,
  UnitFinancialData,
} from '../types/lpj';
import {
  extractFinancialFromArrayBuffer,
  extractPdfPagesFromBuffer,
} from './clientDocumentParser';
import {
  DOC_TYPE_DEFINITIONS,
  buildGoogleDriveFileViewUrl,
  buildGoogleDriveFolderUrl,
  calculateUnitTotals,
  consolidatePeriod,
  evaluateUnitCompleteness,
  extractGoogleDriveFileId,
  extractGoogleDriveFolderId,
  parseTreasuryTextLines,
} from './lpjLogic';
import { base64ToUint8Array } from './localFileStore';
import { normalizeStoreState } from './localStore';

export const DEFAULT_GOOGLE_SHEET_DB_NAME = 'LPJ_Database_Konsolidasi';

export class DriveUnauthorizedError extends Error {
  constructor(
    message = 'Sesi Google berakhir. Silakan masuk kembali dengan Google.',
  ) {
    super(message);
    this.name = 'DriveUnauthorizedError';
  }
}

export interface DriveFolderFileItem {
  id: string;
  name: string;
  mimeType: string;
  size: number;
  webViewLink: string;
  webContentLink: string | null;
  modifiedTime: string | null;
}

export interface DriveSyncResult {
  existsInDrive: boolean;
  folderId: string;
  folderName: string;
  folderUrl: string;
  databaseFileName: string;
  databaseFileId: string | null;
  state: AppStoreState | null;
}

export interface DriveResolvedLinkResult {
  fileId: string;
  fileName: string;
  mimeType: string;
  fileSize: number;
  webViewLink: string;
  webContentLink: string | null;
  parseReport: {
    matchedFields: Partial<UnitFinancialData>;
    matchedCount: number;
  };
}

export interface DriveSheetSyncResult {
  spreadsheetId: string;
  spreadsheetName: string;
  webViewLink: string;
  lastSheetSyncedAt: string;
}

function sanitizeDriveId(raw: string | undefined | null): string | null {
  if (!raw || typeof raw !== 'string') return null;
  const extracted =
    extractGoogleDriveFolderId(raw) ??
    extractGoogleDriveFileId(raw) ??
    raw.trim();
  return /^[a-zA-Z0-9_-]{10,128}$/.test(extracted) ? extracted : null;
}

async function assertDriveOk(res: Response, fallbackMsg: string): Promise<void> {
  if (res.status === 401) {
    throw new DriveUnauthorizedError();
  }
  if (!res.ok) {
    const errPayload = await res.json().catch(() => ({}));
    const detail =
      (errPayload as { error?: { message?: string } })?.error?.message ||
      `${fallbackMsg} (${res.status})`;
    throw new Error(detail);
  }
}

function buildMultipartBody(params: {
  metadata: Record<string, unknown>;
  contentType: string;
  contentBytes: Uint8Array;
}): { boundary: string; body: Uint8Array } {
  const boundary = `lpj-drive-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const encoder = new TextEncoder();
  const preamble = encoder.encode(
    `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(params.metadata)}\r\n--${boundary}\r\nContent-Type: ${params.contentType}\r\n\r\n`,
  );
  const epilogue = encoder.encode(`\r\n--${boundary}--`);
  const body = new Uint8Array(
    preamble.length + params.contentBytes.length + epilogue.length,
  );
  body.set(preamble, 0);
  body.set(params.contentBytes, preamble.length);
  body.set(epilogue, preamble.length + params.contentBytes.length);
  return { boundary, body };
}

export async function syncDatabaseFromDrive(
  token: string,
  requestedFolderRaw?: string,
): Promise<DriveSyncResult> {
  const folderId =
    sanitizeDriveId(requestedFolderRaw) ?? DEFAULT_DRIVE_FOLDER_ID;

  const folderMetaRes = await fetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(folderId)}?fields=id,name,mimeType,webViewLink&supportsAllDrives=true`,
    {
      headers: { Authorization: `Bearer ${token}` },
    },
  );
  await assertDriveOk(
    folderMetaRes,
    'Tidak dapat mengakses folder Google Drive',
  );
  const folderMeta = (await folderMetaRes.json()) as {
    id: string;
    name: string;
    webViewLink?: string;
  };

  const query = encodeURIComponent(
    `name = '${DEFAULT_DRIVE_DATABASE_FILENAME}' and '${folderId}' in parents and trashed = false`,
  );
  const listRes = await fetch(
    `https://www.googleapis.com/drive/v3/files?q=${query}&fields=files(id,name,modifiedTime,size)&includeItemsFromAllDrives=true&supportsAllDrives=true`,
    {
      headers: { Authorization: `Bearer ${token}` },
    },
  );
  await assertDriveOk(listRes, 'Gagal memeriksa database pada folder Drive');
  const listData = (await listRes.json()) as {
    files?: Array<{ id: string; name: string }>;
  };

  const dbFile = listData.files?.[0];
  if (!dbFile) {
    return {
      existsInDrive: false,
      folderId,
      folderName: folderMeta.name,
      folderUrl:
        folderMeta.webViewLink || buildGoogleDriveFolderUrl(folderId),
      databaseFileName: DEFAULT_DRIVE_DATABASE_FILENAME,
      databaseFileId: null,
      state: null,
    };
  }

  const dlRes = await fetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(dbFile.id)}?alt=media&supportsAllDrives=true`,
    {
      headers: { Authorization: `Bearer ${token}` },
    },
  );
  await assertDriveOk(
    dlRes,
    `Gagal membaca ${DEFAULT_DRIVE_DATABASE_FILENAME} dari Google Drive`,
  );

  const parsedDb = (await dlRes.json()) as Partial<AppStoreState>;
  const nowIso = new Date().toISOString();
  const mergedState = normalizeStoreState({
    ...parsedDb,
    satker: {
      ...(parsedDb.satker ?? {}),
      driveFolderId: folderId,
    },
    driveDatabase: {
      ...(parsedDb.driveDatabase ?? {}),
      folderId,
      databaseFileId: dbFile.id,
      databaseFileName: DEFAULT_DRIVE_DATABASE_FILENAME,
      lastSyncedAt: nowIso,
    },
  });

  return {
    existsInDrive: true,
    folderId,
    folderName: folderMeta.name,
    folderUrl: folderMeta.webViewLink || buildGoogleDriveFolderUrl(folderId),
    databaseFileName: DEFAULT_DRIVE_DATABASE_FILENAME,
    databaseFileId: dbFile.id,
    state: mergedState,
  };
}

export async function saveDatabaseToDrive(
  token: string,
  state: AppStoreState,
  folderIdOverride?: string,
): Promise<AppStoreState> {
  const folderId =
    sanitizeDriveId(folderIdOverride) ??
    sanitizeDriveId(state.satker.driveFolderId) ??
    sanitizeDriveId(state.driveDatabase?.folderId) ??
    DEFAULT_DRIVE_FOLDER_ID;

  const query = encodeURIComponent(
    `name = '${DEFAULT_DRIVE_DATABASE_FILENAME}' and '${folderId}' in parents and trashed = false`,
  );
  const searchRes = await fetch(
    `https://www.googleapis.com/drive/v3/files?q=${query}&fields=files(id,name)&includeItemsFromAllDrives=true&supportsAllDrives=true`,
    {
      headers: { Authorization: `Bearer ${token}` },
    },
  );
  if (searchRes.status === 401) {
    throw new DriveUnauthorizedError();
  }
  const searchData = searchRes.ok
    ? ((await searchRes.json()) as { files?: Array<{ id: string }> })
    : { files: [] };
  const existingId =
    searchData.files?.[0]?.id ?? state.driveDatabase?.databaseFileId;

  const nowIso = new Date().toISOString();
  const stateToPersist: AppStoreState = normalizeStoreState({
    ...state,
    satker: {
      ...state.satker,
      driveFolderId: folderId,
    },
    driveDatabase: {
      ...(state.driveDatabase ?? {}),
      folderId,
      databaseFileId: existingId,
      databaseFileName: DEFAULT_DRIVE_DATABASE_FILENAME,
      lastSyncedAt: nowIso,
    },
  });

  const contentBytes = new TextEncoder().encode(
    JSON.stringify(stateToPersist, null, 2),
  );
  const metadata: Record<string, unknown> = existingId
    ? {
        name: DEFAULT_DRIVE_DATABASE_FILENAME,
        mimeType: 'application/json',
      }
    : {
        name: DEFAULT_DRIVE_DATABASE_FILENAME,
        parents: [folderId],
        mimeType: 'application/json',
      };
  const { boundary, body } = buildMultipartBody({
    metadata,
    contentType: 'application/json',
    contentBytes,
  });

  const uploadUrl = existingId
    ? `https://www.googleapis.com/upload/drive/v3/files/${encodeURIComponent(existingId)}?uploadType=multipart&fields=id,name,webViewLink&supportsAllDrives=true`
    : `https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,webViewLink&supportsAllDrives=true`;

  const saveRes = await fetch(uploadUrl, {
    method: existingId ? 'PATCH' : 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': `multipart/related; boundary=${boundary}`,
    },
    body: new Uint8Array(body),
  });
  await assertDriveOk(saveRes, 'Gagal menyimpan database ke Google Drive');

  const savedMeta = (await saveRes.json()) as { id: string; name: string };
  return {
    ...stateToPersist,
    driveDatabase: {
      ...stateToPersist.driveDatabase!,
      databaseFileId: savedMeta.id,
      lastSyncedAt: nowIso,
    },
  };
}

/**
 * Creates or updates a native Google Sheets spreadsheet inside the Drive folder
 * containing consolidated treasury figures and document links for all periods.
 */
export async function syncDatabaseToGoogleSheet(
  token: string,
  state: AppStoreState,
  folderIdOverride?: string,
): Promise<DriveSheetSyncResult> {
  const folderId =
    sanitizeDriveId(folderIdOverride) ??
    sanitizeDriveId(state.satker.driveFolderId) ??
    sanitizeDriveId(state.driveDatabase?.folderId) ??
    DEFAULT_DRIVE_FOLDER_ID;

  const wb = XLSX.utils.book_new();

  // Sheet 1: Ringkasan Keuangan Semua Periode
  const summaryHeader = [
    'Periode ID',
    'Periode',
    'Kode Unit',
    'Nama Unit',
    'Petugas / BPP',
    'NIP',
    'Saldo Awal (Rp)',
    'Total Penerimaan (Rp)',
    'Total Pengeluaran (Rp)',
    'Saldo Akhir BKU (Rp)',
    'Kas Tunai (Rp)',
    'Kas Bank (Rp)',
    'Rekening Koran (Rp)',
    'Sisa UP (Rp)',
    'Selisih BKU vs Kas (Rp)',
    'Selisih Bank vs Rek. Koran (Rp)',
    'Status Unit',
    'Kepatuhan Wajib (%)',
    'Catatan',
  ];
  const summaryRows: unknown[][] = [];
  const docArchiveRows: unknown[][] = [];

  for (const period of state.periods) {
    const periodSummary = consolidatePeriod(period.units);
    for (const u of period.units) {
      const t = calculateUnitTotals(u.financial);
      const ev = evaluateUnitCompleteness(u);
      summaryRows.push([
        period.id,
        period.label,
        u.kode,
        u.namaUnit,
        u.namaBendahara,
        u.nip,
        u.financial.saldoAwal,
        t.totalPenerimaan,
        t.totalPengeluaran,
        t.saldoAkhirBKU,
        u.financial.kasTunai,
        u.financial.kasBank,
        u.financial.saldoRekeningKoran,
        u.financial.saldoUP,
        t.selisihBKUvsKas,
        t.selisihBankvsRekKoran,
        ev.status,
        ev.completenessPercent,
        u.catatan || '-',
      ]);

      for (const doc of u.documents) {
        const def = DOC_TYPE_DEFINITIONS.find((d) => d.key === doc.docType);
        docArchiveRows.push([
          period.id,
          period.label,
          u.kode,
          u.namaUnit,
          def?.label ?? doc.docType,
          def?.required ? 'Wajib' : 'Opsional',
          doc.fileName,
          doc.externalUrl || '-',
          doc.sourceType || 'local',
          doc.uploadedAt,
          doc.keterangan || '-',
        ]);
      }
    }
    summaryRows.push([
      period.id,
      period.label,
      'TOTAL',
      'KONSOLIDASI (BP + 10 BPP)',
      state.satker.namaBendaharaPengeluaran,
      state.satker.nipBendaharaPengeluaran,
      periodSummary.totalSaldoAwal,
      periodSummary.totalPenerimaan,
      periodSummary.totalPengeluaran,
      periodSummary.totalSaldoAkhirBKU,
      periodSummary.totalKasTunai,
      periodSummary.totalKasBank,
      periodSummary.totalRekeningKoran,
      periodSummary.totalSaldoUP,
      periodSummary.totalSelisihBKUvsKas,
      periodSummary.totalSelisihBankvsRekKoran,
      `${periodSummary.lengkapCount}/11 Lengkap`,
      periodSummary.overallDocCompliancePercent,
      '',
    ]);
  }

  const wsSummary = XLSX.utils.aoa_to_sheet([summaryHeader, ...summaryRows]);
  XLSX.utils.book_append_sheet(wb, wsSummary, 'Konsolidasi_LPJ');

  const docHeader = [
    'Periode ID',
    'Periode',
    'Kode Unit',
    'Nama Unit',
    'Jenis Dokumen',
    'Sifat',
    'Nama Dokumen',
    'Tautan Google Drive / URL',
    'Sumber',
    'Waktu Unggah',
    'Keterangan',
  ];
  const wsDocs = XLSX.utils.aoa_to_sheet([
    docHeader,
    ...(docArchiveRows.length > 0
      ? docArchiveRows
      : [['-', '-', '-', '-', '-', '-', 'Belum ada dokumen', '-', '-', '-', '-']]),
  ]);
  XLSX.utils.book_append_sheet(wb, wsDocs, 'Tautan_Dokumen');

  const wsSatker = XLSX.utils.aoa_to_sheet([
    ['Field', 'Nilai'],
    ['Nama Satker', state.satker.namaSatker],
    ['Kode Satker', state.satker.kodeSatker],
    ['Kementerian', state.satker.kementerian],
    ['Kota', state.satker.kota],
    ['Nama KPA', state.satker.namaKPA],
    ['NIP KPA', state.satker.nipKPA],
    ['Bendahara Pengeluaran', state.satker.namaBendaharaPengeluaran],
    ['NIP Bendahara', state.satker.nipBendaharaPengeluaran],
    ['Folder Drive ID', folderId],
    ['Diperbarui', new Date().toISOString()],
  ]);
  XLSX.utils.book_append_sheet(wb, wsSatker, 'Profil_Satker');

  const usersList = state.users ?? [];
  const allUnits = state.periods[0]?.units ?? [];
  const userRows = usersList.map((u) => {
    const unitLabel =
      !u.assignedUnitId || u.assignedUnitId === 'ALL'
        ? 'Semua Unit (BP + 10 BPP)'
        : allUnits.find((unit) => unit.id === u.assignedUnitId)?.namaUnit ??
          u.assignedUnitId;
    return [
      u.email,
      u.nama,
      u.nip || '-',
      u.role,
      unitLabel,
      u.approvalStatus,
      u.approvedBy || '-',
      u.approvedAt || '-',
      u.registeredAt,
    ];
  });
  const wsUsers = XLSX.utils.aoa_to_sheet([
    [
      'Email',
      'Nama',
      'NIP',
      'Peran',
      'Unit Kerja',
      'Status Persetujuan',
      'Disetujui Oleh',
      'Waktu Persetujuan',
      'Waktu Daftar',
    ],
    ...(userRows.length > 0
      ? userRows
      : [['-', 'Belum ada pengguna', '-', '-', '-', '-', '-', '-', '-']]),
  ]);
  XLSX.utils.book_append_sheet(wb, wsUsers, 'Pengguna_dan_Peran');

  const xlsxArray = XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer;
  const contentBytes = new Uint8Array(xlsxArray);

  const query = encodeURIComponent(
    `name = '${DEFAULT_GOOGLE_SHEET_DB_NAME}' and '${folderId}' in parents and mimeType = 'application/vnd.google-apps.spreadsheet' and trashed = false`,
  );
  const searchRes = await fetch(
    `https://www.googleapis.com/drive/v3/files?q=${query}&fields=files(id,name,webViewLink)&includeItemsFromAllDrives=true&supportsAllDrives=true`,
    { headers: { Authorization: `Bearer ${token}` } },
  );
  if (searchRes.status === 401) {
    throw new DriveUnauthorizedError();
  }
  const searchData = searchRes.ok
    ? ((await searchRes.json()) as {
        files?: Array<{ id: string; webViewLink?: string }>;
      })
    : { files: [] };

  const existingSheetId =
    searchData.files?.[0]?.id ?? state.driveDatabase?.spreadsheetId;

  const metadata: Record<string, unknown> = existingSheetId
    ? {
        name: DEFAULT_GOOGLE_SHEET_DB_NAME,
        mimeType: 'application/vnd.google-apps.spreadsheet',
      }
    : {
        name: DEFAULT_GOOGLE_SHEET_DB_NAME,
        parents: [folderId],
        mimeType: 'application/vnd.google-apps.spreadsheet',
      };

  const { boundary, body } = buildMultipartBody({
    metadata,
    contentType:
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    contentBytes,
  });

  const uploadUrl = existingSheetId
    ? `https://www.googleapis.com/upload/drive/v3/files/${encodeURIComponent(existingSheetId)}?uploadType=multipart&fields=id,name,webViewLink&supportsAllDrives=true`
    : `https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,webViewLink&supportsAllDrives=true`;

  const saveRes = await fetch(uploadUrl, {
    method: existingSheetId ? 'PATCH' : 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': `multipart/related; boundary=${boundary}`,
    },
    body: new Uint8Array(body),
  });
  await assertDriveOk(
    saveRes,
    'Gagal menyimpan spreadsheet ke Google Sheets',
  );

  const savedMeta = (await saveRes.json()) as {
    id: string;
    name: string;
    webViewLink?: string;
  };
  return {
    spreadsheetId: savedMeta.id,
    spreadsheetName: savedMeta.name || DEFAULT_GOOGLE_SHEET_DB_NAME,
    webViewLink:
      savedMeta.webViewLink ||
      `https://docs.google.com/spreadsheets/d/${encodeURIComponent(savedMeta.id)}/edit`,
    lastSheetSyncedAt: new Date().toISOString(),
  };
}

export async function listDriveFolderFiles(
  token: string,
  folderIdRaw?: string,
): Promise<DriveFolderFileItem[]> {
  const folderId = sanitizeDriveId(folderIdRaw) ?? DEFAULT_DRIVE_FOLDER_ID;
  const query = encodeURIComponent(
    `'${folderId}' in parents and trashed = false and name != '${DEFAULT_DRIVE_DATABASE_FILENAME}' and mimeType != 'application/vnd.google-apps.folder'`,
  );
  const res = await fetch(
    `https://www.googleapis.com/drive/v3/files?q=${query}&orderBy=modifiedTime desc&pageSize=100&fields=files(id,name,mimeType,size,webViewLink,webContentLink,modifiedTime)&includeItemsFromAllDrives=true&supportsAllDrives=true`,
    {
      headers: { Authorization: `Bearer ${token}` },
    },
  );
  await assertDriveOk(res, 'Gagal memuat daftar berkas di Google Drive');

  const data = (await res.json()) as {
    files?: Array<{
      id: string;
      name: string;
      mimeType: string;
      size?: string;
      webViewLink?: string;
      webContentLink?: string;
      modifiedTime?: string;
    }>;
  };

  return (data.files ?? []).map((f) => ({
    id: f.id,
    name: f.name,
    mimeType: f.mimeType,
    size: Number(f.size ?? 0),
    webViewLink: f.webViewLink || buildGoogleDriveFileViewUrl(f.id),
    webContentLink: f.webContentLink ?? null,
    modifiedTime: f.modifiedTime ?? null,
  }));
}

export async function resolveDriveLinkClient(
  token: string,
  params: { linkUrl?: string; fileId?: string },
): Promise<DriveResolvedLinkResult> {
  const fileId =
    sanitizeDriveId(params.fileId) ??
    extractGoogleDriveFileId(params.linkUrl ?? '');
  if (!fileId) {
    throw new Error(
      'Link file Google Drive tidak valid. Pastikan link mengarah ke file atau spreadsheet Drive.',
    );
  }

  const metaRes = await fetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?fields=id,name,mimeType,size,webViewLink,webContentLink&supportsAllDrives=true`,
    {
      headers: { Authorization: `Bearer ${token}` },
    },
  );
  await assertDriveOk(metaRes, 'Tidak dapat membaca metadata file Drive');

  const meta = (await metaRes.json()) as {
    id: string;
    name: string;
    mimeType: string;
    size?: string;
    webViewLink?: string;
    webContentLink?: string;
  };

  let parseReport: {
    matchedFields: Partial<UnitFinancialData>;
    matchedCount: number;
  } = { matchedFields: {}, matchedCount: 0 };

  const sizeBytes = Number(meta.size ?? 0);
  if (meta.mimeType === 'application/vnd.google-apps.spreadsheet') {
    const exportRes = await fetch(
      `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}/export?mimeType=${encodeURIComponent('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')}`,
      { headers: { Authorization: `Bearer ${token}` } },
    );
    if (exportRes.ok) {
      const buf = await exportRes.arrayBuffer();
      parseReport = await extractFinancialFromArrayBuffer(buf, `${meta.name}.xlsx`);
    }
  } else if (meta.mimeType === 'application/vnd.google-apps.document') {
    const exportRes = await fetch(
      `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}/export?mimeType=text/plain`,
      { headers: { Authorization: `Bearer ${token}` } },
    );
    if (exportRes.ok) {
      const text = await exportRes.text();
      parseReport = parseTreasuryTextLines(text);
    }
  } else if (
    sizeBytes <= 15 * 1024 * 1024 &&
    /\.(pdf|xlsx|xls|csv)$/i.test(meta.name)
  ) {
    const dlRes = await fetch(
      `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media&supportsAllDrives=true`,
      { headers: { Authorization: `Bearer ${token}` } },
    );
    if (dlRes.ok) {
      const buf = await dlRes.arrayBuffer();
      parseReport = await extractFinancialFromArrayBuffer(buf, meta.name);
    }
  }

  return {
    fileId: meta.id,
    fileName: meta.name,
    mimeType: meta.mimeType,
    fileSize: sizeBytes,
    webViewLink: meta.webViewLink || buildGoogleDriveFileViewUrl(meta.id),
    webContentLink: meta.webContentLink ?? null,
    parseReport,
  };
}

export async function uploadFileToDriveClient(
  token: string,
  params: {
    folderId?: string;
    fileName: string;
    mimeType: string;
    fileBase64: string;
    unitKode?: string;
    periodId?: string;
    docType?: DocTypeKey;
  },
): Promise<DriveResolvedLinkResult> {
  const folderId = sanitizeDriveId(params.folderId) ?? DEFAULT_DRIVE_FOLDER_ID;
  const contentBytes = base64ToUint8Array(params.fileBase64);
  if (contentBytes.length > 20 * 1024 * 1024) {
    throw new Error('Ukuran berkas melebihi batas 20 MB.');
  }

  const baseName = params.fileName.split(/[\\/]/).pop() || params.fileName;
  const prefixParts = [params.periodId, params.unitKode, params.docType]
    .filter((v): v is string => typeof v === 'string' && v.trim().length > 0)
    .map((v) => v.trim().replace(/[^a-zA-Z0-9_-]/g, ''));

  const driveFileName =
    prefixParts.length > 0 ? `${prefixParts.join('_')}_${baseName}` : baseName;

  const { boundary, body } = buildMultipartBody({
    metadata: {
      name: driveFileName,
      parents: [folderId],
    },
    contentType: params.mimeType || 'application/octet-stream',
    contentBytes,
  });

  const uploadRes = await fetch(
    'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,mimeType,size,webViewLink,webContentLink&supportsAllDrives=true',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': `multipart/related; boundary=${boundary}`,
      },
      body: new Uint8Array(body),
    },
  );
  await assertDriveOk(uploadRes, 'Gagal mengunggah berkas ke Google Drive');

  const uploaded = (await uploadRes.json()) as {
    id: string;
    name: string;
    mimeType: string;
    size?: string;
    webViewLink?: string;
    webContentLink?: string;
  };
  const copyBuf = new Uint8Array(contentBytes).buffer;
  const parseReport = await extractFinancialFromArrayBuffer(copyBuf, baseName);

  return {
    fileId: uploaded.id,
    fileName: uploaded.name,
    mimeType: uploaded.mimeType || params.mimeType,
    fileSize: Number(uploaded.size ?? contentBytes.length),
    webViewLink: uploaded.webViewLink || buildGoogleDriveFileViewUrl(uploaded.id),
    webContentLink: uploaded.webContentLink ?? null,
    parseReport,
  };
}

export async function fetchDriveFileContentClient(
  token: string,
  fileIdRaw: string,
): Promise<{
  fileName: string;
  mimeType: string;
  buffer: ArrayBuffer;
  isPdfOrGoogleDoc: boolean;
}> {
  const fileId = sanitizeDriveId(fileIdRaw);
  if (!fileId) {
    throw new Error('ID file Google Drive tidak valid.');
  }

  const metaRes = await fetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?fields=id,name,mimeType&supportsAllDrives=true`,
    { headers: { Authorization: `Bearer ${token}` } },
  );
  await assertDriveOk(metaRes, 'Gagal memuat file dari Google Drive');
  const meta = (await metaRes.json()) as {
    id: string;
    name: string;
    mimeType: string;
  };

  const isGoogleSheet =
    meta.mimeType === 'application/vnd.google-apps.spreadsheet';
  const isGoogleDoc = meta.mimeType === 'application/vnd.google-apps.document';
  const fetchUrl = isGoogleSheet
    ? `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}/export?mimeType=${encodeURIComponent('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')}`
    : isGoogleDoc
      ? `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}/export?mimeType=application/pdf`
      : `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media&supportsAllDrives=true`;

  const fileRes = await fetch(fetchUrl, {
    headers: { Authorization: `Bearer ${token}` },
  });
  await assertDriveOk(fileRes, 'Gagal mengambil konten file dari Google Drive');

  const buffer = await fileRes.arrayBuffer();
  return {
    fileName: meta.name,
    mimeType: isGoogleSheet
      ? 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
      : meta.mimeType || 'application/octet-stream',
    buffer,
    isPdfOrGoogleDoc:
      meta.mimeType === 'application/pdf' ||
      meta.name.toLowerCase().endsWith('.pdf') ||
      isGoogleDoc,
  };
}

export async function fetchDrivePdfPagesClient(
  token: string,
  fileIdRaw: string,
): Promise<string[]> {
  const { buffer, isPdfOrGoogleDoc } = await fetchDriveFileContentClient(
    token,
    fileIdRaw,
  );
  if (!isPdfOrGoogleDoc) return [];
  return extractPdfPagesFromBuffer(buffer);
}

export async function trashDriveFileClient(
  token: string,
  fileIdRaw: string,
): Promise<void> {
  const fileId = sanitizeDriveId(fileIdRaw);
  if (!fileId) return;
  const trashRes = await fetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?supportsAllDrives=true`,
    {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ trashed: true }),
    },
  );
  await assertDriveOk(
    trashRes,
    'Gagal memindahkan berkas ke sampah Google Drive',
  );
}
