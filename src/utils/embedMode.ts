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
  ].filter((value): value is number => typeof value === 'number' && Number.isFinite(value) && value > 0);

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
