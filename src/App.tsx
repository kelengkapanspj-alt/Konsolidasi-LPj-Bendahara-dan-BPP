import {
  AlertCircle,
  CheckCircle2,
  CloudDownload,
  CloudUpload,
  ExternalLink,
  FileSpreadsheet,
  FolderOpen,
  Lock,
  LogOut,
  ShieldCheck,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { CompletenessMatrix } from './components/CompletenessMatrix';
import { ConsolidationReportView } from './components/ConsolidationReportView';
import { DocumentPreviewModal } from './components/DocumentPreviewModal';
import {
  DriveConfirmDialog,
  type DriveConfirmRequest,
} from './components/DriveConfirmDialog';
import { GoogleSignInButton } from './components/GoogleSignInButton';
import { OverviewDashboard } from './components/OverviewDashboard';
import { SatkerSettingsView } from './components/SatkerSettingsView';
import { type NavTab, Sidebar } from './components/Sidebar';
import { TopBar } from './components/TopBar';
import { UploadDocumentModal } from './components/UploadDocumentModal';
import { UsersAndRolesView } from './components/UsersAndRolesView';
import { DEFAULT_DRIVE_FOLDER_ID } from './data/seedData';
import type {
  AppStoreState,
  DocTypeKey,
  DocumentSourceType,
  SatkerConfig,
  TreasuryUnit,
  UnitFinancialData,
  UploadedDocument,
  UserApprovalStatus,
  UserSystemRole,
} from './types/lpj';
import {
  canUserUploadAny,
  canUserUploadUnit,
  canUserVerifyUnit,
  findUserByEmail,
  getPermittedUnitsForUser,
  getRoleLabel,
  isApprovedAdmin,
  normalizeEmail,
} from './utils/accessControl';
import { downloadExcelTemplate } from './utils/exportReports';
import {
  clearCachedAccessToken,
  googleSignIn,
  initAuth,
  logoutGoogle,
} from './utils/googleAuth';
import {
  DriveUnauthorizedError,
  saveDatabaseToDrive,
  syncDatabaseFromDrive,
  syncDatabaseToGoogleSheet,
  trashDriveFileClient,
  uploadFileToDriveClient,
} from './utils/googleDriveClient';
import {
  clearAllLocalFiles,
  deleteLocalFileBlob,
  saveLocalFileFromBase64,
} from './utils/localFileStore';
import {
  approveUserInStore,
  createPeriodInStore,
  deleteDocumentInStore,
  deleteUserInStore,
  loadLocalSessionEmail,
  loadLocalStore,
  makeStoredName,
  registerUserInStore,
  rejectUserInStore,
  resetAllDataInStore,
  saveLocalSessionEmail,
  saveLocalStore,
  updateAdminAccessCodeInStore,
  updateSatkerInStore,
  updateUnitInStore,
  updateUserRoleAndUnitInStore,
  upsertDocumentInStore,
} from './utils/localStore';
import {
  buildGoogleDriveFileViewUrl,
  buildGoogleDriveFolderUrl,
  extractGoogleDriveFileId,
} from './utils/lpjLogic';
import { applyEmbedDocumentClass, isEmbedMode } from './utils/embedMode';

interface PendingConfirmState {
  request: DriveConfirmRequest;
  cancel: () => void;
}

export default function App() {
  const isEmbed = useMemo(() => isEmbedMode(), []);

  useEffect(() => {
    applyEmbedDocumentClass(isEmbed);
  }, [isEmbed]);

  const [store, setStore] = useState<AppStoreState | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [selectedPeriodId, setSelectedPeriodId] = useState<string>('');
  const [activeTab, setActiveTab] = useState<NavTab>('overview');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Google Drive Auth & User Access State (OAuth token kept strictly in memory)
  const [driveToken, setDriveToken] = useState<string | null>(null);
  const [driveUserEmail, setDriveUserEmail] = useState<string | null>(null);
  const [localSessionEmail, setLocalSessionEmail] = useState<string | null>(() =>
    loadLocalSessionEmail(),
  );
  const [authBusy, setAuthBusy] = useState(false);
  const [syncBusy, setSyncBusy] = useState(false);
  const [driveNotice, setDriveNotice] = useState<string | null>(null);
  const [driveError, setDriveError] = useState<string | null>(null);

  const [pendingConfirm, setPendingConfirm] = useState<PendingConfirmState | null>(null);
  const [confirmBusy, setConfirmBusy] = useState(false);

  const [uploadModalOpen, setUploadModalOpen] = useState(false);
  const [modalUnitId, setModalUnitId] = useState('bp-pusat');
  const [modalDocType, setModalDocType] = useState<DocTypeKey>('LPJ');
  const [previewTarget, setPreviewTarget] = useState<{
    doc: UploadedDocument;
    unitLabel: string;
  } | null>(null);

  const activeFolderId =
    store?.driveDatabase?.folderId ||
    store?.satker.driveFolderId ||
    DEFAULT_DRIVE_FOLDER_ID;
  const activeFolderUrl = buildGoogleDriveFolderUrl(activeFolderId);

  const fetchState = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const data = loadLocalStore();
      setStore(data);
      setSelectedPeriodId((prev) =>
        prev && data.periods.some((p) => p.id === prev)
          ? prev
          : data.periods[0]?.id ?? '',
      );
    } catch (err) {
      setLoadError(
        err instanceof Error
          ? err.message
          : 'Terjadi kesalahan saat memuat data lokal.',
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchState();
  }, [fetchState]);

  useEffect(() => {
    const unsubscribe = initAuth(
      (user, token) => {
        setDriveToken(token);
        setDriveUserEmail(user.email ? normalizeEmail(user.email) : user.displayName ?? null);
      },
      (user) => {
        setDriveToken(null);
        setDriveUserEmail(user?.email ? normalizeEmail(user.email) : null);
      },
    );
    return () => unsubscribe();
  }, []);

  function askUserConfirmation(
    options: Omit<DriveConfirmRequest, 'onConfirm'>,
  ): Promise<boolean> {
    return new Promise((resolve) => {
      setPendingConfirm({
        request: {
          ...options,
          onConfirm: async () => {
            resolve(true);
          },
        },
        cancel: () => {
          setPendingConfirm(null);
          resolve(false);
        },
      });
    });
  }

  async function handleConfirmProceed() {
    if (!pendingConfirm) return;
    setConfirmBusy(true);
    try {
      await pendingConfirm.request.onConfirm();
    } finally {
      setConfirmBusy(false);
      setPendingConfirm(null);
    }
  }

  const persistStateToDrive = useCallback(
    async (
      nextState: AppStoreState,
      token: string,
      folderIdOverride?: string,
    ): Promise<AppStoreState> => {
      try {
        const savedState = await saveDatabaseToDrive(
          token,
          nextState,
          folderIdOverride,
        );
        const persistedLocal = saveLocalStore(savedState);
        setStore(persistedLocal);
        return persistedLocal;
      } catch (err) {
        if (err instanceof DriveUnauthorizedError) {
          clearCachedAccessToken();
          setDriveToken(null);
        }
        throw err;
      }
    },
    [],
  );

  const syncFromDrive = useCallback(
    async (
      tokenOverride?: string,
      folderIdOverride?: string,
    ): Promise<void> => {
      const token = tokenOverride ?? driveToken;
      if (!token) return;
      const targetFolder = folderIdOverride ?? activeFolderId;
      setSyncBusy(true);
      setDriveError(null);
      setDriveNotice(null);
      try {
        const data = await syncDatabaseFromDrive(token, targetFolder);

        if (data.existsInDrive && data.state) {
          const persisted = saveLocalStore(data.state);
          setStore(persisted);
          setSelectedPeriodId((prev) =>
            prev && persisted.periods.some((p) => p.id === prev)
              ? prev
              : persisted.periods[0]?.id ?? '',
          );
          setDriveNotice(
            `Database "${data.databaseFileName}" berhasil dimuat dari folder Drive "${data.folderName}" dan disimpan secara lokal.`,
          );
        } else if (store) {
          const confirmed = await askUserConfirmation({
            title: 'Inisialisasi Database di Google Drive',
            description:
              'Berkas database belum ditemukan pada folder Google Drive yang dipilih. Apakah Anda ingin membuat dan menyimpan database LPJ ke folder tersebut sekarang?',
            details: [
              `Folder: ${data.folderName ?? targetFolder}`,
              `Berkas: ${data.databaseFileName}`,
            ],
            confirmLabel: 'Buat Database di Drive',
          });
          if (confirmed) {
            await persistStateToDrive(store, token, targetFolder);
            setDriveNotice(
              `Database "lpj-database.json" berhasil dibuat pada folder Google Drive.`,
            );
          }
        }
      } catch (err) {
        if (err instanceof DriveUnauthorizedError) {
          clearCachedAccessToken();
          setDriveToken(null);
        }
        setDriveError(
          err instanceof Error
            ? err.message
            : 'Gagal menyinkronkan database Google Drive.',
        );
      } finally {
        setSyncBusy(false);
      }
    },
    [driveToken, activeFolderId, store, persistStateToDrive],
  );

  async function handleGoogleSignIn() {
    setAuthBusy(true);
    setDriveError(null);
    setDriveNotice(null);
    try {
      const result = await googleSignIn();
      const signedEmail = result.user.email
        ? normalizeEmail(result.user.email)
        : result.user.displayName ?? 'Akun Google';
      setDriveToken(result.accessToken);
      setDriveUserEmail(signedEmail);
      await syncFromDrive(result.accessToken, activeFolderId);
    } catch (err) {
      setDriveError(
        err instanceof Error
          ? err.message
          : 'Gagal masuk dengan Google Drive.',
      );
    } finally {
      setAuthBusy(false);
    }
  }

  async function handleGoogleLogout() {
    await logoutGoogle();
    setDriveToken(null);
    setDriveUserEmail(null);
    setDriveNotice('Koneksi Google Drive telah diputus. Data lokal tetap tersimpan di browser.');
  }

  async function handleExplicitSaveToDrive() {
    if (!driveToken || !store) return;
    const confirmed = await askUserConfirmation({
      title: 'Simpan Database ke Google Drive',
      description:
        'Tindakan ini akan memperbarui berkas database LPJ (lpj-database.json) pada folder Google Drive Anda sesuai data saat ini.',
      details: [
        `Folder ID: ${activeFolderId}`,
        `Jumlah Periode: ${store.periods.length} bulan`,
      ],
      confirmLabel: 'Simpan ke Drive',
    });
    if (!confirmed) return;
    setSyncBusy(true);
    setDriveError(null);
    try {
      await persistStateToDrive(store, driveToken, activeFolderId);
      setDriveNotice('Database LPJ berhasil diperbarui di Google Drive.');
    } catch (err) {
      setDriveError(
        err instanceof Error ? err.message : 'Gagal menyimpan database ke Drive.',
      );
    } finally {
      setSyncBusy(false);
    }
  }

  async function handleSyncToGoogleSheets() {
    if (!driveToken || !store) return;
    const confirmed = await askUserConfirmation({
      title: 'Sinkronkan Database ke Google Sheets',
      description:
        'Tindakan ini akan membuat atau memperbarui spreadsheet Google Sheets ("LPJ_Database_Konsolidasi") berisi ringkasan konsolidasi dan tautan dokumen di folder Google Drive Anda.',
      details: [
        `Folder ID: ${activeFolderId}`,
        `Jumlah Periode: ${store.periods.length} bulan`,
      ],
      confirmLabel: 'Sinkronkan ke Sheets',
    });
    if (!confirmed) return;
    setSyncBusy(true);
    setDriveError(null);
    try {
      const sheetMeta = await syncDatabaseToGoogleSheet(
        driveToken,
        store,
        activeFolderId,
      );
      const nextState = saveLocalStore({
        ...store,
        driveDatabase: {
          folderId: activeFolderId,
          databaseFileName:
            store.driveDatabase?.databaseFileName ?? 'lpj-database.json',
          databaseFileId: store.driveDatabase?.databaseFileId,
          lastSyncedAt: store.driveDatabase?.lastSyncedAt,
          spreadsheetId: sheetMeta.spreadsheetId,
          spreadsheetName: sheetMeta.spreadsheetName,
          spreadsheetUrl: sheetMeta.webViewLink,
          lastSheetSyncedAt: sheetMeta.lastSheetSyncedAt,
        },
      });
      setStore(nextState);
      setDriveNotice(
        `Google Sheets "${sheetMeta.spreadsheetName}" berhasil diperbarui di folder Drive.`,
      );
    } catch (err) {
      if (err instanceof DriveUnauthorizedError) {
        clearCachedAccessToken();
        setDriveToken(null);
      }
      setDriveError(
        err instanceof Error
          ? err.message
          : 'Gagal menyinkronkan ke Google Sheets.',
      );
    } finally {
      setSyncBusy(false);
    }
  }

  const activePeriod = useMemo(() => {
    if (!store || store.periods.length === 0) return null;
    return (
      store.periods.find((p) => p.id === selectedPeriodId) ?? store.periods[0]
    );
  }, [store, selectedPeriodId]);

  const activeUserEmail = driveUserEmail ?? localSessionEmail;
  const authMode: 'google' | 'local' | 'none' = driveUserEmail
    ? 'google'
    : localSessionEmail
      ? 'local'
      : 'none';

  const activeUser = useMemo(
    () => findUserByEmail(store?.users, activeUserEmail),
    [store?.users, activeUserEmail],
  );

  const isAdmin = isApprovedAdmin(activeUser);
  const canUploadAny = canUserUploadAny(activeUser);
  const canVerify = canUserVerifyUnit(activeUser);

  const canUploadForUnit = useCallback(
    (unitId: string) => canUserUploadUnit(activeUser, unitId),
    [activeUser],
  );

  const permittedUnitIds = useMemo(() => {
    if (!activePeriod) return [];
    return getPermittedUnitsForUser(activeUser, activePeriod.units).map((u) => u.id);
  }, [activeUser, activePeriod]);

  const pendingUsersCount = useMemo(() => {
    if (!isAdmin || !store?.users) return 0;
    return store.users.filter((u) => u.approvalStatus === 'PENDING').length;
  }, [isAdmin, store?.users]);

  const activeRoleLabel = activeUser
    ? activeUser.approvalStatus === 'APPROVED'
      ? getRoleLabel(activeUser.role)
      : 'Menunggu Persetujuan'
    : activeUserEmail
      ? 'Belum Terdaftar'
      : null;

  function openUploadFor(unitId: string, docType: DocTypeKey = 'LPJ') {
    if (!canUserUploadUnit(activeUser, unitId)) {
      setDriveError(
        'Akses ditolak: Hanya email Bendahara atau BPP yang telah didaftarkan dan disetujui Admin yang dapat mengunggah atau menautkan LPJ.',
      );
      return;
    }
    setDriveError(null);
    setModalUnitId(unitId);
    setModalDocType(docType);
    setUploadModalOpen(true);
  }

  async function handleLocalSignIn(email: string, adminCode?: string) {
    if (!store) return;
    const normalized = normalizeEmail(email);
    const targetUser = findUserByEmail(store.users, normalized);
    if (
      targetUser &&
      targetUser.role === 'ADMIN' &&
      targetUser.approvalStatus === 'APPROVED'
    ) {
      const expectedCode = store.adminAccessCode || store.satker.kodeSatker;
      if ((adminCode ?? '').trim() !== expectedCode) {
        throw new Error(
          'Kode verifikasi Admin tidak sesuai. Gunakan Kode Satker pada Pengaturan Satker atau masuk via Google.',
        );
      }
    }
    saveLocalSessionEmail(normalized);
    setLocalSessionEmail(normalized);
    setDriveError(null);
  }

  async function handleSignOutSession() {
    saveLocalSessionEmail(null);
    setLocalSessionEmail(null);
    if (driveUserEmail || driveToken) {
      await logoutGoogle();
      setDriveToken(null);
      setDriveUserEmail(null);
    }
  }

  async function handleRegisterUser(params: {
    email: string;
    nama: string;
    nip?: string;
    role: UserSystemRole;
    assignedUnitId: string;
    approvalStatus: UserApprovalStatus;
    catatan?: string;
  }) {
    if (!store) return;
    // Non-admins can only submit PENDING registrations for BENDAHARA or BPP
    const safeRole: UserSystemRole = isAdmin
      ? params.role
      : params.role === 'BENDAHARA'
        ? 'BENDAHARA'
        : 'BPP';
    const safeStatus: UserApprovalStatus = isAdmin
      ? params.approvalStatus
      : 'PENDING';

    const nextState = saveLocalStore(
      registerUserInStore(store, {
        ...params,
        role: safeRole,
        approvalStatus: safeStatus,
        approvedBy:
          safeStatus === 'APPROVED'
            ? activeUserEmail ?? 'Admin'
            : undefined,
      }),
    );
    setStore(nextState);
    if (driveToken && isAdmin) {
      await persistStateToDrive(nextState, driveToken, activeFolderId);
    }
  }

  async function handleApproveUser(userId: string) {
    if (!store || !isAdmin) {
      throw new Error('Hanya Admin yang dapat menyetujui pengguna.');
    }
    const nextState = saveLocalStore(
      approveUserInStore(store, userId, activeUserEmail ?? 'Admin'),
    );
    setStore(nextState);
    if (driveToken) {
      await persistStateToDrive(nextState, driveToken, activeFolderId);
    }
  }

  async function handleRejectUser(userId: string) {
    if (!store || !isAdmin) {
      throw new Error('Hanya Admin yang dapat menolak pengguna.');
    }
    const nextState = saveLocalStore(
      rejectUserInStore(store, userId, activeUserEmail ?? 'Admin'),
    );
    setStore(nextState);
    if (driveToken) {
      await persistStateToDrive(nextState, driveToken, activeFolderId);
    }
  }

  async function handleUpdateUserRoleAndUnit(
    userId: string,
    role: UserSystemRole,
    assignedUnitId: string,
  ) {
    if (!store || !isAdmin) {
      throw new Error('Hanya Admin yang dapat mengubah peran pengguna.');
    }
    const nextState = saveLocalStore(
      updateUserRoleAndUnitInStore(store, userId, role, assignedUnitId),
    );
    setStore(nextState);
    if (driveToken) {
      await persistStateToDrive(nextState, driveToken, activeFolderId);
    }
  }

  async function handleDeleteUser(userId: string) {
    if (!store || !isAdmin) {
      throw new Error('Hanya Admin yang dapat menghapus pengguna.');
    }
    const nextState = saveLocalStore(deleteUserInStore(store, userId));
    setStore(nextState);
    if (driveToken) {
      await persistStateToDrive(nextState, driveToken, activeFolderId);
    }
  }

  async function handleUpdateAdminAccessCode(newCode: string) {
    if (!store || !isAdmin) {
      throw new Error('Hanya Admin yang dapat mengubah kode verifikasi Admin.');
    }
    const nextState = saveLocalStore(updateAdminAccessCodeInStore(store, newCode));
    setStore(nextState);
    if (driveToken) {
      await persistStateToDrive(nextState, driveToken, activeFolderId);
    }
  }

  async function handleCreatePeriod(bulan: number, tahun: number) {
    if (!store) return;
    if (driveToken) {
      const confirmed = await askUserConfirmation({
        title: 'Tambah Periode & Perbarui Database Drive',
        description:
          'Periode pelaporan baru akan ditambahkan dan disimpan ke database Google Drive (lpj-database.json).',
        details: [`Periode baru: ${bulan}/${tahun}`, `Folder ID: ${activeFolderId}`],
        confirmLabel: 'Buat & Sinkronkan',
      });
      if (!confirmed) throw new Error('Pembuatan periode dibatalkan.');
    }

    const nextState = saveLocalStore(createPeriodInStore(store, bulan, tahun));
    setStore(nextState);
    const createdId = `${tahun}-${String(bulan).padStart(2, '0')}`;
    setSelectedPeriodId(createdId);

    if (driveToken) {
      await persistStateToDrive(nextState, driveToken, activeFolderId);
      setDriveNotice('Periode baru berhasil disimpan ke database Google Drive.');
    }
  }

  async function handleUploadDocument(params: {
    unitId: string;
    docType: DocTypeKey;
    fileName: string;
    mimeType: string;
    fileSize: number;
    fileBase64?: string;
    externalUrl?: string;
    driveFileId?: string;
    sourceType?: DocumentSourceType;
    keterangan: string;
    financial: UnitFinancialData;
    catatan: string;
  }) {
    if (!activePeriod || !store) return;
    if (!canUserUploadUnit(activeUser, params.unitId)) {
      throw new Error(
        'Akses ditolak: Hanya email Bendahara atau BPP yang telah didaftarkan dan disetujui Admin yang dapat mengunggah atau menautkan LPJ.',
      );
    }

    let finalExternalUrl = params.externalUrl?.trim() || undefined;
    let finalDriveFileId =
      params.driveFileId?.trim() ||
      (finalExternalUrl ? extractGoogleDriveFileId(finalExternalUrl) ?? undefined : undefined);
    let finalFileName = params.fileName.trim();
    let finalFileSize = params.fileSize;
    let finalMimeType = params.mimeType || 'application/octet-stream';
    let finalSourceType: DocumentSourceType = params.sourceType ?? 'local';
    let finalFinancial = params.financial;
    let storedName = '';

    // When connected to Google Drive and uploading a local binary file, confirm and push to Drive folder directly
    if (driveToken && params.fileBase64 && !finalExternalUrl) {
      const unitObj = activePeriod.units.find((u) => u.id === params.unitId);
      const confirmed = await askUserConfirmation({
        title: 'Unggah Berkas ke Google Drive & Simpan Link',
        description:
          'Berkas akan diunggah ke folder Google Drive yang dipilih untuk menghasilkan tautan link, lalu database lpj-database.json akan diperbarui.',
        details: [
          `Berkas: ${params.fileName}`,
          `Unit: ${unitObj?.kode ?? params.unitId}`,
          `Folder Drive: ${activeFolderId}`,
        ],
        confirmLabel: 'Unggah ke Drive & Simpan',
      });
      if (!confirmed) {
        throw new Error('Unggahan ke Google Drive dibatalkan.');
      }

      try {
        const uploadedMeta = await uploadFileToDriveClient(driveToken, {
          folderId: activeFolderId,
          fileName: params.fileName,
          mimeType: params.mimeType,
          fileBase64: params.fileBase64,
          unitKode: unitObj?.kode ?? params.unitId,
          periodId: activePeriod.id,
          docType: params.docType,
        });

        finalDriveFileId = uploadedMeta.fileId;
        finalExternalUrl = uploadedMeta.webViewLink;
        finalFileName = uploadedMeta.fileName || params.fileName;
        finalFileSize = uploadedMeta.fileSize ?? params.fileSize;
        finalMimeType = uploadedMeta.mimeType || params.mimeType;
        finalSourceType = 'drive_upload';
        if (uploadedMeta.parseReport?.matchedFields) {
          finalFinancial = {
            ...uploadedMeta.parseReport.matchedFields,
            ...params.financial,
          };
        }
      } catch (err) {
        if (err instanceof DriveUnauthorizedError) {
          clearCachedAccessToken();
          setDriveToken(null);
        }
        throw err;
      }
    } else if (driveToken && finalExternalUrl) {
      const unitObj = activePeriod.units.find((u) => u.id === params.unitId);
      const confirmed = await askUserConfirmation({
        title: 'Simpan Tautan Dokumen ke Database Drive',
        description:
          'Tautan dokumen ini akan disimpan ke unit kerja dan memperbarui berkas database lpj-database.json di Google Drive.',
        details: [
          `Unit: ${unitObj?.kode ?? params.unitId}`,
          `Dokumen: ${finalFileName}`,
          `Link: ${finalExternalUrl}`,
        ],
        confirmLabel: 'Simpan ke Drive',
      });
      if (!confirmed) {
        throw new Error('Penyimpanan tautan dibatalkan.');
      }
    }

    if (finalDriveFileId && !finalExternalUrl) {
      finalExternalUrl = buildGoogleDriveFileViewUrl(finalDriveFileId);
    }

    // Store local file bytes in browser IndexedDB for offline preview/download when not solely a link
    if (params.fileBase64 && finalSourceType === 'local') {
      storedName = makeStoredName(finalFileName);
      await saveLocalFileFromBase64({
        storedName,
        fileBase64: params.fileBase64,
        fileName: finalFileName,
        mimeType: finalMimeType,
      });
    }

    const newDoc: UploadedDocument = {
      id: `doc-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      docType: params.docType,
      fileName: finalFileName,
      storedName,
      fileSize: finalFileSize,
      mimeType: finalMimeType,
      uploadedAt: new Date().toISOString(),
      keterangan: params.keterangan.trim() || undefined,
      externalUrl: finalExternalUrl,
      driveFileId: finalDriveFileId,
      sourceType: finalSourceType,
    };

    const { nextState: mutated, replacedStoredName } = upsertDocumentInStore(store, {
      periodId: activePeriod.id,
      unitId: params.unitId,
      doc: newDoc,
      financial: finalFinancial,
      catatan: params.catatan,
    });

    if (replacedStoredName) {
      await deleteLocalFileBlob(replacedStoredName);
    }

    const savedLocal = saveLocalStore(mutated);
    setStore(savedLocal);

    if (driveToken) {
      await persistStateToDrive(savedLocal, driveToken, activeFolderId);
      setDriveNotice('Tautan dokumen dan database Google Drive berhasil diperbarui.');
    }
  }

  async function handleSaveUnitFinancial(params: {
    unitId: string;
    financial: UnitFinancialData;
    catatan: string;
    verifiedByBP: boolean;
  }) {
    if (!activePeriod || !store) return;
    if (!canUserUploadUnit(activeUser, params.unitId)) {
      throw new Error('Akses ditolak: Email Anda belum disetujui Admin untuk unit ini.');
    }
    if (driveToken) {
      const unitObj = activePeriod.units.find((u) => u.id === params.unitId);
      const confirmed = await askUserConfirmation({
        title: 'Perbarui Data Keuangan di Database Drive',
        description:
          'Perubahan data keuangan dan status verifikasi akan disimpan ke berkas lpj-database.json di Google Drive.',
        details: [`Unit: ${unitObj?.kode ?? params.unitId}`, `Periode: ${activePeriod.label}`],
        confirmLabel: 'Simpan & Sinkronkan',
      });
      if (!confirmed) throw new Error('Penyimpanan dibatalkan.');
    }

    const savedLocal = saveLocalStore(
      updateUnitInStore(store, {
        periodId: activePeriod.id,
        unitId: params.unitId,
        financial: params.financial,
        catatan: params.catatan,
        verifiedByBP: params.verifiedByBP,
      }),
    );
    setStore(savedLocal);
    if (driveToken) {
      await persistStateToDrive(savedLocal, driveToken, activeFolderId);
      setDriveNotice('Data keuangan berhasil disinkronkan ke Google Drive.');
    }
  }

  async function handleToggleVerify(unit: TreasuryUnit) {
    if (!activePeriod || !store) return;
    if (!canVerify) {
      setDriveError('Hanya Admin atau Bendahara Pengeluaran yang disetujui yang dapat memverifikasi unit.');
      return;
    }
    if (driveToken) {
      const confirmed = await askUserConfirmation({
        title: 'Ubah Status Verifikasi di Google Drive',
        description:
          'Status verifikasi unit akan diperbarui dan disimpan ke database Google Drive (lpj-database.json).',
        details: [
          `Unit: ${unit.kode} — ${unit.namaUnit}`,
          `Status baru: ${!unit.verifiedByBP ? 'Terverifikasi' : 'Belum Terverifikasi'}`,
        ],
        confirmLabel: 'Konfirmasi & Simpan',
      });
      if (!confirmed) return;
    }

    const savedLocal = saveLocalStore(
      updateUnitInStore(store, {
        periodId: activePeriod.id,
        unitId: unit.id,
        verifiedByBP: !unit.verifiedByBP,
      }),
    );
    setStore(savedLocal);
    if (driveToken) {
      await persistStateToDrive(savedLocal, driveToken, activeFolderId);
    }
  }

  async function handleDeleteDocument(unitId: string, docId: string) {
    if (!activePeriod || !store) return;
    if (!canUserUploadUnit(activeUser, unitId)) {
      throw new Error('Akses ditolak: Anda tidak memiliki izin menghapus dokumen unit ini.');
    }
    const unitObj = activePeriod.units.find((u) => u.id === unitId);
    const targetDoc = unitObj?.documents.find((d) => d.id === docId);

    if (driveToken && targetDoc) {
      const willTrashDriveFile =
        targetDoc.sourceType === 'drive_upload' && Boolean(targetDoc.driveFileId);
      const confirmed = await askUserConfirmation({
        title: 'Hapus Tautan / Dokumen LPJ',
        description: willTrashDriveFile
          ? 'Tautan dokumen ini akan dihapus dari daftar, berkas unggahan di Google Drive akan dipindahkan ke sampah, dan database lpj-database.json akan diperbarui.'
          : 'Tautan dokumen ini akan dihapus dari daftar unit dan database lpj-database.json di Google Drive akan diperbarui.',
        details: [
          `Unit: ${unitObj?.kode ?? unitId}`,
          `Dokumen: ${targetDoc.fileName}`,
          ...(targetDoc.externalUrl ? [`Link: ${targetDoc.externalUrl}`] : []),
        ],
        confirmLabel: 'Ya, Hapus',
        danger: true,
      });
      if (!confirmed) return;

      if (willTrashDriveFile && targetDoc.driveFileId) {
        try {
          await trashDriveFileClient(driveToken, targetDoc.driveFileId);
        } catch (err) {
          if (err instanceof DriveUnauthorizedError) {
            clearCachedAccessToken();
            setDriveToken(null);
            throw err;
          }
          throw err;
        }
      }
    }

    const { nextState: mutated, deletedDoc } = deleteDocumentInStore(store, {
      periodId: activePeriod.id,
      unitId,
      docId,
    });
    if (deletedDoc?.storedName) {
      await deleteLocalFileBlob(deletedDoc.storedName);
    }

    const savedLocal = saveLocalStore(mutated);
    setStore(savedLocal);
    if (driveToken) {
      await persistStateToDrive(savedLocal, driveToken, activeFolderId);
      setDriveNotice('Dokumen berhasil dihapus dan database Google Drive diperbarui.');
    }
  }

  async function handleSaveSatker(satker: SatkerConfig) {
    if (!store) return;
    if (driveToken) {
      const confirmed = await askUserConfirmation({
        title: 'Simpan Pengaturan Satker ke Google Drive',
        description:
          'Pengaturan Satker dan konfigurasi folder Google Drive akan disimpan ke database lpj-database.json.',
        details: [
          `Satker: ${satker.namaSatker}`,
          `Folder ID: ${satker.driveFolderId ?? activeFolderId}`,
        ],
        confirmLabel: 'Simpan ke Drive',
      });
      if (!confirmed) throw new Error('Penyimpanan dibatalkan.');
    }

    const savedLocal = saveLocalStore(updateSatkerInStore(store, satker));
    setStore(savedLocal);
    if (driveToken) {
      await persistStateToDrive(
        savedLocal,
        driveToken,
        savedLocal.driveDatabase?.folderId || activeFolderId,
      );
      setDriveNotice('Pengaturan Satker berhasil disinkronkan ke Google Drive.');
    }
  }

  async function handleUpdateUnitInfo(
    unitId: string,
    payload: { namaUnit: string; namaBendahara: string; nip: string },
  ) {
    if (!activePeriod || !store) return;
    if (driveToken) {
      const confirmed = await askUserConfirmation({
        title: 'Perbarui Profil Unit di Google Drive',
        description:
          'Perubahan profil unit akan diterapkan ke semua bulan dan disimpan ke database lpj-database.json di Google Drive.',
        details: [`Unit: ${payload.namaUnit}`, `Petugas: ${payload.namaBendahara}`],
        confirmLabel: 'Simpan ke Drive',
      });
      if (!confirmed) throw new Error('Pembaruan unit dibatalkan.');
    }

    const savedLocal = saveLocalStore(
      updateUnitInStore(store, {
        periodId: activePeriod.id,
        unitId,
        namaUnit: payload.namaUnit,
        namaBendahara: payload.namaBendahara,
        nip: payload.nip,
      }),
    );
    setStore(savedLocal);
    if (driveToken) {
      await persistStateToDrive(savedLocal, driveToken, activeFolderId);
      setDriveNotice('Profil unit berhasil diperbarui di Google Drive.');
    }
  }

  async function handleResetDemoData() {
    if (!store) return;
    if (driveToken) {
      const confirmed = await askUserConfirmation({
        title: 'Kosongkan Database di Google Drive',
        description:
          'Seluruh tautan dokumen dan nominal keuangan pada semua periode akan dikosongkan dan menimpa berkas lpj-database.json di Google Drive.',
        details: [`Folder ID: ${activeFolderId}`],
        confirmLabel: 'Ya, Kosongkan & Simpan',
        danger: true,
      });
      if (!confirmed) return;
    }

    await clearAllLocalFiles();
    const cleared = saveLocalStore(resetAllDataInStore(store));
    setStore(cleared);
    setSelectedPeriodId(cleared.periods[0]?.id ?? '');
    if (driveToken) {
      await persistStateToDrive(cleared, driveToken, activeFolderId);
      setDriveNotice('Database di Google Drive berhasil dikosongkan.');
    }
  }

  if (loading && !store) {
    return (
      <div className={isEmbed ? 'bg-white flex' : 'min-h-screen bg-slate-50 flex'}>
        {!isEmbed && (
          <div className="hidden lg:block w-[240px] bg-white border-r border-slate-200 p-4 space-y-4">
            <div className="h-7 w-36 bg-slate-200 rounded animate-pulse" />
            <div className="h-9 w-full bg-slate-100 rounded animate-pulse" />
            <div className="space-y-2 pt-4">
              <div className="h-9 w-full bg-slate-100 rounded animate-pulse" />
              <div className="h-9 w-full bg-slate-100 rounded animate-pulse" />
              <div className="h-9 w-full bg-slate-100 rounded animate-pulse" />
            </div>
          </div>
        )}
        <div className={`flex-1 ${isEmbed ? 'pt-0 px-3 pb-4' : 'p-6'} space-y-6`}>
          {!isEmbed && <div className="h-10 w-64 bg-slate-200 rounded animate-pulse" />}
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
            {[1, 2, 3, 4].map((n) => (
              <div key={n} className="h-24 bg-white border border-slate-200 rounded-lg animate-pulse" />
            ))}
          </div>
          <div className="h-96 bg-white border border-slate-200 rounded-lg animate-pulse" />
        </div>
      </div>
    );
  }

  if (loadError || !store || !activePeriod) {
    return (
      <div
        className={
          isEmbed
            ? 'bg-white flex items-center justify-center pt-0 px-4 pb-6'
            : 'min-h-screen bg-slate-50 flex items-center justify-center p-6'
        }
      >
        <div className="bg-white border border-slate-200 rounded-lg p-6 max-w-md w-full space-y-4 text-center">
          <h1 className="font-display text-base font-semibold text-slate-900">
            Gagal Memuat Data Aplikasi
          </h1>
          <p className="text-xs text-slate-600">
            {loadError ?? 'Data periode pelaporan belum tersedia.'}
          </p>
          <button
            type="button"
            onClick={() => void fetchState()}
            className="px-4 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-md"
          >
            Muat Ulang
          </button>
        </div>
      </div>
    );
  }

  return (
    <div
      className={
        isEmbed
          ? 'bg-white flex flex-col lg:flex-row text-slate-900'
          : 'min-h-screen bg-slate-50 flex text-slate-900'
      }
    >
      <Sidebar
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        periods={store.periods}
        selectedPeriodId={activePeriod.id}
        onSelectPeriod={setSelectedPeriodId}
        onCreatePeriod={handleCreatePeriod}
        onDownloadTemplate={() => downloadExcelTemplate('Bendahara_BPP')}
        pendingUsersCount={pendingUsersCount}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
        isEmbed={isEmbed}
      />

      <div className="flex-1 flex flex-col min-w-0">
        {!isEmbed && (
          <TopBar
            activeTab={activeTab}
            satkerName={store.satker.namaSatker}
            periodLabel={activePeriod.label}
            driveConnected={Boolean(driveToken)}
            activeUserEmail={activeUserEmail}
            activeRoleLabel={activeRoleLabel}
            canUploadAny={canUploadAny}
            authBusy={authBusy}
            onGoogleSignIn={() => void handleGoogleSignIn()}
            onOpenUsersTab={() => setActiveTab('users')}
            onOpenMobileMenu={() => setMobileMenuOpen(true)}
            onOpenUploadModal={() =>
              openUploadFor(
                permittedUnitIds[0] ?? activePeriod.units[0]?.id ?? 'bp-pusat',
                'LPJ',
              )
            }
          />
        )}

        <main
          className={
            isEmbed
              ? 'flex-1 pt-0 px-3 pb-3 lg:pt-0 lg:px-5 lg:pb-4 w-full space-y-4 bg-white'
              : 'flex-1 p-4 lg:p-6 max-w-[1440px] w-full mx-auto space-y-5'
          }
        >
          {/* Google Drive Database Connection Bar */}
          {!isEmbed && (
            <section
              aria-label="Status Database Google Drive"
              className="bg-white border border-slate-200 rounded-lg px-4 py-3 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3"
            >
            <div className="flex items-start sm:items-center gap-3 min-w-0">
              <div className="p-2 bg-blue-50 text-blue-700 rounded-md shrink-0">
                <FolderOpen className="w-4 h-4" aria-hidden="true" />
              </div>
              <div className="min-w-0 text-xs">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                  <span className="font-semibold text-slate-900">
                    Database Folder Google Drive:
                  </span>
                  <a
                    href={activeFolderUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 font-mono text-blue-700 hover:underline break-all"
                  >
                    <span>{activeFolderUrl}</span>
                    <ExternalLink className="w-3 h-3 shrink-0" aria-hidden="true" />
                  </a>
                </div>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  {driveToken
                    ? `Terhubung sebagai ${driveUserEmail ?? 'Pengguna Google'} · Tersimpan di localStorage & Google Drive (lpj-database.json${
                        store.driveDatabase?.lastSyncedAt
                          ? ` · ${new Date(store.driveDatabase.lastSyncedAt).toLocaleString('id-ID')}`
                          : ''
                      })`
                    : 'Penyimpanan lokal browser (localStorage) aktif · Masuk dengan Google untuk sinkronisasi ke lpj-database.json & Google Sheets di folder Drive ini.'}
                </p>
                {store.driveDatabase?.spreadsheetUrl && (
                  <a
                    href={store.driveDatabase.spreadsheetUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-[11px] font-mono text-emerald-700 hover:underline mt-0.5"
                  >
                    <FileSpreadsheet className="w-3 h-3 shrink-0" aria-hidden="true" />
                    <span>Buka Google Sheets: {store.driveDatabase.spreadsheetName ?? 'LPJ_Database_Konsolidasi'}</span>
                  </a>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {driveToken ? (
                <>
                  <button
                    type="button"
                    disabled={syncBusy}
                    onClick={() => void syncFromDrive()}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md disabled:opacity-50 whitespace-nowrap"
                  >
                    <CloudDownload className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>{syncBusy ? 'Memuat...' : 'Muat dari Drive'}</span>
                  </button>
                  <button
                    type="button"
                    disabled={syncBusy}
                    onClick={() => void handleExplicitSaveToDrive()}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-md disabled:opacity-50 whitespace-nowrap"
                  >
                    <CloudUpload className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Simpan ke Drive</span>
                  </button>
                  <button
                    type="button"
                    disabled={syncBusy}
                    onClick={() => void handleSyncToGoogleSheets()}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 hover:bg-emerald-100 rounded-md disabled:opacity-50 whitespace-nowrap"
                  >
                    <FileSpreadsheet className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Google Sheets</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleGoogleLogout()}
                    aria-label="Putuskan koneksi Google Drive"
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 border border-slate-200 rounded-md whitespace-nowrap"
                  >
                    <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Keluar</span>
                  </button>
                </>
              ) : (
                <div className="sm:hidden">
                  <GoogleSignInButton
                    onClick={() => void handleGoogleSignIn()}
                    disabled={authBusy}
                  />
                </div>
              )}
            </div>
          </section>
          )}

          {activeTab === 'overview' && !canUploadAny && (
            <section
              aria-label="Status Hak Akses Unggah LPJ"
              className="bg-amber-50 border border-amber-200 rounded-lg px-4 py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 text-xs text-amber-900"
            >
              <div className="flex items-start sm:items-center gap-2.5">
                <Lock className="w-4 h-4 text-amber-700 shrink-0 mt-0.5 sm:mt-0" aria-hidden="true" />
                <div>
                  <span className="font-semibold">
                    {isAdmin
                      ? 'Mode Admin Aktif:'
                      : activeUser?.approvalStatus === 'PENDING'
                        ? 'Menunggu Persetujuan Admin:'
                        : 'Akses Unggah LPJ Terkunci:'}
                  </span>{' '}
                  {isAdmin
                    ? 'Sebagai Admin, Anda dapat mendaftarkan & menyetujui email Bendahara atau BPP di menu Pengguna & Peran. Hanya email Bendahara/BPP yang disetujui Admin yang dapat mengunggah LPJ.'
                    : activeUser?.approvalStatus === 'PENDING'
                      ? `Email ${activeUserEmail} menunggu persetujuan Admin sebelum dapat mengunggah atau menautkan LPJ.`
                      : 'Masuk dengan email Bendahara atau BPP yang telah didaftarkan dan disetujui Admin untuk mengunggah/menautkan dokumen LPJ.'}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setActiveTab('users')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-amber-900 bg-white border border-amber-300 hover:bg-amber-100 rounded-md whitespace-nowrap shrink-0"
              >
                <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Pengguna &amp; Peran</span>
              </button>
            </section>
          )}

          {driveError && (
            <div
              className="px-4 py-3 bg-red-50 border border-red-200 rounded-md flex items-center justify-between gap-2 text-xs text-red-700"
              role="alert"
            >
              <div className="flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>{driveError}</span>
              </div>
              <button
                type="button"
                onClick={() => setDriveError(null)}
                aria-label="Tutup pesan kesalahan Drive"
                className="p-1 text-red-500 hover:text-red-800"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {driveNotice && (
            <div
              className="px-4 py-3 bg-emerald-50 border border-emerald-200 rounded-md flex items-center justify-between gap-2 text-xs text-emerald-800"
              role="status"
            >
              <div className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>{driveNotice}</span>
              </div>
              <button
                type="button"
                onClick={() => setDriveNotice(null)}
                aria-label="Tutup pemberitahuan Drive"
                className="p-1 text-emerald-600 hover:text-emerald-900"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {activeTab === 'overview' && (
            <OverviewDashboard
              period={activePeriod}
              canUploadUnit={canUploadForUnit}
              canVerify={canVerify}
              onOpenUnitUpload={(unitId) => openUploadFor(unitId, 'LPJ')}
              onToggleVerify={handleToggleVerify}
            />
          )}

          {activeTab === 'matrix' && (
            <CompletenessMatrix
              period={activePeriod}
              canUploadAny={canUploadAny}
              canUploadUnit={canUploadForUnit}
              onSelectCell={(unitId, docType) => openUploadFor(unitId, docType)}
              onOpenUsersTab={() => setActiveTab('users')}
            />
          )}

          {activeTab === 'consolidation' && (
            <ConsolidationReportView
              period={activePeriod}
              satker={store.satker}
              onPreviewDocument={(doc, unitLabel) =>
                setPreviewTarget({ doc, unitLabel })
              }
            />
          )}

          {activeTab === 'users' && (
            <UsersAndRolesView
              users={store.users ?? []}
              units={activePeriod.units}
              activeEmail={activeUserEmail}
              activeUser={activeUser}
              authMode={authMode}
              authBusy={authBusy}
              onGoogleSignIn={() => void handleGoogleSignIn()}
              onLocalSignIn={handleLocalSignIn}
              onSignOutSession={handleSignOutSession}
              onRegisterUser={handleRegisterUser}
              onApproveUser={handleApproveUser}
              onRejectUser={handleRejectUser}
              onUpdateUserRoleAndUnit={handleUpdateUserRoleAndUnit}
              onDeleteUser={handleDeleteUser}
              onUpdateAdminAccessCode={handleUpdateAdminAccessCode}
            />
          )}

          {activeTab === 'settings' && (
            <SatkerSettingsView
              satker={store.satker}
              period={activePeriod}
              driveDatabase={store.driveDatabase}
              driveConnected={Boolean(driveToken)}
              onSaveSatker={handleSaveSatker}
              onUpdateUnitInfo={handleUpdateUnitInfo}
              onResetDemoData={handleResetDemoData}
              onLoadFromDrive={() => syncFromDrive()}
              onSaveToDrive={() => void handleExplicitSaveToDrive()}
              onSyncToGoogleSheets={() => void handleSyncToGoogleSheets()}
              onGoogleSignIn={() => void handleGoogleSignIn()}
            />
          )}
        </main>
      </div>

      <UploadDocumentModal
        isOpen={uploadModalOpen}
        pauseEscape={Boolean(previewTarget) || Boolean(pendingConfirm)}
        period={activePeriod}
        initialUnitId={modalUnitId}
        initialDocType={modalDocType}
        allowedUnitIds={permittedUnitIds}
        driveFolderId={activeFolderId}
        driveAccessToken={driveToken}
        onGoogleSignIn={() => void handleGoogleSignIn()}
        onClose={() => setUploadModalOpen(false)}
        onUploadDocument={handleUploadDocument}
        onSaveUnitFinancial={handleSaveUnitFinancial}
        onDeleteDocument={handleDeleteDocument}
        onPreviewDocument={(doc, unitLabel) =>
          setPreviewTarget({ doc, unitLabel })
        }
      />

      <DocumentPreviewModal
        doc={previewTarget?.doc ?? null}
        unitLabel={previewTarget?.unitLabel ?? ''}
        driveAccessToken={driveToken}
        onClose={() => setPreviewTarget(null)}
      />

      <DriveConfirmDialog
        request={pendingConfirm?.request ?? null}
        busy={confirmBusy}
        onCancel={() => pendingConfirm?.cancel()}
        onProceed={() => void handleConfirmProceed()}
      />
    </div>
  );
}
