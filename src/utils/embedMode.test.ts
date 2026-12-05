import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildSetHeightMessage,
  computeEmbedDocumentHeight,
  isEmbedMode,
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
