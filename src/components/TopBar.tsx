import { Lock, Menu, Upload } from 'lucide-react';
import { GoogleSignInButton } from './GoogleSignInButton';
import type { NavTab } from './Sidebar';

interface TopBarProps {
  activeTab: NavTab;
  satkerName: string;
  periodLabel: string;
  driveConnected: boolean;
  activeUserEmail: string | null;
  activeRoleLabel: string | null;
  canUploadAny: boolean;
  authBusy: boolean;
  onGoogleSignIn: () => void;
  onOpenUsersTab: () => void;
  onOpenMobileMenu: () => void;
  onOpenUploadModal: () => void;
}

const TAB_TITLES: Record<NavTab, string> = {
  overview: 'Ringkasan Unit & Kelengkapan LPJ',
  matrix: 'Matriks Kelengkapan Dokumen',
  consolidation: 'Laporan Konsolidasi Bulanan',
  users: 'Pengguna & Peran Akses',
  settings: 'Pengaturan Satker & Penandatangan',
};

export function TopBar({
  activeTab,
  satkerName,
  periodLabel,
  driveConnected,
  activeUserEmail,
  activeRoleLabel,
  canUploadAny,
  authBusy,
  onGoogleSignIn,
  onOpenUsersTab,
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
          <span className="hidden sm:inline text-slate-500 truncate max-w-[200px]">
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
        {!driveConnected && !activeUserEmail ? (
          <div className="hidden sm:block">
            <GoogleSignInButton onClick={onGoogleSignIn} disabled={authBusy} />
          </div>
        ) : (
          <button
            type="button"
            onClick={onOpenUsersTab}
            className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-md whitespace-nowrap"
            title={activeUserEmail ?? 'Status pengguna'}
          >
            <span className="max-w-[150px] truncate font-mono text-[11px]">
              {activeUserEmail ?? 'Drive Terhubung'}
            </span>
            {activeRoleLabel && (
              <>
                <span className="text-slate-300" aria-hidden="true">·</span>
                <span className="text-slate-600">{activeRoleLabel}</span>
              </>
            )}
          </button>
        )}
        <button
          type="button"
          disabled={!canUploadAny}
          onClick={onOpenUploadModal}
          aria-label={
            canUploadAny
              ? 'Unggah / Tautkan LPJ'
              : 'Unggah / Tautkan LPJ terkunci — khusus Bendahara dan BPP yang disetujui Admin'
          }
          title={
            canUploadAny
              ? 'Unggah atau tautkan dokumen LPJ'
              : 'Terkunci: Hanya email Bendahara & BPP yang didaftarkan dan disetujui Admin yang dapat mengunggah'
          }
          className={`inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
            canUploadAny
              ? 'text-white bg-blue-700 hover:bg-blue-800'
              : 'text-slate-500 bg-slate-100 border border-slate-200 cursor-not-allowed'
          }`}
        >
          {canUploadAny ? (
            <Upload className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          ) : (
            <Lock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          )}
          <span>Unggah / Tautkan LPJ</span>
        </button>
      </div>
    </header>
  );
}
