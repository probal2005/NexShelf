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
    if (host === 'gutenberg.pglaf.org') {
      return /^\/(?:\d\/){1,7}\d{1,8}\/\d{1,8}-0\.txt$/.test(parsed.pathname) && !parsed.search ? parsed : null;
    }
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

const REQUEST_WINDOW_MS = 60_000;
const REQUEST_LIMIT = 20;
const clients = new Map<string, number>();
let resetAt = 0;

function isRateLimited(req: Request): boolean {
  const now = Date.now();
  if (now >= resetAt) {
    clients.clear();
    resetAt = now + REQUEST_WINDOW_MS;
  }
  const forwarded = process.env.VERCEL ? req.headers['x-vercel-forwarded-for'] : undefined;
  const client = (typeof forwarded === 'string' ? forwarded.split(',')[0].trim() : req.socket.remoteAddress) ?? 'unknown';
  const key = clients.has(client) || clients.size < 2048 ? client : 'overflow';
  const requests = clients.get(key) ?? 0;
  if (requests >= REQUEST_LIMIT) return true;
  clients.set(key, requests + 1);
  return false;
}

function getGutenbergMirror(url: URL): URL | null {
  if (!['www.gutenberg.org', 'gutenberg.org'].includes(url.hostname)) return null;
  const match = url.pathname.match(/^\/cache\/epub\/(\d{1,8})\/pg\1\.txt$/) ??
    url.pathname.match(/^\/ebooks\/(\d{1,8})\.txt\.utf-8$/) ??
    url.pathname.match(/^\/files\/(\d{1,8})\/\1-0\.txt$/);
  if (!match) return null;

  const id = match[1];
  const directories = id.length === 1 ? '0' : Array.from(id.slice(0, -1)).join('/');
  return new URL(`https://gutenberg.pglaf.org/${directories}/${id}/${id}-0.txt`);
}

async function fetchManuscript(start: URL, signal: AbortSignal): Promise<globalThis.Response> {
  let url = start;
  for (let redirects = 0; redirects <= MAX_REDIRECTS; redirects += 1) {
    const response = await fetch(url, {
      signal,
      redirect: 'manual',
      headers: {
        'User-Agent': 'NexShelf-Digital-Library/1.0',
        Accept: 'text/plain, text/html;q=0.8',
      },
    });
    if (!REDIRECT_STATUSES.has(response.status)) return response;

    const location = response.headers.get('location');
    await response.body?.cancel();
    const next = location ? isAllowedLibraryUrl(new URL(location, url).href) : null;
    if (!next) break;
    url = next;
  }
  throw new Error('Invalid or excessive archive redirects.');
}

export default async function bookText(req: Request, res: Response) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    res.status(405).json({ error: 'Method not allowed.' });
    return;
  }

  const rawUrl = typeof req.query.url === 'string' ? req.query.url.trim() : '';
  const url = isAllowedLibraryUrl(rawUrl);
  if (!url) {
    res.status(400).json({ error: 'Invalid or unsupported public-domain text source URL.' });
    return;
  }

  if (isRateLimited(req)) {
    res.setHeader('Retry-After', String(Math.max(1, Math.ceil((resetAt - Date.now()) / 1000))));
    res.status(429).json({ error: 'Too many full-text requests.' });
    return;
  }

  const signal = AbortSignal.timeout(10_000);
  try {
    const mirror = getGutenbergMirror(url);
    let upstream = await fetchManuscript(
      url,
      mirror ? AbortSignal.any([signal, AbortSignal.timeout(4000)]) : signal,
    ).catch(error => {
      if (!mirror || signal.aborted) throw error;
      return null;
    });
    if (mirror && (!upstream || upstream.status >= 500 || upstream.status === 429)) {
      await upstream?.body?.cancel();
      upstream = await fetchManuscript(mirror, signal);
    }
    if (!upstream) throw new Error('No book source responded.');

    if (!upstream.ok) {
      await upstream.body?.cancel();
      if (upstream.status >= 500) {
        console.warn('Book provider returned an error', { host: url.hostname, status: upstream.status });
      }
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
        bytes += value.byteLength;
        if (bytes > MAX_BYTES) {
          await reader.cancel();
          res.status(413).json({ error: 'Manuscript exceeds the 1.8 MB download limit.' });
          return;
        }
        text += decoder.decode(value, { stream: true });
      }
      text += decoder.decode();
    }

    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.send(text);
  } catch {
    console.warn('Book provider request failed', { host: url?.hostname, timeout: signal.aborted });
    res.status(signal.aborted ? 504 : 502).json({
      error: signal.aborted ? 'Timed out fetching manuscript.' : 'Unable to reach archive server.',
    });
  }
}
