import assert from 'node:assert/strict';
import { arpabetToVisemes, loadCmudictText, lookupCmudict, wordToVisemes } from './english';

// Compact CMUdict encoding round-trip (though = DH OW1, water = W AO1 T ER0)
const sample = [
  '# test',
  `though\t${String.fromCharCode(0x200 + 9)}${String.fromCharCode(0x100 + 24 * 3 + 1)}`,
  `water\t${String.fromCharCode(0x200 + 35)}${String.fromCharCode(0x100 + 3 * 3 + 1)}${String.fromCharCode(0x200 + 30)}${String.fromCharCode(0x100 + 11 * 3)}`,
].join('\n');
assert.equal(loadCmudictText(sample), 2);
assert.deepEqual(lookupCmudict('though'), [
  { phone: 'DH', stress: 0 },
  { phone: 'OW', stress: 1 },
]);

// though: interdental DH tip fully front, OW slides AO->UH
const though = wordToVisemes('though');
assert.equal(though[0].arpabet, 'DH');
assert.equal(though[0].tongue?.tipFront, 1);
assert.equal(though[0].tongueKey, true);
assert.equal(though.length, 3, 'OW diphthong slide expands to two segments');
assert.ok(though[2].tongue!.bodyUp > though[1].tongue!.bodyUp, 'OW body rises toward UH');

// water: intervocalic T flaps (~30ms tap, not key contact)
const water = wordToVisemes('water');
const flap = water.find((v) => v.arpabet === 'T')!;
assert.equal(flap.minDurationMs, 30);
assert.equal(flap.tongueKey, false);
assert.ok(flap.weight <= 0.12);

// Dark L vs light L
const all = arpabetToVisemes([{ phone: 'AO', stress: 1 }, { phone: 'L', stress: 0 }]);
assert.equal(all[1].tongue?.bodyFront, 0.2, 'dark L root retracted');
assert.equal(all[1].tongue?.lateral, 0.5);
const hello = arpabetToVisemes([
  { phone: 'HH', stress: 0 }, { phone: 'AH', stress: 0 },
  { phone: 'L', stress: 0 }, { phone: 'OW', stress: 1 },
]);
assert.equal(hello[2].tongue?.lateral, 0.9, 'intervocalic L stays light');
assert.equal(hello[2].tongue?.tipUp, 1);

// Unstressed vowel amplitude x0.7 + centralization
const banana = arpabetToVisemes([
  { phone: 'B', stress: 0 }, { phone: 'AH', stress: 0 },
  { phone: 'N', stress: 0 }, { phone: 'AE', stress: 1 },
]);
assert.ok(Math.abs(banana[1].openness - 0.35) < 1e-9, 'AH0 openness 0.5*0.7');
assert.ok(banana[0].tongue!.bodyUp === banana[1].tongue!.bodyUp, 'B tongue anticipates vowel');

// S groove / K tip-down body-up
const sea = arpabetToVisemes([{ phone: 'S', stress: 0 }, { phone: 'IY', stress: 1 }]);
assert.equal(sea[0].tongue?.groove, 0.9);
const key = arpabetToVisemes([{ phone: 'K', stress: 0 }, { phone: 'IY', stress: 1 }]);
assert.equal(key[0].tongue?.tipUp, 0);
assert.equal(key[0].tongue?.bodyUp, 1);

console.log('english tongue checks passed');
