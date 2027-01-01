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
import type { ServerContext } from './server/context';
import { createTtsCache } from './server/ttsCache';
import { registerAnalyzeFaceRoutes } from './server/analyzeFaceRoutes';
import { registerRefineFaceRoutes } from './server/refineFaceRoutes';
import { registerEmotionRoutes } from './server/emotionRoutes';
import { registerRefineHandsRoutes } from './server/refineHandsRoutes';
import { registerRefineHandZoomRoutes } from './server/refineHandZoomRoutes';
import { registerTtsRoutes } from './server/ttsRoutes';
import { registerElevenLabsRoutes } from './server/elevenlabsRoutes';
import { registerTranscribeRoutes } from './server/transcribeRoutes';
import { registerAvatarChatRoutes } from './server/avatarChatRoutes';
import { registerMeetRoutes } from './server/meetRoutes';
import { registerSyncExportRoutes } from './server/syncExportRoutes';
import { attachLiveCallWebSocket } from './server/liveCall';

const execFileAsync = promisify(execFile);

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;

const geminiApiKey = (process.env.GEMINI_API_KEY || '').trim() || undefined;

const ai = new GoogleGenAI({
  apiKey: geminiApiKey,
  apiVersion: 'v1beta',
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

const liveAi = new GoogleGenAI({
  apiKey: geminiApiKey,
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
    // Hashed build assets are content-addressed: cache forever. HTML must
    // revalidate so a new deploy is picked up immediately; other public
    // files (dictionaries, images) get a short shared cache.
    app.use(
      express.static(distDir, {
        setHeaders: (res, filePath) => {
          if (filePath.endsWith('.html')) {
            res.setHeader('Cache-Control', 'no-cache');
          } else if (filePath.includes(`${path.sep}assets${path.sep}`)) {
            res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
          } else {
            res.setHeader('Cache-Control', 'public, max-age=86400');
          }
        },
      }),
    );
    app.get('/{*splat}', (_req: Request, res: Response) => {
      res.setHeader('Cache-Control', 'no-cache');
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
