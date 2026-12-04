import net from 'node:net';
import type { Request, Response } from 'express';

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
    if (parsed.username || parsed.password || parsed.port) return null;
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

const MAX_BYTES = 1_800_000;
const MAX_REDIRECTS = 4;
const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);
const CONTENT_TYPES = new Set(['text/plain', 'text/html', 'application/octet-stream']);

export default async function bookText(req: Request, res: Response) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    res.status(405).json({ error: 'Method not allowed.' });
    return;
  }

  const rawUrl = typeof req.query.url === 'string' ? req.query.url.trim() : '';
  let url = isAllowedLibraryUrl(rawUrl);
  if (!url) {
    res.status(400).json({ error: 'Invalid or unsupported public-domain text source URL.' });
    return;
  }

  const signal = AbortSignal.timeout(10_000);
  try {
    let upstream: globalThis.Response;
    for (let redirects = 0; ; redirects += 1) {
      upstream = await fetch(url, {
        signal,
        redirect: 'manual',
        headers: {
          'User-Agent': 'NexShelf-Digital-Library/1.0',
          Accept: 'text/plain, text/html;q=0.8',
        },
      });
      if (!REDIRECT_STATUSES.has(upstream.status)) break;

      const location = upstream.headers.get('location');
      await upstream.body?.cancel();
      url = location ? isAllowedLibraryUrl(new URL(location, url).href) : null;
      if (!url || redirects >= MAX_REDIRECTS) {
        res.status(502).json({ error: 'Invalid or excessive redirects from the archive.' });
        return;
      }
    }

    if (!upstream.ok) {
      await upstream.body?.cancel();
      res.status(upstream.status).json({ error: `Upstream returned ${upstream.status}` });
      return;
    }

    const contentType = upstream.headers.get('content-type')?.split(';')[0].trim().toLowerCase() ?? 'text/plain';
    if (!CONTENT_TYPES.has(contentType)) {
      await upstream.body?.cancel();
      res.status(415).json({ error: 'Unsupported document format.' });
      return;
    }

    const reader = upstream.body?.getReader();
    const decoder = new TextDecoder();
    let bytes = 0;
    let text = '';

    if (reader) {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        const remaining = MAX_BYTES - bytes;
        const chunk = value.subarray(0, remaining);
        text += decoder.decode(chunk, { stream: true });
        bytes += chunk.byteLength;
        if (bytes === MAX_BYTES) {
          await reader.cancel();
          break;
        }
      }
      text += decoder.decode();
    }

    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.send(text);
  } catch {
    res.status(signal.aborted ? 504 : 502).json({
      error: signal.aborted ? 'Timed out fetching manuscript.' : 'Unable to reach archive server.',
    });
  }
}
