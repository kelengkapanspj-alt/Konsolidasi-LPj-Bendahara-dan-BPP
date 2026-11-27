import { Menu, Upload } from 'lucide-react';
import { GoogleSignInButton } from './GoogleSignInButton';
import type { NavTab } from './Sidebar';

interface TopBarProps {
  activeTab: NavTab;
  satkerName: string;
  periodLabel: string;
  driveConnected: boolean;
  driveUserEmail: string | null;
  authBusy: boolean;
  onGoogleSignIn: () => void;
  onOpenMobileMenu: () => void;
  onOpenUploadModal: () => void;
}

const TAB_TITLES: Record<NavTab, string> = {
  overview: 'Ringkasan Unit & Kelengkapan LPJ',
  matrix: 'Matriks Kelengkapan Dokumen',
  consolidation: 'Laporan Konsolidasi Bulanan',
  settings: 'Pengaturan Satker & Penandatangan',
};

export function TopBar({
  activeTab,
  satkerName,
  periodLabel,
  driveConnected,
  driveUserEmail,
  authBusy,
  onGoogleSignIn,
  onOpenMobileMenu,
  onOpenUploadModal,
}: TopBarProps) {
  return (
    <header className="h-14 bg-white border-b border-slate-200 px-4 lg:px-6 flex items-center justify-between gap-3 lg:gap-6 shrink-0">
      <div className="flex items-center gap-3 min-w-0">
        <button
          type="button"
          onClick={onOpenMobileMenu}
          aria-label="Buka menu navigasi"
          className="lg:hidden p-2 -ml-2 text-slate-600 hover:text-slate-900 rounded-md"
        >
          <Menu className="w-5 h-5" />
        </button>
        <div className="flex items-center gap-2 min-w-0 text-sm">
          <span className="font-display font-semibold text-slate-900 truncate">
            {TAB_TITLES[activeTab]}
          </span>
          <span className="hidden sm:inline text-slate-300" aria-hidden="true">
            /
          </span>
          <span className="hidden sm:inline text-slate-500 truncate max-w-[220px]">
            {satkerName}
          </span>
        </div>
      </div>

      <div className="hidden xl:flex items-center gap-2 text-xs text-slate-500 whitespace-nowrap shrink-0">
        <span>Periode</span>
        <span aria-hidden="true">·</span>
        <span className="font-medium text-slate-800">{periodLabel}</span>
      </div>

      <div className="flex items-center gap-2.5 shrink-0">
        {!driveConnected ? (
          <div className="hidden sm:block">
            <GoogleSignInButton onClick={onGoogleSignIn} disabled={authBusy} />
          </div>
        ) : (
          <span
            className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-md whitespace-nowrap"
            title={driveUserEmail ?? 'Terhubung ke Google Drive'}
          >
            <span className="w-1.5 h-1.5 bg-emerald-600 rounded-xs" aria-hidden="true" />
            <span className="max-w-[160px] truncate">{driveUserEmail ?? 'Drive Terhubung'}</span>
          </span>
        )}
        <button
          type="button"
          onClick={onOpenUploadModal}
          className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-md transition-colors whitespace-nowrap shrink-0"
        >
          <Upload className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span>Unggah / Tautkan LPJ</span>
        </button>
      </div>
    </header>
  );
}
