# Layered head motion

`src/player/lib/headMotion.ts` is the sole writer of the daily head pose
in the live render loop. Final pose = emotion base + semantic gesture +
speech beat + gaze follow (incl. behaviour choreography) + physiology
micro-motion. Each layer is limited independently; the sum is limited
to the daily box (yaw ±12 / pitch ±8 / roll ±6 deg, registry
`head.limit.*Daily`). Head-turn debug and animation clips add
downstream in `headPose.ts` under the special renderer box (28/16/9,
`head.*.limit`). Neck lower part and collar stay static (renderer).

- Emotion base poses per plan table (happy/curious/shy/concern/sad/
  thoughtful/surprise + mapped labels), min-jerk transitions, surprise
  fast / sad slow, hold afterwards.
- Semantic gestures: affirm (1-2 decaying nods), negate (±5 deg shake),
  uncertain (tilt), enumerate (alternate side), emphasis (down-beat).
  LLM markers via `set_emotion` `head_gesture` + `gesture_delay_ms`
  (peak on the stressed word, motion starts 100-200 ms earlier);
  zh/en keyword fallback on new clauses. Anti-repetition: recent-5
  history lowers repeat acceptance, sides alternate with bias.
- Beat: only a gated subset of stresses, min interval by
  `head.motion.frequency`; sentence start settles to a fresh small
  angle, sentence end returns and looks at the user; long pause
  decays to stillness.
- Quality: min-jerk envelopes, under-damped spring (zeta 0.7, ~4.6%
  overshoot, settle 260-820 ms by amplitude), eyes lead / head lags
  `head.lag.eyeMs` (60-120 ms) with gaze counter-rotation, arc
  coupling (yaw drags roll/pitch), seeded low-frequency noise
  < 0.5 deg, hold-then-move phrasing.
- Params: `head.motion.intensity` (scaled by personality
  expressiveness), `head.motion.frequency`, `head.limit.*Daily`,
  `head.lag.eyeMs` — parameter panel, single entry. Runtime pose is
  submitted as `head.yaw/pitch/roll` registry intents.

Sign convention: renderer pitch + = up. Behaviour offsets
(pitchDeg + = down) are converted in the render loop.
