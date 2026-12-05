import type { MonthlyPeriod } from '../types/lpj';

export interface DocumentHeightMetrics {
  docScrollHeight?: number;
  docClientHeight?: number;
  bodyScrollHeight?: number;
  bodyOffsetHeight?: number;
  rootScrollHeight?: number;
  rootOffsetHeight?: number;
}

export interface SetHeightMessage {
  type: 'SET_HEIGHT';
  height: number;
}

export interface AuthSyncMessage {
  type: 'AUTH_SYNC';
  role: string;
}

export interface ParsedPeriodQuery {
  bulan: number;
  tahun: number;
  hasExplicitYear: boolean;
  explicitPeriodId?: string;
}

const MONTH_NAME_MAP: Record<string, number> = {
  januari: 1,
  january: 1,
  jan: 1,
  februari: 2,
  february: 2,
  feb: 2,
  maret: 3,
  march: 3,
  mar: 3,
  april: 4,
  apr: 4,
  mei: 5,
  may: 5,
  juni: 6,
  june: 6,
  jun: 6,
  juli: 7,
  july: 7,
  jul: 7,
  agustus: 8,
  august: 8,
  agt: 8,
  agu: 8,
  aug: 8,
  september: 9,
  sep: 9,
  sept: 9,
  oktober: 10,
  october: 10,
  okt: 10,
  oct: 10,
  november: 11,
  nov: 11,
  nopember: 11,
  desember: 12,
  december: 12,
  des: 12,
  dec: 12,
};

let latestBufferedAuthSyncRole: string | null = null;
let authSyncBufferListenerAttached = false;

/**
 * Checks whether the current URL (or provided query string) activates embed mode (?embed=true).
 */
export function isEmbedMode(search?: string): boolean {
  const rawSearch =
    search !== undefined
      ? search
      : typeof window !== 'undefined'
        ? window.location.search
        : '';

  if (!rawSearch) return false;

  try {
    const params = new URLSearchParams(rawSearch);
    return params.get('embed') === 'true';
  } catch {
    return false;
  }
}

/**
 * Parses ?bulan=... (and optional &tahun=...) from query string.
 * Supports:
 * - "2026-10" (YYYY-MM)
 * - "10" or "01" (month number 1..12)
 * - "Oktober" or "Oktober 2026"
 */
export function parseMonthParamFromSearch(
  search?: string,
  defaultYear = 2026,
): ParsedPeriodQuery | null {
  const rawSearch =
    search !== undefined
      ? search
      : typeof window !== 'undefined'
        ? window.location.search
        : '';

  if (!rawSearch) return null;

  try {
    const params = new URLSearchParams(rawSearch);
    const rawBulan = params.get('bulan')?.trim();
    if (!rawBulan) return null;

    const rawTahun = params.get('tahun')?.trim();
    const parsedTahunParam =
      rawTahun && /^\d{4}$/.test(rawTahun) ? Number(rawTahun) : null;

    // Format: YYYY-MM or YYYY/MM
    const ymMatch = /^(\d{4})[-/](\d{1,2})$/.exec(rawBulan);
    if (ymMatch) {
      const tahun = Number(ymMatch[1]);
      const bulan = Number(ymMatch[2]);
      if (bulan >= 1 && bulan <= 12) {
        return {
          bulan,
          tahun,
          hasExplicitYear: true,
          explicitPeriodId: `${tahun}-${String(bulan).padStart(2, '0')}`,
        };
      }
      return null;
    }

    // Format: numeric month "1".."12" or "01".."12"
    if (/^\d{1,2}$/.test(rawBulan)) {
      const bulan = Number(rawBulan);
      if (bulan >= 1 && bulan <= 12) {
        const tahun = parsedTahunParam ?? defaultYear;
        return {
          bulan,
          tahun,
          hasExplicitYear: parsedTahunParam !== null,
          explicitPeriodId:
            parsedTahunParam !== null
              ? `${tahun}-${String(bulan).padStart(2, '0')}`
              : undefined,
        };
      }
      return null;
    }

    // Format: "Oktober" or "Oktober 2026"
    const normalized = rawBulan.toLowerCase().replace(/\s+/g, ' ');
    const nameYearMatch = /^([a-z]+)(?:\s+(\d{4}))?$/.exec(normalized);
    if (nameYearMatch) {
      const bulan = MONTH_NAME_MAP[nameYearMatch[1]];
      if (bulan) {
        const inlineYear = nameYearMatch[2] ? Number(nameYearMatch[2]) : null;
        const tahun = inlineYear ?? parsedTahunParam ?? defaultYear;
        const hasExplicitYear = inlineYear !== null || parsedTahunParam !== null;
        return {
          bulan,
          tahun,
          hasExplicitYear,
          explicitPeriodId: hasExplicitYear
            ? `${tahun}-${String(bulan).padStart(2, '0')}`
            : undefined,
        };
      }
    }

    return null;
  } catch {
    return null;
  }
}

export function resolvePeriodSelectionFromQuery(
  periods: MonthlyPeriod[],
  search?: string,
): { periodId: string; missingMonth?: { bulan: number; tahun: number } } | null {
  const defaultYear = periods[0]?.tahun ?? 2026;
  const parsed = parseMonthParamFromSearch(search, defaultYear);
  if (!parsed) return null;

  if (parsed.explicitPeriodId) {
    const exact = periods.find((p) => p.id === parsed.explicitPeriodId);
    if (exact) return { periodId: exact.id };
  }

  if (parsed.hasExplicitYear) {
    const matchByMonthYear = periods.find(
      (p) => p.bulan === parsed.bulan && p.tahun === parsed.tahun,
    );
    if (matchByMonthYear) return { periodId: matchByMonthYear.id };
  } else {
    const matchByMonth = periods.find((p) => p.bulan === parsed.bulan);
    if (matchByMonth) return { periodId: matchByMonth.id };
  }

  return {
    periodId: `${parsed.tahun}-${String(parsed.bulan).padStart(2, '0')}`,
    missingMonth: { bulan: parsed.bulan, tahun: parsed.tahun },
  };
}

export function parseAuthSyncMessage(data: unknown): AuthSyncMessage | null {
  if (!data || typeof data !== 'object') return null;
  const candidate = data as Record<string, unknown>;
  if (candidate.type !== 'AUTH_SYNC') return null;
  const role = typeof candidate.role === 'string' ? candidate.role.trim() : '';
  return {
    type: 'AUTH_SYNC',
    role,
  };
}

export function initEarlyAuthSyncBuffer(): void {
  if (typeof window === 'undefined' || authSyncBufferListenerAttached) return;
  authSyncBufferListenerAttached = true;
  window.addEventListener('message', (event: MessageEvent) => {
    const parsed = parseAuthSyncMessage(event.data);
    if (parsed) {
      latestBufferedAuthSyncRole = parsed.role || null;
    }
  });
}

export function getBufferedAuthSyncRole(): string | null {
  return latestBufferedAuthSyncRole;
}

/**
 * Computes the accurate total content height for auto-resizing an iframe.
 * Prefers body/root metrics when positive so the iframe can both expand and shrink
 * smoothly instead of getting clamped by documentElement.clientHeight.
 */
export function computeEmbedDocumentHeight(metrics: DocumentHeightMetrics): number {
  const contentCandidates = [
    metrics.bodyScrollHeight,
    metrics.bodyOffsetHeight,
    metrics.rootScrollHeight,
    metrics.rootOffsetHeight,
  ].filter(
    (value): value is number =>
      typeof value === 'number' && Number.isFinite(value) && value > 0,
  );

  if (contentCandidates.length > 0) {
    return Math.ceil(Math.max(...contentCandidates));
  }

  const docFallback = metrics.docScrollHeight;
  if (typeof docFallback === 'number' && Number.isFinite(docFallback) && docFallback > 0) {
    return Math.ceil(docFallback);
  }

  return 0;
}

export function readCurrentDocumentHeight(): number {
  if (typeof document === 'undefined') return 0;
  const rootEl = document.getElementById('root');
  return computeEmbedDocumentHeight({
    docScrollHeight: document.documentElement?.scrollHeight,
    docClientHeight: document.documentElement?.clientHeight,
    bodyScrollHeight: document.body?.scrollHeight,
    bodyOffsetHeight: document.body?.offsetHeight,
    rootScrollHeight: rootEl?.scrollHeight,
    rootOffsetHeight: rootEl?.offsetHeight,
  });
}

export function buildSetHeightMessage(height: number): SetHeightMessage {
  return {
    type: 'SET_HEIGHT',
    height: Math.max(0, Math.ceil(height)),
  };
}

export function applyEmbedDocumentClass(isEmbed: boolean): void {
  if (typeof document === 'undefined') return;
  const htmlEl = document.documentElement;
  const bodyEl = document.body;

  if (isEmbed) {
    htmlEl?.classList.add('embed-mode');
    bodyEl?.classList.add('embed-mode');
  } else {
    htmlEl?.classList.remove('embed-mode');
    bodyEl?.classList.remove('embed-mode');
  }
}

/**
 * Sends document height updates to parent SI-PANTAU window on DOMContentLoaded,
 * load, window resize, and ResizeObserver changes on document.body.
 */
export function initEmbedAutoResize(): () => void {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return () => {};
  }

  let lastPostedHeight = -1;
  let rafId: number | null = null;

  const postHeight = (force = false) => {
    const height = readCurrentDocumentHeight();
    if (height <= 0) return;
    if (!force && height === lastPostedHeight) return;
    lastPostedHeight = height;

    try {
      window.parent.postMessage(buildSetHeightMessage(height), '*');
    } catch {
      // Ignore cross-origin postMessage restrictions if parent window is unavailable
    }
  };

  const schedulePostHeight = (force = false) => {
    if (rafId !== null && !force) return;
    if (rafId !== null) {
      window.cancelAnimationFrame(rafId);
      rafId = null;
    }
    rafId = window.requestAnimationFrame(() => {
      rafId = null;
      postHeight(force);
    });
  };

  const handleDomContentLoaded = () => {
    postHeight(true);
    schedulePostHeight(false);
  };

  const handleLoad = () => {
    postHeight(true);
  };

  const handleResize = () => {
    schedulePostHeight(true);
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', handleDomContentLoaded);
  } else {
    postHeight(true);
  }

  window.addEventListener('load', handleLoad);
  window.addEventListener('resize', handleResize);

  let resizeObserver: ResizeObserver | null = null;
  if (typeof ResizeObserver !== 'undefined') {
    resizeObserver = new ResizeObserver(() => {
      schedulePostHeight(false);
    });
    if (document.body) {
      resizeObserver.observe(document.body);
    }
    const rootEl = document.getElementById('root');
    if (rootEl) {
      resizeObserver.observe(rootEl);
    }
  }

  return () => {
    document.removeEventListener('DOMContentLoaded', handleDomContentLoaded);
    window.removeEventListener('load', handleLoad);
    window.removeEventListener('resize', handleResize);
    if (resizeObserver) {
      resizeObserver.disconnect();
      resizeObserver = null;
    }
    if (rafId !== null) {
      window.cancelAnimationFrame(rafId);
      rafId = null;
    }
  };
}
