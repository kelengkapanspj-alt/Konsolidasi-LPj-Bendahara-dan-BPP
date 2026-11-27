import {
  AlertTriangle,
  CheckCircle2,
  Download,
  ExternalLink,
  Eye,
  FileDown,
  FileSpreadsheet,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import type { MonthlyPeriod, SatkerConfig, UploadedDocument } from '../types/lpj';
import {
  exportConsolidatedExcel,
  exportConsolidatedPDF,
} from '../utils/exportReports';
import {
  DOC_TYPE_DEFINITIONS,
  calculateUnitTotals,
  consolidatePeriod,
  evaluateUnitCompleteness,
  formatFileSize,
  formatRupiah,
} from '../utils/lpjLogic';

interface ConsolidationReportViewProps {
  period: MonthlyPeriod;
  satker: SatkerConfig;
  onPreviewDocument: (doc: UploadedDocument, unitLabel: string) => void;
}

export function ConsolidationReportView({
  period,
  satker,
  onPreviewDocument,
}: ConsolidationReportViewProps) {
  const [exportStatus, setExportStatus] = useState<string | null>(null);
  const summary = useMemo(() => consolidatePeriod(period.units), [period.units]);

  function handleExportExcel() {
    exportConsolidatedExcel(period, satker);
    setExportStatus(`Laporan Excel (${period.label}) berhasil dibuat dan diunduh.`);
  }

  function handleExportPDF() {
    exportConsolidatedPDF(period, satker);
    setExportStatus(`Laporan PDF (${period.label}) berhasil dibuat dan diunduh.`);
  }

  const allKasBalanced =
    summary.totalSelisihBKUvsKas === 0 && summary.totalSelisihBankvsRekKoran === 0;

  return (
    <div className="space-y-6">
      {/* Header & Export Toolbar */}
      <section className="bg-white border border-slate-200 rounded-lg p-5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-slate-500">
            {satker.kementerian} · Kode Satker {satker.kodeSatker}
          </p>
          <h2 className="font-display text-lg font-bold text-slate-900 mt-0.5">
            Laporan Konsolidasi Bulanan LPJ — {period.label}
          </h2>
          <p className="text-xs text-slate-600 mt-1">
            Menggabungkan pembukuan Bendahara Pengeluaran Induk dan 10 Bendahara Pengeluaran Pembantu (BPP).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={handleExportExcel}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-slate-800 bg-white border border-slate-300 rounded-md hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
          >
            <FileSpreadsheet className="w-4 h-4 text-emerald-700" aria-hidden="true" />
            <span>Unduh Excel (.xlsx)</span>
          </button>
          <button
            type="button"
            onClick={handleExportPDF}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-md transition-colors whitespace-nowrap shrink-0"
          >
            <FileDown className="w-4 h-4" aria-hidden="true" />
            <span>Unduh PDF (.pdf)</span>
          </button>
        </div>
      </section>

      {exportStatus && (
        <div
          className="px-4 py-3 bg-emerald-50 border border-emerald-200 rounded-md flex items-center gap-2 text-xs text-emerald-800"
          role="status"
        >
          <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>{exportStatus}</span>
        </div>
      )}

      {/* Automated Reconciliation Audit Summary */}
      <section aria-label="Hasil Audit Rekonsiliasi Otomatis" className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-600">Rekonsiliasi BKU vs Kas</span>
            {summary.totalSelisihBKUvsKas === 0 ? (
              <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700">
                <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                Sesuai
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 text-xs font-medium text-amber-700">
                <AlertTriangle className="w-3.5 h-3.5" aria-hidden="true" />
                Selisih
              </span>
            )}
          </div>
          <p className="mt-2 text-lg font-mono tabular-nums font-semibold text-slate-900">
            {formatRupiah(summary.totalSelisihBKUvsKas)}
          </p>
          <p className="mt-1 text-xs text-slate-500 flex flex-wrap items-center gap-x-1.5">
            <span className="whitespace-nowrap">
              BKU <span className="font-mono tabular-nums">{formatRupiah(summary.totalSaldoAkhirBKU)}</span>
            </span>
            <span aria-hidden="true">vs</span>
            <span className="whitespace-nowrap">
              Kas <span className="font-mono tabular-nums">{formatRupiah(summary.totalKasTunai + summary.totalKasBank)}</span>
            </span>
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-600">Kas Bank vs Rekening Koran</span>
            {summary.totalSelisihBankvsRekKoran === 0 ? (
              <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700">
                <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                Sesuai
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 text-xs font-medium text-amber-700">
                <AlertTriangle className="w-3.5 h-3.5" aria-hidden="true" />
                Selisih
              </span>
            )}
          </div>
          <p className="mt-2 text-lg font-mono tabular-nums font-semibold text-slate-900">
            {formatRupiah(summary.totalSelisihBankvsRekKoran)}
          </p>
          <p className="mt-1 text-xs text-slate-500 flex flex-wrap items-center gap-x-1.5">
            <span className="whitespace-nowrap">
              Bank <span className="font-mono tabular-nums">{formatRupiah(summary.totalKasBank)}</span>
            </span>
            <span aria-hidden="true">vs</span>
            <span className="whitespace-nowrap">
              Rek. Koran <span className="font-mono tabular-nums">{formatRupiah(summary.totalRekeningKoran)}</span>
            </span>
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-600">Status Kesiapan Pelaporan</span>
            {allKasBalanced && summary.lengkapCount === period.units.length ? (
              <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700">
                <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                Siap Kirim
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 text-xs font-medium text-amber-700">
                <AlertTriangle className="w-3.5 h-3.5" aria-hidden="true" />
                Dalam Proses
              </span>
            )}
          </div>
          <p className="mt-2 text-lg font-mono tabular-nums font-semibold text-slate-900">
            {summary.lengkapCount} / {period.units.length} Unit Lengkap
          </p>
          <p className="mt-1 text-xs text-slate-500 whitespace-nowrap">
            Total UP: <span className="font-mono tabular-nums">{formatRupiah(summary.totalSaldoUP)}</span>
          </p>
        </div>
      </section>

      {/* Consolidated Ledger Table */}
      <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-display text-sm font-semibold text-slate-900">
            Tabel Konsolidasi Realisasi &amp; Posisi Kas per Unit
          </h3>
          <span className="text-xs text-slate-500">
            Nominal dalam Rupiah (Rp) · 1 Bendahara Pengeluaran + 10 BPP
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold text-slate-600">
                <th className="py-2.5 pl-4 pr-2 whitespace-nowrap">Unit Kerja</th>
                <th className="py-2.5 px-2 text-right whitespace-nowrap">Saldo Awal</th>
                <th className="py-2.5 px-2 text-right whitespace-nowrap">Penerimaan</th>
                <th className="py-2.5 px-2 text-right whitespace-nowrap">Pengeluaran</th>
                <th className="py-2.5 px-2 text-right whitespace-nowrap">Saldo BKU</th>
                <th className="py-2.5 px-2 text-right whitespace-nowrap">Kas Tunai</th>
                <th className="py-2.5 px-2 text-right whitespace-nowrap">Kas Bank</th>
                <th className="py-2.5 px-2 text-right whitespace-nowrap">Rek. Koran</th>
                <th className="py-2.5 px-2 text-right whitespace-nowrap">Saldo UP</th>
                <th className="py-2.5 pl-2 pr-4 text-right whitespace-nowrap">Selisih</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 text-[11px]">
              {period.units.map((u) => {
                const t = calculateUnitTotals(u.financial);
                const ev = evaluateUnitCompleteness(u);
                const netSelisih = t.selisihBKUvsKas + t.selisihBankvsRekKoran;
                const fmtNum = (n: number) => new Intl.NumberFormat('id-ID').format(Math.round(n));
                return (
                  <tr
                    key={u.id}
                    className={
                      u.role === 'BENDAHARA_PENGELUARAN'
                        ? 'bg-blue-50/30 font-medium'
                        : 'hover:bg-slate-50/70'
                    }
                  >
                    <td className="py-2 pl-4 pr-2 text-slate-900">
                      <div className="flex items-center gap-1.5 whitespace-nowrap">
                        <span className="font-mono text-[10px] font-semibold text-slate-700 bg-slate-100 px-1.5 py-0.5 rounded shrink-0">
                          {u.kode}
                        </span>
                        <span className="truncate max-w-[140px]" title={u.namaUnit}>
                          {u.namaUnit}
                        </span>
                      </div>
                      <div className="text-[10px] text-slate-500 truncate max-w-[195px]">
                        {u.namaBendahara} · {ev.uploadedRequiredCount}/{ev.totalRequiredCount} berkas
                      </div>
                    </td>
                    <td className="py-2 px-2 text-right font-mono tabular-nums whitespace-nowrap">
                      {fmtNum(u.financial.saldoAwal)}
                    </td>
                    <td className="py-2 px-2 text-right font-mono tabular-nums whitespace-nowrap">
                      {fmtNum(t.totalPenerimaan)}
                    </td>
                    <td className="py-2 px-2 text-right font-mono tabular-nums whitespace-nowrap">
                      {fmtNum(t.totalPengeluaran)}
                    </td>
                    <td className="py-2 px-2 text-right font-mono tabular-nums font-semibold text-slate-900 whitespace-nowrap">
                      {fmtNum(t.saldoAkhirBKU)}
                    </td>
                    <td className="py-2 px-2 text-right font-mono tabular-nums whitespace-nowrap">
                      {fmtNum(u.financial.kasTunai)}
                    </td>
                    <td className="py-2 px-2 text-right font-mono tabular-nums whitespace-nowrap">
                      {fmtNum(u.financial.kasBank)}
                    </td>
                    <td className="py-2 px-2 text-right font-mono tabular-nums whitespace-nowrap">
                      {fmtNum(u.financial.saldoRekeningKoran)}
                    </td>
                    <td className="py-2 px-2 text-right font-mono tabular-nums whitespace-nowrap">
                      {fmtNum(u.financial.saldoUP)}
                    </td>
                    <td
                      className={`py-2 pl-2 pr-4 text-right font-mono tabular-nums font-medium whitespace-nowrap ${
                        netSelisih === 0 ? 'text-emerald-700' : 'text-amber-700'
                      }`}
                    >
                      {fmtNum(netSelisih)}
                    </td>
                  </tr>
                );
              })}

              {/* Subtotal 10 BPP */}
              <tr className="bg-slate-50 font-semibold text-slate-800 border-t-2 border-slate-200">
                <td className="py-2.5 pl-4 pr-2 whitespace-nowrap">Subtotal 10 BPP</td>
                <td className="py-2.5 px-2 text-right font-mono tabular-nums whitespace-nowrap">
                  {new Intl.NumberFormat('id-ID').format(Math.round(summary.bppSubtotal.saldoAwal))}
                </td>
                <td className="py-2.5 px-2 text-right font-mono tabular-nums whitespace-nowrap">
                  {new Intl.NumberFormat('id-ID').format(Math.round(summary.bppSubtotal.penerimaan))}
                </td>
                <td className="py-2.5 px-2 text-right font-mono tabular-nums whitespace-nowrap">
                  {new Intl.NumberFormat('id-ID').format(Math.round(summary.bppSubtotal.pengeluaran))}
                </td>
                <td className="py-2.5 px-2 text-right font-mono tabular-nums whitespace-nowrap">
                  {new Intl.NumberFormat('id-ID').format(Math.round(summary.bppSubtotal.saldoAkhirBKU))}
                </td>
                <td className="py-2.5 px-2 text-right font-mono tabular-nums whitespace-nowrap">
                  {new Intl.NumberFormat('id-ID').format(Math.round(summary.bppSubtotal.kasTunai))}
                </td>
                <td className="py-2.5 px-2 text-right font-mono tabular-nums whitespace-nowrap">
                  {new Intl.NumberFormat('id-ID').format(Math.round(summary.bppSubtotal.kasBank))}
                </td>
                <td className="py-2.5 px-2 text-right font-mono tabular-nums whitespace-nowrap">
                  {new Intl.NumberFormat('id-ID').format(Math.round(summary.bppSubtotal.rekeningKoran))}
                </td>
                <td className="py-2.5 px-2 text-right font-mono tabular-nums whitespace-nowrap">
                  {new Intl.NumberFormat('id-ID').format(Math.round(summary.bppSubtotal.saldoUP))}
                </td>
                <td className="py-2.5 pl-2 pr-4 text-right font-mono tabular-nums whitespace-nowrap">
                  {new Intl.NumberFormat('id-ID').format(
                    Math.round(
                      summary.bppSubtotal.kasTunai +
                        summary.bppSubtotal.kasBank -
                        summary.bppSubtotal.saldoAkhirBKU +
                        (summary.bppSubtotal.kasBank - summary.bppSubtotal.rekeningKoran),
                    ),
                  )}
                </td>
              </tr>

              {/* Grand Total Konsolidasi */}
              <tr className="bg-slate-900 text-white font-semibold">
                <td className="py-2.5 pl-4 pr-2 whitespace-nowrap">Total Konsolidasi</td>
                <td className="py-2.5 px-2 text-right font-mono tabular-nums whitespace-nowrap">
                  {new Intl.NumberFormat('id-ID').format(Math.round(summary.totalSaldoAwal))}
                </td>
                <td className="py-2.5 px-2 text-right font-mono tabular-nums whitespace-nowrap">
                  {new Intl.NumberFormat('id-ID').format(Math.round(summary.totalPenerimaan))}
                </td>
                <td className="py-2.5 px-2 text-right font-mono tabular-nums whitespace-nowrap">
                  {new Intl.NumberFormat('id-ID').format(Math.round(summary.totalPengeluaran))}
                </td>
                <td className="py-2.5 px-2 text-right font-mono tabular-nums whitespace-nowrap">
                  {new Intl.NumberFormat('id-ID').format(Math.round(summary.totalSaldoAkhirBKU))}
                </td>
                <td className="py-2.5 px-2 text-right font-mono tabular-nums whitespace-nowrap">
                  {new Intl.NumberFormat('id-ID').format(Math.round(summary.totalKasTunai))}
                </td>
                <td className="py-2.5 px-2 text-right font-mono tabular-nums whitespace-nowrap">
                  {new Intl.NumberFormat('id-ID').format(Math.round(summary.totalKasBank))}
                </td>
                <td className="py-2.5 px-2 text-right font-mono tabular-nums whitespace-nowrap">
                  {new Intl.NumberFormat('id-ID').format(Math.round(summary.totalRekeningKoran))}
                </td>
                <td className="py-2.5 px-2 text-right font-mono tabular-nums whitespace-nowrap">
                  {new Intl.NumberFormat('id-ID').format(Math.round(summary.totalSaldoUP))}
                </td>
                <td className="py-2.5 pl-2 pr-4 text-right font-mono tabular-nums whitespace-nowrap">
                  {new Intl.NumberFormat('id-ID').format(
                    Math.round(summary.totalSelisihBKUvsKas + summary.totalSelisihBankvsRekKoran),
                  )}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      {/* Document Archive — View & Download uploaded files across all 11 units */}
      <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-display text-sm font-semibold text-slate-900">
              Arsip Dokumen LPJ &amp; Kelengkapan Terunggah ({summary.totalUploadedDocuments} berkas)
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Semua dokumen yang telah diunggah dapat dilihat langsung atau diunduh dari daftar berikut.
            </p>
          </div>
        </div>

        <div className="overflow-x-auto max-h-[380px] overflow-y-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead className="sticky top-0 bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-600">
              <tr>
                <th className="py-2.5 pl-4 pr-2 whitespace-nowrap">Unit Kerja</th>
                <th className="py-2.5 px-2 whitespace-nowrap">Jenis Dokumen</th>
                <th className="py-2.5 px-2 whitespace-nowrap">Nama Berkas</th>
                <th className="py-2.5 px-2 text-right whitespace-nowrap">Ukuran</th>
                <th className="py-2.5 pl-2 pr-4 text-right whitespace-nowrap">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {period.units.every((u) => u.documents.length === 0) ? (
                <tr>
                  <td colSpan={5} className="py-8 px-4 text-center text-slate-500">
                    Belum ada dokumen yang diunggah pada periode {period.label}.
                  </td>
                </tr>
              ) : (
                period.units.flatMap((u) =>
                  u.documents.map((doc) => {
                    const def = DOC_TYPE_DEFINITIONS.find((d) => d.key === doc.docType);
                    return (
                      <tr key={doc.id} className="hover:bg-slate-50/70">
                        <td className="py-2 pl-4 pr-2 whitespace-nowrap">
                          <span className="font-mono text-[10px] font-semibold text-slate-700 bg-slate-100 px-1.5 py-0.5 rounded mr-1.5">
                            {u.kode}
                          </span>
                          <span className="text-slate-800">{u.namaUnit}</span>
                        </td>
                        <td className="py-2 px-2 text-slate-700 whitespace-nowrap">
                          {def?.label ?? doc.docType}
                        </td>
                        <td className="py-2 px-2 text-slate-900 font-medium max-w-[300px]" title={doc.externalUrl ?? doc.fileName}>
                          <div className="truncate">{doc.fileName}</div>
                          {doc.externalUrl && (
                            <a
                              href={doc.externalUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 text-[11px] font-mono text-blue-700 hover:underline truncate max-w-full"
                            >
                              <ExternalLink className="w-3 h-3 shrink-0" aria-hidden="true" />
                              <span className="truncate">{doc.externalUrl}</span>
                            </a>
                          )}
                        </td>
                        <td className="py-2 px-2 text-right font-mono tabular-nums text-slate-500 whitespace-nowrap">
                          {doc.fileSize > 0 ? formatFileSize(doc.fileSize) : 'Tautan'}
                        </td>
                        <td className="py-2 pl-2 pr-4 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            {doc.externalUrl && (
                              <a
                                href={doc.externalUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                aria-label={`Buka tautan ${doc.fileName}`}
                                className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded"
                              >
                                <ExternalLink className="w-3 h-3" aria-hidden="true" />
                                <span>Buka Link</span>
                              </a>
                            )}
                            <button
                              type="button"
                              onClick={() =>
                                onPreviewDocument(doc, `${u.kode} — ${u.namaUnit}`)
                              }
                              aria-label={`Lihat ${doc.fileName} dari ${u.kode}`}
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-slate-700 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded"
                            >
                              <Eye className="w-3 h-3" aria-hidden="true" />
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
                                aria-label={`Unduh ${doc.fileName} dari ${u.kode}`}
                                className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 rounded"
                              >
                                <Download className="w-3 h-3" aria-hidden="true" />
                                <span>Unduh</span>
                              </a>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  }),
                )
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Signatory Preview Block */}
      <section className="bg-white border border-slate-200 rounded-lg p-6">
        <h3 className="font-display text-xs font-semibold text-slate-500 mb-4">
          Blok Pengesahan Laporan (Tercantum pada Ekspor PDF &amp; Excel)
        </h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-8 text-xs text-slate-800">
          <div>
            <p>Mengetahui,</p>
            <p className="font-medium">Kuasa Pengguna Anggaran</p>
            <div className="h-12" />
            <p className="font-semibold text-slate-900">{satker.namaKPA}</p>
            <p className="font-mono tabular-nums text-slate-600">NIP. {satker.nipKPA}</p>
          </div>
          <div className="md:text-right">
            <p>
              {satker.kota}, Akhir Bulan {period.label}
            </p>
            <p className="font-medium">Bendahara Pengeluaran</p>
            <div className="h-12" />
            <p className="font-semibold text-slate-900">{satker.namaBendaharaPengeluaran}</p>
            <p className="font-mono tabular-nums text-slate-600">
              NIP. {satker.nipBendaharaPengeluaran}
            </p>
          </div>
        </div>
      </section>
    </div>
  );
}
