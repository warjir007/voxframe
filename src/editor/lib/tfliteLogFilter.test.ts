import assert from 'node:assert/strict';
import test from 'node:test';
import {
  isBenignTfliteInfoLog,
  withFilteredTfliteInfoAsync,
  withFilteredTfliteInfoSync,
} from './tfliteLogFilter';

test('isBenignTfliteInfoLog matches XNNPACK INFO messages and ignores real errors', () => {
  assert.equal(isBenignTfliteInfoLog(['INFO: Created TensorFlow Lite XNNPACK delegate for CPU.\n']), true);
  assert.equal(isBenignTfliteInfoLog(['%s', 'INFO: Created TensorFlow Lite XNNPACK delegate for CPU.']), true);
  assert.equal(isBenignTfliteInfoLog(['Real WebGL error: shader compile failed']), false);
  assert.equal(isBenignTfliteInfoLog([]), false);
});

test('withFilteredTfliteInfoSync and Async suppress benign XNNPACK INFO logs while forwarding real errors', async () => {
  const recordedErrors: unknown[][] = [];
  const prevError = console.error;
  console.error = (...args: unknown[]) => recordedErrors.push(args);
  try {
    withFilteredTfliteInfoSync(() => {
      console.error('INFO: Created TensorFlow Lite XNNPACK delegate for CPU.');
      console.error('Actual failure');
    });

    await withFilteredTfliteInfoAsync(async () => {
      await Promise.resolve();
      console.error('INFO: Created TensorFlow Lite XNNPACK delegate for GPU.');
      console.error('Async actual failure');
    });
  } finally {
    console.error = prevError;
  }

  assert.deepEqual(recordedErrors, [['Actual failure'], ['Async actual failure']]);
});
