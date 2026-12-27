// Ref-counted filter that suppresses MediaPipe / TensorFlow Lite's benign
// "INFO: Created TensorFlow Lite XNNPACK delegate..." message emitted via
// console.error / console.warn during model init and first inference.
// All real warnings and errors pass through untouched.

let _tfliteFilterDepth = 0;
let _origConsoleError: typeof console.error | null = null;
let _origConsoleWarn: typeof console.warn | null = null;

const BENIGN_TFLITE_RE = /(?:^|\n)\s*(?:INFO:\s*)?Created TensorFlow Lite XNNPACK delegate\b/i;

export function isBenignTfliteInfoLog(args: unknown[]): boolean {
  if (args.length === 0) return false;
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (typeof arg === 'string' && BENIGN_TFLITE_RE.test(arg.trim())) {
      return true;
    }
  }
  return false;
}

export function enterBenignTfliteLogFilter(): void {
  if (_tfliteFilterDepth === 0) {
    const prevError = console.error;
    const prevWarn = console.warn;
    _origConsoleError = prevError;
    _origConsoleWarn = prevWarn;
    console.error = (...args: unknown[]) => {
      if (isBenignTfliteInfoLog(args)) return;
      prevError.apply(console, args);
    };
    console.warn = (...args: unknown[]) => {
      if (isBenignTfliteInfoLog(args)) return;
      prevWarn.apply(console, args);
    };
  }
  _tfliteFilterDepth += 1;
}

export function exitBenignTfliteLogFilter(): void {
  _tfliteFilterDepth = Math.max(0, _tfliteFilterDepth - 1);
  if (_tfliteFilterDepth === 0) {
    if (_origConsoleError) {
      console.error = _origConsoleError;
      _origConsoleError = null;
    }
    if (_origConsoleWarn) {
      console.warn = _origConsoleWarn;
      _origConsoleWarn = null;
    }
  }
}

export function withFilteredTfliteInfoSync<T>(fn: () => T): T {
  enterBenignTfliteLogFilter();
  try {
    return fn();
  } finally {
    exitBenignTfliteLogFilter();
  }
}

export async function withFilteredTfliteInfoAsync<T>(fn: () => Promise<T>): Promise<T> {
  enterBenignTfliteLogFilter();
  try {
    return await fn();
  } finally {
    exitBenignTfliteLogFilter();
  }
}
