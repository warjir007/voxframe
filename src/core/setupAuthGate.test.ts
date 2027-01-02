import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  SETUP_AUTH_GATE_ENABLED,
  canEnterAvatarSetup,
  isSetupUnlockedInitially,
} from './setupAuthGate.ts';

test('setup password gate is temporarily disabled', () => {
  assert.equal(SETUP_AUTH_GATE_ENABLED, false);
  assert.equal(isSetupUnlockedInitially(), true);
  assert.equal(canEnterAvatarSetup(false), true);
});

test('re-enabling the flag restores the password gate', () => {
  assert.equal(isSetupUnlockedInitially(true), false);
  assert.equal(canEnterAvatarSetup(false, true), false);
  assert.equal(canEnterAvatarSetup(true, true), true);
});
