import {
  CheckCircle2,
  CloudDownload,
  CloudUpload,
  ExternalLink,
  FileSpreadsheet,
  RotateCcw,
  Save,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { DEFAULT_DRIVE_FOLDER_ID } from '../data/seedData';
import type { DriveDatabaseMeta, MonthlyPeriod, SatkerConfig, TreasuryUnit } from '../types/lpj';
import { buildGoogleDriveFolderUrl } from '../utils/lpjLogic';

interface SatkerSettingsViewProps {
  satker: SatkerConfig;
  period: MonthlyPeriod;
  driveDatabase?: DriveDatabaseMeta;
  driveConnected: boolean;
  isAdmin: boolean;
  onSaveSatker: (satker: SatkerConfig) => Promise<void>;
  onUpdateUnitInfo: (
    unitId: string,
    payload: { namaUnit: string; namaBendahara: string; nip: string },
  ) => Promise<void>;
  onResetDemoData: () => Promise<void>;
  onLoadFromDrive: () => Promise<void>;
  onSaveToDrive: () => void;
  onSyncToGoogleSheets: () => void;
  onGoogleSignIn: () => void;
}

export function SatkerSettingsView({
  satker,
  period,
  driveDatabase,
  driveConnected,
  isAdmin,
  onSaveSatker,
  onUpdateUnitInfo,
  onResetDemoData,
  onLoadFromDrive,
  onSaveToDrive,
  onSyncToGoogleSheets,
  onGoogleSignIn,
}: SatkerSettingsViewProps) {
  const [form, setForm] = useState<SatkerConfig>({ ...satker });
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);
  const [editingUnitId, setEditingUnitId] = useState<string | null>(null);
  const [unitDraft, setUnitDraft] = useState({
    namaUnit: '',
    namaBendahara: '',
    nip: '',
  });

  useEffect(() => {
    setForm({ ...satker });
  }, [satker]);

  async function handleSatkerSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setNotice(null);
    try {
      await onSaveSatker(form);
      setNotice('Identitas Satuan Kerja dan Penandatangan berhasil disimpan.');
    } finally {
      setSaving(false);
    }
  }

  function startEditUnit(unit: TreasuryUnit) {
    setEditingUnitId(unit.id);
    setUnitDraft({
      namaUnit: unit.namaUnit,
      namaBendahara: unit.namaBendahara,
      nip: unit.nip,
    });
  }

  async function saveEditUnit(unitId: string) {
    setSaving(true);
    setNotice(null);
    try {
      await onUpdateUnitInfo(unitId, unitDraft);
      setEditingUnitId(null);
      setNotice('Data unit Bendahara/BPP berhasil diperbarui dan berlaku untuk semua bulan.');
    } finally {
      setSaving(false);
    }
  }

  async function handleConfirmReset() {
    setSaving(true);
    setNotice(null);
    try {
      await onResetDemoData();
      setConfirmReset(false);
      setNotice('Seluruh dokumen dan data LPJ pada BP serta 10 BPP telah dikosongkan.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-6">
      {notice && (
        <div
          className="px-4 py-3 bg-emerald-50 border border-emerald-200 rounded-md flex items-center gap-2 text-xs text-emerald-800"
          role="status"
        >
          <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>{notice}</span>
        </div>
      )}

      {/* Satker & Signatories Form */}
      <form
        onSubmit={handleSatkerSubmit}
        className="bg-white border border-slate-200 rounded-lg p-6 space-y-5"
      >
        <div>
          <h2 className="font-display text-base font-semibold text-slate-900">
            Identitas Satuan Kerja &amp; Pejabat Penandatangan
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Informasi ini digunakan pada kop surat dan kolom pengesahan laporan PDF serta Excel.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label htmlFor="satker-kementerian" className="block text-xs font-medium text-slate-700 mb-1">
              Kementerian / Lembaga
            </label>
            <input
              id="satker-kementerian"
              type="text"
              required
              value={form.kementerian}
              onChange={(e) => setForm({ ...form, kementerian: e.target.value })}
              className="w-full h-9 px-3 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>
          <div>
            <label htmlFor="satker-kode" className="block text-xs font-medium text-slate-700 mb-1">
              Kode Satker
            </label>
            <input
              id="satker-kode"
              type="text"
              required
              value={form.kodeSatker}
              onChange={(e) => setForm({ ...form, kodeSatker: e.target.value })}
              className="w-full h-9 px-3 text-xs font-mono tabular-nums bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>
          <div>
            <label htmlFor="satker-nama" className="block text-xs font-medium text-slate-700 mb-1">
              Nama Satuan Kerja
            </label>
            <input
              id="satker-nama"
              type="text"
              required
              value={form.namaSatker}
              onChange={(e) => setForm({ ...form, namaSatker: e.target.value })}
              className="w-full h-9 px-3 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>
          <div>
            <label htmlFor="satker-kota" className="block text-xs font-medium text-slate-700 mb-1">
              Kota Penandatanganan
            </label>
            <input
              id="satker-kota"
              type="text"
              required
              value={form.kota}
              onChange={(e) => setForm({ ...form, kota: e.target.value })}
              className="w-full h-9 px-3 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>
          <div>
            <label htmlFor="satker-kpa" className="block text-xs font-medium text-slate-700 mb-1">
              Nama Kuasa Pengguna Anggaran (KPA)
            </label>
            <input
              id="satker-kpa"
              type="text"
              required
              value={form.namaKPA}
              onChange={(e) => setForm({ ...form, namaKPA: e.target.value })}
              className="w-full h-9 px-3 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>
          <div>
            <label htmlFor="satker-nip-kpa" className="block text-xs font-medium text-slate-700 mb-1">
              NIP KPA
            </label>
            <input
              id="satker-nip-kpa"
              type="text"
              required
              value={form.nipKPA}
              onChange={(e) => setForm({ ...form, nipKPA: e.target.value })}
              className="w-full h-9 px-3 text-xs font-mono tabular-nums bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>
          <div>
            <label htmlFor="satker-bp" className="block text-xs font-medium text-slate-700 mb-1">
              Nama Bendahara Pengeluaran
            </label>
            <input
              id="satker-bp"
              type="text"
              required
              value={form.namaBendaharaPengeluaran}
              onChange={(e) =>
                setForm({ ...form, namaBendaharaPengeluaran: e.target.value })
              }
              className="w-full h-9 px-3 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>
          <div>
            <label htmlFor="satker-nip-bp" className="block text-xs font-medium text-slate-700 mb-1">
              NIP Bendahara Pengeluaran
            </label>
            <input
              id="satker-nip-bp"
              type="text"
              required
              value={form.nipBendaharaPengeluaran}
              onChange={(e) =>
                setForm({ ...form, nipBendaharaPengeluaran: e.target.value })
              }
              className="w-full h-9 px-3 text-xs font-mono tabular-nums bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>
          {isAdmin && (
            <div className="md:col-span-2">
              <label htmlFor="satker-drive-folder" className="block text-xs font-medium text-slate-700 mb-1">
                Tautan / ID Folder Google Drive Database LPJ
              </label>
              <input
                id="satker-drive-folder"
                type="text"
                value={form.driveFolderId ?? DEFAULT_DRIVE_FOLDER_ID}
                onChange={(e) => setForm({ ...form, driveFolderId: e.target.value })}
                placeholder="https://drive.google.com/drive/folders/1JGvf0kL2mA2g1mSfF-Zfq-Qsrq7y5Ht0"
                className="w-full h-9 px-3 text-xs font-mono bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
          )}
        </div>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-md disabled:opacity-50 whitespace-nowrap"
          >
            <Save className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Simpan Pengaturan Satker</span>
          </button>
        </div>
      </form>

      {/* Google Drive, Google Sheets & LocalStorage Sync (Admin / Master Admin Only) */}
      {isAdmin && (
        <section
          aria-label="Pengaturan Tautan Google Drive dan Google Sheets"
          className="bg-white border border-slate-200 rounded-lg p-5 space-y-3"
        >
          <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3">
            <div className="space-y-1 min-w-0">
              <h3 className="font-display text-sm font-semibold text-slate-900">
                Penyimpanan Lokal, Google Drive &amp; Google Sheets
              </h3>
              <p className="text-xs text-slate-600">
                Data tersimpan otomatis di browser (<span className="font-mono">localStorage</span> &amp; IndexedDB) sehingga berjalan penuh tanpa server backend, dan dapat disinkronkan ke <span className="font-mono">{driveDatabase?.databaseFileName ?? 'lpj-database.json'}</span> maupun Google Sheets di folder Drive:
              </p>
              <a
                href={buildGoogleDriveFolderUrl(satker.driveFolderId || DEFAULT_DRIVE_FOLDER_ID)}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 text-xs font-mono text-blue-700 hover:underline break-all"
              >
                <ExternalLink className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>{buildGoogleDriveFolderUrl(satker.driveFolderId || DEFAULT_DRIVE_FOLDER_ID)}</span>
              </a>
              {driveDatabase?.spreadsheetUrl && (
                <div>
                  <a
                    href={driveDatabase.spreadsheetUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 text-xs font-mono text-emerald-700 hover:underline break-all"
                  >
                    <FileSpreadsheet className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span>Google Sheets: {driveDatabase.spreadsheetName ?? 'LPJ_Database_Konsolidasi'}</span>
                  </a>
                </div>
              )}
              {driveDatabase?.lastSyncedAt && (
                <p className="text-[11px] text-slate-500">
                  Terakhir disinkronkan: {new Date(driveDatabase.lastSyncedAt).toLocaleString('id-ID')}
                </p>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {driveConnected ? (
                <>
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => void onLoadFromDrive()}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap"
                  >
                    <CloudDownload className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Muat dari Drive</span>
                  </button>
                  <button
                    type="button"
                    disabled={saving}
                    onClick={onSaveToDrive}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-md disabled:opacity-50 whitespace-nowrap"
                  >
                    <CloudUpload className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Simpan ke Drive</span>
                  </button>
                  <button
                    type="button"
                    disabled={saving}
                    onClick={onSyncToGoogleSheets}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 hover:bg-emerald-100 rounded-md disabled:opacity-50 whitespace-nowrap"
                  >
                    <FileSpreadsheet className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Sinkronkan Google Sheets</span>
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={onGoogleSignIn}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-md whitespace-nowrap"
                >
                  <CloudUpload className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Hubungkan Google Drive &amp; Sheets</span>
                </button>
              )}
            </div>
          </div>
        </section>
      )}

      {/* Directory of Bendahara Pengeluaran + 10 BPP */}
      <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="p-4 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h3 className="font-display text-sm font-semibold text-slate-900">
              Daftar Unit Bendahara Pengeluaran &amp; 10 BPP (Berlaku Semua Bulan)
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Perubahan nama unit kerja, nama petugas/BPP, atau NIP otomatis diterapkan ke setiap bulan.
            </p>
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold text-slate-600">
                <th className="py-2.5 px-4 whitespace-nowrap">Kode</th>
                <th className="py-2.5 px-3 whitespace-nowrap">Nama Unit</th>
                <th className="py-2.5 px-3 whitespace-nowrap">Nama Petugas / BPP</th>
                <th className="py-2.5 px-3 whitespace-nowrap">NIP</th>
                <th className="py-2.5 px-4 text-right whitespace-nowrap">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {period.units.map((unit) => {
                const isEditing = editingUnitId === unit.id;
                return (
                  <tr key={unit.id} className="hover:bg-slate-50/60">
                    <td className="py-2.5 px-4 font-mono text-[11px] font-semibold text-slate-700 whitespace-nowrap">
                      {unit.kode}
                    </td>
                    <td className="py-2.5 px-3">
                      {isEditing ? (
                        <input
                          type="text"
                          aria-label={`Nama unit ${unit.kode}`}
                          value={unitDraft.namaUnit}
                          onChange={(e) =>
                            setUnitDraft({ ...unitDraft, namaUnit: e.target.value })
                          }
                          className="w-full h-8 px-2 text-xs border border-slate-300 rounded"
                        />
                      ) : (
                        <span className="font-medium text-slate-900">{unit.namaUnit}</span>
                      )}
                    </td>
                    <td className="py-2.5 px-3">
                      {isEditing ? (
                        <input
                          type="text"
                          aria-label={`Nama bendahara ${unit.kode}`}
                          value={unitDraft.namaBendahara}
                          onChange={(e) =>
                            setUnitDraft({ ...unitDraft, namaBendahara: e.target.value })
                          }
                          className="w-full h-8 px-2 text-xs border border-slate-300 rounded"
                        />
                      ) : (
                        <span className="text-slate-700">{unit.namaBendahara}</span>
                      )}
                    </td>
                    <td className="py-2.5 px-3 font-mono tabular-nums text-slate-600">
                      {isEditing ? (
                        <input
                          type="text"
                          aria-label={`NIP ${unit.kode}`}
                          value={unitDraft.nip}
                          onChange={(e) =>
                            setUnitDraft({ ...unitDraft, nip: e.target.value })
                          }
                          className="w-full h-8 px-2 text-xs font-mono border border-slate-300 rounded"
                        />
                      ) : (
                        unit.nip
                      )}
                    </td>
                    <td className="py-2.5 px-4 text-right whitespace-nowrap">
                      {isEditing ? (
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setEditingUnitId(null)}
                            className="px-2.5 py-1 text-xs text-slate-600 hover:text-slate-900"
                          >
                            Batal
                          </button>
                          <button
                            type="button"
                            disabled={saving}
                            onClick={() => saveEditUnit(unit.id)}
                            className="px-3 py-1 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded"
                          >
                            Simpan
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => startEditUnit(unit)}
                          aria-label={`Ubah profil ${unit.kode}`}
                          className="px-2.5 py-1 text-xs font-medium text-blue-700 hover:bg-blue-50 rounded"
                        >
                          Ubah
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* Clear All Unit Data & Documents */}
      <section className="bg-white border border-slate-200 rounded-lg p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h3 className="font-display text-sm font-semibold text-slate-900">
            Kosongkan Dokumen &amp; Data Unit
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Hapus seluruh dokumen kelengkapan yang diunggah dan nolkan angka LPJ untuk BP dan 10 BPP pada semua periode.
          </p>
        </div>
        {confirmReset ? (
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setConfirmReset(false)}
              className="px-3 py-1.5 text-xs text-slate-600 border border-slate-200 rounded-md hover:bg-slate-50"
            >
              Batal
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={handleConfirmReset}
              className="px-3.5 py-1.5 text-xs font-medium text-white bg-red-600 hover:bg-red-700 rounded-md"
            >
              Ya, Kosongkan Semua
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setConfirmReset(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 border border-slate-300 rounded-md hover:bg-slate-50 whitespace-nowrap shrink-0"
          >
            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Kosongkan Semua Data</span>
          </button>
        )}
      </section>
    </div>
  );
}
