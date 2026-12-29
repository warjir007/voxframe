// Gemini retry and error-formatting helpers.
// Split verbatim from server.ts (behaviour-preserving modularization).

export async function withRetry<T>(fn: () => Promise<T>, maxRetries = 2): Promise<T> {
  let lastError: unknown;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await fn();
    } catch (err: unknown) {
      lastError = err;
      const msg = err instanceof Error ? err.message : String(err);
      const isDailyQuota =
        msg.includes('PerDay') || msg.includes('free_tier_requests');
      const isTransient =
        !isDailyQuota &&
        (msg.includes('"code":503') ||
          msg.includes('503') ||
          msg.includes('UNAVAILABLE') ||
          msg.includes('"code":429') ||
          msg.includes('RESOURCE_EXHAUSTED'));
      if (!isTransient || attempt === maxRetries) {
        throw err;
      }
      const delayMs = 700 * Math.pow(2, attempt);
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
  }
  throw lastError;
}

export function formatGeminiError(
  err: unknown,
  fallback: string
): { status: number; message: string; quotaExceeded?: boolean; apiKeyInvalid?: boolean } {
  const raw = err instanceof Error ? err.message : fallback;
  if (
    raw.includes('API key not valid') ||
    raw.includes('API_KEY_INVALID') ||
    raw.includes('PERMISSION_DENIED') ||
    raw.includes('ACCESS_TOKEN_SCOPE_INSUFFICIENT') ||
    raw.includes('insufficient authentication scopes') ||
    raw.includes('Missing API key')
  ) {
    return {
      status: 400,
      apiKeyInvalid: true,
      message:
        'Gemini API key is missing or invalid. Check or select a valid GEMINI_API_KEY in Settings > Secrets.',
    };
  }
  if (raw.includes('503') || raw.includes('UNAVAILABLE')) {
    return {
      status: 503,
      message:
        'The AI model is temporarily experiencing high demand. Please retry in a few seconds.',
    };
  }
  if (raw.includes('429') || raw.includes('RESOURCE_EXHAUSTED')) {
    return {
      status: 429,
      quotaExceeded: true,
      message:
        'Free-tier quota reached for the Gemini API. Select a billing-enabled API key in Settings > Secrets to increase your quota.',
    };
  }
  return { status: 500, message: raw || fallback };
}

// Health check
