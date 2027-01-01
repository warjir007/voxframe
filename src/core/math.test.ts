import { clamp, clamp01, lerp, smoothstep } from './math';

function assert(cond: boolean, msg: string) {
  if (!cond) throw new Error(msg);
}

assert(clamp(5, 0, 10) === 5, 'clamp inside');
assert(clamp(-1, 0, 10) === 0, 'clamp low');
assert(clamp(11, 0, 10) === 10, 'clamp high');
assert(Number.isNaN(clamp(NaN, 0, 10)), 'clamp NaN passes through (historical semantics)');
assert(clamp01(-0.5) === 0 && clamp01(0.5) === 0.5 && clamp01(2) === 1, 'clamp01');
assert(lerp(0, 10, 0.25) === 2.5 && lerp(10, 0, 1) === 0, 'lerp');
assert(smoothstep(0, 1, 0) === 0 && smoothstep(0, 1, 1) === 1, 'smoothstep ends');
assert(Math.abs(smoothstep(0, 1, 0.5) - 0.5) < 1e-12, 'smoothstep mid');
assert(smoothstep(2, 4, 1) === 0 && smoothstep(2, 4, 5) === 1, 'smoothstep outside');

console.log('math.test ok');
