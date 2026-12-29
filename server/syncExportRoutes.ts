// Sync-export and recording-conversion routes.
// Split verbatim from server.ts (behaviour-preserving modularization).
import express from 'express';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import type { ServerContext } from './context.ts';
import { cleanupOldSyncJobs, getSafeJobDir, getWavPcm16DataByteCount, runPostMuxSyncCheck } from './syncCheck.ts';
import type { MouthRoiNorm } from './syncCheck.ts';
import { Type } from '@google/genai';
import type { Express, Request, Response } from 'express';

export function registerSyncExportRoutes(app: Express, ctx: ServerContext): void {
  const { execFileAsync } = ctx;
app.post('/api/sync-export/prepare-audio', async (req: Request, res: Response) => {
  try {
    cleanupOldSyncJobs();
    const { audioBase64, mimeType } = req.body as {
      audioBase64?: string;
      mimeType?: string;
    };

    if (!audioBase64) {
      res.status(400).json({ error: 'audioBase64 is required.' });
      return;
    }

    const cleanBase64 = audioBase64.includes(',')
      ? audioBase64.split(',')[1]
      : audioBase64;
    const rawBuf = Buffer.from(cleanBase64, 'base64');

    const jobId = `job_${Date.now().toString(36)}_${crypto.randomBytes(4).toString('hex')}`;
    const jobDir = getSafeJobDir(jobId)!;
    const framesDir = path.join(jobDir, 'frames');
    fs.mkdirSync(framesDir, { recursive: true });

    let ext = 'bin';
    if (mimeType?.includes('wav')) ext = 'wav';
    else if (mimeType?.includes('mpeg') || mimeType?.includes('mp3')) ext = 'mp3';
    else if (mimeType?.includes('mp4') || mimeType?.includes('m4a')) ext = 'm4a';
    else if (mimeType?.includes('webm')) ext = 'webm';
    else if (mimeType?.includes('ogg')) ext = 'ogg';

    const inputPath = path.join(jobDir, `input.${ext}`);
    const wav16kPath = path.join(jobDir, 'audio_16k.wav');
    fs.writeFileSync(inputPath, rawBuf);

    await execFileAsync('ffmpeg', [
      '-y',
      '-i',
      inputPath,
      '-vn',
      '-ar',
      '16000',
      '-ac',
      '1',
      '-c:a',
      'pcm_s16le',
      wav16kPath,
    ]);

    const wavBuf = fs.readFileSync(wav16kPath);
    const dataBytes = getWavPcm16DataByteCount(wavBuf);
    const sampleCount = Math.floor(dataBytes / 2);
    const durationSec = sampleCount / 16000;
    const targetFrames = Math.max(1, Math.round(durationSec * 25));

    res.json({
      jobId,
      audio16kWavBase64: wavBuf.toString('base64'),
      sampleRate: 16000,
      channels: 1,
      durationSec,
      targetFrames,
      fps: 25,
    });
  } catch (err: unknown) {
    console.error('prepare-audio error:', err);
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Failed to convert audio to 16kHz mono.',
    });
  }
});

// Step 2: Receive one frame-aligned segment batch of 25fps JPEG frames
app.post('/api/sync-export/segment', async (req: Request, res: Response) => {
  try {
    const { jobId, coreStart, coreEnd, framesBase64 } = req.body as {
      jobId?: string;
      coreStart?: number;
      coreEnd?: number;
      framesBase64?: string[];
    };

    const jobDir = jobId ? getSafeJobDir(jobId) : null;
    if (!jobDir || !fs.existsSync(jobDir)) {
      res.status(404).json({ error: 'Sync export job not found.' });
      return;
    }

    if (
      typeof coreStart !== 'number' ||
      typeof coreEnd !== 'number' ||
      !Array.isArray(framesBase64) ||
      framesBase64.length !== coreEnd - coreStart
    ) {
      res.status(400).json({ error: 'Invalid segment frame payload.' });
      return;
    }

    const framesDir = path.join(jobDir, 'frames');
    for (let i = 0; i < framesBase64.length; i++) {
      const b64 = framesBase64[i].includes(',')
        ? framesBase64[i].split(',')[1]
        : framesBase64[i];
      const frameIdx = coreStart + i;
      const framePath = path.join(
        framesDir,
        `frame_${String(frameIdx).padStart(6, '0')}.jpg`
      );
      fs.writeFileSync(framePath, Buffer.from(b64, 'base64'));
    }

    res.json({ ok: true, written: framesBase64.length });
  } catch (err: unknown) {
    console.error('segment upload error:', err);
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Failed to store video segment frames.',
    });
  }
});

// Step 3: Mux 25fps CFR video + 16kHz mono audio with audioOffsetSec & run post-mux sync check
app.post('/api/sync-export/finalize', async (req: Request, res: Response) => {
  try {
    const { jobId, targetFrames, audioOffsetSec, mouthRoi } = req.body as {
      jobId?: string;
      targetFrames?: number;
      audioOffsetSec?: number;
      mouthRoi?: MouthRoiNorm;
    };

    const jobDir = jobId ? getSafeJobDir(jobId) : null;
    if (!jobDir || !fs.existsSync(jobDir)) {
      res.status(404).json({ error: 'Sync export job not found.' });
      return;
    }

    const framesDir = path.join(jobDir, 'frames');
    const wav16kPath = path.join(jobDir, 'audio_16k.wav');
    const outputMp4Path = path.join(jobDir, 'output.mp4');

    const safeFrames = Math.max(1, Math.round(Number(targetFrames) || 0));
    const missingIdx = Array.from({ length: safeFrames }, (_, i) => i).find(
      (i) => !fs.existsSync(path.join(framesDir, `frame_${String(i).padStart(6, '0')}.jpg`))
    );
    if (missingIdx !== undefined) {
      res.status(400).json({ error: `Missing rendered frame index ${missingIdx}.` });
      return;
    }

    const safeOffset = Math.max(-2.0, Math.min(2.0, Number(audioOffsetSec) || 0));
    const exactDur = (safeFrames / 25).toFixed(6);

    let audioFilter = `apad,atrim=0:${exactDur},aresample=16000`;
    if (safeOffset > 0.0005) {
      const delayMs = Math.round(safeOffset * 1000);
      audioFilter = `adelay=${delayMs}:all=1,apad,atrim=0:${exactDur},aresample=16000`;
    } else if (safeOffset < -0.0005) {
      const absSec = Math.abs(safeOffset).toFixed(6);
      audioFilter = `atrim=start=${absSec},asetpts=PTS-STARTPTS,apad,atrim=0:${exactDur},aresample=16000`;
    }

    await execFileAsync('ffmpeg', [
      '-y',
      '-framerate',
      '25',
      '-i',
      path.join(framesDir, 'frame_%06d.jpg'),
      '-i',
      wav16kPath,
      '-af',
      audioFilter,
      '-c:v',
      'libx264',
      '-preset',
      'veryfast',
      '-crf',
      '18',
      '-pix_fmt',
      'yuv420p',
      '-r',
      '25',
      '-fps_mode',
      'cfr',
      '-c:a',
      'aac',
      '-b:a',
      '128k',
      '-ar',
      '16000',
      '-ac',
      '1',
      '-movflags',
      '+faststart',
      outputMp4Path,
    ]);

    fs.writeFileSync(
      path.join(jobDir, 'job_meta.json'),
      JSON.stringify({ targetFrames: safeFrames, audioOffsetSec: safeOffset, mouthRoi }),
      'utf8'
    );

    const syncReport = await runPostMuxSyncCheck(execFileAsync, jobDir, safeOffset, mouthRoi);
    res.json({
      jobId,
      videoUrl: `/api/sync-export/video/${encodeURIComponent(jobId!)}?t=${Date.now()}`,
      syncReport,
    });
  } catch (err: unknown) {
    console.error('finalize sync export error:', err);
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Failed to mux 25fps MP4 video.',
    });
  }
});

// Serve synthesized 25fps CFR MP4
app.get('/api/sync-export/video/:jobId', (req: Request, res: Response) => {
  const jobDir = getSafeJobDir(String(req.params.jobId || ''));
  if (!jobDir) {
    res.status(400).json({ error: 'Invalid jobId.' });
    return;
  }
  const mp4Path = path.join(jobDir, 'output.mp4');
  if (!fs.existsSync(mp4Path)) {
    res.status(404).json({ error: 'Video not found.' });
    return;
  }
  res.setHeader('Content-Type', 'video/mp4');
  res.sendFile(mp4Path);
});

// Run or re-run Sync Check on a synthesized 25fps MP4
app.post('/api/sync-export/check-sync', async (req: Request, res: Response) => {
  try {
    const { jobId } = req.body as { jobId?: string };
    const jobDir = jobId ? getSafeJobDir(jobId) : null;
    if (!jobDir || !fs.existsSync(path.join(jobDir, 'output.mp4'))) {
      res.status(404).json({ error: 'Synthesized video not found for sync check.' });
      return;
    }

    let meta: { audioOffsetSec?: number; mouthRoi?: MouthRoiNorm } = {};
    const metaPath = path.join(jobDir, 'job_meta.json');
    if (fs.existsSync(metaPath)) {
      meta = JSON.parse(fs.readFileSync(metaPath, 'utf8'));
    }

    const syncReport = await runPostMuxSyncCheck(
      execFileAsync,
      jobDir,
      meta.audioOffsetSec || 0,
      meta.mouthRoi
    );
    res.json({ syncReport });
  } catch (err: unknown) {
    console.error('check-sync error:', err);
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Failed to run sync check.',
    });
  }
});

// Convert live recorded WebM clip into universal H.264/AAC MP4 for mobile & social sharing
app.post(
  '/api/convert-recording-mp4',
  express.raw({ type: ['video/*', 'application/octet-stream'], limit: '150mb' }),
  async (req: Request, res: Response) => {
    const rawBuf = req.body;
    if (!Buffer.isBuffer(rawBuf) || rawBuf.length === 0) {
      res.status(400).json({ error: 'Video binary body is required.' });
      return;
    }
    const jobDir = path.join(
      os.tmpdir(),
      `voxframe_rec_${Date.now().toString(36)}_${crypto.randomBytes(4).toString('hex')}`
    );
    fs.mkdirSync(jobDir, { recursive: true });
    const contentType = String(req.headers['content-type'] || '').toLowerCase();
    const inExt = contentType.includes('mp4') ? 'mp4' : 'webm';
    const inputPath = path.join(jobDir, `input.${inExt}`);
    const outputMp4Path = path.join(jobDir, 'output.mp4');
    try {
      fs.writeFileSync(inputPath, rawBuf);
      await execFileAsync('ffmpeg', [
        '-y',
        '-i',
        inputPath,
        '-vf',
        'scale=trunc(iw/2)*2:trunc(ih/2)*2',
        '-c:v',
        'libx264',
        '-preset',
        'veryfast',
        '-crf',
        '20',
        '-pix_fmt',
        'yuv420p',
        '-map',
        '0:v:0',
        '-map',
        '0:a:0?',
        '-c:a',
        'aac',
        '-b:a',
        '128k',
        '-ar',
        '44100',
        '-ac',
        '2',
        '-movflags',
        '+faststart',
        outputMp4Path,
      ]);
      const mp4Buf = fs.readFileSync(outputMp4Path);
      res.setHeader('Content-Type', 'video/mp4');
      res.setHeader('Content-Length', String(mp4Buf.length));
      res.send(mp4Buf);
    } catch (err: unknown) {
      console.error('convert-recording-mp4 error:', err);
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to convert recording to MP4.',
      });
    } finally {
      try {
        fs.rmSync(jobDir, { recursive: true, force: true });
      } catch {
        // ignore cleanup error
      }
    }
  }
);
}
