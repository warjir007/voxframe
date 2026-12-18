// Pure audio/base64 codec helpers (PCM16, resampling).
// Split from App.tsx (behaviour-preserving modularization).
export function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

export function base64ToArrayBuffer(b64: string): ArrayBuffer {
  const clean = b64.includes(',') ? b64.split(',')[1] : b64;
  const bin = atob(clean);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    bytes[i] = bin.charCodeAt(i);
  }
  return bytes.buffer;
}

export function downsampleFloat32To16kHz(
  floatData: Float32Array,
  sourceRate: number
): Float32Array {
  if (!Number.isFinite(sourceRate) || sourceRate <= 16000 || Math.abs(sourceRate - 16000) < 100) {
    return floatData;
  }
  const ratio = sourceRate / 16000;
  const targetLen = Math.max(1, Math.floor(floatData.length / ratio));
  const out = new Float32Array(targetLen);
  let offsetBuffer = 0;
  for (let i = 0; i < targetLen; i++) {
    const nextOffsetBuffer = Math.min(floatData.length, Math.round((i + 1) * ratio));
    let accum = 0;
    let count = 0;
    for (let j = offsetBuffer; j < nextOffsetBuffer; j++) {
      accum += floatData[j];
      count++;
    }
    out[i] = count > 0 ? accum / count : floatData[Math.min(floatData.length - 1, offsetBuffer)];
    offsetBuffer = nextOffsetBuffer;
  }
  return out;
}

export function float32ToPcm16Base64(floatData: Float32Array): string {
  const pcm = new Int16Array(floatData.length);
  for (let i = 0; i < floatData.length; i++) {
    const clamped = Math.max(-1, Math.min(1, floatData[i]));
    pcm[i] = clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff;
  }
  return arrayBufferToBase64(pcm.buffer);
}

export function pcm16Base64ToFloat32(base64: string): Float32Array {
  const buf = base64ToArrayBuffer(base64);
  const view = new DataView(buf);
  const sampleCount = Math.floor(buf.byteLength / 2);
  const float32 = new Float32Array(sampleCount);
  for (let i = 0; i < sampleCount; i++) {
    float32[i] = view.getInt16(i * 2, true) / 32768;
  }
  return float32;
}
