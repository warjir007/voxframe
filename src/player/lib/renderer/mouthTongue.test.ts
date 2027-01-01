import test from 'node:test';
import assert from 'node:assert/strict';
import { drawTongueLocal } from './mouthTongue';

function createRecordingCtx() {
  const fills: string[] = [];
  const strokes: string[] = [];
  const gradients: Array<{ stops: Array<[number, string]> }> = [];
  let clipCount = 0;

  const ctx = {
    globalAlpha: 1,
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    lineCap: 'butt',
    save() {},
    restore() {},
    beginPath() {},
    closePath() {},
    moveTo() {},
    lineTo() {},
    quadraticCurveTo() {},
    bezierCurveTo() {},
    rect() {},
    ellipse() {},
    arc() {},
    clip() { clipCount++; },
    fillRect() {
      fills.push(typeof ctx.fillStyle === 'string' ? ctx.fillStyle : 'gradient');
    },
    fill() {
      fills.push(typeof ctx.fillStyle === 'string' ? ctx.fillStyle : 'gradient');
    },
    stroke() {
      strokes.push(typeof ctx.strokeStyle === 'string' ? ctx.strokeStyle : 'gradient');
    },
    createLinearGradient() {
      const stops: Array<[number, string]> = [];
      const g = {
        stops,
        addColorStop(offset: number, color: string) {
          stops.push([offset, color]);
        },
      };
      gradients.push(g);
      return g;
    },
    createRadialGradient() {
      const stops: Array<[number, string]> = [];
      const g = {
        stops,
        addColorStop(offset: number, color: string) {
          stops.push([offset, color]);
        },
      };
      gradients.push(g);
      return g;
    },
  } as unknown as CanvasRenderingContext2D;

  return { ctx, fills, strokes, gradients, getClipCount: () => clipCount };
}

test('drawTongueLocal renders unified tongue with palate-press/curl depth and restricts tipOnly strictly to interdental TH', () => {
  // Alveolar D/T/N/L at moderate opening (gap = 4.2px on 100px mouth)
  const dtnlBase = createRecordingCtx();
  drawTongueLocal(
    dtnlBase.ctx,
    -6,   // palateY
    2,    // teethEdgeY
    12,   // bottomY
    6.2,  // lowerTeethCrownY (4.2px inter-dental gap)
    100,  // mouthSpan
    0.30, // openness
    0.98, // tongueLift
    0.04, // tongueCurl
    0.18, // tongueBlade
    0,    // tongueProtrusion
    0,    // roundness
    'lips',
    1.0
  );
  assert.ok(dtnlBase.fills.length >= 4, 'expected posterior root, sublingual floor, unified tongue body & palate-contact fills');
  assert.ok(dtnlBase.strokes.length >= 2, 'expected frenulum/sheen & organic rim strokes');

  // Intra-oral D/T/N/L (tongueProtrusion = 0) MUST NOT paint a detached pink patch in tipOnly over lower teeth
  const dtnlTipOnly = createRecordingCtx();
  drawTongueLocal(
    dtnlTipOnly.ctx,
    -6,
    2,
    12,
    6.2,
    100,
    0.30,
    0.98,
    0.04,
    0.18,
    0,
    0,
    'lips',
    1.0,
    0,
    0,
    0,
    null,
    0.2,
    0,
    undefined,
    true
  );
  assert.equal(dtnlTipOnly.fills.length, 0, 'tipOnly must draw 0 fills when not protruding interdentally');
  assert.equal(dtnlTipOnly.strokes.length, 0, 'tipOnly must draw 0 strokes when not protruding interdentally');

  // Genuine interdental protrusion ("TH", tongueProtrusion = 0.90) projects anterior blade between upper & lower teeth
  const thTipOnly = createRecordingCtx();
  drawTongueLocal(
    thTipOnly.ctx,
    -6,
    2,
    12,
    6.2,
    100,
    0.30,
    0.20,
    0,
    0.10,
    0.90,
    0,
    'lips',
    1.0,
    0,
    0,
    0,
    null,
    0.2,
    0,
    undefined,
    true
  );
  assert.equal(thTipOnly.fills.length, 1, 'interdental TH tipOnly should render only the anterior protruding blade');

  // Retroflex ZH/SH/R with curl = 0.96
  const zhCurl = createRecordingCtx();
  drawTongueLocal(
    zhCurl.ctx,
    -6,
    2,
    12,
    5.8,
    100,
    0.30,
    0.90,
    0.96,
    0.18,
    0,
    0.12,
    'lips',
    1.0
  );
  assert.ok(zhCurl.fills.length >= 4 && zhCurl.gradients.length >= 4);
});

test('drawTongueLocal stays occluded when incisors are clenched shut', () => {
  const clenched = createRecordingCtx();
  drawTongueLocal(
    clenched.ctx,
    -6,
    2,
    10,
    -0.8, // negative gap = Class I overbite clench
    100,
    0.28,
    0.98,
    0.04,
    0.18,
    0,
    0,
    'lips',
    1.0
  );
  assert.equal(clenched.fills.length, 0);
});
