import type {
  DocTypeDefinition,
  DocTypeKey,
  TreasuryUnit,
  UnitFinancialData,
  UnitStatusLabel,
} from '../types/lpj';

export const DOC_TYPE_DEFINITIONS: DocTypeDefinition[] = [
  {
    key: 'LPJ',
    shortLabel: 'LPJ',
    label: 'LPJ Bendahara / BPP',
    description: 'Laporan Pertanggungjawaban bulanan resmi yang ditandatangani.',
    required: true,
  },
  {
    key: 'BKU',
    shortLabel: 'BKU',
    label: 'Buku Kas Umum (BKU)',
    description: 'Catatan seluruh transaksi penerimaan dan pengeluaran kas bulanan.',
    required: true,
  },
  {
    key: 'REKENING_KORAN',
    shortLabel: 'Rek. Koran',
    label: 'Rekening Koran Bank',
    description: 'Mutasi dan saldo akhir rekening giro resmi akhir bulan.',
    required: true,
  },
  {
    key: 'BP_UP',
    shortLabel: 'BP UP',
    label: 'Buku Pembantu UP',
    description: 'Rincian pengelolaan dan sisa Uang Persediaan (UP).',
    required: true,
  },
  {
    key: 'KAS_TUNAI',
    shortLabel: 'Kas Tunai',
    label: 'Buku Kas Tunai',
    description: 'Buku pembantu pencatatan uang tunai di brankas bendahara.',
    required: true,
  },
  {
    key: 'KAS_BANK',
    shortLabel: 'Kas Bank',
    label: 'Buku Kas Bank',
    description: 'Buku pembantu mutasi kas melalui rekening bank.',
    required: true,
  },
  {
    key: 'BA_OPNAME_KAS',
    shortLabel: 'BA Opname Kas',
    label: 'BA Opname Kas (Berita Acara Opname Kas)',
    description: 'Berita acara pemeriksaan fisik kas tunai dan saldo bank akhir bulan.',
    required: true,
  },
  {
    key: 'BP_PAJAK',
    shortLabel: 'BP Pajak',
    label: 'Buku Pembantu Pajak',
    description: 'Catatan pemungutan dan penyetoran PPh/PPN ke kas negara.',
    required: false,
  },
  {
    key: 'LAINNYA',
    shortLabel: 'Lainnya',
    label: 'Dokumen Pendukung Lainnya',
    description: 'Register penutupan kas, bukti setor, atau lampiran pendukung lainnya.',
    required: false,
  },
];

export const REQUIRED_DOC_KEYS: DocTypeKey[] = DOC_TYPE_DEFINITIONS.filter(
  (d) => d.required,
).map((d) => d.key);

export interface UnitComputedTotals {
  totalPenerimaan: number;
  totalPengeluaran: number;
  saldoAkhirBKU: number;
  totalKasFisikDanBank: number;
  selisihBKUvsKas: number;
  selisihBankvsRekKoran: number;
  isBalanced: boolean;
}

export function calculateUnitTotals(fin: UnitFinancialData): UnitComputedTotals {
  const totalPenerimaan =
    fin.penerimaanUP + fin.penerimaanGUTU + fin.penerimaanLS + fin.pungutanPajak;
  const totalPengeluaran =
    fin.pengeluaranUPGU + fin.pengeluaranLS + fin.setoranPajak;
  const saldoAkhirBKU = fin.saldoAwal + totalPenerimaan - totalPengeluaran;
  const totalKasFisikDanBank = fin.kasTunai + fin.kasBank;
  const selisihBKUvsKas = totalKasFisikDanBank - saldoAkhirBKU;
  const selisihBankvsRekKoran = fin.kasBank - fin.saldoRekeningKoran;
  const isBalanced = selisihBKUvsKas === 0 && selisihBankvsRekKoran === 0;

  return {
    totalPenerimaan,
    totalPengeluaran,
    saldoAkhirBKU,
    totalKasFisikDanBank,
    selisihBKUvsKas,
    selisihBankvsRekKoran,
    isBalanced,
  };
}

export interface UnitCompletenessEvaluation {
  uploadedRequiredCount: number;
  totalRequiredCount: number;
  totalUploadedDocs: number;
  completenessPercent: number;
  missingRequiredDocs: DocTypeKey[];
  status: UnitStatusLabel;
  hasDiscrepancy: boolean;
}

export function evaluateUnitCompleteness(
  unit: TreasuryUnit,
): UnitCompletenessEvaluation {
  const uploadedTypes = new Set(unit.documents.map((d) => d.docType));
  const missingRequiredDocs = REQUIRED_DOC_KEYS.filter(
    (key) => !uploadedTypes.has(key),
  );
  const uploadedRequiredCount =
    REQUIRED_DOC_KEYS.length - missingRequiredDocs.length;
  const totalRequiredCount = REQUIRED_DOC_KEYS.length;
  const completenessPercent = Math.round(
    (uploadedRequiredCount / totalRequiredCount) * 100,
  );
  const totals = calculateUnitTotals(unit.financial);
  const hasFinancialActivity =
    unit.financial.saldoAwal > 0 ||
    totals.totalPenerimaan > 0 ||
    totals.totalPengeluaran > 0 ||
    totals.totalKasFisikDanBank > 0 ||
    unit.financial.saldoRekeningKoran > 0;
  const hasDiscrepancy = hasFinancialActivity && !totals.isBalanced;

  let status: UnitStatusLabel;
  if (unit.documents.length === 0 && !hasFinancialActivity) {
    status = 'Belum Unggah';
  } else if (missingRequiredDocs.length === 0 && !hasDiscrepancy && unit.verifiedByBP) {
    status = 'Lengkap';
  } else if (missingRequiredDocs.length === 0) {
    status = 'Perlu Verifikasi';
  } else {
    status = 'Sebagian';
  }

  return {
    uploadedRequiredCount,
    totalRequiredCount,
    totalUploadedDocs: unit.documents.length,
    completenessPercent,
    missingRequiredDocs,
    status,
    hasDiscrepancy,
  };
}

export interface ConsolidatedSummary {
  totalSaldoAwal: number;
  totalPenerimaan: number;
  totalPenerimaanUP: number;
  totalPenerimaanGUTU: number;
  totalPenerimaanLS: number;
  totalPungutanPajak: number;
  totalPengeluaran: number;
  totalPengeluaranUPGU: number;
  totalPengeluaranLS: number;
  totalSetoranPajak: number;
  totalSaldoAkhirBKU: number;
  totalKasTunai: number;
  totalKasBank: number;
  totalRekeningKoran: number;
  totalSaldoUP: number;
  totalSelisihBKUvsKas: number;
  totalSelisihBankvsRekKoran: number;
  bppSubtotal: {
    saldoAwal: number;
    penerimaan: number;
    pengeluaran: number;
    saldoAkhirBKU: number;
    kasTunai: number;
    kasBank: number;
    rekeningKoran: number;
    saldoUP: number;
  };
  bpPusatTotals: UnitComputedTotals | null;
  lengkapCount: number;
  perluVerifikasiCount: number;
  sebagianCount: number;
  belumUnggahCount: number;
  discrepancyUnitsCount: number;
  overallDocCompliancePercent: number;
  totalUploadedDocuments: number;
  totalRequiredSlots: number;
  uploadedRequiredSlots: number;
}

export function consolidatePeriod(units: TreasuryUnit[]): ConsolidatedSummary {
  let totalSaldoAwal = 0;
  let totalPenerimaan = 0;
  let totalPenerimaanUP = 0;
  let totalPenerimaanGUTU = 0;
  let totalPenerimaanLS = 0;
  let totalPungutanPajak = 0;
  let totalPengeluaran = 0;
  let totalPengeluaranUPGU = 0;
  let totalPengeluaranLS = 0;
  let totalSetoranPajak = 0;
  let totalSaldoAkhirBKU = 0;
  let totalKasTunai = 0;
  let totalKasBank = 0;
  let totalRekeningKoran = 0;
  let totalSaldoUP = 0;
  let totalSelisihBKUvsKas = 0;
  let totalSelisihBankvsRekKoran = 0;

  const bppSubtotal = {
    saldoAwal: 0,
    penerimaan: 0,
    pengeluaran: 0,
    saldoAkhirBKU: 0,
    kasTunai: 0,
    kasBank: 0,
    rekeningKoran: 0,
    saldoUP: 0,
  };

  let bpPusatTotals: UnitComputedTotals | null = null;
  let lengkapCount = 0;
  let perluVerifikasiCount = 0;
  let sebagianCount = 0;
  let belumUnggahCount = 0;
  let discrepancyUnitsCount = 0;
  let totalUploadedDocuments = 0;
  let uploadedRequiredSlots = 0;
  const totalRequiredSlots = units.length * REQUIRED_DOC_KEYS.length;

  for (const unit of units) {
    const totals = calculateUnitTotals(unit.financial);
    const evalResult = evaluateUnitCompleteness(unit);

    totalSaldoAwal += unit.financial.saldoAwal;
    totalPenerimaan += totals.totalPenerimaan;
    totalPenerimaanUP += unit.financial.penerimaanUP;
    totalPenerimaanGUTU += unit.financial.penerimaanGUTU;
    totalPenerimaanLS += unit.financial.penerimaanLS;
    totalPungutanPajak += unit.financial.pungutanPajak;
    totalPengeluaran += totals.totalPengeluaran;
    totalPengeluaranUPGU += unit.financial.pengeluaranUPGU;
    totalPengeluaranLS += unit.financial.pengeluaranLS;
    totalSetoranPajak += unit.financial.setoranPajak;
    totalSaldoAkhirBKU += totals.saldoAkhirBKU;
    totalKasTunai += unit.financial.kasTunai;
    totalKasBank += unit.financial.kasBank;
    totalRekeningKoran += unit.financial.saldoRekeningKoran;
    totalSaldoUP += unit.financial.saldoUP;
    totalSelisihBKUvsKas += totals.selisihBKUvsKas;
    totalSelisihBankvsRekKoran += totals.selisihBankvsRekKoran;

    if (unit.role === 'BENDAHARA_PENGELUARAN') {
      bpPusatTotals = totals;
    } else {
      bppSubtotal.saldoAwal += unit.financial.saldoAwal;
      bppSubtotal.penerimaan += totals.totalPenerimaan;
      bppSubtotal.pengeluaran += totals.totalPengeluaran;
      bppSubtotal.saldoAkhirBKU += totals.saldoAkhirBKU;
      bppSubtotal.kasTunai += unit.financial.kasTunai;
      bppSubtotal.kasBank += unit.financial.kasBank;
      bppSubtotal.rekeningKoran += unit.financial.saldoRekeningKoran;
      bppSubtotal.saldoUP += unit.financial.saldoUP;
    }

    if (evalResult.status === 'Lengkap') lengkapCount += 1;
    else if (evalResult.status === 'Perlu Verifikasi') perluVerifikasiCount += 1;
    else if (evalResult.status === 'Sebagian') sebagianCount += 1;
    else belumUnggahCount += 1;

    if (evalResult.hasDiscrepancy) discrepancyUnitsCount += 1;
    totalUploadedDocuments += evalResult.totalUploadedDocs;
    uploadedRequiredSlots += evalResult.uploadedRequiredCount;
  }

  const overallDocCompliancePercent =
    totalRequiredSlots > 0
      ? Math.round((uploadedRequiredSlots / totalRequiredSlots) * 100)
      : 0;

  return {
    totalSaldoAwal,
    totalPenerimaan,
    totalPenerimaanUP,
    totalPenerimaanGUTU,
    totalPenerimaanLS,
    totalPungutanPajak,
    totalPengeluaran,
    totalPengeluaranUPGU,
    totalPengeluaranLS,
    totalSetoranPajak,
    totalSaldoAkhirBKU,
    totalKasTunai,
    totalKasBank,
    totalRekeningKoran,
    totalSaldoUP,
    totalSelisihBKUvsKas,
    totalSelisihBankvsRekKoran,
    bppSubtotal,
    bpPusatTotals,
    lengkapCount,
    perluVerifikasiCount,
    sebagianCount,
    belumUnggahCount,
    discrepancyUnitsCount,
    overallDocCompliancePercent,
    totalUploadedDocuments,
    totalRequiredSlots,
    uploadedRequiredSlots,
  };
}

export function formatRupiah(amount: number): string {
  const abs = Math.abs(Math.round(amount));
  const formatted = new Intl.NumberFormat('id-ID').format(abs);
  return amount < 0 ? `-Rp ${formatted}` : `Rp ${formatted}`;
}

export function formatRupiahCompact(amount: number): string {
  const abs = Math.abs(amount);
  const prefix = amount < 0 ? '-' : '';
  if (abs >= 1_000_000_000) {
    return `${prefix}Rp ${(abs / 1_000_000_000).toFixed(2).replace('.', ',')} M`;
  }
  if (abs >= 1_000_000) {
    return `${prefix}Rp ${(abs / 1_000_000).toFixed(1).replace('.', ',')} Jt`;
  }
  return formatRupiah(amount);
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function parseRupiahInput(raw: string | number): number {
  if (typeof raw === 'number') {
    return Number.isFinite(raw) ? Math.round(raw) : 0;
  }
  const trimmed = raw.trim();
  if (!trimmed) return 0;
  const isNegative = trimmed.startsWith('-');
  // Strip Rp, spaces, thousand separators (dots in Indonesian or commas in EN if followed by 3 digits)
  let cleaned = trimmed.replace(/rp/gi, '').replace(/\s+/g, '');
  // Handle Indonesian format like 1.250.000,00 or 1.250.000
  if (/^-?[\d.]+,\d{1,2}$/.test(cleaned)) {
    cleaned = cleaned.replace(/\./g, '').replace(',', '.');
    const parsed = Math.round(parseFloat(cleaned));
    return Number.isFinite(parsed) ? (isNegative ? -Math.abs(parsed) : parsed) : 0;
  }
  const digitsOnly = cleaned.replace(/[^\d]/g, '');
  if (!digitsOnly) return 0;
  const num = parseInt(digitsOnly, 10);
  return isNegative ? -num : num;
}

const FIELD_PATTERNS: Array<{
  field: keyof UnitFinancialData;
  patterns: RegExp[];
}> = [
  { field: 'saldoAwal', patterns: [/saldo\s*awal/i, /sisa\s*lalu/i, /saldo\s*bulan\s*lalu/i] },
  {
    field: 'penerimaanUP',
    patterns: [/penerimaan\s*up\b/i, /terima\s*up\b/i, /uang\s*persediaan\s*diterima/i, /sp2d\s*up\b/i],
  },
  {
    field: 'penerimaanGUTU',
    patterns: [/penerimaan\s*gu/i, /penerimaan\s*tu\b/i, /gu\s*\/\s*tu/i, /\bgup\b|\btup\b/i],
  },
  { field: 'penerimaanLS', patterns: [/penerimaan\s*ls/i, /terima\s*ls/i, /sp2d\s*ls/i] },
  {
    field: 'pengeluaranUPGU',
    patterns: [/pengeluaran\s*up/i, /belanja\s*up/i, /up\s*\/\s*gu/i, /belanja\s*gu/i, /realisasi\s*up/i],
  },
  {
    field: 'pengeluaranLS',
    patterns: [/pengeluaran\s*ls/i, /belanja\s*ls/i, /realisasi\s*ls/i],
  },
  {
    field: 'pungutanPajak',
    patterns: [/pungutan\s*pajak/i, /terima\s*pajak/i, /potongan\s*pajak/i, /pemungutan\s*pajak/i],
  },
  {
    field: 'setoranPajak',
    patterns: [/setoran\s*pajak/i, /setor\s*pajak/i, /penyetoran\s*pajak/i],
  },
  { field: 'kasTunai', patterns: [/kas\s*tunai/i, /uang\s*tunai/i, /brankas/i] },
  { field: 'kasBank', patterns: [/kas\s*bank/i, /saldo\s*bank/i, /buku\s*bank/i, /kas\s*di\s*bank/i] },
  {
    field: 'saldoRekeningKoran',
    patterns: [/rekening\s*koran/i, /rek\.\s*koran/i, /saldo\s*rek/i, /saldo\s*akhir\s*bank/i],
  },
  {
    field: 'saldoUP',
    patterns: [/saldo\s*up\b/i, /sisa\s*up\b/i, /uang\s*persediaan\s*akhir/i, /sisa\s*uang\s*persediaan/i],
  },
];

export interface ParsedSpreadsheetResult {
  matchedFields: Partial<UnitFinancialData>;
  matchedCount: number;
}

function isNumericLikeCell(val: unknown): boolean {
  if (typeof val === 'number') return Number.isFinite(val);
  if (typeof val !== 'string') return false;
  const trimmed = val.trim();
  if (!trimmed) return false;
  return /^(?:-?rp\s*)?-?[\d.,]+$/i.test(trimmed) && /\d/.test(trimmed);
}

/**
 * Parses a raw 2D matrix (from XLSX.utils.sheet_to_json(sheet, { header: 1 }))
 * supporting Kop Surat offset rows, row index numbers, horizontal tables,
 * and BKU transaction ledgers (Debet/Kredit).
 */
export function parseSpreadsheetMatrix(
  matrix: unknown[][],
): ParsedSpreadsheetResult {
  const matchedFields: Partial<UnitFinancialData> = {};
  if (!matrix || matrix.length === 0) {
    return { matchedFields, matchedCount: 0 };
  }

  // Strategy 1: Vertical/summary rows — locate label cell, then take numeric cell(s) to its RIGHT
  for (const rawRow of matrix) {
    if (!Array.isArray(rawRow) || rawRow.length < 2) continue;

    for (let colIdx = 0; colIdx < rawRow.length - 1; colIdx++) {
      const cell = rawRow[colIdx];
      if (typeof cell !== 'string') continue;
      const text = cell.trim();
      if (!text || !/[a-zA-Z]/.test(text) || isNumericLikeCell(text)) continue;

      const matchedDef = FIELD_PATTERNS.find(
        ({ field, patterns }) =>
          matchedFields[field] === undefined && patterns.some((re) => re.test(text)),
      );
      if (!matchedDef) continue;

      for (let rightIdx = colIdx + 1; rightIdx < rawRow.length; rightIdx++) {
        const rightCell = rawRow[rightIdx];
        if (isNumericLikeCell(rightCell)) {
          const parsed = parseRupiahInput(
            typeof rightCell === 'number' ? rightCell : String(rightCell),
          );
          if (parsed >= 0) {
            matchedFields[matchedDef.field] = parsed;
            break;
          }
        }
      }
    }
  }

  // Strategy 2: Horizontal header row anywhere in the first 15 rows
  const maxHeaderScan = Math.min(matrix.length - 1, 15);
  for (let rowIdx = 0; rowIdx < maxHeaderScan; rowIdx++) {
    const headerRow = matrix[rowIdx];
    if (!Array.isArray(headerRow)) continue;

    const colFieldMap = new Map<number, keyof UnitFinancialData>();
    for (let c = 0; c < headerRow.length; c++) {
      const headerText = String(headerRow[c] ?? '').trim();
      if (!headerText) continue;
      for (const { field, patterns } of FIELD_PATTERNS) {
        if (patterns.some((re) => re.test(headerText))) {
          colFieldMap.set(c, field);
          break;
        }
      }
    }

    if (colFieldMap.size >= 2) {
      for (let dataIdx = rowIdx + 1; dataIdx < matrix.length; dataIdx++) {
        const dataRow = matrix[dataIdx];
        if (!Array.isArray(dataRow)) continue;
        const rowHasNumbers = Array.from(colFieldMap.keys()).some((c) =>
          isNumericLikeCell(dataRow[c]),
        );
        if (!rowHasNumbers) continue;

        for (const [c, field] of colFieldMap.entries()) {
          if (matchedFields[field] !== undefined) continue;
          if (isNumericLikeCell(dataRow[c])) {
            const parsed = parseRupiahInput(
              typeof dataRow[c] === 'number' ? (dataRow[c] as number) : String(dataRow[c]),
            );
            if (parsed >= 0) matchedFields[field] = parsed;
          }
        }
        break;
      }
    }
  }

  // Strategy 3: BKU Transaction Ledger (Debet / Kredit / Saldo) fallback
  if (Object.keys(matchedFields).length === 0) {
    for (let rowIdx = 0; rowIdx < Math.min(matrix.length - 1, 15); rowIdx++) {
      const headerRow = matrix[rowIdx];
      if (!Array.isArray(headerRow)) continue;
      let debetCol = -1;
      let kreditCol = -1;
      let saldoCol = -1;
      for (let c = 0; c < headerRow.length; c++) {
        const h = String(headerRow[c] ?? '').trim();
        if (/^(penerimaan|debet|debit|masuk)/i.test(h)) debetCol = c;
        else if (/^(pengeluaran|kredit|keluar)/i.test(h)) kreditCol = c;
        else if (/^saldo/i.test(h)) saldoCol = c;
      }
      if (debetCol !== -1 && kreditCol !== -1) {
        let sumDebet = 0;
        let sumKredit = 0;
        let lastSaldo: number | null = null;
        for (let r = rowIdx + 1; r < matrix.length; r++) {
          const row = matrix[r];
          if (!Array.isArray(row)) continue;
          const rowText = row.map((v) => String(v ?? '')).join(' ');
          if (/jumlah|total/i.test(rowText)) {
            if (isNumericLikeCell(row[debetCol])) {
              sumDebet = parseRupiahInput(String(row[debetCol]));
            }
            if (isNumericLikeCell(row[kreditCol])) {
              sumKredit = parseRupiahInput(String(row[kreditCol]));
            }
            break;
          }
          if (isNumericLikeCell(row[debetCol])) {
            sumDebet += parseRupiahInput(String(row[debetCol]));
          }
          if (isNumericLikeCell(row[kreditCol])) {
            sumKredit += parseRupiahInput(String(row[kreditCol]));
          }
          if (saldoCol !== -1 && isNumericLikeCell(row[saldoCol])) {
            lastSaldo = parseRupiahInput(String(row[saldoCol]));
          }
        }
        if (sumDebet > 0) matchedFields.penerimaanGUTU = sumDebet;
        if (sumKredit > 0) matchedFields.pengeluaranUPGU = sumKredit;
        if (lastSaldo !== null && lastSaldo >= 0) matchedFields.saldoUP = lastSaldo;
        break;
      }
    }
  }

  return {
    matchedFields,
    matchedCount: Object.keys(matchedFields).length,
  };
}

/**
 * Parses rows from an Excel/CSV sheet (object array form).
 */
export function parseSpreadsheetRows(
  rows: Array<Record<string, unknown>>,
): ParsedSpreadsheetResult {
  if (!rows || rows.length === 0) {
    return { matchedFields: {}, matchedCount: 0 };
  }
  const keys = Array.from(
    rows.reduce((set, row) => {
      for (const k of Object.keys(row)) set.add(k);
      return set;
    }, new Set<string>()),
  );
  const matrix: unknown[][] = [
    keys,
    ...rows.map((row) => keys.map((k) => row[k] ?? '')),
  ];
  return parseSpreadsheetMatrix(matrix);
}

/**
 * Extracts LPJ / BKU / Rekening Koran financial fields from plain text lines (e.g. extracted PDF text).
 */
export function parseTreasuryTextLines(text: string): ParsedSpreadsheetResult {
  const matchedFields: Partial<UnitFinancialData> = {};
  if (!text || !text.trim()) {
    return { matchedFields, matchedCount: 0 };
  }

  const lines = text.split(/\r?\n/);
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || !/[a-zA-Z]/.test(line)) continue;

    for (const { field, patterns } of FIELD_PATTERNS) {
      if (matchedFields[field] !== undefined) continue;
      if (!patterns.some((re) => re.test(line))) continue;

      const amountMatch = line.match(/(?:rp\.?\s*)?(-?[\d]{1,3}(?:[.,]\d{3})+|\d+)(?:,\d{1,2})?\s*$/i);
      if (amountMatch) {
        const parsed = parseRupiahInput(amountMatch[0]);
        if (parsed >= 0) {
          matchedFields[field] = parsed;
        }
      }
    }
  }

  return {
    matchedFields,
    matchedCount: Object.keys(matchedFields).length,
  };
}

export function extractGoogleDriveFolderId(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;
  const folderMatch = /\/folders\/([a-zA-Z0-9_-]{10,})/.exec(trimmed);
  if (folderMatch?.[1]) return folderMatch[1];
  const idQueryMatch = /[?&]id=([a-zA-Z0-9_-]{10,})/.exec(trimmed);
  if (idQueryMatch?.[1] && trimmed.includes('drive.google.com')) return idQueryMatch[1];
  if (/^[a-zA-Z0-9_-]{15,}$/.test(trimmed)) return trimmed;
  return null;
}

export function extractGoogleDriveFileId(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;
  if (/\/folders\//.test(trimmed)) return null;
  const filePathMatch = /\/(?:file\/d|spreadsheets\/d|document\/d|presentation\/d)\/([a-zA-Z0-9_-]{10,})/.exec(trimmed);
  if (filePathMatch?.[1]) return filePathMatch[1];
  const openIdMatch = /[?&]id=([a-zA-Z0-9_-]{10,})/.exec(trimmed);
  if (openIdMatch?.[1] && (trimmed.includes('drive.google.com') || trimmed.includes('docs.google.com'))) {
    return openIdMatch[1];
  }
  return null;
}

export function buildGoogleDriveFolderUrl(folderId: string): string {
  return `https://drive.google.com/drive/folders/${encodeURIComponent(folderId.trim())}`;
}

export function buildGoogleDriveFileViewUrl(fileId: string): string {
  return `https://drive.google.com/file/d/${encodeURIComponent(fileId.trim())}/view`;
}

export function isValidDocumentHttpUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl.trim());
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

