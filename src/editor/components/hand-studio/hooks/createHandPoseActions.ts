/** Pose preset, finger-curl and joint-angle actions (plain factory). */
import { curlToFingerJointAngles, derivePoseHandKeypoints21, getFingerCurlsForPose, getFingerJointAnglesForPose } from '../../../../player/api/bodyRigEngine';
import type { FingerCurls, FingerGroup, FingerJointAnglesDeg, HandKeypoints21, HandPoseClass, Point2D } from '../../../../core/types';
import { POSE_OPTIONS } from '../constants';
import { clampCoord, clampRange, resolveArmHandKeypoints } from '../helpers';
import type { HandStudioViewModel } from '../types';

export function createHandPoseActions(input: Pick<
    HandStudioViewModel,
    'setActionNotice' |
    'arm' |
    'isLeft' |
    'isViewerLeft' |
    'handKeypoints' |
    'palmCenter' |
    'curls' |
    'handRadius' |
    'updateArm' |
    'axisUx' |
    'axisUy'
  >) {
  const {
    setActionNotice,
    arm,
    isLeft,
    isViewerLeft,
    handKeypoints,
    palmCenter,
    curls,
    handRadius,
    updateArm,
    axisUx,
    axisUy,
  } = input;
  const handleApplyPosePreset = (pose: HandPoseClass) => {
    const nextCurls = getFingerCurlsForPose(pose);
    const nextJointAngles = getFingerJointAnglesForPose(pose);
    updateArm((prevArm) => ({
      ...prevArm,
      handKeypoints: prevArm.handKeypoints ?? resolveArmHandKeypoints(prevArm, isLeft),
      poseClass: pose,
      fingerCurls: nextCurls,
      fingerJointAngles: nextJointAngles,
    }));
    setActionNotice(`已套用预设姿态：${POSE_OPTIONS.find((p) => p.id === pose)?.zh ?? pose}`);
  };

  const handleFingerCurlChange = (finger: FingerGroup, val01: number) => {
    const clampedVal = clampRange(val01, 0, 1);
    const nextCurls: FingerCurls = {
      ...curls,
      [finger]: clampedVal,
    };
    const nextJointAng = curlToFingerJointAngles(clampedVal, finger === 'thumb');
    updateArm((prevArm) => {
      const baseAngles =
        prevArm.fingerJointAngles ?? getFingerJointAnglesForPose(prevArm.poseClass);
      return {
        ...prevArm,
        handKeypoints: prevArm.handKeypoints ?? resolveArmHandKeypoints(prevArm, isLeft),
        fingerCurls: nextCurls,
        fingerJointAngles: {
          ...baseAngles,
          [finger]: nextJointAng,
        },
      };
    });
  };

  const handleJointAngleChange = (
    finger: FingerGroup,
    joint: keyof FingerJointAnglesDeg,
    deg: number
  ) => {
    const clampedDeg = clampRange(Math.round(deg), -60, 90);
    updateArm((prevArm) => {
      const baseAngles =
        prevArm.fingerJointAngles ?? getFingerJointAnglesForPose(prevArm.poseClass);
      return {
        ...prevArm,
        handKeypoints: prevArm.handKeypoints ?? resolveArmHandKeypoints(prevArm, isLeft),
        fingerJointAngles: {
          ...baseAngles,
          [finger]: {
            ...baseAngles[finger],
            [joint]: clampedDeg,
          },
        },
      };
    });
  };

  const handleResetJointAngles = () => {
    const neutralCurls = getFingerCurlsForPose('neutral');
    const neutralAngles = getFingerJointAnglesForPose('neutral');
    updateArm((prevArm) => ({
      ...prevArm,
      poseClass: 'neutral',
      fingerCurls: neutralCurls,
      fingerJointAngles: neutralAngles,
    }));
    setActionNotice('已归零所有关节旋转角度，恢复静态绑定姿态');
  };

  const handleAutoFit21Pts = () => {
    const hasCustomPalm = Math.hypot(palmCenter.x - arm.wrist.x, palmCenter.y - arm.wrist.y) >= 6;
    const nextPalm: Point2D = hasCustomPalm
      ? palmCenter
      : {
          x: clampCoord(
            arm.wrist.x +
              ((arm.wrist.x - arm.elbow.x) /
                Math.max(12, Math.hypot(arm.wrist.x - arm.elbow.x, arm.wrist.y - arm.elbow.y))) *
                handRadius *
                0.72
          ),
          y: clampCoord(
            arm.wrist.y +
              ((arm.wrist.y - arm.elbow.y) /
                Math.max(12, Math.hypot(arm.wrist.x - arm.elbow.x, arm.wrist.y - arm.elbow.y))) *
                handRadius *
                0.72
          ),
        };
    const neutralCurls = getFingerCurlsForPose('neutral');
    const nextHk = derivePoseHandKeypoints21(
      arm.wrist,
      arm.elbow,
      isViewerLeft,
      'neutral',
      neutralCurls,
      handRadius,
      nextPalm
    );
    updateArm((prevArm) => ({
      ...prevArm,
      palmCenter: nextPalm,
      poseClass: 'neutral',
      fingerCurls: neutralCurls,
      fingerJointAngles: getFingerJointAnglesForPose('neutral'),
      handKeypoints: nextHk,
    }));
    setActionNotice('已沿手腕→掌心方向重新贴合 21 个绑定关键点');
  };

  const handleFlipThumbSide = () => {
    // Reflect all 20 finger joints across the wrist -> palmCenter axis
    const axX = palmCenter.x - arm.wrist.x;
    const axY = palmCenter.y - arm.wrist.y;
    const axLen = Math.hypot(axX, axY);
    const ux = axLen >= 3 ? axX / axLen : axisUx;
    const uy = axLen >= 3 ? axY / axLen : axisUy;
    const reflectPt = (pt: Point2D): Point2D => {
      const vx = pt.x - arm.wrist.x;
      const vy = pt.y - arm.wrist.y;
      const proj = vx * ux + vy * uy;
      const rx = arm.wrist.x + 2 * proj * ux - vx;
      const ry = arm.wrist.y + 2 * proj * uy - vy;
      return { x: clampCoord(rx), y: clampCoord(ry) };
    };
    const nextHk: HandKeypoints21 = {
      wrist: { ...arm.wrist },
      thumbMcp: reflectPt(handKeypoints.thumbMcp),
      thumbPip: reflectPt(handKeypoints.thumbPip),
      thumbDip: reflectPt(handKeypoints.thumbDip),
      thumbTip: reflectPt(handKeypoints.thumbTip),
      indexMcp: reflectPt(handKeypoints.indexMcp),
      indexPip: reflectPt(handKeypoints.indexPip),
      indexDip: reflectPt(handKeypoints.indexDip),
      indexTip: reflectPt(handKeypoints.indexTip),
      middleMcp: reflectPt(handKeypoints.middleMcp),
      middlePip: reflectPt(handKeypoints.middlePip),
      middleDip: reflectPt(handKeypoints.middleDip),
      middleTip: reflectPt(handKeypoints.middleTip),
      ringMcp: reflectPt(handKeypoints.ringMcp),
      ringPip: reflectPt(handKeypoints.ringPip),
      ringDip: reflectPt(handKeypoints.ringDip),
      ringTip: reflectPt(handKeypoints.ringTip),
      pinkyMcp: reflectPt(handKeypoints.pinkyMcp),
      pinkyPip: reflectPt(handKeypoints.pinkyPip),
      pinkyDip: reflectPt(handKeypoints.pinkyDip),
      pinkyTip: reflectPt(handKeypoints.pinkyTip),
    };
    updateArm((prevArm) => ({
      ...prevArm,
      handKeypoints: nextHk,
    }));
    setActionNotice('已沿手掌中轴翻转拇指与小指朝向');
  };

  return { handleApplyPosePreset, handleFingerCurlChange, handleJointAngleChange, handleResetJointAngles, handleAutoFit21Pts, handleFlipThumbSide };
}
