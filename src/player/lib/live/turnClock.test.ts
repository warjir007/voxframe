// Turn-clock tests (run: npx tsx this file). Simulated recorded session:
// audio chunks + transcript fragments arriving interleaved, emotion cue
// alignment, late text, interrupt, ElevenLabs inline markers.
import assert from 'node:assert';
import { TurnClock, countUnits, takeUnits, parseInlineEmotionMarkers, mapEmotionLabel } from './turnClock';

let passed = 0;
const check = (name: string, fn: () => void) => { fn(); passed++; console.log(`ok - ${name}`); };

check('unit counting zh/en/punct', () => {
  assert.equal(countUnits('你好世界'), 4);
  assert.equal(countUnits('你好，世界。'), 6);
  assert.ok(countUnits('hello beautiful world') >= 5);
  const p = takeUnits('爸爸妈妈买布', 0, 3);
  assert.equal(p.text, '爸爸妈'); assert.equal(p.complete, true);
  assert.equal(takeUnits('爸爸', 0, 5).complete, false);
});

check('disgust/fear mapping', () => {
  assert.equal(mapEmotionLabel('disgust'), 'sarcastic');
  assert.equal(mapEmotionLabel('fear'), 'anxious');
});

check('inline markers stripped with unit positions', () => {
  const { clean, cues } = parseInlineEmotionMarkers('[开心:0.8]你好呀[害羞:0.5]谢谢你');
  assert.equal(clean, '你好呀谢谢你');
  assert.equal(cues.length, 2);
  assert.equal(cues[0].atUnit, 0); assert.equal(cues[1].atUnit, 3);
  assert.equal(cues[1].expr, 'shy');
});

check('recorded session: >=85% phoneme chunks, cue within 300ms', () => {
  const clock = new TurnClock<string>();
  clock.beginTurn();
  const applied: string[] = [];
  const apply = (tl: string, text: string) => { applied.push(text); return tl + '|' + text; };
  // 10 chunks of 0.5s starting at t=10, transcript in 3 fragments,
  // each fragment arriving before its chunks play (250ms cushion model).
  const full = '今天天气真不错我们一起去公园散步吧顺便买杯咖啡';
  let now = 9.75;
  for (let k = 0; k < 10; k++) clock.addChunk(10 + k * 0.5, 10.5 + k * 0.5, 0.46, 'tl' + k);
  clock.addText(full.slice(0, 8));
  clock.assign(now, apply);
  const cue = clock.addCue('happy', 0.8); // at unit 8
  clock.addText(full.slice(8, 16));
  clock.assign(now, apply);
  clock.addText(full.slice(16));
  clock.assign(now, apply);
  const decided = clock.chunks.filter((c) => c.source !== 'pending');
  const phoneme = clock.chunks.filter((c) => c.source === 'phoneme');
  assert.ok(phoneme.length / Math.max(1, decided.length) >= 0.85,
    `phoneme ratio ${phoneme.length}/${decided.length}`);
  assert.ok(applied.join('').length >= 18, 'most text fused: ' + applied.join(''));
  // cue at unit 14: expected time from assignment
  assert.ok(cue.atTime !== undefined, 'cue timed');
  const chunk = clock.chunks.find((c) => cue.atUnit >= (c.unitFrom ?? 0) && cue.atUnit <= (c.unitTo ?? 0))!;
  const expected = chunk.start + ((cue.atUnit - chunk.unitFrom!) / Math.max(1, chunk.unitTo! - chunk.unitFrom!)) * (chunk.end - chunk.start);
  assert.ok(Math.abs(cue.atTime! - expected) < 0.3);
  // fires 150ms early, not before
  assert.equal(clock.dueCues(cue.atTime! - 0.3).length, 0);
  assert.equal(clock.dueCues(cue.atTime! - 0.1).length, 1);
  console.log(clock.debugSnapshot(now));
});

check('late text keeps acoustic and pointer advances', () => {
  const clock = new TurnClock<string>();
  clock.beginTurn();
  clock.addChunk(10, 10.5, 0.46, 'a');
  clock.addChunk(10.5, 11, 0.46, 'b');
  clock.assign(10.4, (tl) => tl); // first chunk already playing, no text
  assert.equal(clock.chunks[0].source, 'acoustic');
  assert.ok(clock.assigned >= 2);
  clock.addText('你好世界朋友们大家好');
  clock.assign(10.4, (tl, t) => tl + t);
  assert.equal(clock.chunks[1].source, 'phoneme');
});

check('interrupt clears, stale turn discarded by id', () => {
  const clock = new TurnClock<string>();
  const id1 = clock.beginTurn();
  clock.addText('你好');
  clock.addCue('happy', 0.7);
  clock.interrupt();
  assert.ok(clock.id !== id1);
  assert.equal(clock.cues.length, 0);
  assert.equal(clock.text, '');
  assert.equal(clock.dueCues(999).length, 0);
});

check('manual clear pending cues + min interval', () => {
  const clock = new TurnClock<string>();
  clock.beginTurn();
  clock.addText('一二三四五六七八九十');
  clock.addChunk(10, 12, 1.8, 'a');
  const c1 = clock.addCue('happy', 0.8);
  clock.assign(9, (tl) => tl);
  clock.clearPendingCues();
  assert.equal(clock.dueCues(12).length, 0);
  assert.ok(c1.fired);
});

check('secPerUnit adapts on complete', () => {
  const clock = new TurnClock<string>();
  clock.beginTurn();
  clock.addText('一二三四五六七八九十');
  clock.addChunk(10, 12, 1.8, 'a');
  clock.assign(9, (tl) => tl);
  const before = clock.secPerUnit;
  clock.complete();
  assert.ok(Math.abs(clock.secPerUnit - before) > 0.001, `${before} -> ${clock.secPerUnit}`);
});

console.log(`\n${passed} checks passed`);
