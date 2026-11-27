import { AlertTriangle, X } from 'lucide-react';
import { useEffect } from 'react';

export interface DriveConfirmRequest {
  title: string;
  description: string;
  details?: string[];
  confirmLabel?: string;
  danger?: boolean;
  onConfirm: () => Promise<void>;
}

interface DriveConfirmDialogProps {
  request: DriveConfirmRequest | null;
  busy: boolean;
  onCancel: () => void;
  onProceed: () => void;
}

export function DriveConfirmDialog({
  request,
  busy,
  onCancel,
  onProceed,
}: DriveConfirmDialogProps) {
  useEffect(() => {
    if (!request) return;
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape' && !busy) onCancel();
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [request, busy, onCancel]);

  if (!request) return null;

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-900/60 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="drive-confirm-title"
    >
      <div className="bg-white border border-slate-200 rounded-lg w-full max-w-md overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <AlertTriangle
              className={`w-4 h-4 shrink-0 ${
                request.danger ? 'text-red-600' : 'text-blue-700'
              }`}
              aria-hidden="true"
            />
            <h2
              id="drive-confirm-title"
              className="font-display text-sm font-semibold text-slate-900"
            >
              {request.title}
            </h2>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={onCancel}
            aria-label="Tutup dialog konfirmasi"
            className="p-1 text-slate-400 hover:text-slate-700 rounded"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-3 text-xs text-slate-700 leading-relaxed">
          <p>{request.description}</p>
          {request.details && request.details.length > 0 && (
            <ul className="bg-slate-50 border border-slate-200 rounded-md p-3 space-y-1 font-mono text-[11px] text-slate-700">
              {request.details.map((item, idx) => (
                <li key={idx} className="break-all">
                  • {item}
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={onCancel}
            className="px-3.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-100 disabled:opacity-50"
          >
            Batal
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={onProceed}
            className={`px-3.5 py-1.5 text-xs font-medium text-white rounded-md disabled:opacity-50 ${
              request.danger
                ? 'bg-red-600 hover:bg-red-700'
                : 'bg-blue-700 hover:bg-blue-800'
            }`}
          >
            {busy ? 'Memproses...' : request.confirmLabel ?? 'Konfirmasi'}
          </button>
        </div>
      </div>
    </div>
  );
}
