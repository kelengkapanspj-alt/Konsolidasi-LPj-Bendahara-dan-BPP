import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import * as XLSX from 'xlsx';
import type {
  MonthlyPeriod,
  SatkerConfig,
  UnitFinancialData,
} from '../types/lpj';
import {
  DOC_TYPE_DEFINITIONS,
  calculateUnitTotals,
  consolidatePeriod,
  evaluateUnitCompleteness,
  formatRupiah,
  parseSpreadsheetMatrix,
} from './lpjLogic';

export async function parseExcelOrCsvFile(file: File): Promise<{
  matchedFields: Partial<UnitFinancialData>;
  matchedCount: number;
  sheetNames: string[];
}> {
  const buffer = await file.arrayBuffer();
  const workbook = XLSX.read(buffer, { type: 'array' });
  const aggregated: Partial<UnitFinancialData> = {};

  for (const sheetName of workbook.SheetNames) {
    const sheet = workbook.Sheets[sheetName];
    if (!sheet) continue;
    const matrix = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
      header: 1,
      defval: '',
    });
    const parsed = parseSpreadsheetMatrix(matrix);
    for (const [key, val] of Object.entries(parsed.matchedFields)) {
      const k = key as keyof UnitFinancialData;
      if (aggregated[k] === undefined && typeof val === 'number') {
        aggregated[k] = val;
      }
    }
  }

  return {
    matchedFields: aggregated,
    matchedCount: Object.keys(aggregated).length,
    sheetNames: workbook.SheetNames,
  };
}

export function downloadExcelTemplate(unitLabel = 'BPP'): void {
  const wb = XLSX.utils.book_new();

  const templateRows = [
    { Uraian: 'Saldo Awal', Jumlah: 15000000, Keterangan: 'Saldo kas akhir bulan sebelumnya' },
    { Uraian: 'Penerimaan UP', Jumlah: 0, Keterangan: 'Uang Persediaan yang diterima' },
    { Uraian: 'Penerimaan GU/TU', Jumlah: 65000000, Keterangan: 'Ganti Uang / Tambahan Uang' },
    { Uraian: 'Penerimaan LS', Jumlah: 45000000, Keterangan: 'Pembayaran Langsung melalui unit' },
    { Uraian: 'Pengeluaran UP/GU', Jumlah: 62000000, Keterangan: 'Realisasi belanja UP/GU/TU' },
    { Uraian: 'Pengeluaran LS', Jumlah: 45000000, Keterangan: 'Realisasi belanja LS' },
    { Uraian: 'Pungutan Pajak', Jumlah: 3200000, Keterangan: 'Pemotongan PPh/PPN' },
    { Uraian: 'Setoran Pajak', Jumlah: 3200000, Keterangan: 'Penyetoran pajak ke kas negara' },
    { Uraian: 'Kas Tunai', Jumlah: 3000000, Keterangan: 'Saldo uang tunai di brankas akhir bulan' },
    { Uraian: 'Kas Bank', Jumlah: 15000000, Keterangan: 'Saldo buku kas bank akhir bulan' },
    { Uraian: 'Saldo Rekening Koran', Jumlah: 15000000, Keterangan: 'Saldo akhir pada rekening koran bank' },
    { Uraian: 'Saldo UP', Jumlah: 18000000, Keterangan: 'Sisa Uang Persediaan pada akhir bulan' },
  ];

  const ws = XLSX.utils.json_to_sheet(templateRows);
  ws['!cols'] = [{ wch: 28 }, { wch: 18 }, { wch: 46 }];
  XLSX.utils.book_append_sheet(wb, ws, 'Ringkasan_LPJ_BKU');

  const safeLabel = unitLabel.replace(/[^a-zA-Z0-9_-]/g, '_');
  XLSX.writeFile(wb, `Template_LPJ_BKU_${safeLabel}.xlsx`);
}

export function exportConsolidatedExcel(
  period: MonthlyPeriod,
  satker: SatkerConfig,
): void {
  const wb = XLSX.utils.book_new();
  const summary = consolidatePeriod(period.units);

  // Sheet 1: Rekap Konsolidasi
  const rekapHeader: (string | number)[][] = [
    [satker.kementerian],
    [satker.namaSatker, '', `Kode Satker: ${satker.kodeSatker}`],
    [`LAPORAN KONSOLIDASI LPJ BENDAHARA PENGELUARAN & 10 BPP`],
    [`Periode Pelaporan: ${period.label}`],
    [],
    [
      'No',
      'Kode Unit',
      'Nama Unit / Jabatan',
      'Bendahara / BPP',
      'Saldo Awal (Rp)',
      'Total Penerimaan (Rp)',
      'Total Pengeluaran (Rp)',
      'Saldo Akhir BKU (Rp)',
      'Kas Tunai (Rp)',
      'Kas Bank (Rp)',
      'Rekening Koran (Rp)',
      'Saldo UP (Rp)',
      'Selisih BKU vs Kas (Rp)',
      'Selisih Bank vs Rek. Koran (Rp)',
      'Status Kelengkapan',
    ],
  ];

  const rekapRows = period.units.map((unit, idx) => {
    const t = calculateUnitTotals(unit.financial);
    const ev = evaluateUnitCompleteness(unit);
    return [
      idx + 1,
      unit.kode,
      unit.namaUnit,
      unit.namaBendahara,
      unit.financial.saldoAwal,
      t.totalPenerimaan,
      t.totalPengeluaran,
      t.saldoAkhirBKU,
      unit.financial.kasTunai,
      unit.financial.kasBank,
      unit.financial.saldoRekeningKoran,
      unit.financial.saldoUP,
      t.selisihBKUvsKas,
      t.selisihBankvsRekKoran,
      `${ev.status} (${ev.uploadedRequiredCount}/${ev.totalRequiredCount})`,
    ];
  });

  const rekapTotalRow: (string | number)[] = [
    '',
    'TOTAL',
    'KONSOLIDASI SELURUH UNIT (BP + 10 BPP)',
    '',
    summary.totalSaldoAwal,
    summary.totalPenerimaan,
    summary.totalPengeluaran,
    summary.totalSaldoAkhirBKU,
    summary.totalKasTunai,
    summary.totalKasBank,
    summary.totalRekeningKoran,
    summary.totalSaldoUP,
    summary.totalSelisihBKUvsKas,
    summary.totalSelisihBankvsRekKoran,
    `${summary.overallDocCompliancePercent}% Dokumen Wajib`,
  ];

  const signatureRows: (string | number)[][] = [
    [],
    [],
    ['Mengetahui,', '', '', '', '', '', '', '', `${satker.kota}, Akhir Bulan ${period.label}`],
    ['Kuasa Pengguna Anggaran', '', '', '', '', '', '', '', 'Bendahara Pengeluaran'],
    [],
    [],
    [satker.namaKPA, '', '', '', '', '', '', '', satker.namaBendaharaPengeluaran],
    [`NIP. ${satker.nipKPA}`, '', '', '', '', '', '', '', `NIP. ${satker.nipBendaharaPengeluaran}`],
  ];

  const wsRekap = XLSX.utils.aoa_to_sheet([
    ...rekapHeader,
    ...rekapRows,
    rekapTotalRow,
    ...signatureRows,
  ]);
  wsRekap['!cols'] = [
    { wch: 5 },
    { wch: 10 },
    { wch: 34 },
    { wch: 24 },
    { wch: 18 },
    { wch: 18 },
    { wch: 18 },
    { wch: 18 },
    { wch: 16 },
    { wch: 16 },
    { wch: 18 },
    { wch: 16 },
    { wch: 18 },
    { wch: 20 },
    { wch: 24 },
  ];
  XLSX.utils.book_append_sheet(wb, wsRekap, 'Rekap Konsolidasi');

  // Sheet 2: Rincian Penerimaan & Pengeluaran per Jenis
  const rincianHeader: (string | number)[][] = [
    [`RINCIAN TRANSAKSI BKU & PAJAK - PERIODE ${period.label.toUpperCase()}`],
    [],
    [
      'Kode Unit',
      'Nama Unit',
      'Saldo Awal',
      'Penerimaan UP',
      'Penerimaan GU/TU',
      'Penerimaan LS',
      'Pungutan Pajak',
      'Pengeluaran UP/GU',
      'Pengeluaran LS',
      'Setoran Pajak',
      'Saldo Akhir BKU',
    ],
  ];
  const rincianRows = period.units.map((u) => {
    const t = calculateUnitTotals(u.financial);
    return [
      u.kode,
      u.namaUnit,
      u.financial.saldoAwal,
      u.financial.penerimaanUP,
      u.financial.penerimaanGUTU,
      u.financial.penerimaanLS,
      u.financial.pungutanPajak,
      u.financial.pengeluaranUPGU,
      u.financial.pengeluaranLS,
      u.financial.setoranPajak,
      t.saldoAkhirBKU,
    ];
  });
  const wsRincian = XLSX.utils.aoa_to_sheet([...rincianHeader, ...rincianRows]);
  wsRincian['!cols'] = [
    { wch: 11 },
    { wch: 34 },
    { wch: 16 },
    { wch: 16 },
    { wch: 16 },
    { wch: 16 },
    { wch: 16 },
    { wch: 16 },
    { wch: 16 },
    { wch: 16 },
    { wch: 18 },
  ];
  XLSX.utils.book_append_sheet(wb, wsRincian, 'Rincian BKU & Pajak');

  // Sheet 3: Matriks Kelengkapan Dokumen
  const docHeaders = [
    'Kode Unit',
    'Nama Unit',
    ...DOC_TYPE_DEFINITIONS.map((d) => d.shortLabel),
    'Status Unit',
    'Catatan',
  ];
  const docRows = period.units.map((u) => {
    const ev = evaluateUnitCompleteness(u);
    const cells = DOC_TYPE_DEFINITIONS.map((def) => {
      const found = u.documents.filter((d) => d.docType === def.key);
      if (found.length === 0) return def.required ? 'Belum Ada' : '-';
      return found
        .map((f) => (f.externalUrl ? `${f.fileName} (${f.externalUrl})` : f.fileName))
        .join(', ');
    });
    return [u.kode, u.namaUnit, ...cells, ev.status, u.catatan || '-'];
  });
  const wsDocs = XLSX.utils.aoa_to_sheet([
    [`MATRIKS KELENGKAPAN DOKUMEN LPJ - ${period.label.toUpperCase()}`],
    [],
    docHeaders,
    ...docRows,
  ]);
  wsDocs['!cols'] = [
    { wch: 10 },
    { wch: 30 },
    ...DOC_TYPE_DEFINITIONS.map(() => ({ wch: 24 })),
    { wch: 18 },
    { wch: 32 },
  ];
  XLSX.utils.book_append_sheet(wb, wsDocs, 'Kelengkapan Dokumen');

  const safePeriod = period.id.replace(/[^a-zA-Z0-9_-]/g, '_');
  XLSX.writeFile(wb, `Laporan_Konsolidasi_LPJ_${safePeriod}.xlsx`);
}

export function exportConsolidatedPDF(
  period: MonthlyPeriod,
  satker: SatkerConfig,
): void {
  const doc = new jsPDF({
    orientation: 'landscape',
    unit: 'mm',
    format: 'a4',
  });
  const summary = consolidatePeriod(period.units);
  const pageWidth = doc.internal.pageSize.getWidth();

  // Header Kop Satker
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text(satker.kementerian.toUpperCase(), pageWidth / 2, 14, { align: 'center' });
  doc.setFontSize(13);
  doc.text(satker.namaSatker.toUpperCase(), pageWidth / 2, 20, { align: 'center' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.text(
    `Kode Satker: ${satker.kodeSatker}  |  Laporan Konsolidasi Bulanan LPJ Bendahara Pengeluaran & 10 BPP`,
    pageWidth / 2,
    25,
    { align: 'center' },
  );

  doc.setDrawColor(15, 23, 42);
  doc.setLineWidth(0.5);
  doc.line(14, 28, pageWidth - 14, 28);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text(`LAPORAN KONSOLIDASI PERTANGGUNGJAWABAN BENDAHARA`, 14, 35);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.text(`Periode Pelaporan: ${period.label}`, 14, 40);
  doc.text(
    `Kepatuhan Dokumen Wajib: ${summary.overallDocCompliancePercent}% (${summary.uploadedRequiredSlots}/${summary.totalRequiredSlots} berkas)   |   Unit Lengkap: ${summary.lengkapCount}/11`,
    pageWidth - 14,
    40,
    { align: 'right' },
  );

  // Table 1: Konsolidasi Keuangan 11 Unit
  const tableBody = period.units.map((u, idx) => {
    const t = calculateUnitTotals(u.financial);
    const ev = evaluateUnitCompleteness(u);
    return [
      String(idx + 1),
      u.kode,
      u.namaUnit,
      formatRupiah(u.financial.saldoAwal),
      formatRupiah(t.totalPenerimaan),
      formatRupiah(t.totalPengeluaran),
      formatRupiah(t.saldoAkhirBKU),
      formatRupiah(u.financial.kasTunai),
      formatRupiah(u.financial.kasBank),
      formatRupiah(u.financial.saldoRekeningKoran),
      formatRupiah(t.selisihBKUvsKas + t.selisihBankvsRekKoran),
      ev.status,
    ];
  });

  tableBody.push([
    '',
    'TOTAL',
    'KONSOLIDASI (BP + 10 BPP)',
    formatRupiah(summary.totalSaldoAwal),
    formatRupiah(summary.totalPenerimaan),
    formatRupiah(summary.totalPengeluaran),
    formatRupiah(summary.totalSaldoAkhirBKU),
    formatRupiah(summary.totalKasTunai),
    formatRupiah(summary.totalKasBank),
    formatRupiah(summary.totalRekeningKoran),
    formatRupiah(summary.totalSelisihBKUvsKas + summary.totalSelisihBankvsRekKoran),
    `${summary.lengkapCount}/11 Lengkap`,
  ]);

  autoTable(doc, {
    startY: 44,
    head: [
      [
        'No',
        'Kode',
        'Unit Kerja / BPP',
        'Saldo Awal',
        'Penerimaan',
        'Pengeluaran',
        'Saldo BKU',
        'Kas Tunai',
        'Kas Bank',
        'Rek. Koran',
        'Selisih',
        'Status',
      ],
    ],
    body: tableBody,
    theme: 'grid',
    styles: {
      fontSize: 7.5,
      cellPadding: 2,
      textColor: [15, 23, 42],
      lineColor: [203, 213, 225],
      lineWidth: 0.2,
    },
    headStyles: {
      fillColor: [15, 23, 42],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      halign: 'center',
    },
    columnStyles: {
      0: { halign: 'center', cellWidth: 8 },
      1: { halign: 'center', cellWidth: 15 },
      2: { halign: 'left', cellWidth: 44 },
      3: { halign: 'right' },
      4: { halign: 'right' },
      5: { halign: 'right' },
      6: { halign: 'right' },
      7: { halign: 'right' },
      8: { halign: 'right' },
      9: { halign: 'right' },
      10: { halign: 'right' },
      11: { halign: 'center', cellWidth: 22 },
    },
    didParseCell: (hookData) => {
      if (hookData.row.index === tableBody.length - 1) {
        hookData.cell.styles.fontStyle = 'bold';
        hookData.cell.styles.fillColor = [241, 245, 249];
      }
    },
  });

  // Page 2: Matriks Kelengkapan Dokumen & Pengesahan
  doc.addPage();
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text(`MATRIKS KELENGKAPAN DOKUMEN LPJ — ${period.label.toUpperCase()}`, 14, 16);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.text(
    'Dokumen wajib meliputi: LPJ, Buku Kas Umum (BKU), Rekening Koran, Buku Pembantu UP, Buku Kas Tunai, Buku Kas Bank, dan BA Opname Kas.',
    14,
    21,
  );

  const matrixBody = period.units.map((u) => {
    const ev = evaluateUnitCompleteness(u);
    const cols = DOC_TYPE_DEFINITIONS.map((def) => {
      const count = u.documents.filter((d) => d.docType === def.key).length;
      if (count > 0) return `Ada (${count})`;
      return def.required ? 'Belum' : '-';
    });
    return [
      u.kode,
      u.namaUnit,
      ...cols,
      `${ev.uploadedRequiredCount}/${ev.totalRequiredCount}`,
    ];
  });

  autoTable(doc, {
    startY: 25,
    head: [
      [
        'Kode',
        'Unit Kerja / BPP',
        ...DOC_TYPE_DEFINITIONS.map((d) => d.shortLabel),
        'Wajib',
      ],
    ],
    body: matrixBody,
    theme: 'grid',
    styles: {
      fontSize: 7.5,
      cellPadding: 2,
      textColor: [15, 23, 42],
      lineColor: [203, 213, 225],
      lineWidth: 0.2,
    },
    headStyles: {
      fillColor: [30, 64, 175],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      halign: 'center',
    },
    columnStyles: {
      0: { halign: 'center', cellWidth: 16 },
      1: { halign: 'left', cellWidth: 52 },
      2: { halign: 'center' },
      3: { halign: 'center' },
      4: { halign: 'center' },
      5: { halign: 'center' },
      6: { halign: 'center' },
      7: { halign: 'center' },
      8: { halign: 'center' },
      9: { halign: 'center' },
      10: { halign: 'center' },
      11: { halign: 'center', cellWidth: 16 },
    },
  });

  const finalY =
    (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 140;
  const sigY = Math.min(finalY + 14, 165);

  doc.setFontSize(9);
  doc.setFont('helvetica', 'normal');
  doc.text('Mengetahui,', 24, sigY);
  doc.text('Kuasa Pengguna Anggaran', 24, sigY + 5);
  doc.setFont('helvetica', 'bold');
  doc.text(satker.namaKPA, 24, sigY + 24);
  doc.setFont('helvetica', 'normal');
  doc.text(`NIP. ${satker.nipKPA}`, 24, sigY + 29);

  const rightSigX = pageWidth - 88;
  doc.text(`${satker.kota}, Akhir Bulan ${period.label}`, rightSigX, sigY);
  doc.text('Bendahara Pengeluaran', rightSigX, sigY + 5);
  doc.setFont('helvetica', 'bold');
  doc.text(satker.namaBendaharaPengeluaran, rightSigX, sigY + 24);
  doc.setFont('helvetica', 'normal');
  doc.text(`NIP. ${satker.nipBendaharaPengeluaran}`, rightSigX, sigY + 29);

  const safePeriod = period.id.replace(/[^a-zA-Z0-9_-]/g, '_');
  doc.save(`Laporan_Konsolidasi_LPJ_${safePeriod}.pdf`);
}
