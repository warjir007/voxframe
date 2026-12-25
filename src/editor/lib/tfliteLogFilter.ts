// Ref-counted filter that suppresses MediaPipe / TensorFlow Lite's benign
// "INFO: Created TensorFlow Lite XNNPACK delegate..." message emitted via
// console.error / console.warn during model init and first inference.
// All real warnings and errors pass through untouched.

let _tfliteFilterDepth = 0;
let _origConsoleError: typeof console.error | null = null;
let _origConsoleWarn: typeof console.warn | null = null;

function isBenignTfliteInfoLog(args: unknown[]): boolean {
  if (args.length === 0 || args.length > 2) return false;
  return args.some(
    (arg) =>
      typeof arg === 'string' &&
      /^INFO:\s+Created TensorFlow Lite XNNPACK delegate\b/i.test(arg.trim())
  );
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
