import {
  Building2,
  CalendarPlus,
  CheckSquare,
  FileSpreadsheet,
  FileText,
  LayoutDashboard,
  ShieldCheck,
  X,
} from 'lucide-react';
import { useState } from 'react';
import type { MonthlyPeriod } from '../types/lpj';

export type NavTab = 'overview' | 'matrix' | 'consolidation' | 'users' | 'settings';

interface SidebarProps {
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  periods: MonthlyPeriod[];
  selectedPeriodId: string;
  onSelectPeriod: (periodId: string) => void;
  onCreatePeriod: (bulan: number, tahun: number) => Promise<void>;
  onDownloadTemplate: () => void;
  pendingUsersCount?: number;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  isEmbed?: boolean;
}

const MONTH_OPTIONS = [
  { value: 1, label: 'Januari' },
  { value: 2, label: 'Februari' },
  { value: 3, label: 'Maret' },
  { value: 4, label: 'April' },
  { value: 5, label: 'Mei' },
  { value: 6, label: 'Juni' },
  { value: 7, label: 'Juli' },
  { value: 8, label: 'Agustus' },
  { value: 9, label: 'September' },
  { value: 10, label: 'Oktober' },
  { value: 11, label: 'November' },
  { value: 12, label: 'Desember' },
];

export function Sidebar({
  activeTab,
  onSelectTab,
  periods,
  selectedPeriodId,
  onSelectPeriod,
  onCreatePeriod,
  onDownloadTemplate,
  pendingUsersCount = 0,
  mobileOpen,
  onCloseMobile,
  isEmbed = false,
}: SidebarProps) {
  const [showAddPeriod, setShowAddPeriod] = useState(false);
  const [newMonth, setNewMonth] = useState(12);
  const [newYear, setNewYear] = useState(2026);
  const [creating, setCreating] = useState(false);
  const [periodError, setPeriodError] = useState<string | null>(null);

  const navItems: Array<{ id: NavTab; label: string; icon: typeof LayoutDashboard }> = [
    { id: 'overview', label: 'Ringkasan Unit', icon: LayoutDashboard },
    { id: 'matrix', label: 'Matriks Kelengkapan', icon: CheckSquare },
    { id: 'consolidation', label: 'Laporan Konsolidasi', icon: FileText },
    { id: 'users', label: 'Pengguna & Peran', icon: ShieldCheck },
    { id: 'settings', label: 'Pengaturan Satker', icon: Building2 },
  ];

  async function handleCreateSubmit(e: React.FormEvent) {
    e.preventDefault();
    setCreating(true);
    setPeriodError(null);
    try {
      await onCreatePeriod(newMonth, newYear);
      setShowAddPeriod(false);
    } catch (err) {
      setPeriodError(err instanceof Error ? err.message : 'Gagal menambah periode.');
    } finally {
      setCreating(false);
    }
  }

  const sidebarBody = (
    <div
      className={`flex flex-col h-full bg-white border-r border-slate-200 w-[240px] ${
        isEmbed ? 'pt-0' : ''
      }`}
    >
      {!isEmbed && (
        <div className="h-14 px-5 flex items-center justify-between border-b border-slate-200 shrink-0">
          <span className="font-display text-base font-bold tracking-tight text-slate-900 whitespace-nowrap">
            Konsolidasi LPJ
          </span>
          <button
            type="button"
            onClick={onCloseMobile}
            aria-label="Tutup menu navigasi"
            className="lg:hidden p-1.5 text-slate-500 hover:text-slate-900 rounded-md"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      <div className={`${isEmbed ? 'pt-0 px-3.5 pb-3.5' : 'p-4'} border-b border-slate-200`}>
        <div className="flex items-center justify-between mb-1.5">
          <label
            htmlFor="period-select"
            className="text-xs font-medium text-slate-600"
          >
            Periode Pelaporan
          </label>
          <button
            type="button"
            onClick={() => {
              setPeriodError(null);
              setShowAddPeriod((v) => !v);
            }}
            className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 hover:text-blue-800 whitespace-nowrap"
          >
            <CalendarPlus className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Tambah</span>
          </button>
        </div>

        <select
          id="period-select"
          value={selectedPeriodId}
          onChange={(e) => onSelectPeriod(e.target.value)}
          className="w-full h-9 px-2.5 text-sm font-medium text-slate-900 bg-slate-50 border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
        >
          {periods.map((p) => (
            <option key={p.id} value={p.id}>
              {p.label}
            </option>
          ))}
        </select>

        {showAddPeriod && (
          <form
            onSubmit={handleCreateSubmit}
            className="mt-3 p-3 bg-slate-50 border border-slate-200 rounded-md space-y-2.5"
          >
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label htmlFor="new-month" className="block text-[11px] text-slate-600 mb-1">
                  Bulan
                </label>
                <select
                  id="new-month"
                  value={newMonth}
                  onChange={(e) => setNewMonth(Number(e.target.value))}
                  className="w-full h-8 px-2 text-xs bg-white border border-slate-200 rounded"
                >
                  {MONTH_OPTIONS.map((m) => (
                    <option key={m.value} value={m.value}>
                      {m.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="new-year" className="block text-[11px] text-slate-600 mb-1">
                  Tahun
                </label>
                <input
                  id="new-year"
                  type="number"
                  min={2020}
                  max={2100}
                  value={newYear}
                  onChange={(e) => setNewYear(Number(e.target.value))}
                  className="w-full h-8 px-2 text-xs font-mono tabular-nums bg-white border border-slate-200 rounded"
                />
              </div>
            </div>
            {periodError && (
              <p className="text-[11px] text-red-600">{periodError}</p>
            )}
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowAddPeriod(false)}
                className="px-2.5 py-1 text-xs text-slate-600 hover:text-slate-900"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={creating}
                className="px-3 py-1 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded disabled:opacity-50"
              >
                {creating ? 'Menyimpan...' : 'Buat'}
              </button>
            </div>
          </form>
        )}
      </div>

      <nav
        aria-label="Navigasi utama"
        className={`p-3 space-y-1 ${isEmbed ? '' : 'flex-1 overflow-y-auto'}`}
      >
        {navItems.map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                onSelectTab(item.id);
                onCloseMobile();
              }}
              aria-current={active ? 'page' : undefined}
              className={`w-full flex items-center gap-2.5 px-3 py-2.5 text-sm font-medium rounded-md transition-colors whitespace-nowrap ${
                active
                  ? 'bg-blue-50 text-blue-800'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
              }`}
            >
              <Icon
                className={`w-4 h-4 shrink-0 ${
                  active ? 'text-blue-700' : 'text-slate-400'
                }`}
                aria-hidden="true"
              />
              <span>{item.label}</span>
              {item.id === 'users' && pendingUsersCount > 0 && (
                <span className="ml-auto font-mono tabular-nums text-[11px] font-semibold text-amber-700">
                  {pendingUsersCount}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      <div className="p-4 border-t border-slate-200 space-y-2.5 shrink-0">
        <p className="text-xs text-slate-500 leading-relaxed">
          Gunakan templat Excel standar untuk pengisian otomatis angka BKU, Kas Tunai, Kas Bank, dan UP.
        </p>
        <button
          type="button"
          onClick={onDownloadTemplate}
          className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50 transition-colors whitespace-nowrap"
        >
          <FileSpreadsheet className="w-4 h-4 text-emerald-700 shrink-0" aria-hidden="true" />
          <span>Unduh Template Excel</span>
        </button>
      </div>
    </div>
  );

  return (
    <>
      <aside
        className={`hidden lg:block shrink-0 ${
          isEmbed ? '' : 'sticky top-0 h-screen'
        }`}
      >
        {sidebarBody}
      </aside>
      {isEmbed && (
        <div className="lg:hidden bg-white border-b border-slate-200 px-3 pt-0 pb-3 mb-3 space-y-2.5 w-full">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <label
                htmlFor="embed-period-select"
                className="text-xs font-medium text-slate-600 whitespace-nowrap"
              >
                Periode
              </label>
              <select
                id="embed-period-select"
                value={selectedPeriodId}
                onChange={(e) => onSelectPeriod(e.target.value)}
                className="h-8 px-2.5 text-xs font-medium text-slate-900 bg-slate-50 border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
              >
                {periods.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.label}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => {
                  setPeriodError(null);
                  setShowAddPeriod((v) => !v);
                }}
                className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-blue-700 hover:text-blue-800 whitespace-nowrap"
              >
                <CalendarPlus className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Tambah</span>
              </button>
            </div>
            <button
              type="button"
              onClick={onDownloadTemplate}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50 whitespace-nowrap"
            >
              <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-700 shrink-0" aria-hidden="true" />
              <span>Template Excel</span>
            </button>
          </div>
          {showAddPeriod && (
            <form
              onSubmit={handleCreateSubmit}
              className="p-2.5 bg-slate-50 border border-slate-200 rounded-md flex flex-wrap items-end gap-2"
            >
              <div>
                <label htmlFor="embed-new-month" className="block text-[11px] text-slate-600 mb-1">
                  Bulan
                </label>
                <select
                  id="embed-new-month"
                  value={newMonth}
                  onChange={(e) => setNewMonth(Number(e.target.value))}
                  className="h-8 px-2 text-xs bg-white border border-slate-200 rounded"
                >
                  {MONTH_OPTIONS.map((m) => (
                    <option key={m.value} value={m.value}>
                      {m.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="embed-new-year" className="block text-[11px] text-slate-600 mb-1">
                  Tahun
                </label>
                <input
                  id="embed-new-year"
                  type="number"
                  min={2020}
                  max={2100}
                  value={newYear}
                  onChange={(e) => setNewYear(Number(e.target.value))}
                  className="w-20 h-8 px-2 text-xs font-mono tabular-nums bg-white border border-slate-200 rounded"
                />
              </div>
              <button
                type="submit"
                disabled={creating}
                className="h-8 px-3 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded disabled:opacity-50"
              >
                {creating ? 'Menyimpan...' : 'Buat'}
              </button>
              <button
                type="button"
                onClick={() => setShowAddPeriod(false)}
                className="h-8 px-2.5 text-xs text-slate-600 hover:text-slate-900"
              >
                Batal
              </button>
              {periodError && (
                <p className="w-full text-[11px] text-red-600">{periodError}</p>
              )}
            </form>
          )}
          <nav aria-label="Navigasi utama embed" className="flex flex-wrap gap-1.5">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onSelectTab(item.id)}
                  aria-current={active ? 'page' : undefined}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-blue-50 text-blue-800 border border-blue-200'
                      : 'text-slate-600 hover:text-slate-900 bg-slate-50 border border-slate-200'
                  }`}
                >
                  <Icon
                    className={`w-3.5 h-3.5 shrink-0 ${
                      active ? 'text-blue-700' : 'text-slate-400'
                    }`}
                    aria-hidden="true"
                  />
                  <span>{item.label}</span>
                  {item.id === 'users' && pendingUsersCount > 0 && (
                    <span className="font-mono tabular-nums text-[11px] font-semibold text-amber-700">
                      {pendingUsersCount}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>
      )}
      {!isEmbed && mobileOpen && (
        <div className="fixed inset-0 z-40 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/40"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside className="relative z-10 h-full">{sidebarBody}</aside>
        </div>
      )}
    </>
  );
}
