// One-shot monocular depth estimation for the 3D head relief path.
//
// POST /api/head/depth  { imageDataUrl: string }
// -> { depthDataUrl: string }
//
// Provider: Hugging Face Inference API running Depth Anything V2 (small).
// Configure HF_TOKEN (or HUGGINGFACE_TOKEN) in the environment; without a
// token the route explains how to supply a depth map manually via
// `headSphere.meshData.depthDataUrl`. The result is a grayscale PNG depth
// map; the renderer (headSphere3D.ts) samples it equirectangularly and
// displaces the front hemisphere along the view axis (silhouette unchanged).
import type { Request, Response } from 'express';
import type { Express } from 'express';
import type { ServerContext } from './context';

const DEPTH_MODEL = process.env.DEPTH_MODEL || 'depth-anything/Depth-Anything-V2-Small-hf';

export function registerDepthRoutes(app: Express, _ctx: ServerContext): void {
  app.post('/api/head/depth', async (req: Request, res: Response) => {
    try {
      const dataUrl = String(req.body?.imageDataUrl || '');
      const m = /^data:image\/(png|jpe?g|webp);base64,(.+)$/s.exec(dataUrl);
      if (!m) {
        res.status(400).json({ error: 'imageDataUrl must be a base64 data URL (png/jpeg/webp)' });
        return;
      }
      const token = (process.env.HF_TOKEN || process.env.HUGGINGFACE_TOKEN || '').trim();
      if (!token) {
        res.status(400).json({
          error: 'Depth provider not configured. Set HF_TOKEN, or provide a depth map directly via headSphere.meshData.depthDataUrl.',
        });
        return;
      }
      const image = Buffer.from(m[2], 'base64');
      const r = await fetch(`https://router.huggingface.co/hf-inference/models/${DEPTH_MODEL}`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/octet-stream' },
        body: new Uint8Array(image),
      });
      if (!r.ok) {
        res.status(502).json({ error: `Depth model request failed (${r.status}): ${(await r.text()).slice(0, 300)}` });
        return;
      }
      const out = Buffer.from(await r.arrayBuffer());
      res.json({ depthDataUrl: `data:image/png;base64,${out.toString('base64')}` });
    } catch (err) {
      res.status(500).json({ error: `Depth estimation failed: ${(err as Error).message}` });
    }
  });
}
