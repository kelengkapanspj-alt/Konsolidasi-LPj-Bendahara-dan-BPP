import type {
  AppStoreState,
  MonthlyPeriod,
  SatkerConfig,
  TreasuryUnit,
} from '../types/lpj';
import { createDefaultAdminUser } from '../utils/accessControl';

export const DEFAULT_DRIVE_FOLDER_ID = '1JGvf0kL2mA2g1mSfF-Zfq-Qsrq7y5Ht0';
export const DEFAULT_DRIVE_DATABASE_FILENAME = 'lpj-database.json';

export const DEFAULT_SATKER: SatkerConfig = {
  namaSatker: 'Balai Besar Pengelolaan Keuangan & Layanan Operasional',
  kodeSatker: '417820',
  kementerian: 'Kementerian Keuangan Republik Indonesia',
  kota: 'Jakarta',
  namaKPA: 'Drs. Hendra Kusuma, M.Ak.',
  nipKPA: '197104121996031002',
  namaBendaharaPengeluaran: 'Fahrur Rozi, S.E',
  nipBendaharaPengeluaran: '198212182015031001',
  driveFolderId: DEFAULT_DRIVE_FOLDER_ID,
};

const BPP_DIRECTORY: Array<{
  kode: string;
  namaUnit: string;
  namaBendahara: string;
  nip: string;
}> = [
  {
    kode: 'BPP-01',
    namaUnit: 'BPP Satwas Tanjung Jabung Barat',
    namaBendahara: 'Firman Kodrato, S.Pi',
    nip: '198708252015031002',
  },
  {
    kode: 'BPP-02',
    namaUnit: 'BPP Satwas tanjung Pinang',
    namaBendahara: 'Amri Septiadi, S.Pi',
    nip: '198409092011011002',
  },
  {
    kode: 'BPP-03',
    namaUnit: 'BPP Satwas Bangka',
    namaBendahara: 'Bukhari, S.Pi',
    nip: '198707102007011004',
  },
  {
    kode: 'BPP-04',
    namaUnit: 'BPP Satwas Belitung',
    namaBendahara: 'Adie Wijaya Putra, S.Pi',
    nip: '199106012014031001',
  },
  {
    kode: 'BPP-05',
    namaUnit: 'BPP Satwas Anambas',
    namaBendahara: 'Hadi Puspito, S.St.Pi, M.Si',
    nip: '198605252014031001',
  },
  {
    kode: 'BPP-06',
    namaUnit: 'BPP Satwas Palembang',
    namaBendahara: 'Ardiansyah Kurniawan, S.Pi',
    nip: '198408052014031001',
  },
  {
    kode: 'BPP-07',
    namaUnit: 'BPP Satwas Natuna',
    namaBendahara: 'Dian Prawido Asmara Sitepu',
    nip: '199103222014031002',
  },
  {
    kode: 'BPP-08',
    namaUnit: 'BPP Kapal Pengawas',
    namaBendahara: 'Aliem WIjaya, S.St.Pi',
    nip: '198711012010011005',
  },
  {
    kode: 'BPP-09',
    namaUnit: 'BPP Wilker Moro',
    namaBendahara: 'Syahril Dahlani',
    nip: '197906122007011002',
  },
  {
    kode: 'BPP-10',
    namaUnit: 'BPP Wilker Tanjung Balai Karimun',
    namaBendahara: 'Budi Ssantoso, S.Pi',
    nip: '198405292011011003',
  },
];

function emptyFinancial() {
  return {
    saldoAwal: 0,
    penerimaanUP: 0,
    penerimaanGUTU: 0,
    penerimaanLS: 0,
    pengeluaranUPGU: 0,
    pengeluaranLS: 0,
    pungutanPajak: 0,
    setoranPajak: 0,
    kasTunai: 0,
    kasBank: 0,
    saldoRekeningKoran: 0,
    saldoUP: 0,
  };
}

export function createEmptyUnitsForPeriod(
  templateUnits?: TreasuryUnit[],
): TreasuryUnit[] {
  if (templateUnits && templateUnits.length > 0) {
    return templateUnits.map((u) => ({
      id: u.id,
      kode: u.kode,
      namaUnit: u.namaUnit,
      namaBendahara: u.namaBendahara,
      nip: u.nip,
      role: u.role,
      financial: emptyFinancial(),
      documents: [],
      catatan: '',
      verifiedByBP: false,
      updatedAt: null,
    }));
  }

  const bpPusat: TreasuryUnit = {
    id: 'bp-pusat',
    kode: 'BP-00',
    namaUnit: 'Bendahara Pengeluaran Induk',
    namaBendahara: DEFAULT_SATKER.namaBendaharaPengeluaran,
    nip: DEFAULT_SATKER.nipBendaharaPengeluaran,
    role: 'BENDAHARA_PENGELUARAN',
    financial: emptyFinancial(),
    documents: [],
    catatan: '',
    verifiedByBP: false,
    updatedAt: null,
  };

  const bppUnits: TreasuryUnit[] = BPP_DIRECTORY.map((info, idx) => ({
    id: `bpp-${String(idx + 1).padStart(2, '0')}`,
    kode: info.kode,
    namaUnit: info.namaUnit,
    namaBendahara: info.namaBendahara,
    nip: info.nip,
    role: 'BPP',
    financial: emptyFinancial(),
    documents: [],
    catatan: '',
    verifiedByBP: false,
    updatedAt: null,
  }));

  return [bpPusat, ...bppUnits];
}

export function createInitialSeedState(): AppStoreState {
  const periods: MonthlyPeriod[] = [
    {
      id: '2026-11',
      label: 'November 2026',
      bulan: 11,
      tahun: 2026,
      units: createEmptyUnitsForPeriod(),
    },
    {
      id: '2026-10',
      label: 'Oktober 2026',
      bulan: 10,
      tahun: 2026,
      units: createEmptyUnitsForPeriod(),
    },
  ];

  return {
    satker: { ...DEFAULT_SATKER },
    periods,
    driveDatabase: {
      folderId: DEFAULT_DRIVE_FOLDER_ID,
      databaseFileName: DEFAULT_DRIVE_DATABASE_FILENAME,
    },
    users: [createDefaultAdminUser()],
    adminAccessCode: DEFAULT_SATKER.kodeSatker,
  };
}
