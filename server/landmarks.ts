// Landmark payload types + sanitization (pure, no I/O).
export interface Point2D {
  x: number;
  y: number;
}

export interface Box2D {
  ymin: number;
  xmin: number;
  ymax: number;
  xmax: number;
}

export interface LandmarksPayload {
  leftEye: Point2D;
  rightEye: Point2D;
  leftEyeOuter?: Point2D;
  leftEyeTop?: Point2D;
  leftBrow?: Point2D;
  rightEyeOuter?: Point2D;
  rightEyeTop?: Point2D;
  rightBrow?: Point2D;
  mouthLeft: Point2D;
  mouthRight: Point2D;
  upperLip: Point2D;
  lowerLip: Point2D;
  upperLipLeft?: Point2D;
  upperLipRight?: Point2D;
  lowerLipLeft?: Point2D;
  lowerLipRight?: Point2D;
  chinJawLeft?: Point2D;
  chinJawRight?: Point2D;
  chinBottom: Point2D;
  faceTop?: Point2D;
  faceTempleLeft?: Point2D;
  faceTempleRight?: Point2D;
  faceCheekLeft?: Point2D;
  faceCheekRight?: Point2D;
}

export function clampCoord(v: number): number {
  if (!Number.isFinite(v)) return 500;
  return Math.max(10, Math.min(990, Math.round(v * 100) / 100));
}

export function sanitizePoint(pt: Partial<Point2D> | undefined, fallback: Point2D): Point2D {
  return {
    x: clampCoord(typeof pt?.x === 'number' ? pt.x : fallback.x),
    y: clampCoord(typeof pt?.y === 'number' ? pt.y : fallback.y),
  };
}

export function sanitizeLandmarks(
  raw: Partial<LandmarksPayload> | undefined,
  leftEyeBox?: Partial<Box2D>,
  rightEyeBox?: Partial<Box2D>
): LandmarksPayload {
  const leftEye = sanitizePoint(raw?.leftEye, { x: 430, y: 360 });
  const rightEye = sanitizePoint(raw?.rightEye, { x: 570, y: 360 });
  if (leftEye.x > rightEye.x) {
    const tmp = leftEye.x;
    leftEye.x = rightEye.x;
    rightEye.x = tmp;
  }

  const eyeDist = Math.max(24, Math.hypot(rightEye.x - leftEye.x, rightEye.y - leftEye.y));
  const defaultRx = Math.max(10, eyeDist * 0.165);
  const defaultRy = defaultRx * 0.66;

  const validBoxSpan = (b: Partial<Box2D> | undefined) =>
    b &&
    typeof b.xmin === 'number' &&
    typeof b.xmax === 'number' &&
    typeof b.ymin === 'number' &&
    typeof b.ymax === 'number' &&
    b.xmax > b.xmin + 4 &&
    b.ymax > b.ymin + 4;

  const lRx = validBoxSpan(leftEyeBox)
    ? Math.max(8, Math.min(eyeDist * 0.45, ((leftEyeBox!.xmax! - leftEyeBox!.xmin!) * 0.52)))
    : defaultRx;
  const lRy = validBoxSpan(leftEyeBox)
    ? Math.max(5, Math.min(eyeDist * 0.36, ((leftEyeBox!.ymax! - leftEyeBox!.ymin!) * 0.5)))
    : defaultRy;
  const rRx = validBoxSpan(rightEyeBox)
    ? Math.max(8, Math.min(eyeDist * 0.45, ((rightEyeBox!.xmax! - rightEyeBox!.xmin!) * 0.52)))
    : defaultRx;
  const rRy = validBoxSpan(rightEyeBox)
    ? Math.max(5, Math.min(eyeDist * 0.36, ((rightEyeBox!.ymax! - rightEyeBox!.ymin!) * 0.5)))
    : defaultRy;

  const leftEyeOuter = sanitizePoint(raw?.leftEyeOuter, {
    x: leftEye.x - lRx,
    y: leftEye.y,
  });
  const leftEyeTop = sanitizePoint(raw?.leftEyeTop, {
    x: leftEye.x,
    y: leftEye.y - lRy,
  });
  const leftBrow = sanitizePoint(raw?.leftBrow, {
    x: leftEye.x,
    y: leftEye.y - Math.max(lRy * 1.4, eyeDist * 0.25),
  });
  const rightEyeOuter = sanitizePoint(raw?.rightEyeOuter, {
    x: rightEye.x + rRx,
    y: rightEye.y,
  });
  const rightEyeTop = sanitizePoint(raw?.rightEyeTop, {
    x: rightEye.x,
    y: rightEye.y - rRy,
  });
  const rightBrow = sanitizePoint(raw?.rightBrow, {
    x: rightEye.x,
    y: rightEye.y - Math.max(rRy * 1.4, eyeDist * 0.25),
  });

  const mouthLeft = sanitizePoint(raw?.mouthLeft, { x: 455, y: 480 });
  const mouthRight = sanitizePoint(raw?.mouthRight, { x: 545, y: 480 });
  if (mouthLeft.x > mouthRight.x) {
    const tmp = mouthLeft.x;
    mouthLeft.x = mouthRight.x;
    mouthRight.x = tmp;
  }

  const upperLip = sanitizePoint(raw?.upperLip, {
    x: (mouthLeft.x + mouthRight.x) * 0.5,
    y: (mouthLeft.y + mouthRight.y) * 0.5 - 6,
  });
  const lowerLip = sanitizePoint(raw?.lowerLip, {
    x: (mouthLeft.x + mouthRight.x) * 0.5,
    y: (mouthLeft.y + mouthRight.y) * 0.5 + 8,
  });
  if (upperLip.y > lowerLip.y) {
    const tmp = upperLip.y;
    upperLip.y = lowerLip.y;
    lowerLip.y = tmp;
  }

  const lipH = Math.max(2, lowerLip.y - upperLip.y);
  const upperLipLeft = sanitizePoint(raw?.upperLipLeft, {
    x: mouthLeft.x * 0.46 + upperLip.x * 0.54,
    y: mouthLeft.y * 0.25 + upperLip.y * 0.75 - lipH * 0.06,
  });
  const upperLipRight = sanitizePoint(raw?.upperLipRight, {
    x: mouthRight.x * 0.46 + upperLip.x * 0.54,
    y: mouthRight.y * 0.25 + upperLip.y * 0.75 - lipH * 0.06,
  });
  const lowerLipLeft = sanitizePoint(raw?.lowerLipLeft, {
    x: mouthLeft.x * 0.46 + lowerLip.x * 0.54,
    y: mouthLeft.y * 0.26 + lowerLip.y * 0.74,
  });
  const lowerLipRight = sanitizePoint(raw?.lowerLipRight, {
    x: mouthRight.x * 0.46 + lowerLip.x * 0.54,
    y: mouthRight.y * 0.26 + lowerLip.y * 0.74,
  });

  const chinBottom = sanitizePoint(raw?.chinBottom, {
    x: (upperLip.x + lowerLip.x) * 0.5,
    y: Math.min(980, lowerLip.y + 52),
  });
  if (chinBottom.y <= lowerLip.y + 8) {
    chinBottom.y = Math.min(980, lowerLip.y + 32);
  }

  const hasValidRawPt = (pt: Partial<Point2D> | undefined): pt is Point2D =>
    Boolean(pt && typeof pt.x === 'number' && Number.isFinite(pt.x) && typeof pt.y === 'number' && Number.isFinite(pt.y));

  const chinJawLeft = hasValidRawPt(raw?.chinJawLeft)
    ? sanitizePoint(raw.chinJawLeft, { x: mouthLeft.x - 18, y: chinBottom.y - 16 })
    : undefined;
  const chinJawRight = hasValidRawPt(raw?.chinJawRight)
    ? sanitizePoint(raw.chinJawRight, { x: mouthRight.x + 18, y: chinBottom.y - 16 })
    : undefined;
  if (chinJawLeft && chinJawRight && chinJawLeft.x > chinJawRight.x) {
    const tmp = chinJawLeft.x;
    chinJawLeft.x = chinJawRight.x;
    chinJawRight.x = tmp;
  }

  const eyeMidY = (leftEye.y + rightEye.y) * 0.5;
  const faceTop = hasValidRawPt(raw?.faceTop)
    ? sanitizePoint(raw.faceTop, { x: (leftEye.x + rightEye.x) * 0.5, y: Math.max(10, eyeMidY - eyeDist * 0.72) })
    : undefined;
  if (faceTop && faceTop.y >= eyeMidY - 4) {
    faceTop.y = clampCoord(Math.min(leftBrow.y, rightBrow.y, eyeMidY) - Math.max(12, eyeDist * 0.25));
  }

  const faceTempleLeft = hasValidRawPt(raw?.faceTempleLeft)
    ? sanitizePoint(raw.faceTempleLeft, { x: leftEye.x - eyeDist * 0.55, y: eyeMidY })
    : undefined;
  const faceTempleRight = hasValidRawPt(raw?.faceTempleRight)
    ? sanitizePoint(raw.faceTempleRight, { x: rightEye.x + eyeDist * 0.55, y: eyeMidY })
    : undefined;
  if (faceTempleLeft && faceTempleRight && faceTempleLeft.x > faceTempleRight.x) {
    const tmp = faceTempleLeft.x;
    faceTempleLeft.x = faceTempleRight.x;
    faceTempleRight.x = tmp;
  }

  const faceCheekLeft = hasValidRawPt(raw?.faceCheekLeft)
    ? sanitizePoint(raw.faceCheekLeft, { x: mouthLeft.x - eyeDist * 0.45, y: (eyeMidY + chinBottom.y) * 0.5 })
    : undefined;
  const faceCheekRight = hasValidRawPt(raw?.faceCheekRight)
    ? sanitizePoint(raw.faceCheekRight, { x: mouthRight.x + eyeDist * 0.45, y: (eyeMidY + chinBottom.y) * 0.5 })
    : undefined;
  if (faceCheekLeft && faceCheekRight && faceCheekLeft.x > faceCheekRight.x) {
    const tmp = faceCheekLeft.x;
    faceCheekLeft.x = faceCheekRight.x;
    faceCheekRight.x = tmp;
  }

  return {
    leftEye,
    rightEye,
    leftEyeOuter,
    leftEyeTop,
    leftBrow,
    rightEyeOuter,
    rightEyeTop,
    rightBrow,
    mouthLeft,
    mouthRight,
    upperLip,
    lowerLip,
    upperLipLeft,
    upperLipRight,
    lowerLipLeft,
    lowerLipRight,
    ...(chinJawLeft ? { chinJawLeft } : {}),
    ...(chinJawRight ? { chinJawRight } : {}),
    chinBottom,
    ...(faceTop ? { faceTop } : {}),
    ...(faceTempleLeft ? { faceTempleLeft } : {}),
    ...(faceTempleRight ? { faceTempleRight } : {}),
    ...(faceCheekLeft ? { faceCheekLeft } : {}),
    ...(faceCheekRight ? { faceCheekRight } : {}),
  };
}

// Analyze uploaded human, animal, or stylized face landmarks using Gemini 4 Hydrogen
