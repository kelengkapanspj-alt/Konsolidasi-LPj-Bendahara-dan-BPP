import { CheckCircle2, FilePlus2, Minus } from 'lucide-react';
import type { DocTypeKey, MonthlyPeriod } from '../types/lpj';
import {
  DOC_TYPE_DEFINITIONS,
  evaluateUnitCompleteness,
} from '../utils/lpjLogic';

interface CompletenessMatrixProps {
  period: MonthlyPeriod;
  onSelectCell: (unitId: string, docType: DocTypeKey) => void;
}

export function CompletenessMatrix({
  period,
  onSelectCell,
}: CompletenessMatrixProps) {
  return (
    <div className="space-y-4">
      <div className="bg-white border border-slate-200 rounded-lg p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
        <div>
          <h2 className="font-display text-sm font-semibold text-slate-900">
            Matriks Kelengkapan Berkas LPJ ({period.label})
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Klik sel pada tabel untuk mengunggah atau mengganti dokumen per unit kerja dan jenis pembukuan.
          </p>
        </div>
        <div className="flex items-center gap-4 text-xs text-slate-600 whitespace-nowrap">
          <span className="inline-flex items-center gap-1.5">
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" aria-hidden="true" />
            <span>Tersedia</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <FilePlus2 className="w-3.5 h-3.5 text-amber-600" aria-hidden="true" />
            <span>Wajib Belum Ada</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <Minus className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
            <span>Opsional</span>
          </span>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold text-slate-600">
                <th className="py-2.5 px-3 whitespace-nowrap">Unit Kerja</th>
                {DOC_TYPE_DEFINITIONS.map((def) => (
                  <th
                    key={def.key}
                    className="py-2.5 px-1.5 text-center whitespace-nowrap"
                    title={def.label}
                  >
                    {def.shortLabel}
                    {def.required && (
                      <span className="text-red-600 ml-0.5" aria-hidden="true">
                        *
                      </span>
                    )}
                  </th>
                ))}
                <th className="py-2.5 px-3 text-right whitespace-nowrap">Kepatuhan</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 text-xs">
              {period.units.map((unit) => {
                const evalResult = evaluateUnitCompleteness(unit);
                return (
                  <tr key={unit.id} className="hover:bg-slate-50/70 transition-colors">
                    <td className="py-2 px-3 align-middle whitespace-nowrap">
                      <div className="flex items-center gap-1.5">
                        <span className="font-mono text-[11px] font-semibold text-slate-700 bg-slate-100 px-1.5 py-0.5 rounded">
                          {unit.kode}
                        </span>
                        <span
                          title={unit.namaUnit}
                          className="font-medium text-slate-900 truncate max-w-[165px]"
                        >
                          {unit.namaUnit}
                        </span>
                      </div>
                    </td>
                    {DOC_TYPE_DEFINITIONS.map((def) => {
                      const docs = unit.documents.filter((d) => d.docType === def.key);
                      const hasDoc = docs.length > 0;
                      return (
                        <td key={def.key} className="py-1.5 px-1 text-center align-middle">
                          <button
                            type="button"
                            onClick={() => onSelectCell(unit.id, def.key)}
                            aria-label={`${hasDoc ? 'Lihat atau perbarui' : 'Unggah'} ${def.label} untuk ${unit.kode}`}
                            className={`w-full min-h-[32px] px-1.5 py-1 rounded border text-[11px] font-medium inline-flex items-center justify-center gap-1 transition-colors whitespace-nowrap ${
                              hasDoc
                                ? 'border-emerald-200 bg-emerald-50/60 text-emerald-700 hover:bg-emerald-100/70'
                                : def.required
                                  ? 'border-amber-200 bg-amber-50/50 text-amber-700 hover:bg-amber-100/60'
                                  : 'border-slate-200 bg-white text-slate-400 hover:text-slate-700 hover:bg-slate-50'
                            }`}
                          >
                            {hasDoc ? (
                              <>
                                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                                <span>{docs.length > 1 ? `${docs.length} File` : 'Ada'}</span>
                              </>
                            ) : def.required ? (
                              <>
                                <FilePlus2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                                <span>Unggah</span>
                              </>
                            ) : (
                              <span>—</span>
                            )}
                          </button>
                        </td>
                      );
                    })}
                    <td className="py-2 px-3 text-right align-middle font-mono tabular-nums font-semibold text-slate-800 whitespace-nowrap">
                      {evalResult.uploadedRequiredCount}/{evalResult.totalRequiredCount} ({evalResult.completenessPercent}%)
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
