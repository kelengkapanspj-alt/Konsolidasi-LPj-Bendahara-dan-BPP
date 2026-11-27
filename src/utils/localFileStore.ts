const DB_NAME = 'lpj_konsolidasi_files_db';
const STORE_NAME = 'files';
const DB_VERSION = 1;

interface StoredFileRecord {
  storedName: string;
  blob: Blob;
  fileName: string;
  mimeType: string;
  updatedAt: string;
}

const memoryFallback = new Map<string, StoredFileRecord>();

function hasIndexedDb(): boolean {
  return typeof window !== 'undefined' && typeof window.indexedDB !== 'undefined';
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (!hasIndexedDb()) {
      reject(new Error('IndexedDB tidak tersedia.'));
      return;
    }
    const request = window.indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'storedName' });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('Gagal membuka IndexedDB.'));
  });
}

export function base64ToUint8Array(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export async function saveLocalFileFromBase64(params: {
  storedName: string;
  fileBase64: string;
  fileName: string;
  mimeType: string;
}): Promise<void> {
  const bytes = base64ToUint8Array(params.fileBase64);
  const mime = params.mimeType || 'application/octet-stream';
  const blob = new Blob([new Uint8Array(bytes)], { type: mime });
  const record: StoredFileRecord = {
    storedName: params.storedName,
    blob,
    fileName: params.fileName,
    mimeType: mime,
    updatedAt: new Date().toISOString(),
  };

  memoryFallback.set(params.storedName, record);
  if (!hasIndexedDb()) return;

  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(record);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('Gagal menyimpan berkas lokal.'));
    });
    db.close();
  } catch {
    // memoryFallback already holds the blob for the active session
  }
}

export async function getLocalFileBlob(storedName: string): Promise<Blob | null> {
  if (!storedName) return null;
  const cached = memoryFallback.get(storedName);
  if (cached) return cached.blob;
  if (!hasIndexedDb()) return null;

  try {
    const db = await openDb();
    const record = await new Promise<StoredFileRecord | undefined>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(storedName);
      req.onsuccess = () => resolve(req.result as StoredFileRecord | undefined);
      req.onerror = () => reject(req.error ?? new Error('Gagal membaca berkas lokal.'));
    });
    db.close();
    if (record) {
      memoryFallback.set(storedName, record);
      return record.blob;
    }
    return null;
  } catch {
    return null;
  }
}

export async function deleteLocalFileBlob(storedName: string): Promise<void> {
  if (!storedName) return;
  memoryFallback.delete(storedName);
  if (!hasIndexedDb()) return;

  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(storedName);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('Gagal menghapus berkas lokal.'));
    });
    db.close();
  } catch {
    // Ignore storage cleanup errors
  }
}

export async function clearAllLocalFiles(): Promise<void> {
  memoryFallback.clear();
  if (!hasIndexedDb()) return;

  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('Gagal membersihkan berkas lokal.'));
    });
    db.close();
  } catch {
    // Ignore cleanup errors
  }
}

export function triggerBlobDownload(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function downloadDocumentArtifact(params: {
  storedName?: string;
  fileName: string;
  driveFileId?: string;
  externalUrl?: string;
}): Promise<boolean> {
  if (params.storedName) {
    const blob = await getLocalFileBlob(params.storedName);
    if (blob) {
      triggerBlobDownload(blob, params.fileName);
      return true;
    }
  }
  if (params.driveFileId) {
    const url = `https://drive.google.com/uc?export=download&id=${encodeURIComponent(params.driveFileId)}`;
    const link = document.createElement('a');
    link.href = url;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    return true;
  }
  if (params.externalUrl) {
    const link = document.createElement('a');
    link.href = params.externalUrl;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    return true;
  }
  return false;
}
