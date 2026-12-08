import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express, { Request, Response } from 'express';
import {
  formatGoogleDocContent,
  GOOGLE_DOC_TITLE,
  isAllowedAppsScriptWebhookUrl,
  isAllowedGoogleDocUrl,
} from './src/utils/letterConfig.ts';

interface StoredResponse {
  id: string;
  text: string;
  createdAt: string;
  synced: boolean;
  documentId: string | null;
  documentUrl: string | null;
  syncedAt: string | null;
}

const currentDir = path.dirname(fileURLToPath(import.meta.url));
const dataDir = path.resolve(currentDir, '.data');
const dataFilePath = path.join(dataDir, 'responses.json');
const PORT = Number(process.env.PORT || 3000);

function ensureStorage(): void {
  if (!fs.existsSync(dataDir)) {
    fs.mkdirSync(dataDir, { recursive: true });
  }
  if (!fs.existsSync(dataFilePath)) {
    fs.writeFileSync(dataFilePath, '[]', 'utf8');
  }
}

function readResponses(): StoredResponse[] {
  ensureStorage();
  try {
    const raw = fs.readFileSync(dataFilePath, 'utf8');
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeResponses(records: StoredResponse[]): void {
  ensureStorage();
  const tempPath = `${dataFilePath}.tmp`;
  fs.writeFileSync(tempPath, JSON.stringify(records, null, 2), 'utf8');
  fs.renameSync(tempPath, dataFilePath);
}

async function verifyGoogleBearerToken(req: Request): Promise<string | null> {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return null;
  }
  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    return null;
  }
  try {
    const res = await fetch(
      `https://oauth2.googleapis.com/tokeninfo?access_token=${encodeURIComponent(token)}`
    );
    if (!res.ok) {
      return null;
    }
    const info = (await res.json()) as { email?: string; scope?: string };
    if (!info.scope || !info.scope.includes('documents')) {
      return null;
    }
    return info.email || 'authenticated';
  } catch {
    return null;
  }
}

function getConfiguredWebhookUrl(): string | null {
  const raw = (process.env.GOOGLE_DOCS_WEBHOOK_URL || '').trim();
  if (!raw || !isAllowedAppsScriptWebhookUrl(raw)) {
    return null;
  }
  return raw;
}

async function forwardToAppsScriptWebhook(
  webhookUrl: string,
  text: string,
  createdAt: string
): Promise<{ documentId: string | null; documentUrl: string | null }> {
  try {
    const formattedContent = formatGoogleDocContent(text, createdAt);
    const res = await fetch(webhookUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: GOOGLE_DOC_TITLE,
        text,
        createdAt,
        formattedContent,
      }),
    });
    if (!res.ok) {
      return { documentId: null, documentUrl: null };
    }
    const payload = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      documentId?: string;
      documentUrl?: string;
    };
    const docId =
      typeof payload.documentId === 'string' && payload.documentId.trim()
        ? payload.documentId.trim()
        : null;
    const docUrl =
      typeof payload.documentUrl === 'string' && isAllowedGoogleDocUrl(payload.documentUrl)
        ? payload.documentUrl.trim()
        : null;
    return { documentId: docId, documentUrl: docUrl };
  } catch {
    return { documentId: null, documentUrl: null };
  }
}

async function startServer(): Promise<void> {
  const app = express();
  app.use(express.json({ limit: '256kb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true });
  });

  app.get('/api/webhook-status', async (req: Request, res: Response) => {
    const verifiedUser = await verifyGoogleBearerToken(req);
    if (!verifiedUser) {
      res.status(401).json({ error: 'Autenticazione Google richiesta.' });
      return;
    }
    res.json({ configured: Boolean(getConfiguredWebhookUrl()) });
  });

  app.post('/api/responses', async (req: Request, res: Response) => {
    const rawText = typeof req.body?.text === 'string' ? req.body.text : '';
    const trimmed = rawText.trim();
    if (!trimmed) {
      res.status(400).json({ error: 'Il testo della risposta è obbligatorio.' });
      return;
    }
    if (trimmed.length > 50000) {
      res.status(400).json({ error: 'Il testo supera la lunghezza massima consentita.' });
      return;
    }

    let documentId =
      typeof req.body?.documentId === 'string' && req.body.documentId.trim()
        ? req.body.documentId.trim()
        : null;
    let documentUrl =
      typeof req.body?.documentUrl === 'string' &&
      isAllowedGoogleDocUrl(req.body.documentUrl.trim())
        ? req.body.documentUrl.trim()
        : null;

    const now = new Date().toISOString();

    if (!documentId) {
      const webhookUrl = getConfiguredWebhookUrl();
      if (webhookUrl) {
        const webhookResult = await forwardToAppsScriptWebhook(webhookUrl, trimmed, now);
        if (webhookResult.documentId) {
          documentId = webhookResult.documentId;
          documentUrl = webhookResult.documentUrl;
        }
      }
    }

    const record: StoredResponse = {
      id: crypto.randomUUID(),
      text: trimmed,
      createdAt: now,
      synced: Boolean(documentId),
      documentId,
      documentUrl,
      syncedAt: documentId ? now : null,
    };

    const existing = readResponses();
    existing.unshift(record);
    writeResponses(existing);

    res.status(201).json({
      id: record.id,
      createdAt: record.createdAt,
      synced: record.synced,
      documentUrl: record.documentUrl,
    });
  });

  app.get('/api/responses', async (req: Request, res: Response) => {
    const verifiedUser = await verifyGoogleBearerToken(req);
    if (!verifiedUser) {
      res.status(401).json({ error: 'Autenticazione Google richiesta.' });
      return;
    }
    res.json({ responses: readResponses() });
  });

  app.patch('/api/responses/:id/synced', async (req: Request, res: Response) => {
    const verifiedUser = await verifyGoogleBearerToken(req);
    if (!verifiedUser) {
      res.status(401).json({ error: 'Autenticazione Google richiesta.' });
      return;
    }

    const id = req.params.id;
    const documentId =
      typeof req.body?.documentId === 'string' ? req.body.documentId.trim() : '';
    const documentUrl =
      typeof req.body?.documentUrl === 'string' ? req.body.documentUrl.trim() : '';

    if (!documentId || !isAllowedGoogleDocUrl(documentUrl)) {
      res.status(400).json({ error: 'Dettagli documento non validi.' });
      return;
    }

    const records = readResponses();
    const idx = records.findIndex((item) => item.id === id);
    if (idx === -1) {
      res.status(404).json({ error: 'Risposta non trovata.' });
      return;
    }

    records[idx] = {
      ...records[idx],
      synced: true,
      documentId,
      documentUrl,
      syncedAt: new Date().toISOString(),
    };
    writeResponses(records);

    res.json(records[idx]);
  });

  app.delete('/api/responses/:id', async (req: Request, res: Response) => {
    const verifiedUser = await verifyGoogleBearerToken(req);
    if (!verifiedUser) {
      res.status(401).json({ error: 'Autenticazione Google richiesta.' });
      return;
    }

    const id = req.params.id;
    const records = readResponses();
    const filtered = records.filter((item) => item.id !== id);
    if (filtered.length === records.length) {
      res.status(404).json({ error: 'Risposta non trovata.' });
      return;
    }
    writeResponses(filtered);
    res.json({ ok: true });
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(currentDir, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
