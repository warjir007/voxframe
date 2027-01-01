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
assert.ok(buildOralXrayGeometry(pose('dtnl')).contacts.tongueTipAlveolar);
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

console.log('oralXray.test ok');
