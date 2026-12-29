// Composition root: builds the shared ServerContext, registers every route
// module in the original order, serves static/Vite, attaches the live-call
// WebSocket. Route/helper implementations live in server/*.ts (split verbatim
// from the former 4033-line server.ts, behaviour-preserving).
import 'dotenv/config';
import express from 'express';
import type { Request, Response } from 'express';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import { GoogleGenAI } from '@google/genai';
import type { ServerContext } from './server/context.ts';
import { createTtsCache } from './server/ttsCache.ts';
import { registerAnalyzeFaceRoutes } from './server/analyzeFaceRoutes.ts';
import { registerRefineFaceRoutes } from './server/refineFaceRoutes.ts';
import { registerEmotionRoutes } from './server/emotionRoutes.ts';
import { registerRefineHandsRoutes } from './server/refineHandsRoutes.ts';
import { registerRefineHandZoomRoutes } from './server/refineHandZoomRoutes.ts';
import { registerTtsRoutes } from './server/ttsRoutes.ts';
import { registerElevenLabsRoutes } from './server/elevenlabsRoutes.ts';
import { registerTranscribeRoutes } from './server/transcribeRoutes.ts';
import { registerAvatarChatRoutes } from './server/avatarChatRoutes.ts';
import { registerMeetRoutes } from './server/meetRoutes.ts';
import { registerSyncExportRoutes } from './server/syncExportRoutes.ts';
import { attachLiveCallWebSocket } from './server/liveCall.ts';

const execFileAsync = promisify(execFile);

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;

const geminiApiKey = (
  process.env.GEMINI_API_KEY ||
  process.env.API_KEY ||
  process.env.GOOGLE_API_KEY ||
  ''
).trim() || undefined;

const ai = new GoogleGenAI({
  apiKey: geminiApiKey || 'AIzaSyMissingKeyPlaceholder',
  apiVersion: 'v1beta',
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

const liveAi = new GoogleGenAI({
  apiKey: geminiApiKey || 'AIzaSyMissingKeyPlaceholder',
  apiVersion: 'v1beta',
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

const app = express();
app.use(express.json({ limit: '50mb' }));

const ctx: ServerContext = {
  ai,
  liveAi,
  geminiApiKey,
  execFileAsync,
  tts: createTtsCache(),
};

// Health check
app.get('/api/health', (_req: Request, res: Response) => {
  res.json({ ok: true });
});

registerAnalyzeFaceRoutes(app, ctx);
registerRefineFaceRoutes(app, ctx);
registerEmotionRoutes(app, ctx);
registerRefineHandsRoutes(app, ctx);
registerRefineHandZoomRoutes(app, ctx);
registerTtsRoutes(app, ctx);
registerElevenLabsRoutes(app);
registerTranscribeRoutes(app, ctx);
registerAvatarChatRoutes(app, ctx);
registerMeetRoutes(app);
registerSyncExportRoutes(app, ctx);

async function startServer() {
  const distDir = path.join(__dirname, 'dist');
  const isProd = process.env.NODE_ENV === 'production' && fs.existsSync(distDir);

  if (isProd) {
    app.use(express.static(distDir));
    app.get('/{*splat}', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  const httpServer = http.createServer(app);
  attachLiveCallWebSocket(httpServer, ctx);

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`VoxFrame server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
