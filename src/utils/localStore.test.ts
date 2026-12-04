import test from 'node:test';
import assert from 'node:assert/strict';
import { createInitialSeedState } from '../data/seedData';
import {
  createPeriodInStore,
  deleteDocumentInStore,
  loadLocalStore,
  normalizeStoreState,
  resetAllDataInStore,
  updateSatkerInStore,
  updateUnitInStore,
  upsertDocumentInStore,
} from './localStore';

test('loadLocalStore returns clean seed state when running without window/localStorage', () => {
  const state = loadLocalStore();
  assert.equal(state.periods.length, 2);
  assert.equal(state.periods[0].units.length, 11);
});

test('createPeriodInStore creates and sorts new monthly period while preserving unit directory', () => {
  const base = createInitialSeedState();
  const updatedProfile = updateUnitInStore(base, {
    periodId: '2026-11',
    unitId: 'bpp-01',
    namaUnit: 'BPP Uji Khusus',
    namaBendahara: 'Petugas Uji',
    nip: '199001012015011001',
  });
  // Verify profile change synced across both existing periods
  assert.equal(updatedProfile.periods[0].units[1].namaUnit, 'BPP Uji Khusus');
  assert.equal(updatedProfile.periods[1].units[1].namaUnit, 'BPP Uji Khusus');

  const withDec = createPeriodInStore(updatedProfile, 12, 2026);
  assert.equal(withDec.periods.length, 3);
  assert.equal(withDec.periods[0].id, '2026-12');
  assert.equal(withDec.periods[0].label, 'Desember 2026');
  assert.equal(withDec.periods[0].units[1].namaUnit, 'BPP Uji Khusus');
  assert.equal(withDec.periods[0].units[1].documents.length, 0);

  assert.throws(
    () => createPeriodInStore(withDec, 12, 2026),
    /sudah tersedia/i,
  );
});

test('upsertDocumentInStore, deleteDocumentInStore, updateSatkerInStore, and resetAllDataInStore mutate immutably', () => {
  const base = createInitialSeedState();
  const { nextState: withDoc } = upsertDocumentInStore(base, {
    periodId: '2026-11',
    unitId: 'bp-pusat',
    doc: {
      id: 'doc-1',
      docType: 'BA_OPNAME_KAS',
      fileName: 'BA_Opname_Nov.pdf',
      storedName: 'stored-1.pdf',
      fileSize: 1024,
      mimeType: 'application/pdf',
      uploadedAt: '2026-11-27T10:00:00Z',
      externalUrl: 'https://drive.google.com/file/d/1AbCdEfGhIjKlMnOp/view',
      sourceType: 'drive_link',
    },
    financial: { saldoAwal: 15_000_000, kasTunai: 5_000_000 },
    catatan: 'Opname akhir bulan',
  });

  assert.equal(withDoc.periods[0].units[0].documents.length, 1);
  assert.equal(withDoc.periods[0].units[0].financial.saldoAwal, 15_000_000);
  assert.equal(withDoc.periods[0].units[0].catatan, 'Opname akhir bulan');

  // Replacing non-LAINNYA doc replaces existing slot cleanly
  const { nextState: replaced, replacedStoredName } = upsertDocumentInStore(withDoc, {
    periodId: '2026-11',
    unitId: 'bp-pusat',
    doc: {
      id: 'doc-2',
      docType: 'BA_OPNAME_KAS',
      fileName: 'BA_Opname_Revisi.pdf',
      storedName: '',
      fileSize: 0,
      mimeType: 'application/pdf',
      uploadedAt: '2026-11-27T11:00:00Z',
      externalUrl: 'https://drive.google.com/file/d/2XyZAbCdEfGhIjKl/view',
      sourceType: 'drive_link',
    },
  });
  assert.equal(replacedStoredName, 'stored-1.pdf');
  assert.equal(replaced.periods[0].units[0].documents.length, 1);
  assert.equal(replaced.periods[0].units[0].documents[0].id, 'doc-2');

  const { nextState: afterDelete, deletedDoc } = deleteDocumentInStore(replaced, {
    periodId: '2026-11',
    unitId: 'bp-pusat',
    docId: 'doc-2',
  });
  assert.equal(deletedDoc?.id, 'doc-2');
  assert.equal(afterDelete.periods[0].units[0].documents.length, 0);

  const satkerUpdated = updateSatkerInStore(withDoc, {
    ...withDoc.satker,
    namaSatker: 'Satker Uji Vercel',
    driveFolderId: 'https://drive.google.com/drive/folders/1TestFolderId123456',
  });
  assert.equal(satkerUpdated.satker.namaSatker, 'Satker Uji Vercel');
  assert.equal(satkerUpdated.driveDatabase?.folderId, '1TestFolderId123456');

  const reset = resetAllDataInStore(satkerUpdated);
  assert.equal(reset.satker.namaSatker, 'Satker Uji Vercel');
  assert.equal(reset.periods[0].units[0].documents.length, 0);
  assert.equal(reset.periods[0].units[0].financial.saldoAwal, 0);

  const migrated = normalizeStoreState({
    satker: { ...base.satker, namaSatker: 'Pangkalan PSDKP Batam' },
    periods: base.periods,
  });
  assert.equal(
    migrated.satker.namaSatker,
    'Pangkalan PSDKP Batam Kelas II Batam',
  );
});
