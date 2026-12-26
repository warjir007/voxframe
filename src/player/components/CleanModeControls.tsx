// Clean fullscreen mode live/mic/PiP control bar.
// Split from App.tsx (behaviour-preserving modularization); JSX moved verbatim,
// former App locals arrive as props.
import { type Dispatch, type SetStateAction } from 'react';
import { type AudioInputMode } from '../../core/types';
import { Mic, MicOff, PhoneCall, PhoneOff, PictureInPicture2, Video, VideoOff } from 'lucide-react';

export interface CleanModeControlsProps {
  audioMode: AudioInputMode;
  handleToggleLiveVideo: () => any;
  handleTogglePip: () => any;
  isLive: boolean;
  isPipActive: boolean;
  liveCallError: string | null;
  liveCallMuted: boolean;
  liveCallStatus: 'idle' | 'connecting' | 'connected';
  micActive: boolean;
  micError: string | null;
  setAudioMode: Dispatch<SetStateAction<AudioInputMode>>;
  setLiveCallMuted: Dispatch<SetStateAction<boolean>>;
  stageMicMeterBarRef: { current: HTMLDivElement | null | null };
  startLiveAudioCall: () => any;
  startMicrophone: () => any;
  stopLiveAudioCall: () => any;
  stopMicrophone: () => any;
}

export function CleanModeControls(props: CleanModeControlsProps) {
  const {
    audioMode, handleToggleLiveVideo, handleTogglePip, isLive,
    isPipActive, liveCallError, liveCallMuted, liveCallStatus,
    micActive, micError, setAudioMode, setLiveCallMuted,
    stageMicMeterBarRef, startLiveAudioCall, startMicrophone, stopLiveAudioCall,
    stopMicrophone,
  } = props;
  return (
    <div className="flex w-full max-w-[680px] shrink-0 flex-col items-center gap-1.5">
      {(micError || liveCallError) && (
        <p className="text-center text-[11px] font-medium text-rose-400">
          {micError || liveCallError}
        </p>
      )}
      <div className="grid w-full grid-cols-4 items-stretch gap-1.5 rounded-2xl border border-white/10 bg-slate-900/85 p-1.5 shadow-2xl backdrop-blur-xl backdrop-saturate-150 sm:flex sm:w-auto sm:flex-wrap sm:items-center sm:justify-center sm:gap-2 sm:px-3 sm:py-2">
        <button
          type="button"
          onClick={handleToggleLiveVideo}
          className={`inline-flex min-h-[44px] sm:min-h-[36px] items-center justify-center gap-1 rounded-xl px-1.5 sm:gap-1.5 sm:px-3 py-1.5 text-[11px] font-semibold sm:text-xs transition-colors whitespace-nowrap cursor-pointer ${
            isLive
              ? 'bg-red-600 text-white hover:bg-red-700'
              : 'bg-blue-600 text-white hover:bg-blue-700'
          }`}
        >
          {isLive ? (
            <>
              <VideoOff className="h-3.5 w-3.5" />
              <span>Stop</span>
            </>
          ) : (
            <>
              <Video className="h-3.5 w-3.5" />
              <span>Start Video</span>
            </>
          )}
        </button>

        <button
          type="button"
          onClick={() => {
            if (audioMode === 'livecall' && liveCallStatus !== 'idle') {
              setLiveCallMuted((m) => !m);
            } else if (micActive) {
              stopMicrophone();
            } else {
              setAudioMode('microphone');
              void startMicrophone();
            }
          }}
          className={`inline-flex min-h-[44px] sm:min-h-[36px] items-center justify-center gap-1 rounded-xl border px-1.5 sm:gap-1.5 sm:px-2.5 py-1.5 text-[11px] font-medium sm:text-xs transition-colors whitespace-nowrap cursor-pointer ${
            audioMode === 'livecall' && liveCallStatus !== 'idle'
              ? !liveCallMuted
                ? 'border-emerald-400/40 bg-emerald-500/20 text-emerald-200'
                : 'border-white/15 bg-white/10 text-slate-300'
              : micActive
                ? 'border-emerald-400/40 bg-emerald-500/20 text-emerald-200'
                : 'border-white/15 bg-white/5 text-slate-200 hover:bg-white/15'
          }`}
        >
          {(audioMode === 'livecall' && liveCallStatus !== 'idle'
            ? !liveCallMuted
            : micActive) ? (
            <Mic className="h-3.5 w-3.5" />
          ) : (
            <MicOff className="h-3.5 w-3.5" />
          )}
          <span>
            {audioMode === 'livecall' && liveCallStatus !== 'idle'
              ? liveCallMuted
                ? 'Muted'
                : 'Mic On'
              : micActive
                ? 'Mic On'
                : 'Mic'}
          </span>
          <span className="hidden h-1.5 w-8 overflow-hidden min-[420px]:block rounded-full bg-white/15">
            <span
              ref={stageMicMeterBarRef}
              className="block h-full rounded-full bg-emerald-400 transition-[width] duration-75"
              style={{ width: '0%' }}
            />
          </span>
        </button>

        <button
          type="button"
          onClick={() => {
            if (audioMode === 'livecall' && liveCallStatus !== 'idle') {
              stopLiveAudioCall();
            } else {
              setAudioMode('livecall');
              void startLiveAudioCall();
            }
          }}
          className={`inline-flex min-h-[44px] sm:min-h-[36px] items-center justify-center gap-1 rounded-xl border px-1.5 sm:gap-1.5 sm:px-2.5 py-1.5 text-[11px] font-medium sm:text-xs transition-colors whitespace-nowrap cursor-pointer ${
            audioMode === 'livecall' && liveCallStatus !== 'idle'
              ? 'border-rose-400/40 bg-rose-500/25 text-rose-200 hover:bg-rose-500/35'
              : 'border-white/15 bg-white/5 text-slate-200 hover:bg-white/15'
          }`}
        >
          {audioMode === 'livecall' && liveCallStatus !== 'idle' ? (
            <>
              <PhoneOff className="h-3.5 w-3.5" />
              <span>End Call</span>
            </>
          ) : (
            <>
              <PhoneCall className="h-3.5 w-3.5" />
              <span>Live Call</span>
            </>
          )}
        </button>

        <button
          type="button"
          onClick={handleTogglePip}
          className={`inline-flex min-h-[44px] sm:min-h-[36px] items-center justify-center gap-1 rounded-xl border px-1.5 sm:gap-1.5 sm:px-2.5 py-1.5 text-[11px] font-medium sm:text-xs transition-colors whitespace-nowrap cursor-pointer ${
            isPipActive
              ? 'border-blue-400/40 bg-blue-500/25 text-blue-200'
              : 'border-white/15 bg-white/5 text-slate-200 hover:bg-white/15'
          }`}
        >
          <PictureInPicture2 className="h-3.5 w-3.5" />
          <span>{isPipActive ? 'Close Pop-Out' : 'Pop Out'}</span>
        </button>
      </div>
    </div>
  );
}
