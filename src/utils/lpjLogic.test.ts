import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildGoogleDriveFileViewUrl,
  buildGoogleDriveFolderUrl,
  calculateUnitTotals,
  consolidatePeriod,
  evaluateUnitCompleteness,
  extractGoogleDriveFileId,
  extractGoogleDriveFolderId,
  formatRupiah,
  isValidDocumentHttpUrl,
  parseRupiahInput,
  parseSpreadsheetMatrix,
  parseSpreadsheetRows,
  parseTreasuryTextLines,
} from './lpjLogic';
import {
  DEFAULT_DRIVE_FOLDER_ID,
  createEmptyUnitsForPeriod,
  createInitialSeedState,
} from '../data/seedData';
import type { TreasuryUnit, UnitFinancialData } from '../types/lpj';

function makeFinancial(overrides: Partial<UnitFinancialData> = {}): UnitFinancialData {
  return {
    saldoAwal: 10_000_000,
    penerimaanUP: 20_000_000,
    penerimaanGUTU: 30_000_000,
    penerimaanLS: 50_000_000,
    pengeluaranUPGU: 35_000_000,
    pengeluaranLS: 50_000_000,
    pungutanPajak: 2_000_000,
    setoranPajak: 2_000_000,
    kasTunai: 5_000_000,
    kasBank: 20_000_000,
    saldoRekeningKoran: 20_000_000,
    saldoUP: 25_000_000,
    ...overrides,
  };
}

function makeUnit(overrides: Partial<TreasuryUnit> = {}): TreasuryUnit {
  return {
    id: 'bpp-01',
    kode: 'BPP-01',
    namaUnit: 'BPP Sekretariat',
    namaBendahara: 'Rina Marlina',
    nip: '198801012015032001',
    role: 'BPP',
    financial: makeFinancial(),
    documents: [],
    catatan: '',
    verifiedByBP: false,
    updatedAt: null,
    ...overrides,
  };
}

test('calculateUnitTotals computes BKU balance and zero discrepancy when balanced', () => {
  const totals = calculateUnitTotals(makeFinancial());
  assert.equal(totals.totalPenerimaan, 102_000_000);
  assert.equal(totals.totalPengeluaran, 87_000_000);
  assert.equal(totals.saldoAkhirBKU, 25_000_000);
  assert.equal(totals.totalKasFisikDanBank, 25_000_000);
  assert.equal(totals.selisihBKUvsKas, 0);
  assert.equal(totals.selisihBankvsRekKoran, 0);
  assert.equal(totals.isBalanced, true);
});

test('calculateUnitTotals detects cash and bank discrepancies', () => {
  const totals = calculateUnitTotals(
    makeFinancial({
      kasTunai: 4_500_000,
      kasBank: 20_000_000,
      saldoRekeningKoran: 19_800_000,
    }),
  );
  assert.equal(totals.selisihBKUvsKas, -500_000);
  assert.equal(totals.selisihBankvsRekKoran, 200_000);
  assert.equal(totals.isBalanced, false);
});

test('evaluateUnitCompleteness classifies Belum Unggah, Sebagian, Perlu Verifikasi, and Lengkap', () => {
  const emptyUnit = makeUnit({
    financial: makeFinancial({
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
    }),
    documents: [],
  });
  assert.equal(evaluateUnitCompleteness(emptyUnit).status, 'Belum Unggah');

  const partialUnit = makeUnit({
    documents: [
      {
        id: 'd1',
        docType: 'LPJ',
        fileName: 'lpj.pdf',
        storedName: 'lpj.pdf',
        fileSize: 1024,
        mimeType: 'application/pdf',
        uploadedAt: '2026-11-20T10:00:00Z',
      },
    ],
  });
  const partialEval = evaluateUnitCompleteness(partialUnit);
  assert.equal(partialEval.status, 'Sebagian');
  assert.equal(partialEval.uploadedRequiredCount, 1);
  assert.equal(partialEval.totalRequiredCount, 7);
  assert.equal(partialEval.missingRequiredDocs.length, 6);
  assert.equal(partialEval.missingRequiredDocs.includes('BA_OPNAME_KAS'), true);

  const sixDocsWithoutOpname = (
    ['LPJ', 'BKU', 'REKENING_KORAN', 'BP_UP', 'KAS_TUNAI', 'KAS_BANK'] as const
  ).map((docType, idx) => ({
    id: `d-${idx}`,
    docType,
    fileName: `${docType}.pdf`,
    storedName: `${docType}.pdf`,
    fileSize: 2048,
    mimeType: 'application/pdf',
    uploadedAt: '2026-11-20T10:00:00Z',
  }));
  const missingOpnameEval = evaluateUnitCompleteness(
    makeUnit({ documents: sixDocsWithoutOpname, verifiedByBP: true }),
  );
  assert.equal(missingOpnameEval.status, 'Sebagian');
  assert.deepEqual(missingOpnameEval.missingRequiredDocs, ['BA_OPNAME_KAS']);

  const allReqDocs = (
    [
      'LPJ',
      'BKU',
      'REKENING_KORAN',
      'BP_UP',
      'KAS_TUNAI',
      'KAS_BANK',
      'BA_OPNAME_KAS',
    ] as const
  ).map((docType, idx) => ({
    id: `d-${idx}`,
    docType,
    fileName: `${docType}.pdf`,
    storedName: `${docType}.pdf`,
    fileSize: 2048,
    mimeType: 'application/pdf',
    uploadedAt: '2026-11-20T10:00:00Z',
  }));

  const unverifiedComplete = makeUnit({ documents: allReqDocs, verifiedByBP: false });
  assert.equal(evaluateUnitCompleteness(unverifiedComplete).status, 'Perlu Verifikasi');

  const verifiedComplete = makeUnit({ documents: allReqDocs, verifiedByBP: true });
  assert.equal(evaluateUnitCompleteness(verifiedComplete).status, 'Lengkap');
});

test('consolidatePeriod aggregates Bendahara Pengeluaran and 10 BPP accurately', () => {
  const bp = makeUnit({
    id: 'bp-pusat',
    role: 'BENDAHARA_PENGELUARAN',
    financial: makeFinancial({ kasTunai: 5_000_000, kasBank: 20_000_000 }),
  });
  const bpps = Array.from({ length: 10 }, (_, idx) =>
    makeUnit({
      id: `bpp-${idx + 1}`,
      role: 'BPP',
      financial: makeFinancial({ kasTunai: 5_000_000, kasBank: 20_000_000 }),
    }),
  );

  const summary = consolidatePeriod([bp, ...bpps]);
  assert.equal(summary.totalSaldoAwal, 110_000_000);
  assert.equal(summary.totalSaldoAkhirBKU, 275_000_000);
  assert.equal(summary.bppSubtotal.saldoAkhirBKU, 250_000_000);
  assert.equal(summary.belumUnggahCount, 0);
  assert.equal(summary.sebagianCount, 11);
});

test('parseSpreadsheetRows extracts vertical key-value Indonesian treasury fields', () => {
  const rows = [
    { Uraian: 'Saldo Awal', Jumlah: 'Rp 15.000.000' },
    { Uraian: 'Penerimaan UP', Jumlah: 50000000 },
    { Uraian: 'Pengeluaran UP/GU', Jumlah: '32.500.000' },
    { Uraian: 'Kas Tunai', Jumlah: 7500000 },
    { Uraian: 'Kas Bank', Jumlah: 25000000 },
    { Uraian: 'Saldo Rekening Koran', Jumlah: 25000000 },
  ];

  const parsed = parseSpreadsheetRows(rows);
  assert.equal(parsed.matchedCount, 6);
  assert.equal(parsed.matchedFields.saldoAwal, 15_000_000);
  assert.equal(parsed.matchedFields.penerimaanUP, 50_000_000);
  assert.equal(parsed.matchedFields.pengeluaranUPGU, 32_500_000);
  assert.equal(parsed.matchedFields.kasTunai, 7_500_000);
  assert.equal(parsed.matchedFields.kasBank, 25_000_000);
  assert.equal(parsed.matchedFields.saldoRekeningKoran, 25_000_000);
});

test('formatRupiah and parseRupiahInput handle Indonesian currency strings', () => {
  assert.equal(formatRupiah(12500000), 'Rp 12.500.000');
  assert.equal(formatRupiah(-500000), '-Rp 500.000');
  assert.equal(parseRupiahInput('Rp 12.500.000'), 12500000);
  assert.equal(parseRupiahInput('12.500.000,00'), 12500000);
});

test('parseSpreadsheetMatrix ignores row index numbers and Kop Surat headers', () => {
  const matrix: unknown[][] = [
    ['KEMENTERIAN KEUANGAN REPUBLIK INDONESIA'],
    ['LAPORAN PERTANGGUNGJAWABAN BENDAHARA PENGELUARAN'],
    [''],
    ['No', 'Uraian Pos', 'Jumlah (Rp)', 'Keterangan'],
    [1, 'Saldo Awal', 15000000, 'Saldo bulan lalu'],
    [2, 'Penerimaan GU/TU', 50000000, 'Ganti Uang'],
    [3, 'Pengeluaran UP/GU', 45000000, 'Realisasi belanja'],
    [4, 'Kas Tunai', 5000000, 'Brankas'],
    [5, 'Kas Bank', 15000000, 'Rekening BPP'],
    [6, 'Saldo Rekening Koran', 15000000, 'Cetak akhir bulan'],
  ];

  const parsed = parseSpreadsheetMatrix(matrix);
  assert.equal(parsed.matchedFields.saldoAwal, 15000000);
  assert.equal(parsed.matchedFields.penerimaanGUTU, 50000000);
  assert.equal(parsed.matchedFields.pengeluaranUPGU, 45000000);
  assert.equal(parsed.matchedFields.kasTunai, 5000000);
  assert.equal(parsed.matchedFields.kasBank, 15000000);
  assert.equal(parsed.matchedFields.saldoRekeningKoran, 15000000);
});

test('parseSpreadsheetMatrix summarizes BKU Debet/Kredit transaction table', () => {
  const matrix: unknown[][] = [
    ['BUKU KAS UMUM'],
    ['Tanggal', 'No Bukti', 'Uraian', 'Penerimaan', 'Pengeluaran', 'Saldo'],
    ['01/11/2026', 'BKU-01', 'Terima GU', 30000000, 0, 30000000],
    ['05/11/2026', 'BKU-02', 'Belanja ATK', 0, 12000000, 18000000],
    ['10/11/2026', 'BKU-03', 'Belanja Perjalanan', 0, 8000000, 10000000],
  ];

  const parsed = parseSpreadsheetMatrix(matrix);
  assert.equal(parsed.matchedFields.penerimaanGUTU, 30000000);
  assert.equal(parsed.matchedFields.pengeluaranUPGU, 20000000);
  assert.equal(parsed.matchedFields.saldoUP, 10000000);
});

test('parseTreasuryTextLines extracts amounts from PDF text lines', () => {
  const pdfText = [
    'LAPORAN PERTANGGUNGJAWABAN BENDAHARA',
    'Saldo Awal : Rp 12.000.000',
    'Penerimaan GU/TU Rp 40.000.000',
    'Pengeluaran UP/GU Rp 38.000.000',
    'Kas Tunai 2.000.000',
    'Kas Bank 12.000.000',
    'Saldo Akhir Rekening Koran 12.000.000',
  ].join('\n');

  const parsed = parseTreasuryTextLines(pdfText);
  assert.equal(parsed.matchedFields.saldoAwal, 12000000);
  assert.equal(parsed.matchedFields.penerimaanGUTU, 40000000);
  assert.equal(parsed.matchedFields.pengeluaranUPGU, 38000000);
  assert.equal(parsed.matchedFields.kasTunai, 2000000);
  assert.equal(parsed.matchedFields.kasBank, 12000000);
  assert.equal(parsed.matchedFields.saldoRekeningKoran, 12000000);
});

test('createInitialSeedState initializes BP-00 and 10 BPP with empty documents and zero data', () => {
  const state = createInitialSeedState();
  assert.equal(state.periods.length, 2);
  for (const period of state.periods) {
    assert.equal(period.units.length, 11);
    for (const unit of period.units) {
      assert.equal(unit.documents.length, 0);
      assert.equal(unit.verifiedByBP, false);
      assert.equal(unit.catatan, '');
      assert.equal(unit.financial.saldoAwal, 0);
      assert.equal(unit.financial.penerimaanUP, 0);
      assert.equal(unit.financial.pengeluaranUPGU, 0);
      assert.equal(unit.financial.kasTunai, 0);
      assert.equal(unit.financial.kasBank, 0);
      assert.equal(unit.financial.saldoUP, 0);
      assert.equal(evaluateUnitCompleteness(unit).status, 'Belum Unggah');
    }
  }
  assert.equal(state.periods[0].units[0].namaBendahara, 'Fahrur Rozi, S.E');
  assert.equal(state.periods[0].units[10].namaUnit, 'BPP Wilker Tanjung Balai Karimun');
  assert.equal(state.periods[1].units[10].namaUnit, 'BPP Wilker Tanjung Balai Karimun');

  const customized = state.periods[0].units.map((u, idx) =>
    idx === 1 ? { ...u, namaUnit: 'BPP Satwas Uji', namaBendahara: 'Petugas Baru' } : u,
  );
  const cloned = createEmptyUnitsForPeriod(customized);
  assert.equal(cloned[1].namaUnit, 'BPP Satwas Uji');
  assert.equal(cloned[1].namaBendahara, 'Petugas Baru');
  assert.equal(cloned[1].documents.length, 0);
  assert.equal(state.satker.driveFolderId, DEFAULT_DRIVE_FOLDER_ID);
  assert.equal(state.driveDatabase?.folderId, DEFAULT_DRIVE_FOLDER_ID);
});

test('Google Drive folder and file URL helpers parse IDs accurately', () => {
  assert.equal(
    extractGoogleDriveFolderId(
      'https://drive.google.com/drive/folders/1JGvf0kL2mA2g1mSfF-Zfq-Qsrq7y5Ht0?usp=sharing',
    ),
    '1JGvf0kL2mA2g1mSfF-Zfq-Qsrq7y5Ht0',
  );
  assert.equal(
    extractGoogleDriveFolderId('1JGvf0kL2mA2g1mSfF-Zfq-Qsrq7y5Ht0'),
    '1JGvf0kL2mA2g1mSfF-Zfq-Qsrq7y5Ht0',
  );
  assert.equal(
    extractGoogleDriveFileId('https://drive.google.com/file/d/1AbCdEfGhIjKlMnOpQr/view?usp=sharing'),
    '1AbCdEfGhIjKlMnOpQr',
  );
  assert.equal(
    extractGoogleDriveFileId('https://docs.google.com/spreadsheets/d/1XyZ987654321AbCdEf/edit#gid=0'),
    '1XyZ987654321AbCdEf',
  );
  assert.equal(
    extractGoogleDriveFileId('https://drive.google.com/open?id=1OpenIdTest123456'),
    '1OpenIdTest123456',
  );
  assert.equal(
    extractGoogleDriveFileId('https://drive.google.com/drive/folders/1JGvf0kL2mA2g1mSfF-Zfq-Qsrq7y5Ht0'),
    null,
  );
  assert.equal(
    buildGoogleDriveFolderUrl('1JGvf0kL2mA2g1mSfF-Zfq-Qsrq7y5Ht0'),
    'https://drive.google.com/drive/folders/1JGvf0kL2mA2g1mSfF-Zfq-Qsrq7y5Ht0',
  );
  assert.equal(
    buildGoogleDriveFileViewUrl('1AbCdEfGhIjKlMnOpQr'),
    'https://drive.google.com/file/d/1AbCdEfGhIjKlMnOpQr/view',
  );
  assert.equal(isValidDocumentHttpUrl('https://drive.google.com/file/d/123/view'), true);
  assert.equal(isValidDocumentHttpUrl('javascript:alert(1)'), false);
});

