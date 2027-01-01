import assert from 'node:assert/strict';
import { ORAL_VISEME_PRESETS } from '../../../core/oralPresets';
import { buildOralXrayGeometry } from './oralXray';

const pose = (id: string) => ORAL_VISEME_PRESETS.find((p) => p.id === id)!.pose;

// Bilabial closure seals lips and blocks airflow.
const bpm = buildOralXrayGeometry(pose('bpm'));
assert.equal(bpm.lipGap, 0);
assert.equal(bpm.airflow, 0);
assert.ok(bpm.contacts.lipClosure);

// O pucker protrudes lips far beyond rest.
assert.ok(buildOralXrayGeometry(pose('o-pucker')).lipProtrusion > 20);
assert.ok(buildOralXrayGeometry(pose('rest')).lipProtrusion < 2);

// Jaw drop grows monotonically with openness.
const drops = [0, 0.25, 0.5, 0.75, 1].map(
  (openness) => buildOralXrayGeometry({ ...pose('rest'), openness, lipPress: 0 }).jawDrop,
);
for (let i = 1; i < drops.length; i++) assert.ok(drops[i] > drops[i - 1]);

// Tongue tip reaches alveolar ridge for d/t/n/l, protrudes for th.
const dtnlXray = buildOralXrayGeometry(pose('dtnl'));
assert.ok(dtnlXray.contacts.tongueTipAlveolar);
assert.ok(dtnlXray.tongueTip.y < 96, `expected dtnl tongueTip.y to contact alveolar ridge (<96), got ${dtnlXray.tongueTip.y}`);
assert.ok(
  buildOralXrayGeometry(pose('th')).tongueTip.x >
    buildOralXrayGeometry(pose('aa')).tongueTip.x + 30,
);

// Labiodental tucks lower lip under upper teeth.
const fv = buildOralXrayGeometry(pose('fv'));
assert.ok(fv.contacts.labiodental);
assert.ok(fv.lowerLip.x < fv.upperTeeth.x + fv.upperTeeth.w);

// All geometry stays inside the view box for every preset.
for (const p of ORAL_VISEME_PRESETS) {
  const g = buildOralXrayGeometry(p.pose);
  for (const pt of [...g.tongue, g.upperLip, g.lowerLip, g.velumTip]) {
    assert.ok(pt.x >= 0 && pt.x <= g.viewW && pt.y >= 0 && pt.y <= g.viewH, p.id);
  }
}

// 一键伸舌： tip exits past lips monotonically, whole tongue shifts out,
// mouth unseals, retract returns exactly to the resting geometry.
const rest = buildOralXrayGeometry(pose('bpm'), 0);
const half = buildOralXrayGeometry(pose('bpm'), 0.5);
const full = buildOralXrayGeometry(pose('bpm'), 1);
assert.ok(rest.tipBeyondLips < 0 && half.tipBeyondLips > rest.tipBeyondLips);
assert.ok(full.tipBeyondLips > 30, `tip beyond lips ${full.tipBeyondLips}`);
assert.ok(full.tongue[0].x > rest.tongue[0].x + 25); // root pulled forward
assert.ok(full.lipGap > 10 && !full.contacts.lipClosure); // unsealed
assert.equal(buildOralXrayGeometry(pose('bpm'), 0).tongueTip.x, rest.tongueTip.x);
for (const pt of [...full.tongue, ...full.tongueUnderside, full.tongueTip]) {
  assert.ok(pt.x >= 0 && pt.x <= full.viewW && pt.y >= 0 && pt.y <= full.viewH);
}
console.log('oralXray.test ok', { tipBeyondLips: full.tipBeyondLips.toFixed(1) });
