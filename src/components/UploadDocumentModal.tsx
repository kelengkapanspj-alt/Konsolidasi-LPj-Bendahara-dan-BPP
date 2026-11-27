import {
  AlertCircle,
  CheckCircle2,
  Download,
  ExternalLink,
  Eye,
  FileSpreadsheet,
  FolderOpen,
  Link2,
  RefreshCw,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { DEFAULT_DRIVE_FOLDER_ID } from '../data/seedData';
import type {
  DocTypeKey,
  DocumentSourceType,
  MonthlyPeriod,
  TreasuryUnit,
  UnitFinancialData,
  UploadedDocument,
} from '../types/lpj';
import { parseExcelOrCsvFile } from '../utils/exportReports';
import {
  DOC_TYPE_DEFINITIONS,
  buildGoogleDriveFileViewUrl,
  buildGoogleDriveFolderUrl,
  calculateUnitTotals,
  extractGoogleDriveFileId,
  formatFileSize,
  formatRupiah,
  isValidDocumentHttpUrl,
} from '../utils/lpjLogic';
import { GoogleSignInButton } from './GoogleSignInButton';

export interface DriveFolderFileItem {
  id: string;
  name: string;
  mimeType: string;
  size: number;
  webViewLink: string;
  webContentLink: string | null;
  modifiedTime: string | null;
}

interface UploadDocumentModalProps {
  isOpen: boolean;
  pauseEscape?: boolean;
  period: MonthlyPeriod;
  initialUnitId: string;
  initialDocType: DocTypeKey;
  driveFolderId: string;
  driveAccessToken: string | null;
  onGoogleSignIn: () => void;
  onClose: () => void;
  onUploadDocument: (params: {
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
  }) => Promise<void>;
  onSaveUnitFinancial: (params: {
    unitId: string;
    financial: UnitFinancialData;
    catatan: string;
    verifiedByBP: boolean;
  }) => Promise<void>;
  onDeleteDocument: (unitId: string, docId: string) => Promise<void>;
  onPreviewDocument: (doc: UploadedDocument, unitLabel: string) => void;
}

const FINANCIAL_FIELDS: Array<{
  key: keyof UnitFinancialData;
  label: string;
}> = [
  { key: 'saldoAwal', label: 'Saldo Awal (Rp)' },
  { key: 'penerimaanUP', label: 'Penerimaan UP (Rp)' },
  { key: 'penerimaanGUTU', label: 'Penerimaan GU / TU (Rp)' },
  { key: 'penerimaanLS', label: 'Penerimaan LS (Rp)' },
  { key: 'pengeluaranUPGU', label: 'Pengeluaran UP / GU (Rp)' },
  { key: 'pengeluaranLS', label: 'Pengeluaran LS (Rp)' },
  { key: 'pungutanPajak', label: 'Pungutan Pajak (Rp)' },
  { key: 'setoranPajak', label: 'Setoran Pajak (Rp)' },
  { key: 'kasTunai', label: 'Saldo Kas Tunai (Rp)' },
  { key: 'kasBank', label: 'Saldo Kas Bank (Rp)' },
  { key: 'saldoRekeningKoran', label: 'Saldo Rekening Koran (Rp)' },
  { key: 'saldoUP', label: 'Sisa / Saldo UP (Rp)' },
];

type InputMode = 'link' | 'drive_picker' | 'file';

export function UploadDocumentModal({
  isOpen,
  pauseEscape = false,
  period,
  initialUnitId,
  initialDocType,
  driveFolderId,
  driveAccessToken,
  onGoogleSignIn,
  onClose,
  onUploadDocument,
  onSaveUnitFinancial,
  onDeleteDocument,
  onPreviewDocument,
}: UploadDocumentModalProps) {
  const [selectedUnitId, setSelectedUnitId] = useState(initialUnitId);
  const [selectedDocType, setSelectedDocType] = useState<DocTypeKey>(initialDocType);
  const [inputMode, setInputMode] = useState<InputMode>('link');

  // Link input state
  const [linkUrl, setLinkUrl] = useState('');
  const [linkName, setLinkName] = useState('');
  const [resolvedDriveMeta, setResolvedDriveMeta] = useState<{
    fileId: string;
    fileName: string;
    mimeType: string;
    fileSize: number;
    webViewLink: string;
  } | null>(null);

  // Drive folder picker state
  const [folderFiles, setFolderFiles] = useState<DriveFolderFileItem[]>([]);
  const [loadingFolderFiles, setLoadingFolderFiles] = useState(false);

  // Local file state
  const [selectedFileData, setSelectedFileData] = useState<{
    fileName: string;
    mimeType: string;
    fileSize: number;
    fileBase64: string;
  } | null>(null);

  const [keterangan, setKeterangan] = useState('');
  const [financial, setFinancial] = useState<UnitFinancialData>(() => {
    const unit = period.units.find((u) => u.id === initialUnitId) ?? period.units[0];
    return { ...unit.financial };
  });
  const [catatan, setCatatan] = useState('');
  const [verifiedByBP, setVerifiedByBP] = useState(false);
  const [parseNotice, setParseNotice] = useState<string | null>(null);
  const [parsingFile, setParsingFile] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const activeFolderId = driveFolderId || DEFAULT_DRIVE_FOLDER_ID;
  const activeUnit: TreasuryUnit = useMemo(() => {
    return period.units.find((u) => u.id === selectedUnitId) ?? period.units[0];
  }, [period.units, selectedUnitId]);

  useEffect(() => {
    if (!isOpen) return;
    setSelectedUnitId(initialUnitId);
    setSelectedDocType(initialDocType);
    setSelectedFileData(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
    setLinkUrl('');
    setLinkName('');
    setResolvedDriveMeta(null);
    setKeterangan('');
    setParseNotice(null);
    setErrorMsg(null);
  }, [isOpen, initialUnitId, initialDocType]);

  useEffect(() => {
    if (!isOpen) return;
    setFinancial({ ...activeUnit.financial });
    setCatatan(activeUnit.catatan);
    setVerifiedByBP(activeUnit.verifiedByBP);
  }, [isOpen, activeUnit]);

  useEffect(() => {
    if (!isOpen || pauseEscape) return;
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose();
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, pauseEscape, onClose]);

  const loadDriveFolderFiles = useCallback(async () => {
    if (!driveAccessToken) return;
    setLoadingFolderFiles(true);
    setErrorMsg(null);
    try {
      const res = await fetch(
        `/api/drive/folder-files?folderId=${encodeURIComponent(activeFolderId)}`,
        {
          headers: { Authorization: `Bearer ${driveAccessToken}` },
        },
      );
      const data = (await res.json()) as {
        files?: DriveFolderFileItem[];
        error?: string;
      };
      if (!res.ok) {
        throw new Error(data.error || 'Gagal memuat berkas dari folder Google Drive.');
      }
      setFolderFiles(data.files ?? []);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Gagal memuat berkas Google Drive.',
      );
    } finally {
      setLoadingFolderFiles(false);
    }
  }, [driveAccessToken, activeFolderId]);

  useEffect(() => {
    if (isOpen && inputMode === 'drive_picker' && driveAccessToken) {
      void loadDriveFolderFiles();
    }
  }, [isOpen, inputMode, driveAccessToken, loadDriveFolderFiles]);

  const computedTotals = useMemo(() => calculateUnitTotals(financial), [financial]);

  if (!isOpen) return null;

  function bufferToBase64(buffer: ArrayBuffer): string {
    const bytes = new Uint8Array(buffer);
    const chunkSize = 0x8000;
    const chunks: string[] = [];
    for (let i = 0; i < bytes.length; i += chunkSize) {
      chunks.push(String.fromCharCode(...bytes.subarray(i, i + chunkSize)));
    }
    return btoa(chunks.join(''));
  }

  async function handleResolveDriveLink(targetUrl?: string, targetFileId?: string) {
    const urlToResolve = (targetUrl ?? linkUrl).trim();
    const fileId = targetFileId ?? extractGoogleDriveFileId(urlToResolve);
    if (!driveAccessToken) {
      setErrorMsg('Masuk dengan Google terlebih dahulu untuk mengambil metadata dan mengekstrak angka dari tautan Drive secara otomatis.');
      return;
    }
    if (!fileId && !urlToResolve) {
      setErrorMsg('Tempel tautan file Google Drive terlebih dahulu.');
      return;
    }
    setParsingFile(true);
    setErrorMsg(null);
    setParseNotice(null);
    try {
      const res = await fetch('/api/drive/resolve-link', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${driveAccessToken}`,
        },
        body: JSON.stringify({
          linkUrl: urlToResolve,
          fileId: fileId ?? undefined,
        }),
      });
      const data = (await res.json()) as {
        fileId?: string;
        fileName?: string;
        mimeType?: string;
        fileSize?: number;
        webViewLink?: string;
        parseReport?: {
          matchedFields: Partial<UnitFinancialData>;
          matchedCount: number;
        };
        error?: string;
      };
      if (!res.ok || !data.fileId) {
        throw new Error(data.error || 'Gagal membaca file dari tautan Google Drive.');
      }

      const viewLink = data.webViewLink || buildGoogleDriveFileViewUrl(data.fileId);
      setResolvedDriveMeta({
        fileId: data.fileId,
        fileName: data.fileName || `Dokumen_${data.fileId.slice(0, 8)}`,
        mimeType: data.mimeType || 'application/vnd.google-apps.file',
        fileSize: data.fileSize ?? 0,
        webViewLink: viewLink,
      });
      setLinkUrl(viewLink);
      setLinkName(data.fileName || '');
      if (data.parseReport && data.parseReport.matchedCount > 0) {
        setFinancial((prev) => ({
          ...prev,
          ...data.parseReport!.matchedFields,
        }));
        setParseNotice(
          `Tautan "${data.fileName}" berhasil dibaca dan ${data.parseReport.matchedCount} pos keuangan terisi otomatis.`,
        );
      } else {
        setParseNotice(
          `Tautan "${data.fileName}" siap disimpan sebagai link dokumen pada ${activeUnit.kode}.`,
        );
      }
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Gagal membaca tautan Google Drive.',
      );
    } finally {
      setParsingFile(false);
    }
  }

  async function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0] ?? null;
    setSelectedFileData(null);
    setParseNotice(null);
    setErrorMsg(null);

    if (!file) return;
    if (file.size > 20 * 1024 * 1024) {
      setErrorMsg('Ukuran berkas melebihi batas maksimum 20 MB.');
      return;
    }

    setParsingFile(true);
    let fileBase64 = '';
    try {
      const arrayBuf = await file.arrayBuffer();
      fileBase64 = bufferToBase64(arrayBuf);
      setSelectedFileData({
        fileName: file.name,
        mimeType: file.type || 'application/octet-stream',
        fileSize: file.size,
        fileBase64,
      });
    } catch {
      setParsingFile(false);
      setErrorMsg('Berkas gagal dibaca dari perangkat. Silakan pilih kembali berkas.');
      return;
    }

    const lower = file.name.toLowerCase();

    if (lower.endsWith('.xlsx') || lower.endsWith('.xls') || lower.endsWith('.csv')) {
      try {
        const result = await parseExcelOrCsvFile(file);
        if (result.matchedCount > 0) {
          setFinancial((prev) => ({
            ...prev,
            ...result.matchedFields,
          }));
          setParseNotice(
            `Berhasil mengekstrak ${result.matchedCount} pos keuangan dari "${file.name}".`,
          );
        } else {
          setParseNotice(`Berkas "${file.name}" siap diunggah.`);
        }
      } catch {
        setParseNotice(`Berkas "${file.name}" siap diunggah.`);
      } finally {
        setParsingFile(false);
      }
      return;
    }

    if (lower.endsWith('.pdf')) {
      try {
        const res = await fetch('/api/parse-document', {
          method: 'POST',
          credentials: 'same-origin',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            fileName: file.name,
            fileBase64,
          }),
        });
        if (res.ok) {
          const parsed = (await res.json()) as {
            matchedFields: Partial<UnitFinancialData>;
            matchedCount: number;
          };
          if (parsed.matchedCount > 0) {
            setFinancial((prev) => ({
              ...prev,
              ...parsed.matchedFields,
            }));
            setParseNotice(
              `Berhasil membaca ${parsed.matchedCount} pos keuangan dari PDF "${file.name}".`,
            );
          } else {
            setParseNotice(`PDF "${file.name}" siap diunggah.`);
          }
        }
      } catch {
        setParseNotice(`PDF "${file.name}" siap diunggah.`);
      } finally {
        setParsingFile(false);
      }
      return;
    }

    setParsingFile(false);
  }

  function handleNumericChange(key: keyof UnitFinancialData, rawValue: string) {
    const num = rawValue === '' ? 0 : Number(rawValue);
    if (!Number.isFinite(num) || num < 0) {
      setErrorMsg('Nominal keuangan tidak boleh bernilai negatif.');
      return;
    }
    setErrorMsg(null);
    setFinancial((prev) => ({
      ...prev,
      [key]: Math.round(num),
    }));
  }

  const canSubmitLink = isValidDocumentHttpUrl(linkUrl);
  const canSubmitFile = Boolean(selectedFileData);
  const canSubmitCurrentMode =
    inputMode === 'file' ? canSubmitFile : canSubmitLink;

  async function handleUploadAndSave(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);

    if (inputMode === 'file') {
      if (!selectedFileData) {
        setErrorMsg('Pilih berkas dokumen terlebih dahulu untuk diunggah.');
        return;
      }
      setSubmitting(true);
      try {
        await onUploadDocument({
          unitId: activeUnit.id,
          docType: selectedDocType,
          fileName: selectedFileData.fileName,
          mimeType: selectedFileData.mimeType,
          fileSize: selectedFileData.fileSize,
          fileBase64: selectedFileData.fileBase64,
          sourceType: driveAccessToken ? 'drive_upload' : 'local',
          keterangan,
          financial,
          catatan,
        });
        setSelectedFileData(null);
        if (fileInputRef.current) fileInputRef.current.value = '';
        setKeterangan('');
        setParseNotice(
          driveAccessToken
            ? 'Berkas diunggah ke Google Drive dan ditautkan sebagai link. Rekonsiliasi & konsolidasi diperbarui otomatis.'
            : 'Dokumen berhasil diunggah. Rekonsiliasi kas unit dan laporan konsolidasi bulanan telah diperbarui otomatis.',
        );
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : 'Gagal mengunggah dokumen.');
      } finally {
        setSubmitting(false);
      }
      return;
    }

    const trimmedUrl = linkUrl.trim();
    if (!isValidDocumentHttpUrl(trimmedUrl)) {
      setErrorMsg('Masukkan tautan dokumen yang valid (diawali https:// atau http://).');
      return;
    }

    const driveId = resolvedDriveMeta?.fileId ?? extractGoogleDriveFileId(trimmedUrl) ?? undefined;
    const defLabel = DOC_TYPE_DEFINITIONS.find((d) => d.key === selectedDocType)?.shortLabel ?? selectedDocType;
    const finalName =
      linkName.trim() ||
      resolvedDriveMeta?.fileName ||
      `${defLabel}_${activeUnit.kode}_${period.id}`;

    setSubmitting(true);
    try {
      await onUploadDocument({
        unitId: activeUnit.id,
        docType: selectedDocType,
        fileName: finalName,
        mimeType: resolvedDriveMeta?.mimeType ?? 'application/vnd.google-apps.file',
        fileSize: resolvedDriveMeta?.fileSize ?? 0,
        externalUrl: trimmedUrl,
        driveFileId: driveId,
        sourceType: 'drive_link',
        keterangan,
        financial,
        catatan,
      });
      setLinkUrl('');
      setLinkName('');
      setResolvedDriveMeta(null);
      setKeterangan('');
      setParseNotice(
        'Tautan dokumen berhasil disimpan. Rekonsiliasi kas unit dan laporan konsolidasi bulanan telah diperbarui otomatis.',
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal menyimpan tautan dokumen.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleSaveFinancialOnly() {
    setSubmitting(true);
    setErrorMsg(null);
    try {
      await onSaveUnitFinancial({
        unitId: activeUnit.id,
        financial,
        catatan,
        verifiedByBP,
      });
      setParseNotice('Data keuangan, rekonsiliasi, dan status verifikasi berhasil disimpan.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal menyimpan data unit.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleDeleteDoc(docId: string) {
    setSubmitting(true);
    setErrorMsg(null);
    try {
      await onDeleteDocument(activeUnit.id, docId);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal menghapus dokumen.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="modal-upload-title"
    >
      <div className="bg-white border border-slate-200 rounded-lg w-full max-w-4xl max-h-[92vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4 shrink-0">
          <div>
            <h2 id="modal-upload-title" className="font-display text-base font-semibold text-slate-900">
              Kelola Tautan Link LPJ &amp; Rekonsiliasi Unit
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Periode {period.label} · Folder Drive:{' '}
              <a
                href={buildGoogleDriveFolderUrl(activeFolderId)}
                target="_blank"
                rel="noopener noreferrer"
                className="font-mono text-blue-700 hover:underline"
              >
                {activeFolderId}
              </a>
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup dialog unggah dokumen"
            className="p-2 text-slate-400 hover:text-slate-700 rounded-md"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {errorMsg && (
            <div className="p-3 bg-red-50 border border-red-200 rounded-md flex items-start gap-2 text-xs text-red-700" role="alert">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
              <span>{errorMsg}</span>
            </div>
          )}

          {parsingFile && (
            <div className="p-3 bg-blue-50 border border-blue-200 rounded-md text-xs text-blue-800">
              Sedang membaca metadata &amp; isi dokumen untuk mengisi angka rekonsiliasi secara otomatis...
            </div>
          )}

          {parseNotice && (
            <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-md flex items-start gap-2 text-xs text-emerald-800">
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
              <span>{parseNotice}</span>
            </div>
          )}

          <form id="lpj-upload-form" onSubmit={handleUploadAndSave} className="space-y-5">
            {/* Unit & Document Type Selection */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label htmlFor="modal-unit-select" className="block text-xs font-medium text-slate-700 mb-1.5">
                  Unit Bendahara / BPP
                </label>
                <select
                  id="modal-unit-select"
                  value={activeUnit.id}
                  onChange={(e) => {
                    setSelectedUnitId(e.target.value);
                    setParseNotice(null);
                    setErrorMsg(null);
                  }}
                  className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
                >
                  {period.units.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.kode} — {u.namaUnit} ({u.namaBendahara})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="modal-doctype-select" className="block text-xs font-medium text-slate-700 mb-1.5">
                  Jenis Dokumen Kelengkapan
                </label>
                <select
                  id="modal-doctype-select"
                  value={selectedDocType}
                  onChange={(e) => setSelectedDocType(e.target.value as DocTypeKey)}
                  className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
                >
                  {DOC_TYPE_DEFINITIONS.map((def) => (
                    <option key={def.key} value={def.key}>
                      {def.label} {def.required ? '(Wajib)' : '(Opsional)'}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Source Mode Tabs */}
            <div className="space-y-3">
              <div className="flex flex-wrap items-center gap-1.5 border-b border-slate-200 pb-2" role="tablist" aria-label="Metode unggah dokumen">
                <button
                  type="button"
                  role="tab"
                  aria-selected={inputMode === 'link'}
                  onClick={() => {
                    setInputMode('link');
                    setErrorMsg(null);
                  }}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
                    inputMode === 'link'
                      ? 'bg-blue-700 text-white'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  <Link2 className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Tempel Tautan Link</span>
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={inputMode === 'drive_picker'}
                  onClick={() => {
                    setInputMode('drive_picker');
                    setErrorMsg(null);
                  }}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
                    inputMode === 'drive_picker'
                      ? 'bg-blue-700 text-white'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  <FolderOpen className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Pilih dari Folder Drive</span>
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={inputMode === 'file'}
                  onClick={() => {
                    setInputMode('file');
                    setErrorMsg(null);
                  }}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
                    inputMode === 'file'
                      ? 'bg-blue-700 text-white'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Unggah Berkas ke Drive</span>
                </button>
              </div>

              {inputMode === 'link' && (
                <div className="p-4 bg-slate-50 border border-slate-200 rounded-md space-y-3">
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                    <div className="md:col-span-2">
                      <label htmlFor="doc-link-url" className="block text-xs font-medium text-slate-700 mb-1">
                        Tautan Link Google Drive / URL Dokumen
                      </label>
                      <input
                        id="doc-link-url"
                        type="url"
                        value={linkUrl}
                        onChange={(e) => {
                          setLinkUrl(e.target.value);
                          setResolvedDriveMeta(null);
                        }}
                        placeholder="https://drive.google.com/file/d/.../view"
                        className="w-full h-9 px-3 text-xs font-mono bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
                      />
                    </div>
                    <div>
                      <label htmlFor="doc-link-name" className="block text-xs font-medium text-slate-700 mb-1">
                        Nama Dokumen
                      </label>
                      <input
                        id="doc-link-name"
                        type="text"
                        value={linkName}
                        onChange={(e) => setLinkName(e.target.value)}
                        placeholder="Mis. LPJ_BP00_Januari_2026.pdf"
                        className="w-full h-9 px-3 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
                      />
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      {extractGoogleDriveFileId(linkUrl) && driveAccessToken && (
                        <button
                          type="button"
                          disabled={parsingFile}
                          onClick={() => void handleResolveDriveLink()}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-800 bg-white border border-slate-300 hover:bg-slate-100 rounded-md disabled:opacity-50"
                        >
                          <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Ambil Info &amp; Ekstrak Angka Drive</span>
                        </button>
                      )}
                      {extractGoogleDriveFileId(linkUrl) && !driveAccessToken && (
                        <span className="text-[11px] text-slate-600">
                          Tautan Drive terdeteksi. Hubungkan Google untuk ekstrak otomatis, atau langsung simpan link.
                        </span>
                      )}
                    </div>
                    {canSubmitLink && (
                      <button
                        type="submit"
                        disabled={submitting || parsingFile}
                        className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-md disabled:opacity-50 whitespace-nowrap"
                      >
                        <Link2 className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>{submitting ? 'Menyimpan...' : 'Simpan Tautan Link Ini'}</span>
                      </button>
                    )}
                  </div>
                </div>
              )}

              {inputMode === 'drive_picker' && (
                <div className="p-4 bg-slate-50 border border-slate-200 rounded-md space-y-3">
                  {!driveAccessToken ? (
                    <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 py-2">
                      <p className="text-xs text-slate-700">
                        Masuk dengan Google Drive untuk menampilkan berkas di folder{' '}
                        <span className="font-mono">{activeFolderId}</span> dan menautkannya secara otomatis.
                      </p>
                      <GoogleSignInButton onClick={onGoogleSignIn} />
                    </div>
                  ) : (
                    <>
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-medium text-slate-700">
                          Berkas pada Folder Drive ({folderFiles.length})
                        </span>
                        <button
                          type="button"
                          disabled={loadingFolderFiles}
                          onClick={() => void loadDriveFolderFiles()}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-slate-700 bg-white border border-slate-300 rounded hover:bg-slate-100"
                        >
                          <RefreshCw className="w-3 h-3" aria-hidden="true" />
                          <span>Muat Ulang</span>
                        </button>
                      </div>
                      {loadingFolderFiles ? (
                        <p className="text-xs text-slate-500 py-3">Memuat daftar berkas Google Drive...</p>
                      ) : folderFiles.length === 0 ? (
                        <p className="text-xs text-slate-500 py-3">
                          Belum ada dokumen lampiran di folder Drive ini. Anda dapat mengunggah berkas melalui tab &ldquo;Unggah Berkas ke Drive&rdquo;.
                        </p>
                      ) : (
                        <div className="bg-white border border-slate-200 rounded divide-y divide-slate-200 max-h-48 overflow-y-auto">
                          {folderFiles.map((f) => (
                            <div
                              key={f.id}
                              className="px-3 py-2 flex items-center justify-between gap-3 text-xs"
                            >
                              <div className="min-w-0">
                                <p className="font-medium text-slate-900 truncate">{f.name}</p>
                                <p className="text-[11px] text-slate-500 font-mono truncate">
                                  {f.size > 0 ? formatFileSize(f.size) : 'Google Workspace File'} · {f.webViewLink}
                                </p>
                              </div>
                              <button
                                type="button"
                                disabled={parsingFile}
                                onClick={() => {
                                  setLinkUrl(f.webViewLink);
                                  setLinkName(f.name);
                                  void handleResolveDriveLink(f.webViewLink, f.id);
                                }}
                                className="px-2.5 py-1 text-[11px] font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 rounded whitespace-nowrap shrink-0"
                              >
                                Pilih &amp; Ekstrak
                              </button>
                            </div>
                          ))}
                        </div>
                      )}
                      {canSubmitLink && (
                        <div className="flex items-center justify-between gap-2 pt-1">
                          <span className="text-xs text-emerald-800 truncate">
                            Dipilih: <strong>{linkName || linkUrl}</strong>
                          </span>
                          <button
                            type="submit"
                            disabled={submitting || parsingFile}
                            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-md disabled:opacity-50 whitespace-nowrap"
                          >
                            <Link2 className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>{submitting ? 'Menyimpan...' : 'Tautkan ke Unit Ini'}</span>
                          </button>
                        </div>
                      )}
                    </>
                  )}
                </div>
              )}

              {inputMode === 'file' && (
                <div className="space-y-3">
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-end">
                    <div className="md:col-span-2">
                      <label htmlFor="lpj-file-input" className="block text-xs font-medium text-slate-700 mb-1.5">
                        Pilih Berkas (.xlsx, .xls, .csv, .pdf, .jpg, .png)
                      </label>
                      <input
                        ref={fileInputRef}
                        id="lpj-file-input"
                        type="file"
                        accept=".xlsx,.xls,.csv,.pdf,.png,.jpg,.jpeg"
                        onChange={handleFileChange}
                        className="block w-full text-xs text-slate-700 file:mr-3 file:py-2 file:px-3.5 file:rounded-md file:border file:border-slate-300 file:text-xs file:font-medium file:bg-slate-50 file:text-slate-700 hover:file:bg-slate-100 border border-slate-300 rounded-md p-1"
                      />
                    </div>
                    <div>
                      <p className="text-[11px] text-slate-500">
                        {driveAccessToken
                          ? 'Berkas akan diunggah langsung ke folder Google Drive dan disimpan sebagai tautan link.'
                          : 'Masuk dengan Google agar berkas otomatis tersimpan sebagai tautan di folder Drive.'}
                      </p>
                    </div>
                  </div>

                  {selectedFileData && (
                    <div className="px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-md flex items-center justify-between text-xs gap-3">
                      <div className="flex items-center gap-2 min-w-0">
                        <FileSpreadsheet className="w-4 h-4 text-blue-700 shrink-0" aria-hidden="true" />
                        <span className="font-medium text-slate-900 truncate">{selectedFileData.fileName}</span>
                        <span className="text-slate-500 font-mono tabular-nums shrink-0">
                          ({formatFileSize(selectedFileData.fileSize)})
                        </span>
                      </div>
                      <button
                        type="submit"
                        disabled={submitting || parsingFile}
                        className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-md disabled:opacity-50 whitespace-nowrap shrink-0"
                      >
                        <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>{submitting ? 'Mengunggah...' : 'Unggah Berkas Ini'}</span>
                      </button>
                    </div>
                  )}
                </div>
              )}

              <div>
                <label htmlFor="doc-note-input" className="block text-xs font-medium text-slate-700 mb-1">
                  Keterangan Berkas (Opsional)
                </label>
                <input
                  id="doc-note-input"
                  type="text"
                  value={keterangan}
                  onChange={(e) => setKeterangan(e.target.value)}
                  placeholder="Mis. Revisi final akhir bulan"
                  className="w-full h-9 px-3 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
            </div>

            {/* Existing Uploaded Documents / Links for Active Unit */}
            <div className="pt-3 border-t border-slate-200 space-y-2.5">
              <div className="flex items-center justify-between">
                <h3 className="font-display text-sm font-semibold text-slate-900">
                  Dokumen &amp; Tautan Tersimpan pada {activeUnit.kode} ({activeUnit.documents.length})
                </h3>
                <span className="text-[11px] text-slate-500">
                  Klik Buka Link, Lihat pratinjau, atau Unduh
                </span>
              </div>
              {activeUnit.documents.length === 0 ? (
                <p className="text-xs text-slate-500 py-2">
                  Belum ada dokumen atau tautan yang diunggah untuk unit ini pada periode {period.label}.
                </p>
              ) : (
                <div className="border border-slate-200 rounded-md divide-y divide-slate-200 max-h-56 overflow-y-auto">
                  {activeUnit.documents.map((doc) => {
                    const def = DOC_TYPE_DEFINITIONS.find((d) => d.key === doc.docType);
                    return (
                      <div
                        key={doc.id}
                        className="px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs bg-white"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="font-medium text-slate-900 shrink-0">
                              {def?.shortLabel ?? doc.docType}
                            </span>
                            <span className="text-slate-300" aria-hidden="true">·</span>
                            <span className="text-slate-800 font-medium truncate">{doc.fileName}</span>
                          </div>
                          {doc.externalUrl && (
                            <a
                              href={doc.externalUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="block text-[11px] font-mono text-blue-700 hover:underline truncate mt-0.5"
                            >
                              {doc.externalUrl}
                            </a>
                          )}
                          <div className="text-[11px] text-slate-500 font-mono tabular-nums mt-0.5">
                            {doc.fileSize > 0 ? formatFileSize(doc.fileSize) : 'Tautan Link'} ·{' '}
                            {new Date(doc.uploadedAt).toLocaleDateString('id-ID')}
                            {doc.keterangan ? ` · ${doc.keterangan}` : ''}
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          {doc.externalUrl && (
                            <a
                              href={doc.externalUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              aria-label={`Buka tautan ${doc.fileName}`}
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded whitespace-nowrap"
                            >
                              <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                              <span>Buka Link</span>
                            </a>
                          )}
                          <button
                            type="button"
                            onClick={() =>
                              onPreviewDocument(
                                doc,
                                `${activeUnit.kode} — ${activeUnit.namaUnit}`,
                              )
                            }
                            aria-label={`Lihat ${doc.fileName}`}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-slate-700 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded whitespace-nowrap"
                          >
                            <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>Lihat</span>
                          </button>
                          {(doc.storedName || doc.driveFileId) && (
                            <a
                              href={
                                doc.storedName
                                  ? `/api/files/${encodeURIComponent(doc.storedName)}?download=1`
                                  : `https://drive.google.com/uc?export=download&id=${encodeURIComponent(doc.driveFileId ?? '')}`
                              }
                              download={doc.storedName ? doc.fileName : undefined}
                              target={doc.storedName ? undefined : '_blank'}
                              rel={doc.storedName ? undefined : 'noopener noreferrer'}
                              aria-label={`Unduh ${doc.fileName}`}
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 rounded whitespace-nowrap"
                            >
                              <Download className="w-3.5 h-3.5" aria-hidden="true" />
                              <span>Unduh</span>
                            </a>
                          )}
                          <button
                            type="button"
                            disabled={submitting}
                            onClick={() => handleDeleteDoc(doc.id)}
                            aria-label={`Hapus dokumen ${doc.fileName}`}
                            className="p-1.5 text-slate-500 hover:text-red-700 border border-slate-200 rounded"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Financial Data & Automated Reconciliation */}
            <div className="pt-4 border-t border-slate-200 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                <div>
                  <h3 className="font-display text-sm font-semibold text-slate-900">
                    Data Keuangan &amp; Rekonsiliasi Kas ({activeUnit.kode})
                  </h3>
                  <p className="text-xs text-slate-500">
                    Terisi otomatis dari dokumen/link Excel, Google Sheets, atau PDF dan langsung dikonsolidasikan.
                  </p>
                </div>
                <div className="text-xs font-mono tabular-nums text-slate-700 bg-slate-100 px-3 py-1.5 rounded-md">
                  Saldo BKU Terhitung: <strong>{formatRupiah(computedTotals.saldoAkhirBKU)}</strong>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {FINANCIAL_FIELDS.map((field) => (
                  <div key={field.key}>
                    <label
                      htmlFor={`fin-${field.key}`}
                      className="block text-[11px] font-medium text-slate-600 mb-1"
                    >
                      {field.label}
                    </label>
                    <input
                      id={`fin-${field.key}`}
                      type="number"
                      min={0}
                      step={1}
                      value={financial[field.key]}
                      onChange={(e) => handleNumericChange(field.key, e.target.value)}
                      className="w-full h-9 px-2.5 text-xs font-mono tabular-nums text-right bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
                    />
                  </div>
                ))}
              </div>

              {/* Reconciliation Readout */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 bg-slate-50 border border-slate-200 rounded-md p-3 text-xs">
                <div>
                  <span className="text-slate-500 block">Kas Tunai + Kas Bank</span>
                  <span className="font-mono tabular-nums font-semibold text-slate-900">
                    {formatRupiah(computedTotals.totalKasFisikDanBank)}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 block">Selisih BKU vs Kas Fisik/Bank</span>
                  <span
                    className={`font-mono tabular-nums font-semibold ${
                      computedTotals.selisihBKUvsKas === 0 ? 'text-emerald-700' : 'text-amber-700'
                    }`}
                  >
                    {formatRupiah(computedTotals.selisihBKUvsKas)}
                    {computedTotals.selisihBKUvsKas === 0 ? ' (Sesuai)' : ' (Selisih)'}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 block">Selisih Kas Bank vs Rek. Koran</span>
                  <span
                    className={`font-mono tabular-nums font-semibold ${
                      computedTotals.selisihBankvsRekKoran === 0 ? 'text-emerald-700' : 'text-amber-700'
                    }`}
                  >
                    {formatRupiah(computedTotals.selisihBankvsRekKoran)}
                    {computedTotals.selisihBankvsRekKoran === 0 ? ' (Sesuai)' : ' (Selisih)'}
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-center">
                <div className="md:col-span-2">
                  <label htmlFor="unit-catatan" className="block text-xs font-medium text-slate-700 mb-1">
                    Catatan Verifikasi Unit
                  </label>
                  <input
                    id="unit-catatan"
                    type="text"
                    value={catatan}
                    onChange={(e) => setCatatan(e.target.value)}
                    placeholder="Tambahkan keterangan selisih atau catatan pemeriksaan..."
                    className="w-full h-9 px-3 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
                <div className="pt-4 md:pt-5">
                  <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-800 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={verifiedByBP}
                      onChange={(e) => setVerifiedByBP(e.target.checked)}
                      className="w-4 h-4 rounded border-slate-300 text-blue-700 focus:ring-blue-600"
                    />
                    <span>Tandai Terverifikasi Bendahara</span>
                  </label>
                </div>
              </div>
            </div>
          </form>
        </div>

        {/* Footer */}
        <div className="px-6 py-3.5 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-100 whitespace-nowrap"
          >
            Tutup
          </button>
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              disabled={submitting}
              onClick={handleSaveFinancialOnly}
              className="px-4 py-2 text-xs font-medium text-slate-800 bg-white border border-slate-300 rounded-md hover:bg-slate-100 disabled:opacity-50 whitespace-nowrap"
            >
              Simpan Data Keuangan
            </button>
            <button
              type="submit"
              form="lpj-upload-form"
              disabled={submitting || parsingFile || !canSubmitCurrentMode}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-md disabled:opacity-50 whitespace-nowrap"
            >
              {inputMode === 'file' ? (
                <Upload className="w-3.5 h-3.5" aria-hidden="true" />
              ) : (
                <Link2 className="w-3.5 h-3.5" aria-hidden="true" />
              )}
              <span>{inputMode === 'file' ? 'Unggah & Simpan' : 'Simpan Link & Data'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
