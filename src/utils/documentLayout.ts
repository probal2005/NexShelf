import type { EpubPageSize } from './originalEpub';
import bengaliFont from '@fontsource-variable/noto-sans-bengali/files/noto-sans-bengali-bengali-wght-normal.woff2?inline';
import DOMPurify from 'dompurify';
import { marked } from 'marked';
import { decodeDocumentText, originalBytes, type OriginalDocument } from './documentSource';

export type DocumentLayout =
  | { kind: 'html' | 'source' | 'extract'; pages: string[] }
  | { kind: 'epub'; pages: string[]; rtl: boolean; sizes: (EpubPageSize | undefined)[] };

const escapeHtml = (text: string) => text.replace(/[&<>"]/g, char =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[char]!);

function sanitizedPage(html: string): string {
  const fragment = DOMPurify.sanitize(html, {
    USE_PROFILES: { html: true, svg: true },
    FORCE_BODY: true,
    RETURN_DOM_FRAGMENT: true,
    FORBID_TAGS: ['base', 'meta', 'link', 'form', 'input', 'button', 'iframe', 'object', 'embed', 'audio', 'video', 'animate', 'animateMotion', 'animateTransform', 'set', 'foreignObject'],
    FORBID_ATTR: ['xlink:href', 'srcset', 'action', 'formaction', 'background', 'target', 'autofocus'],
  });
  if (!fragment) return '';
  for (const element of fragment.querySelectorAll('[href]')) {
    const href = element.getAttribute('href');
    if (!(element instanceof HTMLAnchorElement && href?.startsWith('#'))) element.removeAttribute('href');
  }
  for (const element of fragment.querySelectorAll('[src]')) {
    if (!/^data:image\//i.test(element.getAttribute('src') ?? '')) element.removeAttribute('src');
  }
  const ids = new Set(Array.from(fragment.querySelectorAll('[id]'), element => element.id));
  for (const heading of fragment.querySelectorAll('h1,h2,h3,h4,h5,h6')) {
    if (heading.id) continue;
    const slug = (heading.textContent ?? '').trim().toLowerCase().replace(/[^\p{L}\p{M}\p{N}\s_-]/gu, '').replace(/\s+/g, '-');
    if (!slug) continue;
    let id = slug;
    for (let suffix = 1; ids.has(id); suffix++) id = `${slug}-${suffix}`;
    heading.id = id;
    ids.add(id);
  }
  const container = document.createElement('template');
  container.content.append(fragment);
  return container.innerHTML;
}

export function isolatedDocument(body: string): string {
  return `<!DOCTYPE html><html><head>
  <meta charset="utf-8">
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; font-src data:; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <style>
    @font-face { font-family: NexShelf Bengali; src: url('${bengaliFont}') format('woff2'); font-weight: 100 900; unicode-range: U+0980-09FF, U+200C-200D, U+25CC; }
    html { color-scheme: light; } body { margin: 0 auto; padding: clamp(12px, 4vw, 42px); max-width: 70rem; color: #19202c; background: #fffdf7; font: 17px/1.65 "NexShelf Bengali", system-ui, sans-serif; overflow-wrap: anywhere; }
    p:not([dir]), li:not([dir]), h1:not([dir]), h2:not([dir]), h3:not([dir]) { unicode-bidi: plaintext; }
    img { max-width: 100%; height: auto; } table { border-collapse: collapse; margin-block: 1em; }
    td, th { border: 1px solid #a8a29e; padding: .4em .7em; white-space: pre-wrap; vertical-align: top; }
    th { background: #eee8dc; text-align: start; } pre, code { font-family: "NexShelf Bengali", ui-monospace, monospace; } pre { white-space: pre; overflow: auto; tab-size: 4; }
    blockquote { border-inline-start: 3px solid #a8a29e; margin-inline-start: 0; padding-inline-start: 1rem; }
  </style></head><body dir="auto">${sanitizedPage(body)}</body></html>`;
}

export function readDelimited(raw: string, separator: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < raw.length; i++) {
    const char = raw[i];
    if (char === '"' && quoted && raw[i + 1] === '"') {
      cell += '"';
      i++;
    } else if (char === '"' && (quoted || cell === '')) {
      quoted = !quoted;
    } else if (!quoted && char === separator) {
      row.push(cell);
      cell = '';
    } else if (!quoted && (char === '\n' || char === '\r')) {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
      if (char === '\r' && raw[i + 1] === '\n') i++;
    } else {
      cell += char;
    }
  }
  if (cell || row.length || !rows.length) rows.push([...row, cell]);
  return rows;
}

function tablePages(source: string, separator: string): string[] {
  const rows = readDelimited(source, separator);
  const header = rows.shift()!;
  const rowHtml = (row: string[], tag: string) => `<tr>${row.map(cell => `<${tag} dir="auto">${escapeHtml(cell)}</${tag}>`).join('')}</tr>`;
  const pages: string[] = [];
  for (let index = 0; index < Math.max(1, rows.length); index += 100) {
    pages.push(`<table><thead>${rowHtml(header, 'th')}</thead><tbody>${rows.slice(index, index + 100).map(row => rowHtml(row, 'td')).join('')}</tbody></table>`);
  }
  return pages;
}

const xmlTags: Record<string, string> = {
  body: 'section', section: 'section', title: 'h2', subtitle: 'h3', h: 'h2', p: 'p',
  span: 'span', strong: 'strong', emphasis: 'em', 'line-break': 'br', tab: 'span',
  stanza: 'blockquote', v: 'div', poem: 'section', list: 'ul', 'list-item': 'li',
  table: 'table', 'table-row': 'tr', 'table-cell': 'td', a: 'span',
};

async function xmlBook(source: string, archive?: Awaited<ReturnType<typeof import('./documentParser').openDocumentArchive>>): Promise<string> {
  const xml = new DOMParser().parseFromString(source, 'application/xml');
  if (xml.querySelector('parsererror')) throw new Error('Invalid XML');
  const root = Array.from(xml.getElementsByTagNameNS('*', archive ? 'text' : 'body'))[0];
  if (!root) throw new Error('Document body missing');
  const assets = new Map<string, string>();
  const { bytesToBase64 } = await import('./documentSource');
  for (const image of Array.from(root.getElementsByTagNameNS('*', 'image')).slice(0, 300)) {
    const href = image.getAttributeNS('http://www.w3.org/1999/xlink', 'href');
    if (!href || assets.has(href)) continue;
    if (archive) {
      const extension = href.match(/\.(png|jpe?g|gif|webp)$/i)?.[1]?.toLowerCase();
      const bytes = extension && await archive.file(href.replace(/^\.\//, ''))?.read();
      if (bytes) assets.set(href, `data:image/${extension === 'jpg' ? 'jpeg' : extension};base64,${bytesToBase64(bytes)}`);
    } else {
      const binary = xml.getElementById(href.slice(1)) ??
        Array.from(xml.getElementsByTagNameNS('*', 'binary')).find(node => node.getAttribute('id') === href.slice(1));
      const type = binary?.getAttribute('content-type');
      if (type && /^image\/(png|jpeg|gif|webp)$/.test(type)) {
        assets.set(href, `data:${type};base64,${(binary?.textContent ?? '').replace(/\s+/g, '')}`);
      }
    }
  }
  const render = (node: Node, depth = 0): string => {
    if (depth > 100) return '';
    if (node.nodeType === Node.TEXT_NODE || node.nodeType === Node.CDATA_SECTION_NODE) return escapeHtml(node.textContent ?? '');
    if (!(node instanceof Element)) return '';
    const name = node.localName;
    if (name === 's') return '&nbsp;'.repeat(Math.min(100, Math.max(1, Number(node.getAttributeNS(node.namespaceURI, 'c')) || 1)));
    if (name === 'tab') return '&ensp;&ensp;';
    if (name === 'image') {
      const url = assets.get(node.getAttributeNS('http://www.w3.org/1999/xlink', 'href') ?? '');
      return url ? `<img src="${escapeHtml(url)}" alt="">` : '';
    }
    const inner = Array.from(node.childNodes).map(child => render(child, depth + 1)).join('');
    const tag = Object.hasOwn(xmlTags, name) ? xmlTags[name] : undefined;
    return tag === 'br' ? '<br>' : tag ? `<${tag}>${inner}</${tag}>` : inner;
  };
  return render(root);
}

export async function prepareDocumentLayout(document: OriginalDocument, extracted: string): Promise<DocumentLayout> {
  const bytes = originalBytes(document.base64);
  const format = document.format;
  try {
    if (format === '.epub') {
      const { openOriginalEpub } = await import('./originalEpub');
      const { pages, sizes, rtl } = await openOriginalEpub(bytes);
      return { kind: 'epub', pages, sizes, rtl };
    }
    if (format === '.docx') {
      const { openDocumentArchive } = await import('./documentParser');
      const archive = await openDocumentArchive(bytes);
      for (const name of Object.keys(archive.files)) await archive.file(name)?.read();
      const mammoth = await import('mammoth');
      const { value } = await mammoth.convertToHtml({ arrayBuffer: bytes.buffer }, { externalFileAccess: false });
      if (value) return { kind: 'html', pages: [value] };
    }
    if (format === '.odt') {
      const { openDocumentArchive } = await import('./documentParser');
      const archive = await openDocumentArchive(bytes);
      const xml = await archive.file('content.xml')?.text();
      if (xml) return { kind: 'html', pages: [await xmlBook(xml, archive)] };
    }
    if (format === '.rtf') {
      const { parseRtfText } = await import('./documentParser');
      const source = new TextDecoder('windows-1252').decode(bytes);
      if (source.trimStart().startsWith('{\\rtf')) {
        const html = parseRtfText(source, true);
        if (html) return { kind: 'html', pages: [html] };
      }
    }
    if (['.pages', '.doc', '.rtf', '.epub', '.odt', '.docx'].includes(format)) {
      return { kind: 'extract', pages: [extracted] };
    }
    const source = decodeDocumentText(bytes).slice(0, 4_000_000);
    if (/^\.(md|markdown|mdx)$/.test(format)) {
      const body = source.replace(/^---[ \t]*\r?\n[\s\S]*?\r?\n---[ \t]*\r?\n/, '');
      return { kind: 'html', pages: [await marked.parse(body)] };
    }
    if (/^\.(html|htm|xhtml)$/.test(format)) {
      const body = source.match(/<body\b[^>]*>([\s\S]*?)<\/body>/i)?.[1] ?? source;
      const head = source.match(/<head\b[^>]*>([\s\S]*?)<\/head>/i)?.[1] ?? '';
      const styles = head.match(/<style\b[^>]*>[\s\S]*?<\/style>/gi)?.join('') ?? '';
      return { kind: 'html', pages: [styles + body] };
    }
    if (format === '.fb2') return { kind: 'html', pages: [await xmlBook(source)] };
    if ((format === '.csv' || format === '.tsv') && source.length <= 1_000_000) {
      return { kind: 'html', pages: tablePages(source, format === '.csv' ? ',' : '\t') };
    }
    return { kind: 'source', pages: [source] };
  } catch {
    return { kind: 'extract', pages: [format === '.epub' ? '' : extracted] };
  }
}
