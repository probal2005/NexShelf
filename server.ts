import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import net from 'net';
import path from 'path';
import {fileURLToPath} from 'url';
import {createServer as createViteServer} from 'vite';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const ALLOWED_LIBRARY_HOSTS = new Set([
  'gutendex.com',
  'www.gutenberg.org',
  'gutenberg.org',
  'archive.org',
  'www.archive.org',
  'openlibrary.org',
  'www.openlibrary.org',
  'standardebooks.org',
]);

function isAllowedLibraryUrl(rawUrl: string): URL | null {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return null;
    if (parsed.username || parsed.password) return null;
    const host = parsed.hostname.toLowerCase();
    if (net.isIP(host) !== 0) return null;
    if (host === 'localhost' || host.endsWith('.local') || host.endsWith('.internal')) return null;
    if (
      ALLOWED_LIBRARY_HOSTS.has(host) ||
      host.endsWith('.gutenberg.org') ||
      host.endsWith('.archive.org')
    ) {
      return parsed;
    }
    return null;
  } catch {
    return null;
  }
}

async function startServer() {
  const app = express();
  const port = Number(process.env.PORT) || 3000;

  app.use(express.json({limit: '1mb'}));

  app.get('/api/health', (_req, res) => {
    res.json({status: 'ok', service: 'nexshelf'});
  });

  // Safe CORS-bypassing proxy for public-domain full-text manuscripts
  app.get('/api/book-text', async (req, res) => {
    const rawUrl = typeof req.query.url === 'string' ? req.query.url.trim() : '';
    const validatedUrl = isAllowedLibraryUrl(rawUrl);

    if (!validatedUrl) {
      res.status(400).json({error: 'Invalid or unsupported public-domain text source URL.'});
      return;
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 10000);

    try {
      const upstream = await fetch(validatedUrl.toString(), {
        signal: controller.signal,
        headers: {
          'User-Agent': 'NexShelf-Digital-Library/1.0',
          Accept: 'text/plain, text/html;q=0.8',
        },
        redirect: 'follow',
      });

      clearTimeout(timer);

      if (!upstream.ok) {
        res.status(upstream.status).json({error: `Upstream returned ${upstream.status}`});
        return;
      }

      // Verify final redirected host is still safe
      if (upstream.url && !isAllowedLibraryUrl(upstream.url)) {
        res.status(403).json({error: 'Redirected to an unsupported host.'});
        return;
      }

      const contentType = upstream.headers.get('content-type') || 'text/plain';
      if (
        !contentType.includes('text/plain') &&
        !contentType.includes('text/html') &&
        !contentType.includes('application/octet-stream')
      ) {
        res.status(415).json({error: 'Unsupported document format.'});
        return;
      }

      const text = await upstream.text();
      // Cap response at 1.8 MB of text to keep pagination snappy
      const clipped = text.length > 1_800_000 ? text.slice(0, 1_800_000) : text;
      res.setHeader('Content-Type', 'text/plain; charset=utf-8');
      res.setHeader('Cache-Control', 'public, max-age=3600');
      res.send(clipped);
    } catch (err) {
      clearTimeout(timer);
      const isAbort = err instanceof Error && err.name === 'AbortError';
      res.status(isAbort ? 504 : 502).json({
        error: isAbort ? 'Timed out fetching manuscript.' : 'Unable to reach archive server.',
      });
    }
  });

  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const vite = await createViteServer({
      server: {middlewareMode: true},
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build not found');
      }
    });
  }

  app.listen(port, '0.0.0.0', () => {
    console.log(`NexShelf server listening on http://localhost:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start NexShelf server:', err);
  process.exit(1);
});
