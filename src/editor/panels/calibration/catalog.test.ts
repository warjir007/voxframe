import assert from 'node:assert/strict';
import { CALIBRATION_SECTIONS, searchCalibrationSections } from './catalog';

const ids = CALIBRATION_SECTIONS.map((s) => s.id);
assert.equal(new Set(ids).size, ids.length, 'section ids unique');
assert.deepEqual(ids, ['portrait', 'samples', 'stage', 'kinematics', 'eyes', 'profiles']);
assert.equal(searchCalibrationSections('横向')[0]?.id, 'kinematics');
assert.equal(searchCalibrationSections('眼镜')[0]?.id, 'eyes');
assert.equal(searchCalibrationSections('上传')[0]?.id, 'portrait');
assert.equal(searchCalibrationSections('档案')[0]?.id, 'profiles');
assert.deepEqual(searchCalibrationSections(''), []);
console.log('calibration catalog ok');
