import { getOrCreateFaceLandmarker } from './mediapipeHeadFit';

/** Downscales an uploaded photo and reads its face points and head yaw. */
export async function analyzeSidePhoto(file: File): Promise<{ dataUrl: string; points: number[]; yawDeg: number; aspect: number } | null> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, 768 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const result = (await getOrCreateFaceLandmarker()).detect(canvas);
  const face = result.faceLandmarks?.[0];
  const m = result.facialTransformationMatrixes?.[0]?.data;
  if (!face || !m) return null;
  return {
    dataUrl: canvas.toDataURL('image/jpeg', 0.9),
    points: face.slice(0, 468).flatMap((p: { x: number; y: number }) => [p.x, p.y]),
    aspect: canvas.width / canvas.height,
    yawDeg: (Math.atan2(m[8], m[10]) * 180) / Math.PI,
  };
}
