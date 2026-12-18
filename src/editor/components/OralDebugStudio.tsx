/**
 * Thin barrel: the oral debug studio now lives in ./oral-studio
 * (composition root, panels, hooks, constants, helpers, schematic).
 * Exported names are preserved exactly from the pre-split module.
 */
export { OralDebugStudio } from './oral-studio/OralDebugStudio';
export {
  DEFAULT_ORAL_DEBUG_POSE,
  MOUTH_STYLE_OPTIONS,
  ORAL_VISEME_PRESETS,
  type OralDebugPoseParams,
} from '../../core/oralPresets';
