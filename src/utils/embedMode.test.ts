import test from 'node:test';
import assert from 'node:assert/strict';
import { createInitialSeedState } from '../data/seedData';
import {
  buildSetHeightMessage,
  computeEmbedDocumentHeight,
  isEmbedMode,
  parseAuthSyncMessage,
  parseMonthParamFromSearch,
  resolvePeriodSelectionFromQuery,
} from './embedMode';

test('isEmbedMode detects ?embed=true strictly and ignores normal URLs', () => {
  assert.equal(isEmbedMode('?embed=true'), true);
  assert.equal(isEmbedMode('?foo=1&embed=true&bar=2'), true);
  assert.equal(isEmbedMode('?embed=false'), false);
  assert.equal(isEmbedMode('?embed=1'), false);
  assert.equal(isEmbedMode(''), false);
});

test('computeEmbedDocumentHeight computes total content height and shrinks cleanly', () => {
  assert.equal(
    computeEmbedDocumentHeight({
      docScrollHeight: 1200,
      docClientHeight: 1200,
      bodyScrollHeight: 540,
      bodyOffsetHeight: 538.4,
      rootScrollHeight: 540,
      rootOffsetHeight: 540,
    }),
    540,
  );

  assert.equal(
    computeEmbedDocumentHeight({
      docScrollHeight: 900,
      bodyScrollHeight: 0,
      bodyOffsetHeight: 0,
    }),
    900,
  );

  assert.equal(computeEmbedDocumentHeight({}), 0);
});

test('buildSetHeightMessage formats SET_HEIGHT payload with rounded integer', () => {
  assert.deepEqual(buildSetHeightMessage(742.2), {
    type: 'SET_HEIGHT',
    height: 743,
  });
  assert.deepEqual(buildSetHeightMessage(-10), {
    type: 'SET_HEIGHT',
    height: 0,
  });
});

test('parseMonthParamFromSearch parses numeric, YYYY-MM, and Indonesian month names', () => {
  assert.deepEqual(parseMonthParamFromSearch('?embed=true&bulan=10', 2026), {
    bulan: 10,
    tahun: 2026,
    hasExplicitYear: false,
    explicitPeriodId: undefined,
  });
  assert.deepEqual(parseMonthParamFromSearch('?bulan=2026-11', 2026), {
    bulan: 11,
    tahun: 2026,
    hasExplicitYear: true,
    explicitPeriodId: '2026-11',
  });
  assert.deepEqual(parseMonthParamFromSearch('?bulan=Oktober', 2026), {
    bulan: 10,
    tahun: 2026,
    hasExplicitYear: false,
    explicitPeriodId: undefined,
  });
  assert.deepEqual(parseMonthParamFromSearch('?bulan=Desember%202026', 2026), {
    bulan: 12,
    tahun: 2026,
    hasExplicitYear: true,
    explicitPeriodId: '2026-12',
  });
  assert.equal(parseMonthParamFromSearch('?bulan=99', 2026), null);
});

test('resolvePeriodSelectionFromQuery matches existing periods or flags missing month to create', () => {
  const seed = createInitialSeedState();
  assert.deepEqual(resolvePeriodSelectionFromQuery(seed.periods, '?embed=true&bulan=10'), {
    periodId: '2026-10',
  });
  assert.deepEqual(resolvePeriodSelectionFromQuery(seed.periods, '?bulan=November'), {
    periodId: '2026-11',
  });
  assert.deepEqual(resolvePeriodSelectionFromQuery(seed.periods, '?embed=true&bulan=12'), {
    periodId: '2026-12',
    missingMonth: { bulan: 12, tahun: 2026 },
  });
  assert.equal(resolvePeriodSelectionFromQuery(seed.periods, '?embed=true'), null);
});

test('parseAuthSyncMessage parses AUTH_SYNC messages safely', () => {
  assert.deepEqual(parseAuthSyncMessage({ type: 'AUTH_SYNC', role: 'Master Admin' }), {
    type: 'AUTH_SYNC',
    role: 'Master Admin',
  });
  assert.deepEqual(parseAuthSyncMessage({ type: 'AUTH_SYNC', role: 'Pegawai' }), {
    type: 'AUTH_SYNC',
    role: 'Pegawai',
  });
  assert.equal(parseAuthSyncMessage({ type: 'OTHER', role: 'Admin' }), null);
  assert.equal(parseAuthSyncMessage(null), null);
});
