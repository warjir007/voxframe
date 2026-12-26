// useEditorAuxState: auxiliary editor state declared later in the original file (MediaPipe, mobile header)
// Split from App.tsx (behaviour-preserving modularization). Statements moved
// verbatim in original relative order; former App locals arrive via the typed
// AppContext (ctx). Forward references to later logic modules read ctx.* at
// call time, matching the original closure over later declarations.

import { useRef, useState } from 'react';
import type { AfterAudioLiveRefs } from './useAudioLiveRefs';

export function useEditorAuxState(appCtx: AfterAudioLiveRefs) {

  const mobileTopHeaderDragRef = useRef<HTMLDivElement | null>(null);

  const mobileTopHeaderIsDownRef = useRef(false);

  const mobileTopHeaderStartXRef = useRef(0);

  const mobileTopHeaderScrollLeftRef = useRef(0);

  const mobileTopHeaderHasMovedRef = useRef(false);

  const [mediaPipeFitting, setMediaPipeFitting] = useState(false);

  const [mediaPipeStatus, setMediaPipeStatus] = useState<string | null>(null);

  const [mediaPipeEyeFitting, setMediaPipeEyeFitting] = useState(false);

  const [mediaPipeEyeStatus, setMediaPipeEyeStatus] = useState<string | null>(null);

  const [mediaPipeMouthFitting, setMediaPipeMouthFitting] = useState(false);

  const [mediaPipeMouthStatus, setMediaPipeMouthStatus] = useState<string | null>(null);
  return { mobileTopHeaderDragRef, mobileTopHeaderIsDownRef, mobileTopHeaderStartXRef, mobileTopHeaderScrollLeftRef, mobileTopHeaderHasMovedRef, mediaPipeFitting, setMediaPipeFitting, mediaPipeStatus, setMediaPipeStatus, mediaPipeEyeFitting, setMediaPipeEyeFitting, mediaPipeEyeStatus, setMediaPipeEyeStatus, mediaPipeMouthFitting, setMediaPipeMouthFitting, mediaPipeMouthStatus, setMediaPipeMouthStatus };
}

export type AfterEditorAuxState = AfterAudioLiveRefs & ReturnType<typeof useEditorAuxState>;
