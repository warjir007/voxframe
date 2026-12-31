import assert from 'node:assert';
import {
  applyFaceDrive, blinkPulse, defaultOcular, idleFaceDrive,
  mirrorFaceParams, sharedHeadPose, resolveHeadPose, idleHeadPoseDrive,
  type SharedFaceFrame,
} from './faceFrame';

// A main-stage frame mid-blink, mid-speech, joy expression, head turned.
const shared = {
  ctx: {} as CanvasRenderingContext2D,
  sourceCanvas: {} as HTMLCanvasElement,
  width: 720, height: 720,
  landmarks: { headSphere: { enabled: true } },
  mouthStyle: 'lips',
  openness: 0.62, spread: 0.2, roundness: 0.1,
  tongueLift: 0.7, tongueCurl: 0.3, lipPress: 0.4, labiodental: 0.2,
  jawTeethGap: 0.5, tongueBack: 0.3,
  timeSec: 12, isLive: true,
  eyelidColorLeft: '#aa8866', eyelidColorRight: '#bb9977',
  expression: 'joy', emotionIntensity: 0.8, eyebrowRaise: 0.3,
  photoBlinkLeft: 0.9, photoBlinkRight: 0.85,
  closedEyeCanvas: {} as HTMLCanvasElement,
  avatarScale: 0.8, avatarOffsetY: 30, backdropMode: 'ambient-blur',
  ocular: {
    ...defaultOcular(),
    blinkLeft: 0.92, blinkRight: 0.88, eyeBallX: 0.3, gazeXNorm: 0.3,
    browLY: 0.4, eyeLSmile: 0.6, headYaw: 0.2, headPitch: -0.1, headTiltRad: 0.05,
  },
} as unknown as SharedFaceFrame;

const target = {
  ctx: {} as CanvasRenderingContext2D,
  sourceCanvas: {} as HTMLCanvasElement,
  width: 720, height: 720,
  landmarks: shared.landmarks, mouthStyle: shared.mouthStyle, timeSec: 12,
};
const mirrored = mirrorFaceParams(shared, target);

// Facial state mirrors the main image exactly.
assert.equal(mirrored.openness, 0.62);
assert.equal(mirrored.tongueLift, 0.7);
assert.equal(mirrored.lipPress, 0.4);
assert.equal(mirrored.labiodental, 0.2);
assert.equal(mirrored.expression, 'joy');
assert.equal(mirrored.eyebrowRaise, 0.3);
assert.equal(mirrored.photoBlinkLeft, 0.9);
assert.equal(mirrored.closedEyeCanvas, shared.closedEyeCanvas);
assert.equal(mirrored.eyelidColorLeft, '#aa8866');
assert.equal(mirrored.ocular?.blinkLeft, 0.92, 'blink mirrors');
assert.equal(mirrored.ocular?.eyeBallX, 0.3, 'gaze mirrors');
assert.equal(mirrored.ocular?.browLY, 0.4, 'brow mirrors');
assert.equal(mirrored.ocular?.eyeLSmile, 0.6, 'eye smile mirrors');

// Body/head-pose/backdrop neutralized (3D scene provides them).
assert.equal(mirrored.ocular?.headYaw, 0);
assert.equal(mirrored.landmarks.headSphere, undefined);
assert.equal(mirrored.avatarScale, 1);
assert.equal(mirrored.backdropMode, 'none');
assert.equal(mirrored.bodyRig, null);
assert.deepEqual(sharedHeadPose(shared), { yaw: 0.2, pitch: -0.1, roll: 0.05 });

// Shared frame never mutated by mirroring or test drives.
applyFaceDrive(mirrored, { ...idleFaceDrive(), blinkStart: 11.9 }, 12);
assert.equal(shared.ocular?.blinkLeft, 0.92);
assert.equal(shared.ocular?.headYaw, 0.2);

// Blink pulse closes then reopens.
assert.equal(blinkPulse(0, -1), 0);
assert(blinkPulse(0, 0.17) > 0.95, 'fully closed mid-blink');
assert.equal(blinkPulse(0, 1), 0);

// Test speech drives mouth + blink + expression + gaze together.
let maxOpen = 0, maxBlink = 0, sawJoy = false, gazeMoved = false;
for (let i = 0; i < 360; i++) {
  const now = i / 60;
  const p = mirrorFaceParams(null, { ...target, timeSec: now });
  const label = applyFaceDrive(p, { ...idleFaceDrive(), testUntil: 6 }, now);
  assert(label.includes('测试说话'));
  maxOpen = Math.max(maxOpen, p.openness);
  maxBlink = Math.max(maxBlink, p.ocular?.blinkLeft ?? 0);
  sawJoy ||= p.expression === 'joy';
  gazeMoved ||= Math.abs(p.ocular?.eyeBallX ?? 0) > 0.2;
}
assert(maxOpen > 0.5, `test mouth opens ${maxOpen}`);
assert(maxBlink > 0.9, `test blink closes ${maxBlink}`);
assert(sawJoy && gazeMoved, 'test expression + gaze move');

// Expression button: joy + brow + eye smile without mouth drive.
const expr = mirrorFaceParams(null, { ...target, timeSec: 10 });
applyFaceDrive(expr, { ...idleFaceDrive(), expressionUntil: 12.6 }, 10.2);
assert.equal(expr.expression, 'joy');
assert((expr.eyebrowRaise ?? 0) > 0.2, 'brows raise');
assert((expr.ocular?.eyeLSmile ?? 0) > 0.4, 'eye smile');

console.log('faceFrame ok', { maxOpen: +maxOpen.toFixed(2), maxBlink: +maxBlink.toFixed(2) });

// Head-turn drive: non-Live shared pose is 0 (the frontal-head bug), so
// auto demo must move; manual sliders win; Live shared pose mirrors.
{
  const still = { ...shared, isLive: false, ocular: { ...defaultOcular() } } as unknown as SharedFaceFrame;
  let maxYaw = 0;
  for (let i = 0; i < 600; i++) {
    const p = resolveHeadPose(still, idleHeadPoseDrive(0), i / 60);
    maxYaw = Math.max(maxYaw, Math.abs(p.yaw));
    assert.equal(p.source, '自动转头演示');
  }
  assert(maxYaw > 0.3, `auto demo turns head ${maxYaw}`);
  const manual = resolveHeadPose(shared, { yawDeg: -24, pitchDeg: 10, rollDeg: 0, auto: true, autoStart: 0 }, 3);
  assert(Math.abs(manual.yaw - -24 * Math.PI / 180) < 1e-9 && manual.source === '手动转头');
  const live = resolveHeadPose(shared, idleHeadPoseDrive(0), 3);
  assert.equal(live.yaw, 0.2, 'Live pose mirrors exactly, auto yields');
  const off = resolveHeadPose(still, { ...idleHeadPoseDrive(0), auto: false }, 3);
  assert.equal(off.yaw, 0);
}
