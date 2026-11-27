import * as XLSX from 'xlsx';
import type { UnitFinancialData } from '../types/lpj';
import {
  type ParsedSpreadsheetResult,
  parseSpreadsheetMatrix,
  parseTreasuryTextLines,
} from './lpjLogic';

function withTimeout<T>(promise: Promise<T>, ms: number, fallback: T): Promise<T> {
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(fallback), ms);
    promise
      .then((value) => {
        clearTimeout(timer);
        resolve(value);
      })
      .catch(() => {
        clearTimeout(timer);
        resolve(fallback);
      });
  });
}

export async function extractPdfPagesFromBuffer(
  buffer: ArrayBuffer,
): Promise<string[]> {
  try {
    const { extractText } = await import('unpdf');
    const extracted = await withTimeout(
      extractText(new Uint8Array(buffer), { mergePages: false }),
      8000,
      { text: [], totalPages: 0 },
    );
    return Array.isArray(extracted.text)
      ? extracted.text.map((t) => String(t ?? ''))
      : [String(extracted.text ?? '')];
  } catch {
    return [];
  }
}

export async function extractFinancialFromArrayBuffer(
  buffer: ArrayBuffer,
  fileName: string,
): Promise<ParsedSpreadsheetResult> {
  const lower = fileName.toLowerCase();

  if (lower.endsWith('.xlsx') || lower.endsWith('.xls') || lower.endsWith('.csv')) {
    try {
      const wb = XLSX.read(buffer, { type: 'array' });
      let combined: Partial<UnitFinancialData> = {};
      for (const sheetName of wb.SheetNames) {
        const ws = wb.Sheets[sheetName];
        if (!ws) continue;
        const matrix = XLSX.utils.sheet_to_json<unknown[]>(ws, {
          header: 1,
          defval: '',
        });
        const res = parseSpreadsheetMatrix(matrix);
        combined = { ...res.matchedFields, ...combined };
      }
      return {
        matchedFields: combined,
        matchedCount: Object.keys(combined).length,
      };
    } catch {
      return { matchedFields: {}, matchedCount: 0 };
    }
  }

  if (lower.endsWith('.pdf')) {
    const pages = await extractPdfPagesFromBuffer(buffer);
    const fullText = pages.join('\n');
    return parseTreasuryTextLines(fullText);
  }

  return { matchedFields: {}, matchedCount: 0 };
}
