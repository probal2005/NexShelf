import { openDocumentArchive } from './documentParser';
import { bytesToBase64, decodeDocumentText } from './documentSource';

export type EpubPageSize = { width: number; height: number };
const mimeTypes: Record<string, string> = {
  png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', svg: 'image/svg+xml',
  webp: 'image/webp', avif: 'image/avif', woff: 'font/woff', woff2: 'font/woff2',
  ttf: 'font/ttf', otf: 'font/otf', mp3: 'audio/mpeg', mp4: 'video/mp4',
};

const imageData = /^(?:data:)(?:image\/(?:png|jpe?g|gif|svg\+xml|webp|avif)|font\/(?:woff2?|ttf|otf));/i;
const MAX_RENDERED_SIZE = 64 * 1024 * 1024;
const archiveOrigin = 'https://nexshelf-epub.invalid';
const csp = "default-src 'none'; img-src data:; font-src data:; media-src data:; style-src 'unsafe-inline' data:; base-uri 'none'; form-action 'none'";

function localPath(from: string, href: string) {
  if (/^(?:[\w+.-]+:|\/\/)/i.test(href.trim())) return undefined;
  try {
    const base = new URL(from.split('/').map(encodeURIComponent).join('/'), archiveOrigin);
    const url = new URL(href, base);
    if (url.origin === archiveOrigin) return decodeURIComponent(url.pathname.slice(1));
  } catch { /* Invalid archive path. */ }
}

function elements(doc: Document, name: string) {
  return Array.from(doc.getElementsByTagNameNS('*', name));
}

function parseXml(text: string) {
  const doc = new DOMParser().parseFromString(text, 'application/xml');
  if (doc.querySelector('parsererror')) throw new Error('The EPUB contains invalid package metadata.');
  return doc;
}

function pageSize(doc: Document): EpubPageSize | undefined {
  const viewport = doc.querySelector('meta[name="viewport" i]')?.getAttribute('content') ?? '';
  const width = Number(viewport.match(/\bwidth\s*=\s*([\d.]+)/i)?.[1]);
  const height = Number(viewport.match(/\bheight\s*=\s*([\d.]+)/i)?.[1]);
  if (width > 0 && height > 0 && width <= 20000 && height <= 20000) return { width, height };
  const svg = doc.body.firstElementChild;
  if (svg?.localName === 'svg') {
    const [, , w, h] = (svg.getAttribute('viewBox') ?? '').trim().split(/[\s,]+/).map(Number);
    if (w > 0 && h > 0 && w <= 20000 && h <= 20000) return { width: w, height: h };
  }
}

export async function openOriginalEpub(bytes: Uint8Array) {
  const archive = await openDocumentArchive(bytes);
  const cache = new Map<string, Promise<Uint8Array | undefined>>();
  function read(path: string) {
    let data = cache.get(path);
    if (!data) {
      data = archive.file(path)?.read() ?? Promise.resolve(undefined);
      cache.set(path, data);
    }
    return data;
  }
  async function text(path: string) {
    const data = await read(path);
    if (!data) throw new Error('A file is missing from this EPUB.');
    return decodeDocumentText(data);
  }

  const container = parseXml(await text('META-INF/container.xml'));
  const opfPath = elements(container, 'rootfile')[0]?.getAttribute('full-path');
  if (!opfPath) throw new Error('The EPUB package could not be found.');
  const opf = parseXml(await text(opfPath));
  const manifest = new Map<string, { path: string; mime: string; properties: string }>();
  for (const item of elements(opf, 'item')) {
    const id = item.getAttribute('id');
    const path = localPath(opfPath, item.getAttribute('href') ?? '');
    if (id && path) manifest.set(id, { path, mime: item.getAttribute('media-type') ?? '', properties: item.getAttribute('properties') ?? '' });
  }
  const spine = elements(opf, 'itemref').flatMap(ref => {
    const item = manifest.get(ref.getAttribute('idref') ?? '');
    return item ? [{ ...item, properties: ref.getAttribute('properties') ?? '' }] : [];
  });
  if (!spine.length || spine.length > 1000) throw new Error('The EPUB has an invalid reading order.');
  const defaultFixed = elements(opf, 'meta').some(meta => meta.getAttribute('property') === 'rendition:layout' && meta.textContent?.trim() === 'pre-paginated');
  const typeByPath = new Map(Array.from(manifest.values(), item => [item.path, item.mime]));
  const indexByPath = new Map<string, number>();
  spine.forEach((item, index) => { if (!indexByPath.has(item.path)) indexByPath.set(item.path, index); });
  const dataUrls = new Map<string, Promise<string | undefined>>();

  const obfuscatedFonts = new Map<string, { key: Uint8Array; length: number }>();
  const encryption = await read('META-INF/encryption.xml');
  if (encryption) {
    const doc = parseXml(decodeDocumentText(encryption));
    const identifierId = opf.documentElement.getAttribute('unique-identifier');
    const identifier = elements(opf, 'identifier').find(item => item.getAttribute('id') === identifierId)?.textContent ?? '';
    const uid = identifier.replace(/[\t\n\r ]/g, '');
    const uuid = uid.replace(/^urn:uuid:/i, '').replace(/-/g, '');
    for (const encrypted of elements(doc, 'EncryptedData')) {
      const uri = encrypted.getElementsByTagNameNS('*', 'CipherReference')[0]?.getAttribute('URI') ?? '';
      const path = localPath('', uri);
      if (!path || !uid) continue;
      const algorithm = encrypted.getElementsByTagNameNS('*', 'EncryptionMethod')[0]?.getAttribute('Algorithm');
      if (algorithm === 'http://www.idpf.org/2008/embedding' && globalThis.crypto?.subtle) {
        const key = await crypto.subtle.digest('SHA-1', new TextEncoder().encode(uid));
        obfuscatedFonts.set(path, { key: new Uint8Array(key), length: 1040 });
      } else if (algorithm === 'http://ns.adobe.com/pdf/enc#RC' && /^[0-9a-f]{32}$/i.test(uuid)) {
        const key = Uint8Array.from(uuid.match(/../g)!, pair => Number.parseInt(pair, 16));
        obfuscatedFonts.set(path, { key, length: 1024 });
      }
    }
  }

  async function resource(from: string, raw: string): Promise<string | undefined> {
    const value = raw.trim();
    if (imageData.test(value) || value.startsWith('#')) return value;
    const path = localPath(from, value);
    if (!path) return;
    let result = dataUrls.get(path);
    if (!result) {
      result = (async () => {
        const ext = path.split('.').pop()?.toLowerCase() ?? '';
        const mime = mimeTypes[ext] ?? typeByPath.get(path);
        if (!mime || !/^(?:image|font|audio|video)\/[\w.+-]+$/.test(mime)) return;
        const data = await read(path);
        if (!data) return;
        const obfuscation = obfuscatedFonts.get(path);
        if (!obfuscation || !mime.startsWith('font/')) return `data:${mime};base64,${bytesToBase64(data)}`;
        const decoded = data.slice();
        for (let index = 0; index < Math.min(decoded.length, obfuscation.length); index++) {
          decoded[index] ^= obfuscation.key[index % obfuscation.key.length];
        }
        return `data:${mime};base64,${bytesToBase64(decoded)}`;
      })();
      dataUrls.set(path, result);
    }
    return result;
  }

  let cssWork = 0;
  // The browser lays out the author's styles; only packaged resource URLs are resolved here.
  async function rewriteCss(css: string, from: string, trail: string[] = []): Promise<string> {
    const pattern = /(@import\s+)(?:url\(\s*(?:"([^"]*)"|'([^']*)'|([^\s)]+))\s*\)|"([^"]*)"|'([^']*)')|url\(\s*(?:"([^"]*)"|'([^']*)'|([^\s)]+))\s*\)/gi;
    let result = '';
    let offset = 0;
    const append = (value: string) => {
      cssWork += value.length;
      if (cssWork > MAX_RENDERED_SIZE) throw new Error('The EPUB stylesheet is too large to display.');
      result += value;
    };
    for (const match of css.matchAll(pattern)) {
      append(css.slice(offset, match.index));
      offset = match.index + match[0].length;
      if (match[1]) {
        const path = localPath(from, match[2] ?? match[3] ?? match[4] ?? match[5] ?? match[6] ?? '');
        const source = path && trail.length < 16 && !trail.includes(path) && await read(path);
        const nested = source && await rewriteCss(new TextDecoder().decode(source), path!, [...trail, path!]);
        append(`@import url("data:text/css;charset=utf-8,${encodeURIComponent(nested || '')}")`);
      } else {
        const url = await resource(from, match[7] ?? match[8] ?? match[9] ?? '');
        append(url ? `url("${url.replace(/["\\\r\n]/g, character => encodeURIComponent(character))}")` : 'url("data:,")');
      }
    }
    append(css.slice(offset));
    return result;
  }

  let renderedSize = 0;
  const pages: string[] = [];
  const sizes: (EpubPageSize | undefined)[] = [];
  for (const item of spine) {
    const raw = await text(item.path);
    // A standalone SVG spine item is a full page without an XHTML wrapper.
    const svgPage = item.mime === 'image/svg+xml';
    const doc = new DOMParser().parseFromString(svgPage
      ? `<!doctype html><html><head><style>html,body{margin:0;width:100%;height:100%}body>svg{display:block;width:100%;height:100%}</style></head><body>${raw.replace(/^\s*<\?xml[^>]*\?>/, '')}</body></html>`
      : raw, 'text/html');
    for (const element of doc.querySelectorAll('script, base, iframe, frame, frameset, object, embed, foreignObject, animate, animateMotion, animateTransform, set, meta[http-equiv]')) element.remove();
    const policy = doc.createElement('meta');
    policy.httpEquiv = 'Content-Security-Policy';
    policy.content = csp;
    const charset = doc.createElement('meta');
    charset.setAttribute('charset', 'utf-8');
    doc.head.prepend(charset, policy);

    for (const element of Array.from(doc.querySelectorAll('*'))) {
      if (element.localName === 'link') {
        const href = element.getAttribute('href') ?? '';
        const path = localPath(item.path, href);
        const source = path && element.getAttribute('rel')?.toLowerCase().split(/\s+/).includes('stylesheet') && await read(path);
        if (!source || !path) { element.remove(); continue; }
        const css = await rewriteCss(new TextDecoder().decode(source), path, [path]);
        element.setAttribute('href', `data:text/css;charset=utf-8,${encodeURIComponent(css)}`);
      }
      if (element.localName === 'style') {
        element.textContent = (await rewriteCss(element.textContent ?? '', item.path)).replace(/<(?=\/style)/gi, '\\3c ');
      }
      for (const { name, value } of Array.from(element.attributes)) {
        const key = name.toLowerCase();
        if (key.startsWith('on') || ['ping', 'action', 'formaction', 'target', 'autofocus', 'srcdoc'].includes(key)) {
          element.removeAttribute(name);
        } else if (key === 'style' || /url\(/i.test(value) && ['fill', 'stroke', 'filter', 'mask', 'clip-path'].includes(key)) {
          element.setAttribute(name, await rewriteCss(value, item.path));
        } else if (key === 'srcset') {
          if (imageData.test(value.trim())) continue;
          const resolved: string[] = [];
          for (const entry of value.split(',')) {
            const [url, descriptor] = entry.trim().split(/\s+/, 2);
            const local = await resource(item.path, url);
            if (local) resolved.push(descriptor ? `${local} ${descriptor}` : local);
          }
          if (resolved.length) element.setAttribute(name, resolved.join(', '));
          else element.removeAttribute(name);
        } else if ((key === 'href' || key === 'xlink:href') && element.localName === 'a') {
          element.removeAttribute(name);
          const path = localPath(item.path, value);
          const destination = path === item.path ? indexByPath.get(item.path) : path && indexByPath.get(path);
          if (typeof destination === 'number') {
            const hash = value.includes('#') ? value.slice(value.indexOf('#')) : '#';
            element.setAttribute('href', hash);
            if (path !== item.path) element.setAttribute('data-nexshelf-page', String(destination));
          }
        } else if (['src', 'poster', 'background', 'href', 'xlink:href'].includes(key) && element.localName !== 'link') {
          const url = await resource(item.path, value);
          if (url) element.setAttribute(name, url);
          else element.removeAttribute(name);
        }
      }
    }
    const fixed = item.properties.split(/\s+/).includes('rendition:layout-pre-paginated') ||
      (defaultFixed && !item.properties.split(/\s+/).includes('rendition:layout-reflowable'));
    sizes.push(fixed || svgPage || doc.querySelector('meta[name="viewport"]') ? pageSize(doc) : undefined);
    const page = '<!doctype html>' + doc.documentElement.outerHTML;
    renderedSize += page.length;
    if (renderedSize > MAX_RENDERED_SIZE) throw new Error('The EPUB is too large to display in the browser.');
    pages.push(page);
  }

  return {
    pages, sizes,
    rtl: elements(opf, 'spine')[0]?.getAttribute('page-progression-direction') === 'rtl',
    fixedPageCount: sizes.every(Boolean) ? pages.length : undefined,
    title: elements(opf, 'title')[0]?.textContent?.trim(),
    author: elements(opf, 'creator')[0]?.textContent?.trim(),
  };
}
