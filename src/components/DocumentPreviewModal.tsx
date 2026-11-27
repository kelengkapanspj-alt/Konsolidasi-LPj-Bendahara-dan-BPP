import { Download, ExternalLink, FileSpreadsheet, FileText, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import * as XLSX from 'xlsx';
import type { UploadedDocument } from '../types/lpj';
import { extractPdfPagesFromBuffer } from '../utils/clientDocumentParser';
import {
  fetchDriveFileContentClient,
  fetchDrivePdfPagesClient,
} from '../utils/googleDriveClient';
import {
  downloadDocumentArtifact,
  getLocalFileBlob,
} from '../utils/localFileStore';
import { DOC_TYPE_DEFINITIONS, formatFileSize } from '../utils/lpjLogic';

interface DocumentPreviewModalProps {
  doc: UploadedDocument | null;
  unitLabel: string;
  driveAccessToken: string | null;
  onClose: () => void;
}

interface ParsedSheetPreview {
  name: string;
  rows: string[][];
}

export function DocumentPreviewModal({
  doc,
  unitLabel,
  driveAccessToken,
  onClose,
}: DocumentPreviewModalProps) {
  const [sheets, setSheets] = useState<ParsedSheetPreview[]>([]);
  const [activeSheetIdx, setActiveSheetIdx] = useState(0);
  const [loadingSheet, setLoadingSheet] = useState(false);
  const [sheetError, setSheetError] = useState<string | null>(null);
  const [pdfPages, setPdfPages] = useState<string[]>([]);
  const [loadingPdf, setLoadingPdf] = useState(false);
  const [localImageUrl, setLocalImageUrl] = useState<string | null>(null);
  const [driveImageUrl, setDriveImageUrl] = useState<string | null>(null);

  const lowerName = doc?.fileName.toLowerCase() ?? '';
  const isGoogleSheet = doc?.mimeType === 'application/vnd.google-apps.spreadsheet';
  const isGoogleDoc = doc?.mimeType === 'application/vnd.google-apps.document';
  const isPdf =
    lowerName.endsWith('.pdf') ||
    doc?.mimeType === 'application/pdf' ||
    isGoogleDoc;
  const isImage =
    /\.(png|jpe?g|webp|gif)$/i.test(lowerName) ||
    (doc?.mimeType.startsWith('image/') ?? false);
  const isSpreadsheet =
    /\.(xlsx|xls|csv)$/i.test(lowerName) || isGoogleSheet;

  useEffect(() => {
    if (!doc) return;
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose();
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [doc, onClose]);

  useEffect(() => {
    if (!doc || !isPdf) {
      setPdfPages([]);
      return;
    }

    let cancelled = false;
    async function loadPdfPreview() {
      setLoadingPdf(true);
      try {
        if (doc?.storedName) {
          const blob = await getLocalFileBlob(doc.storedName);
          if (blob) {
            const buf = await blob.arrayBuffer();
            const pages = await extractPdfPagesFromBuffer(buf);
            if (!cancelled) setPdfPages(pages);
            return;
          }
        }
        if (doc?.driveFileId && driveAccessToken) {
          const pages = await fetchDrivePdfPagesClient(
            driveAccessToken,
            doc.driveFileId,
          );
          if (!cancelled) setPdfPages(pages);
          return;
        }
        if (!cancelled) setPdfPages([]);
      } catch {
        if (!cancelled) setPdfPages([]);
      } finally {
        if (!cancelled) setLoadingPdf(false);
      }
    }

    void loadPdfPreview();
    return () => {
      cancelled = true;
    };
  }, [doc, isPdf, driveAccessToken]);

  useEffect(() => {
    if (!doc || !isSpreadsheet) {
      setSheets([]);
      setSheetError(null);
      return;
    }

    let cancelled = false;
    async function loadSpreadsheet() {
      setLoadingSheet(true);
      setSheetError(null);
      try {
        let buf: ArrayBuffer | null = null;
        if (doc?.storedName) {
          const blob = await getLocalFileBlob(doc.storedName);
          if (blob) {
            buf = await blob.arrayBuffer();
          }
        }
        if (!buf && doc?.driveFileId && driveAccessToken) {
          const content = await fetchDriveFileContentClient(
            driveAccessToken,
            doc.driveFileId,
          );
          buf = content.buffer;
        }

        if (!buf) {
          if (!cancelled) setSheets([]);
          return;
        }

        const wb = XLSX.read(buf, { type: 'array' });
        const parsed: ParsedSheetPreview[] = wb.SheetNames.map((name) => {
          const ws = wb.Sheets[name];
          const aoa = ws
            ? XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1, defval: '' })
            : [];
          return {
            name,
            rows: aoa.slice(0, 200).map((row) =>
              Array.isArray(row) ? row.map((cell) => String(cell ?? '')) : [],
            ),
          };
        });
        if (!cancelled) {
          setSheets(parsed);
          setActiveSheetIdx(0);
        }
      } catch (err) {
        if (!cancelled) {
          setSheetError(
            err instanceof Error
              ? err.message
              : 'Tidak dapat menampilkan isi spreadsheet.',
          );
        }
      } finally {
        if (!cancelled) setLoadingSheet(false);
      }
    }

    void loadSpreadsheet();
    return () => {
      cancelled = true;
    };
  }, [doc, isSpreadsheet, driveAccessToken]);

  useEffect(() => {
    let createdUrl: string | null = null;
    let cancelled = false;

    async function loadLocalImage() {
      if (!doc || !isImage || !doc.storedName) {
        setLocalImageUrl(null);
        return;
      }
      const blob = await getLocalFileBlob(doc.storedName);
      if (!blob) {
        if (!cancelled) setLocalImageUrl(null);
        return;
      }
      createdUrl = URL.createObjectURL(blob);
      if (!cancelled) setLocalImageUrl(createdUrl);
    }

    void loadLocalImage();
    return () => {
      cancelled = true;
      if (createdUrl) URL.revokeObjectURL(createdUrl);
    };
  }, [doc, isImage]);

  useEffect(() => {
    let createdUrl: string | null = null;
    let cancelled = false;

    async function loadDriveImage() {
      if (!doc || !isImage || doc.storedName || !doc.driveFileId || !driveAccessToken) {
        setDriveImageUrl(null);
        return;
      }
      try {
        const content = await fetchDriveFileContentClient(
          driveAccessToken,
          doc.driveFileId,
        );
        const blob = new Blob([content.buffer], { type: content.mimeType });
        createdUrl = URL.createObjectURL(blob);
        if (!cancelled) setDriveImageUrl(createdUrl);
      } catch {
        if (!cancelled) setDriveImageUrl(null);
      }
    }

    void loadDriveImage();
    return () => {
      cancelled = true;
      if (createdUrl) URL.revokeObjectURL(createdUrl);
    };
  }, [doc, isImage, driveAccessToken]);

  if (!doc) return null;

  const def = DOC_TYPE_DEFINITIONS.find((d) => d.key === doc.docType);
  const inlineUrl = localImageUrl ?? driveImageUrl;
  const canDownload = Boolean(doc.storedName || doc.driveFileId || doc.externalUrl);
  const activeSheet = sheets[activeSheetIdx] ?? null;

  async function handleDownloadClick() {
    if (!doc) return;
    await downloadDocumentArtifact({
      storedName: doc.storedName,
      fileName: doc.fileName,
      driveFileId: doc.driveFileId,
      externalUrl: doc.externalUrl,
    });
  }

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-900/60 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="preview-doc-title"
    >
      <div className="bg-white border border-slate-200 rounded-lg w-full max-w-5xl max-h-[92vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-4 shrink-0">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              {isSpreadsheet ? (
                <FileSpreadsheet className="w-4 h-4 text-emerald-700 shrink-0" aria-hidden="true" />
              ) : (
                <FileText className="w-4 h-4 text-blue-700 shrink-0" aria-hidden="true" />
              )}
              <h2
                id="preview-doc-title"
                className="font-display text-sm font-semibold text-slate-900 truncate"
              >
                {doc.fileName}
              </h2>
            </div>
            <p className="text-xs text-slate-500 mt-0.5 truncate">
              {unitLabel} · {def?.label ?? doc.docType}
              {doc.fileSize > 0 && (
                <>
                  {' '}· <span className="font-mono tabular-nums">{formatFileSize(doc.fileSize)}</span>
                </>
              )}
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {doc.externalUrl && (
              <a
                href={doc.externalUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 rounded-md whitespace-nowrap"
              >
                <ExternalLink className="w-3.5 h-3.5 text-blue-700" aria-hidden="true" />
                <span>Buka Link Drive</span>
              </a>
            )}
            {canDownload && (
              <button
                type="button"
                onClick={() => void handleDownloadClick()}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-md whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Unduh Dokumen</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Tutup pratinjau dokumen"
              className="p-1.5 text-slate-500 hover:text-slate-900 rounded-md"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Viewer Body */}
        <div className="flex-1 overflow-auto bg-slate-50 p-4 space-y-4">
          {doc.externalUrl && (
            <div className="bg-white border border-slate-200 rounded-md px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="text-slate-600 shrink-0">Tautan Dokumen:</span>
              <a
                href={doc.externalUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="font-mono text-blue-700 hover:underline break-all"
              >
                {doc.externalUrl}
              </a>
            </div>
          )}

          {isPdf && (
            <div className="space-y-4">
              {loadingPdf ? (
                <div className="bg-white border border-slate-200 rounded-md p-8 text-center text-xs text-slate-500">
                  Memuat pratinjau dokumen PDF...
                </div>
              ) : pdfPages.some((p) => p.trim().length > 0) ? (
                pdfPages.map((pageText, idx) => (
                  <div
                    key={idx}
                    className="bg-white border border-slate-200 rounded-md p-6 max-w-3xl mx-auto space-y-2"
                  >
                    <div className="text-[11px] font-medium text-slate-400 border-b border-slate-100 pb-1.5">
                      Halaman {idx + 1} dari {pdfPages.length}
                    </div>
                    <pre className="font-mono text-xs text-slate-800 whitespace-pre-wrap leading-relaxed">
                      {pageText.trim()}
                    </pre>
                  </div>
                ))
              ) : (
                <div className="bg-white border border-slate-200 rounded-md p-8 text-center space-y-3">
                  <p className="text-xs text-slate-600">
                    {doc.externalUrl
                      ? 'Pratinjau teks tidak tersedia atau memerlukan koneksi Google Drive. Buka tautan Google Drive atau unduh dokumen di bawah.'
                      : 'Dokumen PDF ini berupa pindai gambar atau belum memuat teks. Klik tombol di bawah untuk mengunduh berkas asli.'}
                  </p>
                  <div className="flex flex-wrap items-center justify-center gap-2">
                    {doc.externalUrl && (
                      <a
                        href={doc.externalUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-md"
                      >
                        <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Buka di Google Drive</span>
                      </a>
                    )}
                    {canDownload && (
                      <button
                        type="button"
                        onClick={() => void handleDownloadClick()}
                        className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md"
                      >
                        <Download className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Unduh {doc.fileName}</span>
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}

          {isImage && inlineUrl && (
            <div className="flex items-center justify-center min-h-[50vh] bg-white border border-slate-200 rounded-md p-4">
              <img
                src={inlineUrl}
                alt={doc.fileName}
                referrerPolicy="no-referrer"
                className="max-w-full max-h-[68vh] object-contain"
              />
            </div>
          )}

          {isSpreadsheet && (
            <div className="bg-white border border-slate-200 rounded-md overflow-hidden">
              {loadingSheet ? (
                <div className="p-8 text-center text-xs text-slate-500">
                  Memuat isi spreadsheet...
                </div>
              ) : sheetError ? (
                <div className="p-8 text-center text-xs text-red-600">
                  {sheetError}
                </div>
              ) : sheets.length === 0 ? (
                <div className="p-8 text-center text-xs text-slate-600 space-y-3">
                  <p>
                    {doc.externalUrl
                      ? 'Silakan buka tautan Google Drive atau masuk dengan akun Google untuk melihat isi spreadsheet langsung.'
                      : 'Berkas spreadsheet kosong.'}
                  </p>
                  {doc.externalUrl && (
                    <a
                      href={doc.externalUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-md"
                    >
                      <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Buka Tautan Spreadsheet</span>
                    </a>
                  )}
                </div>
              ) : (
                <div>
                  {sheets.length > 1 && (
                    <div className="px-3 py-2 border-b border-slate-200 bg-slate-50 flex flex-wrap items-center gap-1">
                      {sheets.map((s, idx) => (
                        <button
                          key={s.name}
                          type="button"
                          onClick={() => setActiveSheetIdx(idx)}
                          className={`px-3 py-1 text-xs font-medium rounded ${
                            idx === activeSheetIdx
                              ? 'bg-white text-slate-900 border border-slate-200'
                              : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          {s.name}
                        </button>
                      ))}
                    </div>
                  )}
                  <div className="overflow-auto max-h-[64vh]">
                    <table className="w-full text-left border-collapse text-xs">
                      <tbody>
                        {activeSheet?.rows.map((row, rIdx) => (
                          <tr
                            key={rIdx}
                            className={
                              rIdx === 0
                                ? 'bg-slate-100 font-semibold text-slate-900'
                                : 'border-t border-slate-100 hover:bg-slate-50/70'
                            }
                          >
                            <td className="px-2.5 py-1.5 font-mono text-[10px] text-slate-400 border-r border-slate-200 bg-slate-50 w-10 text-center">
                              {rIdx + 1}
                            </td>
                            {row.map((cell, cIdx) => (
                              <td
                                key={cIdx}
                                className="px-3 py-1.5 border-r border-slate-100 whitespace-nowrap font-mono tabular-nums text-slate-800"
                              >
                                {cell}
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          )}

          {!isPdf && (!isImage || !inlineUrl) && !isSpreadsheet && (
            <div className="bg-white border border-slate-200 rounded-md p-8 text-center space-y-3">
              <p className="text-xs text-slate-600">
                {doc.externalUrl
                  ? 'Dokumen ini tersimpan dalam bentuk tautan. Klik tombol di bawah untuk membuka tautan Google Drive atau mengunduh berkas.'
                  : 'Pratinjau langsung tidak tersedia untuk format berkas ini. Silakan unduh berkas untuk membukanya.'}
              </p>
              <div className="flex flex-wrap items-center justify-center gap-2">
                {doc.externalUrl && (
                  <a
                    href={doc.externalUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-md"
                  >
                    <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Buka Tautan Dokumen</span>
                  </a>
                )}
                {canDownload && (
                  <button
                    type="button"
                    onClick={() => void handleDownloadClick()}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md"
                  >
                    <Download className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Unduh {doc.fileName}</span>
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
