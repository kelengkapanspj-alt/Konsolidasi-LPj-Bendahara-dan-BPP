import { AlertTriangle, CheckCircle2, Clock, MinusCircle } from 'lucide-react';
import type { UnitStatusLabel } from '../types/lpj';

interface StatusTextProps {
  status: UnitStatusLabel;
  hasDiscrepancy?: boolean;
}

export function StatusText({ status, hasDiscrepancy = false }: StatusTextProps) {
  if (status === 'Lengkap' && !hasDiscrepancy) {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 whitespace-nowrap">
        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        <span>Lengkap</span>
      </span>
    );
  }

  if (status === 'Perlu Verifikasi' || hasDiscrepancy) {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-700 whitespace-nowrap">
        <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        <span>{hasDiscrepancy ? 'Ada Selisih' : 'Perlu Verifikasi'}</span>
      </span>
    );
  }

  if (status === 'Sebagian') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-700 whitespace-nowrap">
        <Clock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        <span>Sebagian</span>
      </span>
    );
  }

  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 whitespace-nowrap">
      <MinusCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
      <span>Belum Unggah</span>
    </span>
  );
}
