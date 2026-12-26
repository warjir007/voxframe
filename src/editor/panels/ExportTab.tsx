// Export tab: 25fps CFR synced MP4 export and sync check.
// Split from App.tsx (behaviour-preserving modularization); JSX moved verbatim,
// former App locals arrive as props.
import { type Dispatch, type SetStateAction } from 'react';
import { type AudioInputMode, type SyncExportResult } from '../../core/types';
import { AlertTriangle, CheckCircle2, Download, Film, RefreshCw, Share2 } from 'lucide-react';
import { SliderRow } from '../ui/primitives';

export interface ExportTabProps {
  audioMode: AudioInputMode;
  audioOffsetSec: number;
  handleDownloadFile: (url: string, filename: string) => any;
  handleExportSynced25fpsMp4: () => any;
  handleReMuxWithOffset: () => any;
  handleRunSyncCheck: () => any;
  handleShareVideo: (url: string, filename: string, mimeType?: string) => any;
  hasExportableAudio: boolean;
  isCheckingSync: boolean;
  isSyncExporting: boolean;
  overlapFrames: number;
  segmentFrames: number;
  selectedPresetId: string;
  setAudioOffsetSec: Dispatch<SetStateAction<number>>;
  setOverlapFrames: Dispatch<SetStateAction<number>>;
  setSegmentFrames: Dispatch<SetStateAction<number>>;
  syncExportError: string | null;
  syncExportProgress: string | null;
  syncExportResult: SyncExportResult | null;
  ttsText: any;
}

export function ExportTab(props: ExportTabProps) {
  const {
    audioMode, audioOffsetSec, handleDownloadFile, handleExportSynced25fpsMp4,
    handleReMuxWithOffset, handleRunSyncCheck, handleShareVideo, hasExportableAudio,
    isCheckingSync, isSyncExporting, overlapFrames, segmentFrames,
    selectedPresetId, setAudioOffsetSec, setOverlapFrames, setSegmentFrames,
    syncExportError, syncExportProgress, syncExportResult, ttsText,
  } = props;
  return (
    <div className="p-5 space-y-5">
      <div className="sticky top-12 z-20 sm:top-14 -mx-5 -mt-5 flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 bg-white/95 px-5 py-3 backdrop-blur">
        <div>
          <h3 className="flex items-center gap-2 text-xs font-semibold text-slate-900">
            <Film className="h-4 w-4 text-blue-600" />
            25fps CFR Synced Export &amp; Sync Check
          </h3>
          <p className="mt-0.5 text-[11px] text-slate-500">
            16kHz mono audio · frame count = round(duration × 25) · overlapped segments
          </p>
        </div>

        <button
          type="button"
          onClick={handleExportSynced25fpsMp4}
          disabled={
            isSyncExporting ||
            (!hasExportableAudio && !(audioMode === 'tts' && ttsText.trim()))
          }
          className="inline-flex min-h-[44px] sm:min-h-[36px] items-center gap-2 rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-medium text-white transition-colors hover:bg-blue-700 disabled:opacity-50 whitespace-nowrap cursor-pointer"
        >
          <Film className="h-3.5 w-3.5" />
          {isSyncExporting ? 'Exporting 25fps MP4...' : 'Export 25fps MP4'}
        </button>
      </div>

      <div className="grid grid-cols-1 gap-4 border-t border-slate-100 pt-3.5 sm:grid-cols-2 lg:grid-cols-3">
        <SliderRow
          label="Audio Offset"
          value={audioOffsetSec}
          min={-0.5}
          max={0.5}
          step={0.01}
          onChange={setAudioOffsetSec}
          format={(v) => `${v >= 0 ? '+' : ''}${v.toFixed(2)}s`}
        />
        <SliderRow
          label="Segment Frames"
          value={segmentFrames}
          min={25}
          max={150}
          step={25}
          onChange={setSegmentFrames}
          format={(v) => `${v}f (${(v / 25).toFixed(1)}s)`}
        />
        <SliderRow
          label="Overlap Frames"
          value={overlapFrames}
          min={0}
          max={25}
          step={5}
          onChange={setOverlapFrames}
          format={(v) => `${v}f`}
        />
      </div>

      {syncExportProgress && (
        <p className="text-xs font-medium text-blue-700">
          {syncExportProgress}
        </p>
      )}

      {syncExportError && (
        <p className="text-xs font-medium text-red-600">
          {syncExportError}
        </p>
      )}

      {syncExportResult && (
        <div className="space-y-3 border-t border-slate-100 pt-4">
          <video
            key={syncExportResult.videoUrl}
            src={syncExportResult.videoUrl}
            controls
            className="aspect-square w-full max-w-[260px] rounded-lg border border-slate-200 bg-black"
          />

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() =>
                handleShareVideo(
                  syncExportResult.videoUrl,
                  `voxframe-25fps-${selectedPresetId}.mp4`,
                  'video/mp4'
                )
              }
              className="inline-flex min-h-[44px] sm:min-h-[36px] items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-700 whitespace-nowrap cursor-pointer"
            >
              <Share2 className="h-3.5 w-3.5" />
              一键分享 MP4
            </button>

            <button
              type="button"
              onClick={() => handleDownloadFile(syncExportResult.videoUrl, `voxframe-25fps-${selectedPresetId}.mp4`)}
              className="inline-flex min-h-[44px] sm:min-h-[36px] items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800 whitespace-nowrap cursor-pointer"
            >
              <Download className="h-3.5 w-3.5" />
              Download 25fps MP4
            </button>

            <button
              type="button"
              onClick={handleReMuxWithOffset}
              disabled={isSyncExporting}
              className="inline-flex min-h-[44px] sm:min-h-[36px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap cursor-pointer"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Apply Offset ({audioOffsetSec >= 0 ? '+' : ''}
              {audioOffsetSec.toFixed(2)}s)
            </button>

            <button
              type="button"
              onClick={handleRunSyncCheck}
              disabled={isCheckingSync}
              className="inline-flex min-h-[44px] sm:min-h-[36px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap cursor-pointer"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${isCheckingSync ? 'animate-spin' : ''}`}
              />
              Re-Check Sync Score
            </button>
          </div>

          <div
            className={`rounded-lg border p-3 text-xs ${
              syncExportResult.syncReport.passed
                ? 'border-emerald-200 bg-emerald-50/70 text-emerald-950'
                : 'border-amber-200 bg-amber-50/70 text-amber-950'
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 font-semibold">
                {syncExportResult.syncReport.passed ? (
                  <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                ) : (
                  <AlertTriangle className="h-4 w-4 text-amber-600" />
                )}
                <span>
                  {syncExportResult.syncReport.engine === 'syncnet-cli'
                    ? 'SyncNet Verification'
                    : 'Post-Mux A/V Sync Check (16kHz × 25fps Cross-Correlation)'}
                </span>
              </div>
              <span className="font-mono font-semibold tabular-nums">
                Confidence {syncExportResult.syncReport.confidenceScore.toFixed(2)} / 10
              </span>
            </div>

            <div className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1 font-mono text-[11px] tabular-nums sm:grid-cols-4">
              <div>
                FPS: {syncExportResult.syncReport.fps} CFR (
                {syncExportResult.syncReport.isCfr25 ? 'OK' : 'Mismatch'})
              </div>
              <div>
                Audio: {syncExportResult.syncReport.audioSampleRate}Hz /{' '}
                {syncExportResult.syncReport.audioChannels}ch
              </div>
              <div>
                Frames: {syncExportResult.syncReport.actualVideoFrames} /{' '}
                {syncExportResult.syncReport.expectedVideoFrames}
              </div>
              <div>
                Est. Offset:{' '}
                {syncExportResult.syncReport.estimatedOffsetMs >= 0 ? '+' : ''}
                {syncExportResult.syncReport.estimatedOffsetMs}ms (
                {syncExportResult.syncReport.estimatedOffsetFrames}f)
              </div>
            </div>

            <p className="mt-1.5 text-[11px] opacity-90">
              {syncExportResult.syncReport.message}
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
