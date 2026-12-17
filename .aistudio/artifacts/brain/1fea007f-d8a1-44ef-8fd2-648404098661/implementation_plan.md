# 2D Hierarchical Finger Rigging & High-Density Hand Sub-Mesh Plan

Upgrades the 2D hand and finger deformation system to a true planar parent-child bone hierarchy (`Wrist -> MCP -> PIP -> DIP`) with 3-weight per-vertex linear blend skinning, an independent high-density hand sub-mesh with palm-overlapping finger roots, automatic thumb/palm bend-direction detection, and per-joint rotation sliders alongside existing preset gestures.

## User Review & Critical Decisions

> [!IMPORTANT]
> The following architectural and UX decisions were confirmed during clarification and govern this implementation:

- **Confirmed Decision 1 — Independent High-Density Hand Sub-Mesh**: Each hand uses a dedicated sub-mesh separating the rigid palm patch (100% bound to the wrist transform) from five independent high-density finger strip meshes whose proximal roots extend inside the palm to prevent knuckle gaps or cross-finger tearing.
- **Confirmed Decision 2 — Auto-Detected Planar Bend Direction**: The 2D bending direction (four fingers curling toward the thumb side, thumb curling toward the palm center) is automatically computed from the rest-pose vector relationship between the wrist-to-palm axis and the thumb keypoints.
- **Confirmed Decision 3 — Per-Joint Rotation Sliders + Preset Gestures**: The Hand Anchor Studio exposes individual `MCP`, `PIP`, and `DIP` joint angle sliders (`θ₁, θ₂, θ₃`) for every finger while retaining all quick preset gesture buttons (`OK`, `Fist`, `Victory`, `Thumbs-Up`, etc.) in both the studio and stage performance bar.

---

## 1. Overview & Core Concept

- **What It Does**: Replaces approximate keypoint interpolation on the coarse arm grid with true 2D planar skeletal rigging (`T₁ = T₀ · R(J₁, θ₁)`) and 3-weight per-vertex skinning (`v' = Σ wₖ · Tₖ · v`), ensuring every phalanx rotates cleanly around its parent joint without shrinking, breaking, or pulling neighboring fingers.
- **Target Audience / Persona**: Creators rigging 2D portraits and avatars who want to pose expressive hand gestures (`OK`, `Fist`, `Peace`, `Thumbs-Up`) and inspect or fine-tune individual finger joint rotations in real time without compromising lip-sync responsiveness.
- **Key Value**:
  - Eliminates cross-finger stretching and torn knuckle seams via isolated finger strips rooted deep inside the palm.
  - Produces natural 2D silhouette motion where the palm stays solid, four fingers sweep cleanly toward the thumb side, and the thumb tucks toward the palm center.
  - Preserves 100% of existing mouth, teeth, tongue, and eyelid lip-sync performance.

---

## 2. User Experience & Visual Design

- **Key User Flows**:
  1. **Quick Stage Posing**: In the live stage performance bar, clicking any hand gesture preset (`OK`, `握拳`, `胜利`, `点赞`, `摇滚`, `手枪`, `张开`) updates each arm's finger joint angles `(θ_mcp, θ_pip, θ_dip)`, immediately driving the 2D hierarchical bone chain and deforming the avatar's hand in both standby and live modes.
  2. **Per-Joint Studio Fine-Tuning**: Opening the Hand Anchor Studio displays the current 21-point skeleton over the avatar hand, preset gesture buttons, and an expandable **Per-Finger Joint Rotation** section where each finger (`Thumb`, `Index`, `Middle`, `Ring`, `Pinky`) provides three angle sliders (`MCP θ₁`, `PIP θ₂`, `DIP θ₃`) plus a quick curl slider.
  3. **Live Parent-Child Feedback**: Dragging a joint slider (e.g., rotating `PIP θ₂`) smoothly rotates the `PIP -> DIP -> Tip` sub-chain in-plane around the `PIP` pivot, updating both the overlay bone lines and the live stage avatar mesh simultaneously.
- **Visual Identity & Control Layout**:
  - Preserves the existing clean slate/blue technical studio aesthetic (`bg-white`, `border-slate-200`, tabular-nums mono angle readouts in degrees `°`).
  - Uses per-finger color indicators consistent with the 21-point skeleton overlay (`Thumb` amber, `Index` emerald, `Middle` sky, `Ring` violet, `Pinky` rose).
  - Joint angle readouts display signed degrees (e.g. `+35°`) alongside a one-click reset button to restore canonical rest angles (`0°`).

---

## 3. Key Product Decisions & Trade-Offs

- **Decision 1 — Isolated Finger Sub-Meshes + Rigid Palm Layering vs. Single Whole-Arm Grid**
  - *Chosen Approach*: Keep the coarse arm mesh (`Torso -> UpperArm -> Forearm -> Palm`) for the limb and rigid palm base (`w_wrist = 1.0`), exclude protruding finger distortion from the coarse grid, and render five dedicated high-density finger strip sub-meshes anchored into the palm over the palm canvas.
  - *Why*: In a single coarse bounding grid, neighboring fingers share triangles; bending the index finger toward the thumb drags the middle finger's pixels along with it. Isolating five dedicated finger sub-meshes guarantees zero cross-finger distortion while overlapping roots inside the palm prevent any gap at the knuckles.
  - *Alternatives Considered*: Subdividing the entire arm ROI grid to 80×100 (higher per-frame CPU rasterization cost and still suffers from shared inter-finger triangles).
- **Decision 2 — Explicit 2D Angle Model `(θ₁, θ₂, θ₃)` Synced with Curl Presets**
  - *Chosen Approach*: Store optional per-finger joint angles `(mcpDeg, pipDeg, dipDeg)` alongside `fingerCurls` on each arm state, deriving default angles automatically when presets or curl sliders change, while letting joint sliders override individual bone rotations directly.
  - *Why*: Lets users both trigger iconic poses (`OK`, `Fist`) with one click and inspect/debug exact parent-child rotations (`T₁ = T₀ · R(J₁, θ₁)`) per phalanx.
- **Decision 3 — Auto-Detected Planar Orientation Sign**
  - *Chosen Approach*: Determine the planar handedness sign (`thumbSideSign`) from the 2D cross product of `(wrist -> middleMcp)` and `(wrist -> thumbMcp)` in rest pose.
  - *Why*: Works reliably regardless of whether a portrait shows the palm, back of hand, left/right arm, or mirrored pose, without requiring manual sign flips.

---

## 4. Technical Architecture & Data Strategy

### System Architecture & Data Flow

```
┌─────────────────────────────────────────────────────────────────────────┐
│                         UI & Pose Control Layer                         │
│                                                                         │
│  ┌──────────────────────────────┐   ┌────────────────────────────────┐  │
│  │   Stage Performance Bar      │   │    Hand Anchor Studio Modal    │  │
│  │  • Quick Gesture Presets     │   │  • Preset Pose Buttons         │  │
│  │    (OK, Fist, Victory, etc.) │   │  • Per-Finger Joint Sliders    │  │
│  └──────────────┬───────────────┘   │    (MCP θ₁, PIP θ₂, DIP θ₃)    │  │
│                 │                   └───────────────┬────────────────┘  │
└─────────────────┼───────────────────────────────────┼───────────────────┘
                  │  Updates Arm Pose & Joint Angles  │
                  ▼                                   ▼
┌─────────────────────────────────────────────────────────────────────────┐
│                        2D Rig State & Kinematics                        │
│                                                                         │
│  • Arm Skeleton State: wrist, elbow, palmCenter, poseClass,             │
│                        fingerCurls, fingerJointAngles (θ₁, θ₂, θ₃)      │
│  • Hierarchical Forward Kinematics Solver:                              │
│      T₀ = Wrist Transform                                               │
│      T₁ = T₀ · R(J_mcp, θ₁)                                             │
│      T₂ = T₁ · R(J_pip, θ₂)                                             │
│      T₃ = T₂ · R(J_dip, θ₃)                                             │
│    - Orientation Sign: auto-detected from Wrist->Thumb cross product    │
│    - 4 Fingers bend toward Thumb side; Thumb bends toward Palm center   │
└────────────────────────────────────┬────────────────────────────────────┘
                                     │
         ┌───────────────────────────┴───────────────────────────┐
         ▼                                                       ▼
┌─────────────────────────────┐               ┌───────────────────────────┐
│   Arm & Rigid Palm Mesh     │               │ High-Density Hand SubMesh │
│                             │               │                           │
│  • Torso/Upper/Forearm LBS  │               │ • Rigid Palm (w₀ = 1.0)   │
│  • Palm vertices bound 100% │               │ • 5 Finger Strip Meshes:  │
│    to Wrist transform T₀    │               │   - Root extends inside   │
│                             │               │     palm (seam-free)      │
│                             │               │   - 3-weight vertex LBS:  │
│                             │               │     v' = Σ wₖ · Tₖ · v    │
└──────────────┬──────────────┘               └─────────────┬─────────────┘
               │                                            │
               └──────────────────────┬─────────────────────┘
                                      ▼
┌─────────────────────────────────────────────────────────────────────────┐
│                        Stage Canvas Compositor                          │
│                                                                         │
│  • Background Inpaint -> Arm & Rigid Palm -> 5 Finger Sub-Meshes        │
│  • Runs independently from facial mouth/eyelid loops (0 lip-sync cost)  │
└─────────────────────────────────────────────────────────────────────────┘
```

### Mathematical Formulation & Skinning Details

- **2D Homogeneous Bone Matrices (`T₀, T₁, T₂, T₃`)**:
  - Represented compactly as 6 floats `[a, b, c, d, tx, ty]` per bone in a pre-allocated buffer (zero GC allocations per frame).
  - Rotation around joint pivot `J_k` by angle `θ_k` in local parent space:
    `T_k = T_{k-1} · Translate(J_k_rest) · Rotate(θ_k) · Translate(-J_k_rest)`
  - Since `J_k_rest` is the rest position of the joint, `T_k` naturally chains: rotating `MCP` by `θ₁` swings `PIP`, `DIP`, and `Tip`; rotating `PIP` by `θ₂` swings `DIP` and `Tip` around the transformed `PIP` position.
- **Auto-Detected Planar Bend Directions**:
  - Compute rest hand axis `u = normalize(middleMcp - wrist)` (falling back to `palmCenter - wrist`) and perpendicular `p_raw = (-u.y, u.x)`.
  - Evaluate `dot(thumbMcp - wrist, p_raw)` to determine `thumbSideSign ∈ {+1, -1}` pointing strictly toward the thumb side in screen space.
  - **Index, Middle, Ring, Pinky**: Rotate by `+thumbSideSign * θ_k` (bending in-plane toward the thumb side).
  - **Thumb**: Rotate by `-thumbSideSign * θ_k` (bending inward across the palm toward the palm center).
  - For canonical gesture presets (such as `OK` ring contact), base curl angles `(θ₁, θ₂, θ₃)` are combined with clean 2D angular targets so the loop aligns naturally without bone stretching.
- **3-Weight Finger Sub-Mesh Geometry & Weight Assignment**:
  - **Palm Protection**: Any vertex inside the palm region outside finger strips is strictly bound to `T₀` (`w_wrist = 1.0`), ensuring zero palm distortion.
  - **Finger Strips**: Each finger builds a high-density quad grid (`~7 cols × 18 rows`) along the rest bone axis from `baseRoot` (extended `~0.28 * palmLen` proximally inside the palm) through `MCP -> PIP -> DIP -> Tip + pad`, with lateral width proportional to finger radius.
  - **3-Bone Vertex Weighting (`[b0, w0, b1, w1, b2, w2]`, `w0 + w1 + w2 = 1`)**:
    - Inside the palm overlap root (`u < 0`): Smooth blend between `T₀` (Wrist), `T₁` (MCP), and slight `T₂` influence near the knuckle crease so the base anchors firmly inside the palm with zero gaps.
    - Across `MCP -> PIP` and `PIP -> DIP` joints: Smooth `0.5 / 0.5` crossover between adjacent bones plus `0.15–0.25` secondary blend into the third neighbor bone for smooth crease bending without self-folding pinches.
    - At the distal `DIP -> Tip` region: Driven primarily by `T₃` (`DIP`) with `0.25` linkage to `T₂` (`PIP`) and `0.05` stabilization to `T₁` so the fingertip follows parent rotations organically.
  - **Pose Evaluation `v' = Σ wₖ · Tₖ · v`**: Pre-allocated `Float32Array` transforms all ~126 vertices per finger strip in under 0.05ms per frame before affine triangle texturing from `armCutoutCanvas`.
- **Lip-Sync Isolation**:
  - All hand sub-mesh generation runs once at cache build time (only when portrait or rest anchors change).
  - Per-frame rendering evaluates only the 5×4 2D matrices and ~600 finger strip vertices when arms/hands are active, touching zero facial lip-sync buffers or mouth rendering paths.
