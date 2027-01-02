// Avatar Setup entry password gate.
//
// Temporarily disabled (2027-01-02, user request: 先暂时移除 Avatar Setup
// 的进入密码). The SetupAuthModal and its submit handler are kept intact;
// set this flag back to true to restore the security-question gate.
export const SETUP_AUTH_GATE_ENABLED = false;

/** Whether Avatar Setup starts in the unlocked state. */
export function isSetupUnlockedInitially(
  gateEnabled: boolean = SETUP_AUTH_GATE_ENABLED,
): boolean {
  return !gateEnabled;
}

/** Whether clicking "Avatar Setup" may enter setup without the password. */
export function canEnterAvatarSetup(
  setupUnlocked: boolean,
  gateEnabled: boolean = SETUP_AUTH_GATE_ENABLED,
): boolean {
  return !gateEnabled || setupUnlocked;
}
