// One-shot import-time completion: generate a back-of-head view with the
// Gemini image model so the 3D head sphere can rotate further without exposing
// the photo rim, and sample a plausible back texture in the wrapped zone
// (headSphere3D.ts samples it equirectangularly when nz < 0).
//
// POST /api/head/complete  { imageDataUrl: string }
// -> { completedHeadDataUrl: string }
import type { Request, Response } from 'express';
import type { Express } from 'express';
import type { ServerContext } from './context';

const IMAGE_MODEL = process.env.GEMINI_IMAGE_MODEL || 'gemini-2.5-flash-image';

const PROMPT = [
  'Generate a photorealistic BACK-OF-HEAD view of the same person shown in the photo.',
  'Same head size and vertical framing as the input, head centred,',
  'identical hairstyle and hair colour seen directly from behind, ears visible from behind,',
  'plain studio background, even soft lighting. Output only the image.',
].join(' ');

export function registerCompleteHeadRoutes(app: Express, ctx: ServerContext): void {
  app.post('/api/head/complete', async (req: Request, res: Response) => {
    try {
      if (!ctx.geminiApiKey) {
        res.status(400).json({ error: 'GEMINI_API_KEY is not configured.' });
        return;
      }
      const dataUrl = String(req.body?.imageDataUrl || '');
      const m = /^data:image\/(png|jpe?g|webp);base64,(.+)$/s.exec(dataUrl);
      if (!m) {
        res.status(400).json({ error: 'imageDataUrl must be a base64 data URL (png/jpeg/webp)' });
        return;
      }
      const mimeType = m[1] === 'jpg' ? 'jpeg' : m[1];
      const response = await ctx.ai.models.generateContent({
        model: IMAGE_MODEL,
        contents: [
          {
            role: 'user',
            parts: [
              { text: PROMPT },
              { inlineData: { mimeType: `image/${mimeType}`, data: m[2] } },
            ],
          },
        ],
      });
      const parts: any[] = (response as any).candidates?.[0]?.content?.parts ?? [];
      const inline = parts.find((p) => p?.inlineData?.data)?.inlineData;
      if (!inline?.data) {
        res.status(502).json({ error: 'Gemini returned no image for the back-of-head completion.' });
        return;
      }
      res.json({
        completedHeadDataUrl: `data:${inline.mimeType || 'image/png'};base64,${inline.data}`,
      });
    } catch (err) {
      res.status(500).json({ error: `Back-of-head completion failed: ${(err as Error).message}` });
    }
  });
}
