import test from 'node:test';
import assert from 'node:assert/strict';
import { traceAndFillSingleTooth } from './mouthTooth';
import type { ToothSpec } from '../../../core/types';

function makeMockCtx() {
  let fillCount = 0;
  let strokeCount = 0;
  let radialCount = 0;
  let linearCount = 0;
  const xs: number[] = [];
  const ys: number[] = [];

  const noop = () => {};
  const grad = () => ({ addColorStop: noop });
  const ctx = {
    save: noop,
    restore: noop,
    translate: noop,
    rotate: noop,
    beginPath: noop,
    closePath: noop,
    clip: noop,
    fillRect: noop,
    moveTo: (x: number, y: number) => {
      xs.push(x);
      ys.push(y);
    },
    lineTo: (x: number, y: number) => {
      xs.push(x);
      ys.push(y);
    },
    quadraticCurveTo: (_cx: number, _cy: number, x: number, y: number) => {
      xs.push(x);
      ys.push(y);
    },
    ellipse: noop,
    fill: () => {
      fillCount++;
    },
    stroke: () => {
      strokeCount++;
    },
    createLinearGradient: () => {
      linearCount++;
      return grad();
    },
    createRadialGradient: () => {
      radialCount++;
      return grad();
    },
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    lineCap: 'butt' as CanvasLineCap,
  } as unknown as CanvasRenderingContext2D;

  return {
    ctx,
    stats: () => ({ fillCount, strokeCount, radialCount, linearCount, xs, ys }),
  };
}

const sampleSpec: ToothSpec = {
  id: 'L2',
  enabled: true,
  type: 'normal',
  widthScale: 1,
  heightScale: 1,
  offsetX: 0,
  offsetY: 0,
  offsetZ: 0,
  tiltDeg: 0,
  pointiness: 0.1,
};

test('traceAndFillSingleTooth renders 3D proximal side-wall, radial labial dome, and beveled highlight', () => {
  // Flat relief (0): omits 3D side wall & radial dome
  const flatMock = makeMockCtx();
  traceAndFillSingleTooth(
    flatMock.ctx,
    sampleSpec,
    -20,
    -10,
    10,
    -15,
    0,
    0,
    12,
    12,
    12,
    true,
    false,
    -0.55,
    1.0,
    0.92,
    1.0,
    0.45,
    'lateral',
    true,
    false,
    -0.55,
    0.0,
    0,
    0
  );
  const flatStats = flatMock.stats();
  assert.equal(flatStats.radialCount, 0);
  assert.ok(Math.max(...flatStats.xs) <= -10 + 0.5);

  // Full 3D relief (1.0) on off-axis lateral upper tooth: adds proximal thickness wall + radial dome + individual contact seam
  const volMock = makeMockCtx();
  traceAndFillSingleTooth(
    volMock.ctx,
    sampleSpec,
    -20,
    -10,
    10,
    -15,
    0,
    0,
    12,
    12,
    12,
    true,
    false,
    -0.55,
    1.0,
    0.92,
    1.0,
    0.45,
    'lateral',
    true,
    false,
    -0.55,
    1.0,
    0,
    0
  );
  const volStats = volMock.stats();
  assert.equal(volStats.radialCount, 1);
  assert.ok(volStats.fillCount > flatStats.fillCount);
  assert.ok(volStats.strokeCount > flatStats.strokeCount);
  // Left-arch tooth extends visible proximal depth wall rightward past xR (-10)
  assert.ok(Math.max(...volStats.xs) > -9.2, `expected proximal wall beyond -10, got ${Math.max(...volStats.xs)}`);

  // Lower premolar on open mouth renders occlusal bevel shelf above topYL (0)
  const lowerMock = makeMockCtx();
  traceAndFillSingleTooth(
    lowerMock.ctx,
    { ...sampleSpec, id: 'R3' },
    14,
    24,
    10,
    19,
    0,
    0,
    11,
    11,
    11,
    false,
    false,
    0.62,
    1.0,
    0.9,
    1.0,
    0.55,
    'premolar',
    true,
    true,
    0.62,
    1.2,
    0,
    0
  );
  const lowerStats = lowerMock.stats();
  assert.ok(Math.min(...lowerStats.ys) < -0.5, `expected occlusal thickness shelf above topY=0, got ${Math.min(...lowerStats.ys)}`);
  // Right-arch tooth extends visible proximal depth wall leftward past xL (14)
  assert.ok(Math.min(...lowerStats.xs) < 13.4, `expected proximal wall below xL=14, got ${Math.min(...lowerStats.xs)}`);
});

test('traceAndFillSingleTooth skips missing/disabled teeth and handles extreme relief safely', () => {
  const missingMock = makeMockCtx();
  traceAndFillSingleTooth(
    missingMock.ctx,
    { ...sampleSpec, enabled: false, type: 'missing' },
    0,
    10,
    10,
    5,
    0,
    0,
    10,
    10,
    10,
    true,
    false,
    0,
    1,
    1,
    1,
    0.5,
    'central',
    true,
    false,
    0,
    NaN,
    0,
    0
  );
  assert.equal(missingMock.stats().fillCount, 0);
});
