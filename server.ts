import dotenv from 'dotenv';
import express from 'express';
import fs from 'fs';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import multer from 'multer';
import path from 'path';
import { extractText } from 'unpdf';
import { createServer as createViteServer } from 'vite';
import * as XLSX from 'xlsx';
import {
  DEFAULT_DRIVE_DATABASE_FILENAME,
  DEFAULT_DRIVE_FOLDER_ID,
  createEmptyUnitsForPeriod,
  createInitialSeedState,
} from './src/data/seedData.ts';
import type {
  AppStoreState,
  DocTypeKey,
  DocumentSourceType,
  MonthlyPeriod,
  SatkerConfig,
  TreasuryUnit,
  UnitFinancialData,
  UploadedDocument,
} from './src/types/lpj.ts';
import {
  DOC_TYPE_DEFINITIONS,
  buildGoogleDriveFileViewUrl,
  buildGoogleDriveFolderUrl,
  calculateUnitTotals,
  extractGoogleDriveFileId,
  extractGoogleDriveFolderId,
  formatRupiah,
  isValidDocumentHttpUrl,
  parseSpreadsheetMatrix,
  parseTreasuryTextLines,
} from './src/utils/lpjLogic.ts';

dotenv.config();

const PORT = 3000;
const DATA_DIR = path.resolve(process.cwd(), 'data');
const UPLOAD_DIR = path.resolve(process.cwd(), 'uploads');
const STORE_PATH = path.join(DATA_DIR, 'lpj-store.json');

function ensureStorageDirs(): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  if (!fs.existsSync(UPLOAD_DIR)) {
    fs.mkdirSync(UPLOAD_DIR, { recursive: true });
  }
}

function backfillSeedStoredNames(state: AppStoreState): AppStoreState {
  for (const period of state.periods) {
    for (const unit of period.units) {
      for (const doc of unit.documents) {
        if (!doc.storedName && doc.id.startsWith('seed-') && doc.fileName) {
          doc.storedName = `seed-${doc.fileName}`;
        }
      }
    }
  }
  return state;
}

function readStore(): AppStoreState {
  ensureStorageDirs();
  if (!fs.existsSync(STORE_PATH)) {
    const initial = createInitialSeedState();
    fs.writeFileSync(STORE_PATH, JSON.stringify(initial, null, 2), 'utf-8');
    return initial;
  }
  try {
    const raw = fs.readFileSync(STORE_PATH, 'utf-8');
    return backfillSeedStoredNames(JSON.parse(raw) as AppStoreState);
  } catch {
    const fallback = createInitialSeedState();
    fs.writeFileSync(STORE_PATH, JSON.stringify(fallback, null, 2), 'utf-8');
    return fallback;
  }
}

function writeStore(state: AppStoreState): void {
  ensureStorageDirs();
  fs.writeFileSync(STORE_PATH, JSON.stringify(state, null, 2), 'utf-8');
}

const MONTH_NAMES_ID = [
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember',
];

const VALID_DOC_TYPES = new Set<DocTypeKey>([
  'LPJ',
  'BKU',
  'REKENING_KORAN',
  'BP_UP',
  'KAS_TUNAI',
  'KAS_BANK',
  'BA_OPNAME_KAS',
  'BP_PAJAK',
  'LAINNYA',
]);

function sanitizeFinancial(
  incoming: Partial<UnitFinancialData>,
  current: UnitFinancialData,
): UnitFinancialData {
  const pick = (key: keyof UnitFinancialData): number => {
    const v = incoming[key];
    if (typeof v === 'number' && Number.isFinite(v) && v >= 0) {
      return Math.round(v);
    }
    return current[key];
  };
  return {
    saldoAwal: pick('saldoAwal'),
    penerimaanUP: pick('penerimaanUP'),
    penerimaanGUTU: pick('penerimaanGUTU'),
    penerimaanLS: pick('penerimaanLS'),
    pengeluaranUPGU: pick('pengeluaranUPGU'),
    pengeluaranLS: pick('pengeluaranLS'),
    pungutanPajak: pick('pungutanPajak'),
    setoranPajak: pick('setoranPajak'),
    kasTunai: pick('kasTunai'),
    kasBank: pick('kasBank'),
    saldoRekeningKoran: pick('saldoRekeningKoran'),
    saldoUP: pick('saldoUP'),
  };
}

function withTimeout<T>(promise: Promise<T>, ms: number, fallback: T): Promise<T> {
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(fallback), ms);
    promise
      .then((val) => {
        clearTimeout(timer);
        resolve(val);
      })
      .catch(() => {
        clearTimeout(timer);
        resolve(fallback);
      });
  });
}

async function extractFinancialFromBuffer(
  buffer: Buffer,
  fileName: string,
): Promise<{ matchedFields: Partial<UnitFinancialData>; matchedCount: number }> {
  const lower = fileName.toLowerCase();
  if (lower.endsWith('.xlsx') || lower.endsWith('.xls') || lower.endsWith('.csv')) {
    try {
      const workbook = XLSX.read(buffer, { type: 'buffer' });
      const aggregated: Partial<UnitFinancialData> = {};
      for (const sheetName of workbook.SheetNames) {
        const sheet = workbook.Sheets[sheetName];
        if (!sheet) continue;
        const matrix = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
          header: 1,
          defval: '',
        });
        const parsed = parseSpreadsheetMatrix(matrix);
        for (const [k, v] of Object.entries(parsed.matchedFields)) {
          const key = k as keyof UnitFinancialData;
          if (aggregated[key] === undefined && typeof v === 'number') {
            aggregated[key] = v;
          }
        }
      }
      return {
        matchedFields: aggregated,
        matchedCount: Object.keys(aggregated).length,
      };
    } catch {
      return { matchedFields: {}, matchedCount: 0 };
    }
  }

  if (lower.endsWith('.pdf')) {
    try {
      const result = await withTimeout(
        extractText(new Uint8Array(buffer)),
        8000,
        { text: '', totalPages: 0 } as Awaited<ReturnType<typeof extractText>>,
      );
      const fullText = Array.isArray(result.text)
        ? result.text.join('\n')
        : String(result.text ?? '');
      return parseTreasuryTextLines(fullText);
    } catch {
      return { matchedFields: {}, matchedCount: 0 };
    }
  }

  return { matchedFields: {}, matchedCount: 0 };
}

function findUnitAndPeriodByStoredName(
  state: AppStoreState,
  storedName: string,
): {
  period: MonthlyPeriod | null;
  unit: TreasuryUnit | null;
  doc: UploadedDocument | null;
} {
  for (const period of state.periods) {
    for (const unit of period.units) {
      const doc = unit.documents.find((d) => d.storedName === storedName);
      if (doc) return { period, unit, doc };
    }
  }
  return { period: null, unit: null, doc: null };
}

function generateSampleFileIfMissing(
  state: AppStoreState,
  storedName: string,
  targetPath: string,
): boolean {
  if (!storedName.startsWith('seed-')) return false;
  const { period, unit, doc } = findUnitAndPeriodByStoredName(state, storedName);
  if (!period || !unit || !doc) return false;

  const docDef = DOC_TYPE_DEFINITIONS.find((d) => d.key === doc.docType);
  const docTitle = docDef?.label ?? doc.docType;
  const totals = calculateUnitTotals(unit.financial);

  if (storedName.endsWith('.xlsx')) {
    const wb = XLSX.utils.book_new();
    const rows = [
      [state.satker.kementerian],
      [state.satker.namaSatker, `Kode Satker: ${state.satker.kodeSatker}`],
      [`DOKUMEN ${docTitle.toUpperCase()} — ${period.label.toUpperCase()}`],
      [`Unit: ${unit.kode} · ${unit.namaUnit} (${unit.namaBendahara})`],
      [],
      ['No', 'Uraian Pos Keuangan', 'Jumlah (Rp)', 'Keterangan'],
      [1, 'Saldo Awal', unit.financial.saldoAwal, 'Saldo kas awal bulan'],
      [2, 'Penerimaan UP', unit.financial.penerimaanUP, 'Uang Persediaan diterima'],
      [3, 'Penerimaan GU/TU', unit.financial.penerimaanGUTU, 'Penggantian / Tambahan Uang'],
      [4, 'Penerimaan LS', unit.financial.penerimaanLS, 'Pembayaran Langsung'],
      [5, 'Pungutan Pajak', unit.financial.pungutanPajak, 'Pemotongan PPh/PPN'],
      [6, 'Pengeluaran UP/GU', unit.financial.pengeluaranUPGU, 'Realisasi belanja UP/GU'],
      [7, 'Pengeluaran LS', unit.financial.pengeluaranLS, 'Realisasi belanja LS'],
      [8, 'Setoran Pajak', unit.financial.setoranPajak, 'Penyetoran pajak ke kas negara'],
      [9, 'Saldo Akhir BKU', totals.saldoAkhirBKU, 'Saldo buku kas umum akhir bulan'],
      [10, 'Kas Tunai', unit.financial.kasTunai, 'Uang tunai brankas'],
      [11, 'Kas Bank', unit.financial.kasBank, 'Saldo buku kas bank'],
      [12, 'Saldo Rekening Koran', unit.financial.saldoRekeningKoran, 'Saldo rekening koran akhir bulan'],
      [13, 'Saldo UP', unit.financial.saldoUP, 'Sisa Uang Persediaan'],
    ];
    const ws = XLSX.utils.aoa_to_sheet(rows);
    ws['!cols'] = [{ wch: 6 }, { wch: 28 }, { wch: 18 }, { wch: 36 }];
    XLSX.utils.book_append_sheet(wb, ws, docDef?.shortLabel ?? 'Dokumen');
    const outBuf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }) as Buffer;
    fs.writeFileSync(targetPath, outBuf);
    return true;
  }

  // Generate sample PDF
  const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(11);
  pdf.text(state.satker.kementerian.toUpperCase(), 105, 16, { align: 'center' });
  pdf.setFontSize(12);
  pdf.text(state.satker.namaSatker.toUpperCase(), 105, 22, { align: 'center' });
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(9);
  pdf.text(`Kode Satker: ${state.satker.kodeSatker}`, 105, 27, { align: 'center' });
  pdf.line(14, 30, 196, 30);

  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(11);
  pdf.text(docTitle.toUpperCase(), 14, 38);
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(9);
  pdf.text(`Unit Kerja : ${unit.kode} — ${unit.namaUnit}`, 14, 44);
  pdf.text(`Bendahara  : ${unit.namaBendahara} (NIP. ${unit.nip})`, 14, 49);
  pdf.text(`Periode    : ${period.label}`, 14, 54);

  autoTable(pdf, {
    startY: 60,
    head: [['No', 'Uraian Pos Pembukuan', 'Jumlah']],
    body: [
      ['1', 'Saldo Awal', formatRupiah(unit.financial.saldoAwal)],
      ['2', 'Penerimaan UP', formatRupiah(unit.financial.penerimaanUP)],
      ['3', 'Penerimaan GU/TU', formatRupiah(unit.financial.penerimaanGUTU)],
      ['4', 'Penerimaan LS', formatRupiah(unit.financial.penerimaanLS)],
      ['5', 'Pungutan Pajak', formatRupiah(unit.financial.pungutanPajak)],
      ['6', 'Pengeluaran UP/GU', formatRupiah(unit.financial.pengeluaranUPGU)],
      ['7', 'Pengeluaran LS', formatRupiah(unit.financial.pengeluaranLS)],
      ['8', 'Setoran Pajak', formatRupiah(unit.financial.setoranPajak)],
      ['9', 'Saldo Akhir BKU', formatRupiah(totals.saldoAkhirBKU)],
      ['10', 'Kas Tunai', formatRupiah(unit.financial.kasTunai)],
      ['11', 'Kas Bank', formatRupiah(unit.financial.kasBank)],
      ['12', 'Saldo Akhir Rekening Koran', formatRupiah(unit.financial.saldoRekeningKoran)],
      ['13', 'Saldo UP', formatRupiah(unit.financial.saldoUP)],
    ],
    theme: 'grid',
    headStyles: { fillColor: [15, 23, 42] },
    columnStyles: {
      0: { halign: 'center', cellWidth: 14 },
      2: { halign: 'right', cellWidth: 50 },
    },
  });

  const arrayBuffer = pdf.output('arraybuffer');
  fs.writeFileSync(targetPath, Buffer.from(arrayBuffer));
  return true;
}

ensureStorageDirs();

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => {
    ensureStorageDirs();
    cb(null, UPLOAD_DIR);
  },
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname).replace(/[^a-zA-Z0-9.]/g, '');
    const unique = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}${ext}`;
    cb(null, unique);
  },
});

const upload = multer({
  storage,
  limits: { fileSize: 20 * 1024 * 1024 },
});

const memoryUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 20 * 1024 * 1024 },
});

async function startServer(): Promise<void> {
  const app = express();
  app.use(express.json({ limit: '35mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok' });
  });

  app.get('/api/state', (_req, res) => {
    const state = readStore();
    res.json(state);
  });

  function runOptionalMulter(
    middleware: express.RequestHandler,
  ): express.RequestHandler {
    return (req, res, next) => {
      if (req.is('application/json')) {
        next();
        return;
      }
      middleware(req, res, (err: unknown) => {
        if (err) {
          const message =
            err instanceof Error ? err.message : 'Gagal membaca berkas unggahan.';
          res.status(400).json({ error: message });
          return;
        }
        next();
      });
    };
  }

  app.post(
    '/api/parse-document',
    runOptionalMulter(memoryUpload.single('file')),
    async (req, res) => {
      try {
        let buffer: Buffer | null = null;
        let fileName = '';

        if (req.file) {
          buffer = req.file.buffer;
          fileName = req.file.originalname;
        } else if (
          typeof req.body?.fileBase64 === 'string' &&
          typeof req.body?.fileName === 'string'
        ) {
          buffer = Buffer.from(req.body.fileBase64, 'base64');
          fileName = req.body.fileName;
        }

        if (!buffer || !fileName) {
          res.status(400).json({ error: 'Berkas tidak ditemukan.' });
          return;
        }
        const result = await extractFinancialFromBuffer(buffer, fileName);
        res.json(result);
      } catch {
        res.json({ matchedFields: {}, matchedCount: 0 });
      }
    },
  );

  app.put('/api/satker', (req, res) => {
    const body = req.body as Partial<SatkerConfig>;
    if (!body.namaSatker || !body.kodeSatker) {
      res.status(400).json({ error: 'Nama Satker dan Kode Satker wajib diisi.' });
      return;
    }
    const state = readStore();
    const resolvedFolderId =
      typeof body.driveFolderId === 'string' && body.driveFolderId.trim()
        ? extractGoogleDriveFolderId(body.driveFolderId) ??
          state.satker.driveFolderId ??
          DEFAULT_DRIVE_FOLDER_ID
        : state.satker.driveFolderId ?? DEFAULT_DRIVE_FOLDER_ID;
    state.satker = {
      ...state.satker,
      namaSatker: String(body.namaSatker).trim(),
      kodeSatker: String(body.kodeSatker).trim(),
      kementerian: String(body.kementerian ?? state.satker.kementerian).trim(),
      kota: String(body.kota ?? state.satker.kota).trim(),
      namaKPA: String(body.namaKPA ?? state.satker.namaKPA).trim(),
      nipKPA: String(body.nipKPA ?? state.satker.nipKPA).trim(),
      namaBendaharaPengeluaran: String(
        body.namaBendaharaPengeluaran ?? state.satker.namaBendaharaPengeluaran,
      ).trim(),
      nipBendaharaPengeluaran: String(
        body.nipBendaharaPengeluaran ?? state.satker.nipBendaharaPengeluaran,
      ).trim(),
      driveFolderId: resolvedFolderId,
    };
    state.driveDatabase = {
      folderId: resolvedFolderId,
      databaseFileId:
        state.driveDatabase?.folderId === resolvedFolderId
          ? state.driveDatabase?.databaseFileId
          : undefined,
      databaseFileName:
        state.driveDatabase?.databaseFileName ?? DEFAULT_DRIVE_DATABASE_FILENAME,
      lastSyncedAt: state.driveDatabase?.lastSyncedAt,
    };
    for (const p of state.periods) {
      const bp = p.units.find((u) => u.id === 'bp-pusat');
      if (bp) {
        bp.namaBendahara = state.satker.namaBendaharaPengeluaran;
        bp.nip = state.satker.nipBendaharaPengeluaran;
      }
    }
    writeStore(state);
    res.json(state);
  });

  app.post('/api/periods', (req, res) => {
    const bulan = Number(req.body?.bulan);
    const tahun = Number(req.body?.tahun);
    if (!Number.isInteger(bulan) || bulan < 1 || bulan > 12 || !Number.isInteger(tahun) || tahun < 2020 || tahun > 2100) {
      res.status(400).json({ error: 'Bulan (1-12) dan Tahun harus valid.' });
      return;
    }

    const periodId = `${tahun}-${String(bulan).padStart(2, '0')}`;
    const state = readStore();
    if (state.periods.some((p) => p.id === periodId)) {
      res.status(409).json({ error: `Periode ${MONTH_NAMES_ID[bulan - 1]} ${tahun} sudah ada.` });
      return;
    }

    const templateUnits = state.periods[0]?.units;
    const newPeriod: MonthlyPeriod = {
      id: periodId,
      label: `${MONTH_NAMES_ID[bulan - 1]} ${tahun}`,
      bulan,
      tahun,
      units: createEmptyUnitsForPeriod(templateUnits),
    };
    state.periods = [newPeriod, ...state.periods].sort((a, b) =>
      b.id.localeCompare(a.id),
    );
    writeStore(state);
    res.status(201).json(state);
  });

  app.put('/api/periods/:periodId/units/:unitId', (req, res) => {
    const { periodId, unitId } = req.params;
    const state = readStore();
    const period = state.periods.find((p) => p.id === periodId);
    if (!period) {
      res.status(404).json({ error: 'Periode tidak ditemukan.' });
      return;
    }
    const unit = period.units.find((u) => u.id === unitId);
    if (!unit) {
      res.status(404).json({ error: 'Unit Bendahara/BPP tidak ditemukan.' });
      return;
    }

    const body = req.body as {
      namaUnit?: string;
      namaBendahara?: string;
      nip?: string;
      catatan?: string;
      verifiedByBP?: boolean;
      financial?: Partial<UnitFinancialData>;
    };

    let profileChanged = false;
    if (typeof body.namaUnit === 'string' && body.namaUnit.trim()) {
      unit.namaUnit = body.namaUnit.trim();
      profileChanged = true;
    }
    if (typeof body.namaBendahara === 'string' && body.namaBendahara.trim()) {
      unit.namaBendahara = body.namaBendahara.trim();
      profileChanged = true;
    }
    if (typeof body.nip === 'string') {
      unit.nip = body.nip.trim();
      profileChanged = true;
    }
    if (profileChanged) {
      for (const p of state.periods) {
        const sibling = p.units.find((u) => u.id === unitId);
        if (sibling) {
          sibling.namaUnit = unit.namaUnit;
          sibling.namaBendahara = unit.namaBendahara;
          sibling.nip = unit.nip;
        }
      }
      if (unitId === 'bp-pusat') {
        state.satker.namaBendaharaPengeluaran = unit.namaBendahara;
        state.satker.nipBendaharaPengeluaran = unit.nip;
      }
    }
    if (typeof body.catatan === 'string') {
      unit.catatan = body.catatan.trim();
    }
    if (typeof body.verifiedByBP === 'boolean') {
      unit.verifiedByBP = body.verifiedByBP;
    }
    if (body.financial && typeof body.financial === 'object') {
      unit.financial = sanitizeFinancial(body.financial, unit.financial);
    }
    unit.updatedAt = new Date().toISOString();

    writeStore(state);
    res.json(state);
  });

  app.post(
    '/api/periods/:periodId/units/:unitId/documents',
    runOptionalMulter(upload.single('file')),
    async (req, res) => {
      let diskPathToCleanup: string | null = req.file?.path ?? null;
      try {
        ensureStorageDirs();
        const { periodId, unitId } = req.params;
        const docTypeRaw = String(req.body?.docType ?? '') as DocTypeKey;
        const keterangan = String(req.body?.keterangan ?? '').trim();

        if (!VALID_DOC_TYPES.has(docTypeRaw)) {
          if (diskPathToCleanup && fs.existsSync(diskPathToCleanup)) {
            fs.unlinkSync(diskPathToCleanup);
          }
          res.status(400).json({ error: 'Jenis dokumen tidak valid.' });
          return;
        }

        let originalName = '';
        let storedName = '';
        let fileSize = 0;
        let mimeType = 'application/octet-stream';
        let fileBuffer: Buffer | null = null;
        let externalUrl =
          typeof req.body?.externalUrl === 'string'
            ? req.body.externalUrl.trim()
            : '';
        let driveFileId =
          typeof req.body?.driveFileId === 'string'
            ? req.body.driveFileId.trim()
            : '';
        let sourceType: DocumentSourceType = 'local';

        if (req.file) {
          originalName = req.file.originalname;
          storedName = req.file.filename;
          fileSize = req.file.size;
          mimeType = req.file.mimetype || 'application/octet-stream';
          fileBuffer = fs.readFileSync(req.file.path);
          sourceType = 'local';
        } else if (
          typeof req.body?.fileBase64 === 'string' &&
          req.body.fileBase64.length > 0 &&
          typeof req.body?.fileName === 'string' &&
          req.body.fileName.trim().length > 0
        ) {
          originalName = path.basename(req.body.fileName.trim());
          const ext = path.extname(originalName).replace(/[^a-zA-Z0-9.]/g, '');
          storedName = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}${ext}`;
          fileBuffer = Buffer.from(req.body.fileBase64, 'base64');
          fileSize = fileBuffer.length;
          if (fileSize > 20 * 1024 * 1024) {
            res.status(413).json({ error: 'Ukuran berkas melebihi batas 20 MB.' });
            return;
          }
          mimeType =
            typeof req.body?.mimeType === 'string' && req.body.mimeType
              ? req.body.mimeType
              : 'application/octet-stream';
          const outPath = path.join(UPLOAD_DIR, storedName);
          fs.writeFileSync(outPath, fileBuffer);
          diskPathToCleanup = outPath;
          sourceType = driveFileId || externalUrl ? 'drive_upload' : 'local';
        } else if (externalUrl || driveFileId) {
          if (externalUrl && !isValidDocumentHttpUrl(externalUrl)) {
            res.status(400).json({ error: 'Tautan dokumen harus berupa URL http/https yang valid.' });
            return;
          }
          if (!driveFileId && externalUrl) {
            driveFileId = extractGoogleDriveFileId(externalUrl) ?? '';
          }
          if (!externalUrl && driveFileId) {
            externalUrl = buildGoogleDriveFileViewUrl(driveFileId);
          }
          originalName =
            typeof req.body?.fileName === 'string' && req.body.fileName.trim()
              ? req.body.fileName.trim()
              : driveFileId
                ? `Dokumen_Drive_${driveFileId.slice(0, 8)}`
                : 'Tautan_Dokumen';
          fileSize =
            typeof req.body?.fileSize === 'number' && Number.isFinite(req.body.fileSize)
              ? Math.max(0, Math.round(req.body.fileSize))
              : 0;
          mimeType =
            typeof req.body?.mimeType === 'string' && req.body.mimeType
              ? req.body.mimeType
              : 'application/vnd.google-apps.file';
          sourceType =
            req.body?.sourceType === 'drive_upload' ? 'drive_upload' : 'drive_link';
        } else {
          res.status(400).json({ error: 'Berkas atau tautan link dokumen wajib diisi.' });
          return;
        }

        const state = readStore();
        let period = state.periods.find((p) => p.id === periodId);
        if (!period) {
          // If client was on a custom period (e.g. 2026-01) and server restarted, recreate cleanly
          const match = /^(\d{4})-(\d{2})$/.exec(periodId);
          const tahun = match ? Number(match[1]) : NaN;
          const bulan = match ? Number(match[2]) : NaN;
          if (
            Number.isInteger(bulan) &&
            bulan >= 1 &&
            bulan <= 12 &&
            Number.isInteger(tahun) &&
            tahun >= 2020 &&
            tahun <= 2100
          ) {
            period = {
              id: periodId,
              label: `${MONTH_NAMES_ID[bulan - 1]} ${tahun}`,
              bulan,
              tahun,
              units: createEmptyUnitsForPeriod(state.periods[0]?.units),
            };
            state.periods = [period, ...state.periods].sort((a, b) =>
              b.id.localeCompare(a.id),
            );
          }
        }
        if (!period) {
          if (diskPathToCleanup && fs.existsSync(diskPathToCleanup)) {
            fs.unlinkSync(diskPathToCleanup);
          }
          res.status(404).json({ error: 'Periode tidak ditemukan.' });
          return;
        }

        const unit = period.units.find((u) => u.id === unitId);
        if (!unit) {
          if (diskPathToCleanup && fs.existsSync(diskPathToCleanup)) {
            fs.unlinkSync(diskPathToCleanup);
          }
          res.status(404).json({ error: 'Unit Bendahara/BPP tidak ditemukan.' });
          return;
        }

        const newDoc: UploadedDocument = {
          id: `doc-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          docType: docTypeRaw,
          fileName: originalName,
          storedName,
          fileSize,
          mimeType,
          uploadedAt: new Date().toISOString(),
          keterangan: keterangan || undefined,
          externalUrl: externalUrl || undefined,
          driveFileId: driveFileId || undefined,
          sourceType,
        };

        if (docTypeRaw !== 'LAINNYA') {
          const existingIdx = unit.documents.findIndex((d) => d.docType === docTypeRaw);
          if (existingIdx !== -1) {
            const old = unit.documents[existingIdx];
            if (old.storedName && !old.storedName.startsWith('seed-')) {
              const oldPath = path.join(UPLOAD_DIR, path.basename(old.storedName));
              if (fs.existsSync(oldPath)) fs.unlinkSync(oldPath);
            }
            unit.documents.splice(existingIdx, 1, newDoc);
          } else {
            unit.documents.push(newDoc);
          }
        } else {
          unit.documents.push(newDoc);
        }

        // Server-side automatic extraction (fault-tolerant & timed)
        const serverParsed = fileBuffer
          ? await extractFinancialFromBuffer(fileBuffer, originalName)
          : { matchedFields: {}, matchedCount: 0 };

        let clientFin: Partial<UnitFinancialData> | null = null;
        if (req.body?.financial && typeof req.body.financial === 'object') {
          clientFin = req.body.financial as Partial<UnitFinancialData>;
        } else if (
          typeof req.body?.financialJson === 'string' &&
          req.body.financialJson.trim()
        ) {
          try {
            clientFin = JSON.parse(req.body.financialJson) as Partial<UnitFinancialData>;
          } catch {
            clientFin = null;
          }
        }

        if (clientFin) {
          const merged: Partial<UnitFinancialData> = {
            ...serverParsed.matchedFields,
            ...clientFin,
          };
          unit.financial = sanitizeFinancial(merged, unit.financial);
        } else if (serverParsed.matchedCount > 0) {
          unit.financial = sanitizeFinancial(serverParsed.matchedFields, unit.financial);
        }

        if (typeof req.body?.catatan === 'string') {
          unit.catatan = req.body.catatan.trim();
        }
        unit.updatedAt = new Date().toISOString();

        writeStore(state);
        res.status(201).json({
          ...state,
          parseReport: serverParsed,
        });
      } catch (err) {
        if (diskPathToCleanup && fs.existsSync(diskPathToCleanup)) {
          try {
            fs.unlinkSync(diskPathToCleanup);
          } catch {
            // ignore cleanup error
          }
        }
        const message =
          err instanceof Error ? err.message : 'Gagal memproses dokumen yang diunggah.';
        res.status(500).json({ error: message });
      }
    },
  );

  app.delete('/api/periods/:periodId/units/:unitId/documents/:docId', (req, res) => {
    const { periodId, unitId, docId } = req.params;
    const state = readStore();
    const period = state.periods.find((p) => p.id === periodId);
    if (!period) {
      res.status(404).json({ error: 'Periode tidak ditemukan.' });
      return;
    }
    const unit = period.units.find((u) => u.id === unitId);
    if (!unit) {
      res.status(404).json({ error: 'Unit tidak ditemukan.' });
      return;
    }
    const idx = unit.documents.findIndex((d) => d.id === docId);
    if (idx === -1) {
      res.status(404).json({ error: 'Dokumen tidak ditemukan.' });
      return;
    }

    const [removed] = unit.documents.splice(idx, 1);
    if (removed?.storedName && !removed.storedName.startsWith('seed-')) {
      const target = path.join(UPLOAD_DIR, path.basename(removed.storedName));
      if (fs.existsSync(target)) {
        fs.unlinkSync(target);
      }
    }
    unit.verifiedByBP = false;
    unit.updatedAt = new Date().toISOString();

    writeStore(state);
    res.json(state);
  });

  app.get('/api/files/:storedName/preview', async (req, res) => {
    const safeName = path.basename(req.params.storedName);
    const fullPath = path.join(UPLOAD_DIR, safeName);
    const state = readStore();
    const { doc } = findUnitAndPeriodByStoredName(state, safeName);

    if (!fs.existsSync(fullPath)) {
      const generated = generateSampleFileIfMissing(state, safeName, fullPath);
      if (!generated) {
        res.status(404).json({ error: 'Berkas tidak ditemukan di server.' });
        return;
      }
    }

    const fileName = doc?.fileName ?? safeName;
    if (fileName.toLowerCase().endsWith('.pdf')) {
      try {
        const buffer = fs.readFileSync(fullPath);
        const extracted = await extractText(new Uint8Array(buffer), {
          mergePages: false,
        });
        const pages = Array.isArray(extracted.text)
          ? extracted.text
          : [String(extracted.text ?? '')];
        res.json({
          totalPages: extracted.totalPages ?? pages.length,
          pages,
        });
      } catch {
        res.json({ totalPages: 1, pages: [] });
      }
      return;
    }

    res.json({ totalPages: 0, pages: [] });
  });

  app.get('/api/files/:storedName', (req, res) => {
    const safeName = path.basename(req.params.storedName);
    const fullPath = path.join(UPLOAD_DIR, safeName);
    const state = readStore();
    const { doc } = findUnitAndPeriodByStoredName(state, safeName);

    if (!fs.existsSync(fullPath)) {
      const generated = generateSampleFileIfMissing(state, safeName, fullPath);
      if (!generated) {
        res.status(404).json({ error: 'Berkas tidak ditemukan di server.' });
        return;
      }
    }

    const downloadName = doc?.fileName ?? safeName;
    if (req.query.download === '1') {
      res.download(fullPath, downloadName);
      return;
    }

    if (doc?.mimeType) {
      res.setHeader('Content-Type', doc.mimeType);
    }
    res.setHeader(
      'Content-Disposition',
      `inline; filename="${encodeURIComponent(downloadName)}"`,
    );
    res.sendFile(fullPath);
  });

  app.post('/api/reset-demo', (_req, res) => {
    ensureStorageDirs();
    for (const file of fs.readdirSync(UPLOAD_DIR)) {
      const target = path.join(UPLOAD_DIR, file);
      if (fs.statSync(target).isFile()) {
        fs.unlinkSync(target);
      }
    }
    const current = readStore();
    const templateUnits = current.periods[0]?.units;
    const cleared: AppStoreState = {
      satker: current.satker,
      periods: current.periods.map((p) => ({
        ...p,
        units: createEmptyUnitsForPeriod(templateUnits),
      })),
    };
    writeStore(cleared);
    res.json(cleared);
  });

  function extractBearerToken(req: express.Request): string | null {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) return null;
    const token = authHeader.slice(7).trim();
    return token.length > 0 ? token : null;
  }

  function sanitizeDriveId(raw: string | undefined | null): string | null {
    if (!raw || typeof raw !== 'string') return null;
    const extracted =
      extractGoogleDriveFolderId(raw) ?? extractGoogleDriveFileId(raw) ?? raw.trim();
    return /^[a-zA-Z0-9_-]{10,128}$/.test(extracted) ? extracted : null;
  }

  async function buildMultipartUploadBody(params: {
    metadata: Record<string, unknown>;
    contentType: string;
    contentBuffer: Buffer;
  }): Promise<{ boundary: string; body: Buffer }> {
    const boundary = `lpj-drive-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const preamble = Buffer.from(
      `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(params.metadata)}\r\n--${boundary}\r\nContent-Type: ${params.contentType}\r\n\r\n`,
      'utf-8',
    );
    const epilogue = Buffer.from(`\r\n--${boundary}--`, 'utf-8');
    return {
      boundary,
      body: Buffer.concat([preamble, params.contentBuffer, epilogue]),
    };
  }

  app.get('/api/drive/status', (_req, res) => {
    const state = readStore();
    const folderId =
      state.driveDatabase?.folderId ||
      state.satker.driveFolderId ||
      DEFAULT_DRIVE_FOLDER_ID;
    res.json({
      defaultFolderId: DEFAULT_DRIVE_FOLDER_ID,
      activeFolderId: folderId,
      activeFolderUrl: buildGoogleDriveFolderUrl(folderId),
      databaseFileName: DEFAULT_DRIVE_DATABASE_FILENAME,
      databaseFileId: state.driveDatabase?.databaseFileId ?? null,
      lastSyncedAt: state.driveDatabase?.lastSyncedAt ?? null,
    });
  });

  app.post('/api/drive/sync', async (req, res) => {
    const token = extractBearerToken(req);
    if (!token) {
      res.status(401).json({ error: 'Silakan masuk dengan Google Drive terlebih dahulu.' });
      return;
    }
    try {
      const store = readStore();
      const requestedFolder =
        sanitizeDriveId(req.body?.folderId) ??
        sanitizeDriveId(store.driveDatabase?.folderId) ??
        sanitizeDriveId(store.satker.driveFolderId) ??
        DEFAULT_DRIVE_FOLDER_ID;

      const folderMetaRes = await fetch(
        `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(requestedFolder)}?fields=id,name,mimeType,webViewLink&supportsAllDrives=true`,
        {
          headers: { Authorization: `Bearer ${token}` },
        },
      );
      if (!folderMetaRes.ok) {
        const errPayload = await folderMetaRes.json().catch(() => ({}));
        const detail =
          (errPayload as { error?: { message?: string } })?.error?.message ||
          `Tidak dapat mengakses folder Google Drive (${folderMetaRes.status}).`;
        res.status(folderMetaRes.status === 401 ? 401 : 400).json({ error: detail });
        return;
      }
      const folderMeta = (await folderMetaRes.json()) as {
        id: string;
        name: string;
        webViewLink?: string;
      };

      const query = encodeURIComponent(
        `name = '${DEFAULT_DRIVE_DATABASE_FILENAME}' and '${requestedFolder}' in parents and trashed = false`,
      );
      const listRes = await fetch(
        `https://www.googleapis.com/drive/v3/files?q=${query}&fields=files(id,name,modifiedTime,size)&includeItemsFromAllDrives=true&supportsAllDrives=true`,
        {
          headers: { Authorization: `Bearer ${token}` },
        },
      );
      if (!listRes.ok) {
        res.status(listRes.status).json({
          error: `Gagal memeriksa database pada folder Google Drive (${listRes.status}).`,
        });
        return;
      }
      const listData = (await listRes.json()) as {
        files?: Array<{ id: string; name: string; modifiedTime?: string }>;
      };
      const dbFile = listData.files?.[0];
      if (!dbFile) {
        res.json({
          existsInDrive: false,
          folderId: requestedFolder,
          folderName: folderMeta.name,
          folderUrl: folderMeta.webViewLink || buildGoogleDriveFolderUrl(requestedFolder),
          databaseFileName: DEFAULT_DRIVE_DATABASE_FILENAME,
          databaseFileId: null,
          state: null,
        });
        return;
      }

      const dlRes = await fetch(
        `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(dbFile.id)}?alt=media&supportsAllDrives=true`,
        {
          headers: { Authorization: `Bearer ${token}` },
        },
      );
      if (!dlRes.ok) {
        res.status(dlRes.status).json({
          error: `Gagal membaca isi ${DEFAULT_DRIVE_DATABASE_FILENAME} dari Google Drive.`,
        });
        return;
      }
      const parsedDb = (await dlRes.json()) as Partial<AppStoreState>;
      const fallback = createInitialSeedState();
      const nowIso = new Date().toISOString();
      const mergedState: AppStoreState = {
        satker: {
          ...fallback.satker,
          ...(parsedDb.satker ?? {}),
          driveFolderId: requestedFolder,
        },
        periods:
          Array.isArray(parsedDb.periods) && parsedDb.periods.length > 0
            ? parsedDb.periods
            : fallback.periods,
        driveDatabase: {
          folderId: requestedFolder,
          databaseFileId: dbFile.id,
          databaseFileName: DEFAULT_DRIVE_DATABASE_FILENAME,
          lastSyncedAt: nowIso,
        },
      };
      writeStore(mergedState);
      res.json({
        existsInDrive: true,
        folderId: requestedFolder,
        folderName: folderMeta.name,
        folderUrl: folderMeta.webViewLink || buildGoogleDriveFolderUrl(requestedFolder),
        databaseFileName: DEFAULT_DRIVE_DATABASE_FILENAME,
        databaseFileId: dbFile.id,
        state: mergedState,
      });
    } catch (err) {
      res.status(500).json({
        error:
          err instanceof Error
            ? err.message
            : 'Gagal menyinkronkan database dengan Google Drive.',
      });
    }
  });

  app.post('/api/drive/save-database', async (req, res) => {
    const token = extractBearerToken(req);
    if (!token) {
      res.status(401).json({ error: 'Silakan masuk dengan Google Drive terlebih dahulu.' });
      return;
    }
    try {
      const current = readStore();
      const incomingState =
        req.body?.state && typeof req.body.state === 'object'
          ? (req.body.state as AppStoreState)
          : current;
      const folderId =
        sanitizeDriveId(req.body?.folderId) ??
        sanitizeDriveId(incomingState.satker?.driveFolderId) ??
        DEFAULT_DRIVE_FOLDER_ID;

      const query = encodeURIComponent(
        `name = '${DEFAULT_DRIVE_DATABASE_FILENAME}' and '${folderId}' in parents and trashed = false`,
      );
      const searchRes = await fetch(
        `https://www.googleapis.com/drive/v3/files?q=${query}&fields=files(id,name)&includeItemsFromAllDrives=true&supportsAllDrives=true`,
        {
          headers: { Authorization: `Bearer ${token}` },
        },
      );
      const searchData = searchRes.ok
        ? ((await searchRes.json()) as { files?: Array<{ id: string }> })
        : { files: [] };
      const existingId =
        searchData.files?.[0]?.id ?? incomingState.driveDatabase?.databaseFileId;

      const nowIso = new Date().toISOString();
      const stateToPersist: AppStoreState = {
        ...incomingState,
        satker: {
          ...incomingState.satker,
          driveFolderId: folderId,
        },
        driveDatabase: {
          folderId,
          databaseFileId: existingId,
          databaseFileName: DEFAULT_DRIVE_DATABASE_FILENAME,
          lastSyncedAt: nowIso,
        },
      };

      const contentBuffer = Buffer.from(
        JSON.stringify(stateToPersist, null, 2),
        'utf-8',
      );
      const metadata: Record<string, unknown> = existingId
        ? {
            name: DEFAULT_DRIVE_DATABASE_FILENAME,
            mimeType: 'application/json',
          }
        : {
            name: DEFAULT_DRIVE_DATABASE_FILENAME,
            parents: [folderId],
            mimeType: 'application/json',
          };
      const { boundary, body } = await buildMultipartUploadBody({
        metadata,
        contentType: 'application/json',
        contentBuffer,
      });

      const uploadUrl = existingId
        ? `https://www.googleapis.com/upload/drive/v3/files/${encodeURIComponent(existingId)}?uploadType=multipart&fields=id,name,webViewLink&supportsAllDrives=true`
        : `https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,webViewLink&supportsAllDrives=true`;

      const saveRes = await fetch(uploadUrl, {
        method: existingId ? 'PATCH' : 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': `multipart/related; boundary=${boundary}`,
        },
        body: new Uint8Array(body),
      });
      if (!saveRes.ok) {
        const errPayload = await saveRes.json().catch(() => ({}));
        const detail =
          (errPayload as { error?: { message?: string } })?.error?.message ||
          `Gagal menyimpan database ke Google Drive (${saveRes.status}).`;
        res.status(saveRes.status === 401 ? 401 : 400).json({ error: detail });
        return;
      }
      const savedMeta = (await saveRes.json()) as { id: string; name: string };
      stateToPersist.driveDatabase = {
        folderId,
        databaseFileId: savedMeta.id,
        databaseFileName: DEFAULT_DRIVE_DATABASE_FILENAME,
        lastSyncedAt: nowIso,
      };
      writeStore(stateToPersist);
      res.json({
        state: stateToPersist,
        databaseFileId: savedMeta.id,
      });
    } catch (err) {
      res.status(500).json({
        error:
          err instanceof Error
            ? err.message
            : 'Gagal menyimpan database ke Google Drive.',
      });
    }
  });

  app.get('/api/drive/folder-files', async (req, res) => {
    const token = extractBearerToken(req);
    if (!token) {
      res.status(401).json({ error: 'Silakan masuk dengan Google Drive terlebih dahulu.' });
      return;
    }
    try {
      const state = readStore();
      const folderId =
        sanitizeDriveId(String(req.query.folderId ?? '')) ??
        sanitizeDriveId(state.satker.driveFolderId) ??
        DEFAULT_DRIVE_FOLDER_ID;

      const query = encodeURIComponent(
        `'${folderId}' in parents and trashed = false and name != '${DEFAULT_DRIVE_DATABASE_FILENAME}' and mimeType != 'application/vnd.google-apps.folder'`,
      );
      const listRes = await fetch(
        `https://www.googleapis.com/drive/v3/files?q=${query}&orderBy=modifiedTime desc&pageSize=100&fields=files(id,name,mimeType,size,webViewLink,webContentLink,modifiedTime)&includeItemsFromAllDrives=true&supportsAllDrives=true`,
        {
          headers: { Authorization: `Bearer ${token}` },
        },
      );
      if (!listRes.ok) {
        const errPayload = await listRes.json().catch(() => ({}));
        const detail =
          (errPayload as { error?: { message?: string } })?.error?.message ||
          `Gagal memuat daftar berkas di Google Drive (${listRes.status}).`;
        res.status(listRes.status === 401 ? 401 : 400).json({ error: detail });
        return;
      }
      const data = (await listRes.json()) as {
        files?: Array<{
          id: string;
          name: string;
          mimeType: string;
          size?: string;
          webViewLink?: string;
          webContentLink?: string;
          modifiedTime?: string;
        }>;
      };
      res.json({
        folderId,
        folderUrl: buildGoogleDriveFolderUrl(folderId),
        files: (data.files ?? []).map((f) => ({
          id: f.id,
          name: f.name,
          mimeType: f.mimeType,
          size: Number(f.size ?? 0),
          webViewLink: f.webViewLink || buildGoogleDriveFileViewUrl(f.id),
          webContentLink: f.webContentLink ?? null,
          modifiedTime: f.modifiedTime ?? null,
        })),
      });
    } catch (err) {
      res.status(500).json({
        error:
          err instanceof Error
            ? err.message
            : 'Gagal memuat berkas dari folder Google Drive.',
      });
    }
  });

  app.post('/api/drive/resolve-link', async (req, res) => {
    const token = extractBearerToken(req);
    if (!token) {
      res.status(401).json({ error: 'Silakan masuk dengan Google Drive terlebih dahulu.' });
      return;
    }
    try {
      const rawUrl = String(req.body?.linkUrl ?? '').trim();
      const fileId =
        sanitizeDriveId(req.body?.fileId) ?? extractGoogleDriveFileId(rawUrl);
      if (!fileId) {
        res.status(400).json({
          error: 'Link file Google Drive tidak valid. Pastikan link mengarah ke file atau spreadsheet Drive.',
        });
        return;
      }

      const metaRes = await fetch(
        `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?fields=id,name,mimeType,size,webViewLink,webContentLink&supportsAllDrives=true`,
        {
          headers: { Authorization: `Bearer ${token}` },
        },
      );
      if (!metaRes.ok) {
        const errPayload = await metaRes.json().catch(() => ({}));
        const detail =
          (errPayload as { error?: { message?: string } })?.error?.message ||
          `Tidak dapat membaca metadata file Drive (${metaRes.status}).`;
        res.status(metaRes.status === 401 ? 401 : 400).json({ error: detail });
        return;
      }
      const meta = (await metaRes.json()) as {
        id: string;
        name: string;
        mimeType: string;
        size?: string;
        webViewLink?: string;
        webContentLink?: string;
      };

      let parseReport: {
        matchedFields: Partial<UnitFinancialData>;
        matchedCount: number;
      } = { matchedFields: {}, matchedCount: 0 };

      const sizeBytes = Number(meta.size ?? 0);
      if (meta.mimeType === 'application/vnd.google-apps.spreadsheet') {
        const exportRes = await fetch(
          `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}/export?mimeType=${encodeURIComponent('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')}`,
          { headers: { Authorization: `Bearer ${token}` } },
        );
        if (exportRes.ok) {
          const buf = Buffer.from(await exportRes.arrayBuffer());
          parseReport = await extractFinancialFromBuffer(buf, `${meta.name}.xlsx`);
        }
      } else if (meta.mimeType === 'application/vnd.google-apps.document') {
        const exportRes = await fetch(
          `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}/export?mimeType=text/plain`,
          { headers: { Authorization: `Bearer ${token}` } },
        );
        if (exportRes.ok) {
          const text = await exportRes.text();
          parseReport = parseTreasuryTextLines(text);
        }
      } else if (
        sizeBytes <= 15 * 1024 * 1024 &&
        /\.(pdf|xlsx|xls|csv)$/i.test(meta.name)
      ) {
        const dlRes = await fetch(
          `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media&supportsAllDrives=true`,
          { headers: { Authorization: `Bearer ${token}` } },
        );
        if (dlRes.ok) {
          const buf = Buffer.from(await dlRes.arrayBuffer());
          parseReport = await extractFinancialFromBuffer(buf, meta.name);
        }
      }

      res.json({
        fileId: meta.id,
        fileName: meta.name,
        mimeType: meta.mimeType,
        fileSize: sizeBytes,
        webViewLink: meta.webViewLink || buildGoogleDriveFileViewUrl(meta.id),
        webContentLink: meta.webContentLink ?? null,
        parseReport,
      });
    } catch (err) {
      res.status(500).json({
        error:
          err instanceof Error
            ? err.message
            : 'Gagal mengambil informasi tautan Google Drive.',
      });
    }
  });

  app.post('/api/drive/upload-file', async (req, res) => {
    const token = extractBearerToken(req);
    if (!token) {
      res.status(401).json({ error: 'Silakan masuk dengan Google Drive terlebih dahulu.' });
      return;
    }
    try {
      const store = readStore();
      const folderId =
        sanitizeDriveId(req.body?.folderId) ??
        sanitizeDriveId(store.satker.driveFolderId) ??
        DEFAULT_DRIVE_FOLDER_ID;
      const rawName = String(req.body?.fileName ?? '').trim();
      const fileBase64 = String(req.body?.fileBase64 ?? '');
      const mimeType =
        typeof req.body?.mimeType === 'string' && req.body.mimeType
          ? req.body.mimeType
          : 'application/octet-stream';
      const prefixParts = [req.body?.periodId, req.body?.unitKode, req.body?.docType]
        .filter((v) => typeof v === 'string' && v.trim().length > 0)
        .map((v) => String(v).trim().replace(/[^a-zA-Z0-9_-]/g, ''));

      if (!rawName || !fileBase64) {
        res.status(400).json({ error: 'Nama berkas dan isi berkas wajib tersedia.' });
        return;
      }

      const contentBuffer = Buffer.from(fileBase64, 'base64');
      if (contentBuffer.length > 20 * 1024 * 1024) {
        res.status(413).json({ error: 'Ukuran berkas melebihi batas 20 MB.' });
        return;
      }

      const driveFileName =
        prefixParts.length > 0
          ? `${prefixParts.join('_')}_${path.basename(rawName)}`
          : path.basename(rawName);

      const { boundary, body } = await buildMultipartUploadBody({
        metadata: {
          name: driveFileName,
          parents: [folderId],
        },
        contentType: mimeType,
        contentBuffer,
      });

      const uploadRes = await fetch(
        'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,mimeType,size,webViewLink,webContentLink&supportsAllDrives=true',
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': `multipart/related; boundary=${boundary}`,
          },
          body: new Uint8Array(body),
        },
      );
      if (!uploadRes.ok) {
        const errPayload = await uploadRes.json().catch(() => ({}));
        const detail =
          (errPayload as { error?: { message?: string } })?.error?.message ||
          `Gagal mengunggah berkas ke Google Drive (${uploadRes.status}).`;
        res.status(uploadRes.status === 401 ? 401 : 400).json({ error: detail });
        return;
      }

      const uploaded = (await uploadRes.json()) as {
        id: string;
        name: string;
        mimeType: string;
        size?: string;
        webViewLink?: string;
        webContentLink?: string;
      };
      const parseReport = await extractFinancialFromBuffer(
        contentBuffer,
        path.basename(rawName),
      );

      res.status(201).json({
        fileId: uploaded.id,
        fileName: uploaded.name,
        mimeType: uploaded.mimeType || mimeType,
        fileSize: Number(uploaded.size ?? contentBuffer.length),
        webViewLink: uploaded.webViewLink || buildGoogleDriveFileViewUrl(uploaded.id),
        webContentLink: uploaded.webContentLink ?? null,
        parseReport,
      });
    } catch (err) {
      res.status(500).json({
        error:
          err instanceof Error
            ? err.message
            : 'Gagal mengunggah berkas ke Google Drive.',
      });
    }
  });

  app.get('/api/drive/file-content/:fileId', async (req, res) => {
    const token = extractBearerToken(req);
    if (!token) {
      res.status(401).json({ error: 'Silakan masuk dengan Google Drive untuk pratinjau file Drive.' });
      return;
    }
    try {
      const fileId = sanitizeDriveId(req.params.fileId);
      if (!fileId) {
        res.status(400).json({ error: 'ID file Google Drive tidak valid.' });
        return;
      }
      const metaRes = await fetch(
        `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?fields=id,name,mimeType,webViewLink,webContentLink&supportsAllDrives=true`,
        { headers: { Authorization: `Bearer ${token}` } },
      );
      if (!metaRes.ok) {
        res.status(metaRes.status).json({ error: 'Gagal memuat file dari Google Drive.' });
        return;
      }
      const meta = (await metaRes.json()) as {
        id: string;
        name: string;
        mimeType: string;
        webViewLink?: string;
      };

      const isGoogleSheet = meta.mimeType === 'application/vnd.google-apps.spreadsheet';
      const isGoogleDoc = meta.mimeType === 'application/vnd.google-apps.document';
      const fetchUrl = isGoogleSheet
        ? `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}/export?mimeType=${encodeURIComponent('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')}`
        : isGoogleDoc
          ? `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}/export?mimeType=application/pdf`
          : `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media&supportsAllDrives=true`;

      const fileRes = await fetch(fetchUrl, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!fileRes.ok) {
        res.status(fileRes.status).json({ error: 'Gagal mengambil konten file dari Google Drive.' });
        return;
      }
      const buf = Buffer.from(await fileRes.arrayBuffer());

      if (req.query.raw === '1') {
        res.setHeader(
          'Content-Type',
          isGoogleSheet
            ? 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
            : meta.mimeType || 'application/octet-stream',
        );
        res.send(buf);
        return;
      }

      if (
        meta.mimeType === 'application/pdf' ||
        meta.name.toLowerCase().endsWith('.pdf') ||
        isGoogleDoc
      ) {
        try {
          const extracted = await withTimeout(
            extractText(new Uint8Array(buf), { mergePages: false }),
            8000,
            { text: [], totalPages: 0 } as Awaited<ReturnType<typeof extractText>>,
          );
          const pages = Array.isArray(extracted.text)
            ? extracted.text
            : [String(extracted.text ?? '')];
          res.json({
            mode: 'pdf_pages',
            pages,
            fileName: meta.name,
            webViewLink: meta.webViewLink || buildGoogleDriveFileViewUrl(meta.id),
          });
        } catch {
          res.json({
            mode: 'pdf_pages',
            pages: [],
            fileName: meta.name,
            webViewLink: meta.webViewLink || buildGoogleDriveFileViewUrl(meta.id),
          });
        }
        return;
      }

      res.json({
        mode: 'base64',
        mimeType: meta.mimeType,
        fileName: meta.name,
        base64: buf.toString('base64'),
        webViewLink: meta.webViewLink || buildGoogleDriveFileViewUrl(meta.id),
      });
    } catch (err) {
      res.status(500).json({
        error:
          err instanceof Error
            ? err.message
            : 'Gagal memuat konten file Google Drive.',
      });
    }
  });

  app.delete('/api/drive/file/:fileId', async (req, res) => {
    const token = extractBearerToken(req);
    if (!token) {
      res.status(401).json({ error: 'Silakan masuk dengan Google Drive terlebih dahulu.' });
      return;
    }
    try {
      const fileId = sanitizeDriveId(req.params.fileId);
      if (!fileId) {
        res.status(400).json({ error: 'ID file Google Drive tidak valid.' });
        return;
      }
      const trashRes = await fetch(
        `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?supportsAllDrives=true`,
        {
          method: 'PATCH',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ trashed: true }),
        },
      );
      if (!trashRes.ok) {
        res.status(trashRes.status).json({
          error: `Gagal memindahkan berkas ke sampah Google Drive (${trashRes.status}).`,
        });
        return;
      }
      res.json({ ok: true, fileId });
    } catch (err) {
      res.status(500).json({
        error:
          err instanceof Error
            ? err.message
            : 'Gagal menghapus berkas dari Google Drive.',
      });
    }
  });

  app.use(
    (
      err: unknown,
      _req: express.Request,
      res: express.Response,
      _next: express.NextFunction,
    ) => {
      const message =
        err instanceof Error ? err.message : 'Terjadi kesalahan pada server.';
      res.status(500).json({ error: message });
    },
  );

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server Konsolidasi LPJ berjalan di http://localhost:${PORT}`);
  });
}

process.on('unhandledRejection', (reason) => {
  console.error('Unhandled rejection dicegah agar server tetap berjalan:', reason);
});

startServer().catch((err) => {
  console.error('Gagal memulai server:', err);
  process.exit(1);
});
