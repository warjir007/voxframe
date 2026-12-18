// Mic input meter and mouth-aperture telemetry (setup mode).
// Split from App.tsx (behaviour-preserving modularization); JSX moved verbatim,
// former App locals arrive as props.
import { type Dispatch, type SetStateAction } from 'react';
import { type AudioInputMode } from '../../core/types';
import { Mic, MicOff } from 'lucide-react';

export interface StageTelemetryProps {
  audioMode: AudioInputMode;
  liveCallMuted: boolean;
  liveCallStatus: 'idle' | 'connecting' | 'connected';
  micActive: boolean;
  micError: string | null;
  setAudioMode: Dispatch<SetStateAction<AudioInputMode>>;
  setLiveCallMuted: Dispatch<SetStateAction<boolean>>;
  stageMicDbRef: { current: HTMLSpanElement | null | null };
  stageMicMeterBarRef: { current: HTMLDivElement | null | null };
  startMicrophone: () => any;
  stopMicrophone: () => any;
  telemetryBarRef: { current: HTMLDivElement | null | null };
  telemetryDbRef: { current: HTMLSpanElement | null | null };
  telemetryHzRef: { current: HTMLSpanElement | null | null };
  telemetryOpenPctRef: { current: HTMLSpanElement | null | null };
}

export function StageTelemetry(props: StageTelemetryProps) {
  const {
    audioMode, liveCallMuted, liveCallStatus, micActive,
    micError, setAudioMode, setLiveCallMuted, stageMicDbRef,
    stageMicMeterBarRef, startMicrophone, stopMicrophone, telemetryBarRef,
    telemetryDbRef, telemetryHzRef, telemetryOpenPctRef,
  } = props;
  return (
    <div className="mt-3.5 space-y-2.5 border-t border-slate-100 pt-3">
      <div>
        <div className="flex items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2 min-w-0">
            <span className="font-medium text-slate-600">Mic Input</span>
            <button
              type="button"
              onClick={() => {
                if (audioMode === 'livecall') {
                  if (liveCallStatus === 'idle') {
                    setAudioMode('microphone');
                    void startMicrophone();
                  } else {
                    setLiveCallMuted((m) => !m);
                  }
                } else if (micActive) {
                  stopMicrophone();
                } else {
                  setAudioMode('microphone');
                  void startMicrophone();
                }
              }}
              className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-medium transition-colors whitespace-nowrap min-h-[44px] sm:min-h-[36px] cursor-pointer ${
                audioMode === 'livecall'
                  ? liveCallStatus !== 'idle' && !liveCallMuted
                    ? 'border-emerald-300 bg-emerald-50 text-emerald-700'
                    : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                  : micActive
                    ? 'border-emerald-300 bg-emerald-50 text-emerald-700'
                    : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
              }`}
            >
              {audioMode === 'livecall' ? (
                liveCallStatus !== 'idle' && !liveCallMuted ? (
                  <>
                    <Mic className="h-3 w-3" />
                    Call Mic On
                  </>
                ) : (
                  <>
                    <MicOff className="h-3 w-3" />
                    {liveCallStatus === 'idle' ? 'Test Mic' : 'Muted'}
                  </>
                )
              ) : micActive ? (
                <>
                  <Mic className="h-3 w-3" />
                  Listening
                </>
              ) : (
                <>
                  <MicOff className="h-3 w-3" />
                  Test Mic
                </>
              )}
            </button>
          </div>
          <span
            ref={stageMicDbRef}
            className="font-mono text-[11px] tabular-nums text-slate-600"
          >
            {audioMode === 'livecall'
              ? liveCallStatus === 'idle'
                ? '-- dB'
                : liveCallMuted
                  ? 'Muted'
                  : '-60 dB'
              : micActive
                ? '-60 dB'
                : '-- dB'}
          </span>
        </div>
        <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
          <div
            ref={stageMicMeterBarRef}
            className="h-full rounded-full bg-emerald-500 transition-[width] duration-75"
            style={{ width: '0%' }}
          />
        </div>
        {micError && (
          <p className="mt-1 text-[11px] font-medium text-red-600">{micError}</p>
        )}
      </div>

      <div>
        <div className="flex items-center justify-between text-xs">
          <span className="font-medium text-slate-600">Mouth Aperture</span>
          <div className="flex items-center gap-2 font-mono text-[11px] tabular-nums text-slate-500">
            <span ref={telemetryDbRef}>-60 dB</span>
            <span aria-hidden="true">·</span>
            <span ref={telemetryHzRef}>0 Hz</span>
            <span aria-hidden="true">·</span>
            <span ref={telemetryOpenPctRef} className="font-semibold text-slate-900">
              0%
            </span>
          </div>
        </div>
        <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
          <div
            ref={telemetryBarRef}
            className="h-full rounded-full bg-blue-600"
            style={{ width: '0%' }}
          />
        </div>
      </div>
    </div>
  );
}
