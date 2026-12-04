import { Check, FileUp, Lock, Search, SlidersHorizontal } from 'lucide-react';
import { useMemo, useState } from 'react';
import type { MonthlyPeriod, TreasuryUnit, UnitStatusLabel } from '../types/lpj';
import {
  calculateUnitTotals,
  consolidatePeriod,
  evaluateUnitCompleteness,
  formatRupiah,
} from '../utils/lpjLogic';
import { StatusText } from './StatusText';

interface OverviewDashboardProps {
  period: MonthlyPeriod;
  canUploadUnit: (unitId: string) => boolean;
  canVerify: boolean;
  onOpenUnitUpload: (unitId: string) => void;
  onToggleVerify: (unit: TreasuryUnit) => Promise<void>;
}

type FilterOption = 'ALL' | UnitStatusLabel;

export function OverviewDashboard({
  period,
  canUploadUnit,
  canVerify,
  onOpenUnitUpload,
  onToggleVerify,
}: OverviewDashboardProps) {
  const [filter, setFilter] = useState<FilterOption>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [verifyingId, setVerifyingId] = useState<string | null>(null);

  const summary = useMemo(() => consolidatePeriod(period.units), [period.units]);

  const enrichedUnits = useMemo(() => {
    return period.units.map((unit) => ({
      unit,
      totals: calculateUnitTotals(unit.financial),
      evalResult: evaluateUnitCompleteness(unit),
    }));
  }, [period.units]);

  const filteredUnits = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return enrichedUnits.filter(({ unit, evalResult }) => {
      if (filter !== 'ALL' && evalResult.status !== filter) return false;
      if (!q) return true;
      return (
        unit.kode.toLowerCase().includes(q) ||
        unit.namaUnit.toLowerCase().includes(q) ||
        unit.namaBendahara.toLowerCase().includes(q)
      );
    });
  }, [enrichedUnits, filter, searchQuery]);

  const filterButtons: Array<{ key: FilterOption; label: string; count: number }> = [
    { key: 'ALL', label: 'Semua Unit', count: period.units.length },
    { key: 'Lengkap', label: 'Lengkap', count: summary.lengkapCount },
    { key: 'Perlu Verifikasi', label: 'Perlu Verifikasi', count: summary.perluVerifikasiCount },
    { key: 'Sebagian', label: 'Sebagian', count: summary.sebagianCount },
    { key: 'Belum Unggah', label: 'Belum Unggah', count: summary.belumUnggahCount },
  ];

  async function handleVerifyClick(unit: TreasuryUnit) {
    setVerifyingId(unit.id);
    try {
      await onToggleVerify(unit);
    } finally {
      setVerifyingId(null);
    }
  }

  return (
    <div className="space-y-6">
      {/* 4-Column KPI Strip */}
      <section aria-label="Ringkasan Keuangan Konsolidasi" className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <p className="text-xs font-medium text-slate-500">Total Penerimaan Konsolidasi</p>
          <p className="mt-1.5 text-xl font-semibold font-mono tabular-nums text-slate-900">
            {formatRupiah(summary.totalPenerimaan)}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Saldo Awal: <span className="font-mono tabular-nums">{formatRupiah(summary.totalSaldoAwal)}</span>
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <p className="text-xs font-medium text-slate-500">Total Realisasi Pengeluaran</p>
          <p className="mt-1.5 text-xl font-semibold font-mono tabular-nums text-slate-900">
            {formatRupiah(summary.totalPengeluaran)}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            UP/GU + LS + Setoran Pajak
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <p className="text-xs font-medium text-slate-500">Saldo Kas Akhir (BKU)</p>
          <p className="mt-1.5 text-xl font-semibold font-mono tabular-nums text-slate-900">
            {formatRupiah(summary.totalSaldoAkhirBKU)}
          </p>
          <p className="mt-1 text-xs text-slate-500 flex flex-wrap items-center gap-x-1.5">
            <span className="whitespace-nowrap">
              Tunai <span className="font-mono tabular-nums">{formatRupiah(summary.totalKasTunai)}</span>
            </span>
            <span aria-hidden="true">·</span>
            <span className="whitespace-nowrap">
              Bank <span className="font-mono tabular-nums">{formatRupiah(summary.totalKasBank)}</span>
            </span>
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <p className="text-xs font-medium text-slate-500">Kelengkapan Dokumen Wajib</p>
          <p className="mt-1.5 text-xl font-semibold font-mono tabular-nums text-slate-900">
            {summary.overallDocCompliancePercent}%
          </p>
          <p className="mt-1 text-xs text-slate-500 whitespace-nowrap">
            <span className="font-mono tabular-nums">{summary.uploadedRequiredSlots}</span> dari{' '}
            <span className="font-mono tabular-nums">{summary.totalRequiredSlots}</span> berkas · {summary.lengkapCount}/11 lengkap
          </p>
        </div>
      </section>

      {/* Filter & Search Toolbar */}
      <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="p-4 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-md" role="tablist" aria-label="Filter status unit">
            {filterButtons.map((btn) => {
              const active = filter === btn.key;
              return (
                <button
                  key={btn.key}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setFilter(btn.key)}
                  className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {btn.label} ({btn.count})
                </button>
              );
            })}
          </div>

          <div className="relative w-full lg:w-64 shrink-0">
            <Search
              className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari kode, unit, atau bendahara..."
              aria-label="Cari kode, unit, atau bendahara"
              className="w-full h-9 pl-9 pr-3 text-xs bg-slate-50 border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>
        </div>

        {/* High-Density 11-Unit Ledger Table */}
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold text-slate-600">
                <th className="py-2.5 pl-4 pr-2 whitespace-nowrap">Unit Kerja &amp; Petugas</th>
                <th className="py-2.5 px-2 text-right whitespace-nowrap">Penerimaan (Rp)</th>
                <th className="py-2.5 px-2 text-right whitespace-nowrap">Pengeluaran (Rp)</th>
                <th className="py-2.5 px-2 text-right whitespace-nowrap">Saldo BKU (Rp)</th>
                <th className="py-2.5 px-2 text-right whitespace-nowrap">Kas + Bank (Rp)</th>
                <th className="py-2.5 px-2 text-center whitespace-nowrap">Berkas</th>
                <th className="py-2.5 px-2 whitespace-nowrap">Status</th>
                <th className="py-2.5 pl-2 pr-4 text-right whitespace-nowrap">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 text-xs">
              {filteredUnits.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-12 px-4 text-center text-slate-500">
                    Tidak ada unit Bendahara atau BPP yang sesuai dengan filter pencarian saat ini.
                  </td>
                </tr>
              ) : (
                filteredUnits.map(({ unit, totals, evalResult }) => {
                  const hasSelisih = evalResult.hasDiscrepancy;
                  const canQuickVerify =
                    evalResult.missingRequiredDocs.length === 0 && !hasSelisih;
                  const fmtNum = (n: number) =>
                    new Intl.NumberFormat('id-ID').format(Math.round(n));
                  return (
                    <tr
                      key={unit.id}
                      className="hover:bg-slate-50/80 transition-colors"
                    >
                      <td className="py-2 pl-4 pr-2 align-middle">
                        <div className="flex items-center gap-2 whitespace-nowrap">
                          <span className="font-mono text-[10px] font-semibold text-slate-700 bg-slate-100 px-1.5 py-0.5 rounded shrink-0">
                            {unit.kode}
                          </span>
                          <span
                            className="font-medium text-slate-900 truncate max-w-[200px]"
                            title={unit.namaUnit}
                          >
                            {unit.namaUnit}
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-500 truncate max-w-[250px] mt-0.5">
                          {unit.namaBendahara}
                        </div>
                      </td>
                      <td className="py-2 px-2 align-middle text-right font-mono tabular-nums text-[11px] text-slate-800 whitespace-nowrap">
                        {fmtNum(totals.totalPenerimaan)}
                      </td>
                      <td className="py-2 px-2 align-middle text-right font-mono tabular-nums text-[11px] text-slate-800 whitespace-nowrap">
                        {fmtNum(totals.totalPengeluaran)}
                      </td>
                      <td className="py-2 px-2 align-middle text-right font-mono tabular-nums text-[11px] font-medium text-slate-900 whitespace-nowrap">
                        {fmtNum(totals.saldoAkhirBKU)}
                      </td>
                      <td className="py-2 px-2 align-middle text-right font-mono tabular-nums text-[11px] whitespace-nowrap">
                        <span className={hasSelisih ? 'text-amber-700 font-medium' : 'text-slate-700'}>
                          {fmtNum(totals.totalKasFisikDanBank)}
                        </span>
                      </td>
                      <td className="py-2 px-2 align-middle text-center font-mono tabular-nums text-[11px] whitespace-nowrap">
                        <span className="text-slate-900 font-medium">
                          {evalResult.uploadedRequiredCount}/{evalResult.totalRequiredCount}
                        </span>
                      </td>
                      <td className="py-2 px-2 align-middle whitespace-nowrap">
                        <StatusText
                          status={evalResult.status}
                          hasDiscrepancy={hasSelisih}
                        />
                      </td>
                      <td className="py-2 pl-2 pr-4 align-middle text-right whitespace-nowrap">
                        <div className="inline-flex items-center justify-end gap-1.5">
                          {canQuickVerify && canVerify && (
                            <button
                              type="button"
                              disabled={verifyingId === unit.id}
                              onClick={() => handleVerifyClick(unit)}
                              aria-label={
                                unit.verifiedByBP
                                  ? `Batalkan verifikasi ${unit.kode}`
                                  : `Verifikasi ${unit.kode}`
                              }
                              className={`inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium rounded border transition-colors whitespace-nowrap ${
                                unit.verifiedByBP
                                  ? 'border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                              }`}
                            >
                              <Check className="w-3 h-3" aria-hidden="true" />
                              <span>{unit.verifiedByBP ? 'Terverifikasi' : 'Verifikasi'}</span>
                            </button>
                          )}
                          {canUploadUnit(unit.id) ? (
                            <button
                              type="button"
                              onClick={() => onOpenUnitUpload(unit.id)}
                              aria-label={`Kelola dokumen dan data ${unit.kode}`}
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 rounded transition-colors whitespace-nowrap"
                            >
                              {evalResult.totalUploadedDocs === 0 ? (
                                <>
                                  <FileUp className="w-3 h-3" aria-hidden="true" />
                                  <span>Unggah</span>
                                </>
                              ) : (
                                <>
                                  <SlidersHorizontal className="w-3 h-3" aria-hidden="true" />
                                  <span>Kelola</span>
                                </>
                              )}
                            </button>
                          ) : (
                            <button
                              type="button"
                              disabled
                              aria-label={`Akses unggah terkunci untuk ${unit.kode}`}
                              title="Hanya email Bendahara atau BPP yang disetujui Admin yang dapat mengunggah"
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-slate-400 bg-slate-100 border border-slate-200 rounded cursor-not-allowed whitespace-nowrap"
                            >
                              <Lock className="w-3 h-3" aria-hidden="true" />
                              <span>Terkunci</span>
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
