// Google Meet API proxy routes.
// Split verbatim from server.ts (behaviour-preserving modularization).
import { Type } from '@google/genai';
import type { Express, Request, Response } from 'express';

export function registerMeetRoutes(app: Express): void {
function extractBearerToken(req: Request, res: Response): string | null {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Missing or invalid Authorization Bearer token.' });
    return null;
  }
  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    res.status(401).json({ error: 'Empty Bearer token.' });
    return null;
  }
  return token;
}

// Create a Google Meet space
app.post('/api/meet/spaces', async (req: Request, res: Response) => {
  const token = extractBearerToken(req, res);
  if (!token) return;

  try {
    const bodyPayload = req.body && typeof req.body === 'object' ? req.body : {};
    const meetRes = await fetch('https://meet.googleapis.com/v2/spaces', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(bodyPayload),
    });

    const data = await meetRes.json().catch(() => ({}));
    if (!meetRes.ok) {
      res.status(meetRes.status).json({
        error: data?.error?.message || 'Failed to create Google Meet space.',
        details: data,
      });
      return;
    }

    res.json(data);
  } catch (err: unknown) {
    console.error('Meet create space error:', err);
    res.status(500).json({ error: 'Network error communicating with Google Meet API.' });
  }
});

// Get Google Meet space details
app.get('/api/meet/spaces/:spaceId', async (req: Request, res: Response) => {
  const token = extractBearerToken(req, res);
  if (!token) return;

  try {
    const spaceId = String(req.params.spaceId);
    const meetRes = await fetch(
      `https://meet.googleapis.com/v2/spaces/${encodeURIComponent(spaceId)}`,
      {
        headers: { Authorization: `Bearer ${token}` },
      }
    );
    const data = await meetRes.json().catch(() => ({}));
    if (!meetRes.ok) {
      res.status(meetRes.status).json({
        error: data?.error?.message || 'Failed to fetch Google Meet space.',
        details: data,
      });
      return;
    }
    res.json(data);
  } catch (err: unknown) {
    console.error('Meet get space error:', err);
    res.status(500).json({ error: 'Network error communicating with Google Meet API.' });
  }
});

// Update Google Meet space settings
app.patch('/api/meet/spaces/:spaceId', async (req: Request, res: Response) => {
  const token = extractBearerToken(req, res);
  if (!token) return;

  try {
    const spaceId = String(req.params.spaceId);
    const { config, updateMask } = req.body as {
      config?: { accessType?: string; entryPointAccess?: string };
      updateMask?: string;
    };

    const mask = updateMask || 'config.accessType,config.entryPointAccess';
    const meetRes = await fetch(
      `https://meet.googleapis.com/v2/spaces/${encodeURIComponent(spaceId)}?updateMask=${encodeURIComponent(mask)}`,
      {
        method: 'PATCH',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ config }),
      }
    );

    const data = await meetRes.json().catch(() => ({}));
    if (!meetRes.ok) {
      res.status(meetRes.status).json({
        error: data?.error?.message || 'Failed to update Google Meet space settings.',
        details: data,
      });
      return;
    }
    res.json(data);
  } catch (err: unknown) {
    console.error('Meet patch space error:', err);
    res.status(500).json({ error: 'Network error communicating with Google Meet API.' });
  }
});

// End active conference in a Google Meet space
app.post('/api/meet/spaces/:spaceId/end', async (req: Request, res: Response) => {
  const token = extractBearerToken(req, res);
  if (!token) return;

  try {
    const spaceId = String(req.params.spaceId);
    const meetRes = await fetch(
      `https://meet.googleapis.com/v2/spaces/${encodeURIComponent(spaceId)}:endActiveConference`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({}),
      }
    );

    const data = await meetRes.json().catch(() => ({}));
    if (!meetRes.ok) {
      res.status(meetRes.status).json({
        error: data?.error?.message || 'Failed to end active conference.',
        details: data,
      });
      return;
    }
    res.json(data);
  } catch (err: unknown) {
    console.error('Meet end conference error:', err);
    res.status(500).json({ error: 'Network error communicating with Google Meet API.' });
  }
});

// List recent Google Meet conference records
app.get('/api/meet/records', async (req: Request, res: Response) => {
  const token = extractBearerToken(req, res);
  if (!token) return;

  try {
    const meetRes = await fetch(
      'https://meet.googleapis.com/v2/conferenceRecords?pageSize=8',
      {
        headers: { Authorization: `Bearer ${token}` },
      }
    );

    const data = await meetRes.json().catch(() => ({}));
    if (!meetRes.ok) {
      res.status(meetRes.status).json({
        error: data?.error?.message || 'Failed to load Google Meet conference records.',
        details: data,
      });
      return;
    }
    res.json(data);
  } catch (err: unknown) {
    console.error('Meet records error:', err);
    res.status(500).json({ error: 'Network error communicating with Google Meet API.' });
  }
});
}
