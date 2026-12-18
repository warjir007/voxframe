/** Mobile-first touch layer styles, injected once by the studio shell. */
export const VF_STUDIO_CSS = `/* Mobile-first studio touch layer (duplicated in OralDebugStudio by design:
   the two surfaces share no stylesheet in this file set). Desktop keeps the
   compact density; coarse pointers / small screens get 44px targets,
   finger-sized slider thumbs, 16px inputs (no iOS focus zoom), visible
   focus rings, thin scrollbars and safe-area padding. */
.vf-studio{-webkit-tap-highlight-color:transparent}
.vf-studio button{touch-action:manipulation}
.vf-studio button:focus-visible,.vf-studio select:focus-visible,.vf-studio input:focus-visible,.vf-studio [tabindex]:focus-visible{outline:2px solid #2563eb;outline-offset:2px}
.vf-studio .vf-scroll{overscroll-behavior:contain;-webkit-overflow-scrolling:touch;scrollbar-width:thin;scrollbar-color:rgba(100,116,139,.55) transparent}
.vf-studio .vf-scroll::-webkit-scrollbar{width:6px;height:6px}
.vf-studio .vf-scroll::-webkit-scrollbar-thumb{background:rgba(100,116,139,.55);border-radius:999px}
@media (max-width:1023px){
.vf-studio .vf-safe-t{padding-top:max(.625rem,env(safe-area-inset-top))}
.vf-studio .vf-safe-b{padding-bottom:max(.75rem,env(safe-area-inset-bottom))}
.vf-studio .vf-safe-x{padding-left:max(.875rem,env(safe-area-inset-left));padding-right:max(.875rem,env(safe-area-inset-right))}
.vf-studio .vf-chiprow{-webkit-mask-image:linear-gradient(to right,#000 calc(100% - 30px),transparent);mask-image:linear-gradient(to right,#000 calc(100% - 30px),transparent)}
}
@media (max-width:767px),(pointer:coarse){
.vf-studio button,.vf-studio select{min-height:44px;min-width:44px}
.vf-studio input[type=number],.vf-studio input[type=text]{min-height:44px;font-size:16px}
.vf-studio select{font-size:16px}
.vf-studio input[type=color]{min-height:44px;min-width:44px}
.vf-studio input[type=range]{height:44px;touch-action:pan-y;-webkit-appearance:none;appearance:none;background:transparent}
.vf-studio input[type=range]::-webkit-slider-runnable-track{height:6px;border-radius:999px;background:rgba(100,116,139,.4)}
.vf-studio input[type=range]::-webkit-slider-thumb{-webkit-appearance:none;width:28px;height:28px;margin-top:-11px;border-radius:50%;background:#fff;border:2px solid #2563eb;box-shadow:0 1px 4px rgba(15,23,42,.35)}
.vf-studio input[type=range]::-moz-range-track{height:6px;border-radius:999px;background:rgba(100,116,139,.4)}
.vf-studio input[type=range]::-moz-range-thumb{width:26px;height:26px;border-radius:50%;background:#fff;border:2px solid #2563eb;box-shadow:0 1px 4px rgba(15,23,42,.35)}
}
@media (orientation:landscape) and (max-height:540px) and (max-width:1023px){
.vf-hand-workspace{display:grid!important;grid-template-columns:minmax(0,1.15fr) minmax(0,1fr);overflow:hidden}
.vf-hand-left{min-height:0}
.vf-hand-stage{height:auto!important;min-height:0!important;flex:1}
.vf-hand-inspector{overflow-y:auto;min-height:0;border-top:0;border-left:1px solid #e2e8f0}
}
`;
