import { bytesToBase64, decodeDocumentText } from './documentSource';
import JSZip from 'jszip';

const MAX_ARCHIVE_BYTES = 24 * 1024 * 1024;
const MAX_ARCHIVE_ENTRIES = 2500;
const MAX_PDF_PAGES = 800;
const MAX_EXTRACTED_CHARS = 4_000_000;

export async function openDocumentArchive(bytes: Uint8Array) {
  const zip = await JSZip.loadAsync(bytes);
  if (Object.keys(zip.files).length > MAX_ARCHIVE_ENTRIES) {
    throw new Error('This archive contains too many files.');
  }
  let remaining = MAX_ARCHIVE_BYTES;
  return {
    files: zip.files,
    file(name: string) {
      const entry = zip.file(name);
      if (!entry) return null;
      return {
        read: (): Promise<Uint8Array> => new Promise((resolve, reject) => {
          const readable = entry as typeof entry & {
            internalStream(type: 'uint8array'): JSZip.JSZipStreamHelper<Uint8Array>;
          };
          const stream = readable.internalStream('uint8array');
          const chunks: Uint8Array[] = [];
          let size = 0;
          stream.on('data', chunk => {
            if (chunk.length > remaining) {
              stream.pause();
              reject(new Error('This document exceeds the 24 MB expanded archive limit.'));
              return;
            }
            remaining -= chunk.length;
            size += chunk.length;
            chunks.push(chunk);
          });
          stream.on('error', reject);
          stream.on('end', () => {
            const output = new Uint8Array(size);
            let offset = 0;
            for (const chunk of chunks) {
              output.set(chunk, offset);
              offset += chunk.length;
            }
            resolve(output);
          });
          stream.resume();
        }),
        async text() {
          return new TextDecoder().decode(await this.read());
        },
      };
    },
  };
}

export interface ParsedBookDocument {
  text: string;
  detectedFormat: string;
  suggestedTitle?: string;
  suggestedAuthor?: string;
}

export { PRIMARY_BOOK_FORMATS, ADDITIONAL_BOOK_FORMATS, SUPPORTED_UPLOAD_EXTENSIONS, UPLOAD_FILE_ACCEPT } from './documentFormats';

let configuredPdfWorkerSrc: string | null = null;

export function setPdfWorkerSrc(src: string): void {
  configuredPdfWorkerSrc = src;
}

export function getFileExtension(filename: string): string {
  const clean = filename.trim().toLowerCase();
  const lastDot = clean.lastIndexOf('.');
  if (lastDot <= 0 || lastDot === clean.length - 1) return '';
  return clean.slice(lastDot);
}

export function normalizeExtractedText(raw: string): string {
  return raw
    .replace(/^\uFEFF/, '')
    .replace(/\r\n?/g, '\n')
    .replace(/\u0000/g, '')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function decodeHtmlEntities(input: string): string {
  const named: Record<string, string> = {
    amp: '&',
    lt: '<',
    gt: '>',
    quot: '"',
    apos: "'",
    nbsp: ' ',
    mdash: '—',
    ndash: '–',
    hellip: '…',
    lsquo: '‘',
    rsquo: '’',
    ldquo: '“',
    rdquo: '”',
    copy: '©',
    reg: '®',
  };

  return input
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => {
      const code = Number.parseInt(hex, 16);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : '';
    })
    .replace(/&#(\d+);/g, (_, dec) => {
      const code = Number.parseInt(dec, 10);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : '';
    })
    .replace(/&([a-zA-Z]+);/g, (match, name) => {
      const lower = name.toLowerCase();
      return Object.prototype.hasOwnProperty.call(named, lower) ? named[lower] : match;
    });
}

export function parseMarkdownText(raw: string): {
  text: string;
  suggestedTitle?: string;
  suggestedAuthor?: string;
} {
  let body = raw.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  let suggestedTitle: string | undefined;
  let suggestedAuthor: string | undefined;

  // Strip YAML frontmatter if present while harvesting title/author
  const fmMatch = body.match(/^---\s*\n([\s\S]*?)\n---\s*\n?/);
  if (fmMatch) {
    const fm = fmMatch[1];
    const titleMatch = fm.match(/^title:\s*["']?(.+?)["']?\s*$/im);
    const authorMatch = fm.match(/^author:\s*["']?(.+?)["']?\s*$/im);
    if (titleMatch) suggestedTitle = titleMatch[1].trim();
    if (authorMatch) suggestedAuthor = authorMatch[1].trim();
    body = body.slice(fmMatch[0].length);
  }

  // Fallback heading title from first H1
  if (!suggestedTitle) {
    const h1 = body.match(/^#\s+(.+)$/m);
    if (h1) {
      suggestedTitle = h1[1].replace(/[*_`]/g, '').trim();
    }
  }

  const cleaned = body
    .replace(/```[^\n]*\n([\s\S]*?)```/g, '$1')
    .replace(/!\[([^\]]*)\]\([^)]+\)/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/^>\s?/gm, '')
    .replace(/(\*\*|__)(.*?)\1/g, '$2')
    .replace(/(\*|_)(.*?)\1/g, '$2')
    .replace(/`([^`]+)`/g, '$1');

  return {
    text: normalizeExtractedText(cleaned),
    suggestedTitle,
    suggestedAuthor,
  };
}

export function parseCsvText(raw: string, delimiter?: string): string {
  const input = normalizeExtractedText(raw);
  if (!input) return '';

  const sep =
    delimiter ||
    (input.split('\n')[0]?.includes('\t') && !input.split('\n')[0]?.includes(',')
      ? '\t'
      : ',');

  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < input.length; i += 1) {
    const ch = input[i];
    const next = input[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        cell += '"';
        i += 1;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cell += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === sep) {
      row.push(cell.trim());
      cell = '';
    } else if (ch === '\n') {
      row.push(cell.trim());
      if (row.some((v) => v.length > 0)) {
        rows.push(row);
      }
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }

  row.push(cell.trim());
  if (row.some((v) => v.length > 0)) {
    rows.push(row);
  }

  if (rows.length === 0) return '';
  if (rows.length === 1) return rows[0].join(' · ');

  const headers = rows[0];
  const entries = rows.slice(1).map((cols, idx) => {
    const pairs = cols
      .map((val, colIdx) => {
        if (!val) return null;
        const header = headers[colIdx] || `Column ${colIdx + 1}`;
        return `${header}: ${val}`;
      })
      .filter((v): v is string => Boolean(v));
    return `Entry ${idx + 1}\n${pairs.join('\n')}`;
  });

  return normalizeExtractedText(entries.join('\n\n'));
}

export function parseHtmlText(raw: string): {
  text: string;
  suggestedTitle?: string;
  suggestedAuthor?: string;
} {
  const titleMatch = raw.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const authorMatch =
    raw.match(/<meta[^>]+name=["']author["'][^>]+content=["']([^"']+)["']/i) ||
    raw.match(/<meta[^>]+content=["']([^"']+)["'][^>]+name=["']author["']/i);

  const suggestedTitle = titleMatch
    ? decodeHtmlEntities(titleMatch[1].replace(/<[^>]+>/g, '').trim())
    : undefined;
  const suggestedAuthor = authorMatch
    ? decodeHtmlEntities(authorMatch[1].trim())
    : undefined;

  const bodyMatch = raw.match(/<body[^>]*>([\s\S]*?)<\/body>/i);
  let html = bodyMatch ? bodyMatch[1] : raw;

  html = html
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<(script|style|noscript|svg|head)[^>]*>[\s\S]*?<\/\1>/gi, '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<h([1-6])[^>]*>([\s\S]*?)<\/h\1>/gi, (_, _lvl, inner) => {
      const clean = decodeHtmlEntities(inner.replace(/<[^>]+>/g, ' ').trim());
      return clean ? `\n\n# ${clean}\n\n` : '\n\n';
    })
    .replace(/<\/(p|div|section|article|blockquote|li|tr|dd|dt)>/gi, '\n\n')
    .replace(/<li[^>]*>/gi, '• ')
    .replace(/<td[^>]*>/gi, ' ')
    .replace(/<[^>]+>/g, '');

  return {
    text: normalizeExtractedText(decodeHtmlEntities(html)),
    suggestedTitle: suggestedTitle || undefined,
    suggestedAuthor: suggestedAuthor || undefined,
  };
}

export function parseXmlText(raw: string): {
  text: string;
  suggestedTitle?: string;
  suggestedAuthor?: string;
} {
  const titleMatch =
    raw.match(/<book-title[^>]*>([\s\S]*?)<\/book-title>/i) ||
    raw.match(/<dc:title[^>]*>([\s\S]*?)<\/dc:title>/i) ||
    raw.match(/<title[^>]*>([\s\S]*?)<\/title>/i);

  const firstName = raw.match(/<first-name[^>]*>([\s\S]*?)<\/first-name>/i)?.[1]?.trim();
  const lastName = raw.match(/<last-name[^>]*>([\s\S]*?)<\/last-name>/i)?.[1]?.trim();
  const dcCreator =
    raw.match(/<dc:creator[^>]*>([\s\S]*?)<\/dc:creator>/i)?.[1]?.trim() ||
    raw.match(/<author[^>]*>([^<]+)<\/author>/i)?.[1]?.trim();

  const suggestedAuthor =
    firstName || lastName
      ? [firstName, lastName].filter(Boolean).join(' ')
      : dcCreator
        ? decodeHtmlEntities(dcCreator)
        : undefined;

  const suggestedTitle = titleMatch
    ? decodeHtmlEntities(titleMatch[1].replace(/<[^>]+>/g, '').trim())
    : undefined;

  const stripped = raw
    .replace(/<\?xml[\s\S]*?\?>/gi, '')
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<binary[^>]*>[\s\S]*?<\/binary>/gi, '')
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/<title[^>]*>([\s\S]*?)<\/title>/gi, (_, inner) => {
      const clean = decodeHtmlEntities(inner.replace(/<[^>]+>/g, ' ').trim());
      return clean ? `\n\n# ${clean}\n\n` : '\n\n';
    })
    .replace(/<\/(p|section|para|item|row|entry|verse|stanza|subtitle|v)>/gi, '\n\n')
    .replace(/<[^>]+>/g, ' ');

  return {
    text: normalizeExtractedText(decodeHtmlEntities(stripped)),
    suggestedTitle: suggestedTitle || undefined,
    suggestedAuthor: suggestedAuthor || undefined,
  };
}

function flattenJsonToProse(value: unknown, depth = 0): string[] {
  if (value === null || value === undefined) return [];
  if (typeof value === 'string') return [value.trim()];
  if (typeof value === 'number' || typeof value === 'boolean') return [String(value)];

  if (Array.isArray(value)) {
    return value.flatMap((item, idx) => {
      if (typeof item === 'object' && item !== null) {
        const inner = flattenJsonToProse(item, depth + 1);
        return depth === 0 && inner.length > 0
          ? [`Entry ${idx + 1}`, ...inner, '']
          : inner;
      }
      return flattenJsonToProse(item, depth + 1);
    });
  }

  if (typeof value === 'object') {
    const obj = value as Record<string, unknown>;
    const lines: string[] = [];
    for (const [k, v] of Object.entries(obj)) {
      if (v === null || v === undefined) continue;
      if (typeof v === 'string' && v.length > 60) {
        lines.push(`${k}\n${v.trim()}\n`);
      } else if (typeof v === 'object') {
        const nested = flattenJsonToProse(v, depth + 1);
        if (nested.length > 0) {
          lines.push(`${k}:`, ...nested);
        }
      } else {
        lines.push(`${k}: ${String(v)}`);
      }
    }
    return lines;
  }

  return [];
}

export function parseJsonText(raw: string): {
  text: string;
  suggestedTitle?: string;
  suggestedAuthor?: string;
} {
  try {
    const parsed: unknown = JSON.parse(raw);
    let suggestedTitle: string | undefined;
    let suggestedAuthor: string | undefined;

    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      const rec = parsed as Record<string, unknown>;
      if (typeof rec.title === 'string') suggestedTitle = rec.title.trim();
      if (typeof rec.author === 'string') suggestedAuthor = rec.author.trim();

      if (typeof rec.content === 'string' && rec.content.trim().length > 20) {
        return {
          text: normalizeExtractedText(rec.content),
          suggestedTitle,
          suggestedAuthor,
        };
      }
      if (typeof rec.text === 'string' && rec.text.trim().length > 20) {
        return {
          text: normalizeExtractedText(rec.text),
          suggestedTitle,
          suggestedAuthor,
        };
      }
    }

    const lines = flattenJsonToProse(parsed);
    const formatted = normalizeExtractedText(lines.join('\n'));
    return {
      text: formatted || normalizeExtractedText(JSON.stringify(parsed, null, 2)),
      suggestedTitle,
      suggestedAuthor,
    };
  } catch {
    return { text: normalizeExtractedText(raw) };
  }
}

export function parseLatexText(raw: string): {
  text: string;
  suggestedTitle?: string;
  suggestedAuthor?: string;
} {
  const normalized = raw.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');

  const titleMatch = normalized.match(/\\title(?:\[[^\]]*\])?\{([^}]*)\}/);
  const authorMatch = normalized.match(/\\author(?:\[[^\]]*\])?\{([^}]*)\}/);
  const suggestedTitle = titleMatch?.[1]?.replace(/\\[a-zA-Z]+\s*/g, '').trim();
  const suggestedAuthor = authorMatch?.[1]
    ?.replace(/\\and/g, ', ')
    .replace(/\\[a-zA-Z]+\s*/g, '')
    .trim();

  // Strip unescaped % comments
  const noComments = normalized.replace(/(^|[^\\])%.*$/gm, '$1');

  // Prefer body between \begin{document} and \end{document} if present
  const docMatch = noComments.match(/\\begin\{document\}([\s\S]*?)\\end\{document\}/);
  let body = docMatch ? docMatch[1] : noComments;

  body = body
    .replace(/\\(documentclass|usepackage|geometry|hypersetup|bibliographystyle|pagestyle)(?:\[[^\]]*\])?\{[^}]*\}/g, '')
    .replace(/\\(maketitle|tableofcontents|newpage|clearpage|pagebreak|noindent)\b/g, '\n')
    .replace(/\\chapter\*?\{([^}]*)\}/g, '\n\n# $1\n\n')
    .replace(/\\(?:sub)*section\*?\{([^}]*)\}/g, '\n\n# $1\n\n')
    .replace(/\\(?:textbf|textit|emph|underline|texttt|textsc|textrm)\{([^}]*)\}/g, '$1')
    .replace(/\\item\b\s*/g, '\n• ')
    .replace(/\\begin\{[^}]*\}(?:\[[^\]]*\])?/g, '\n')
    .replace(/\\end\{[^}]*\}/g, '\n')
    .replace(/\\\\/g, '\n')
    .replace(/\\%/g, '%')
    .replace(/\\&/g, '&')
    .replace(/\\_/g, '_')
    .replace(/\\\$/g, '$')
    .replace(/\\[a-zA-Z]+\*?(?:\[[^\]]*\])?(?:\{([^}]*)\})?/g, (_, inner) =>
      inner ? ` ${inner} ` : ' '
    )
    .replace(/[{}]/g, '');

  return {
    text: normalizeExtractedText(body),
    suggestedTitle: suggestedTitle || undefined,
    suggestedAuthor: suggestedAuthor || undefined,
  };
}

export function parseRtfText(raw: string, asHtml = false): string {
  const skipDestinations = new Set([
    'fonttbl',
    'colortbl',
    'stylesheet',
    'info',
    'pict',
    'object',
    'header',
    'footer',
    'headerl',
    'headerr',
    'headerf',
    'footerl',
    'footerr',
    'footerf',
    'listtable',
    'listoverridetable',
    'revtbl',
    'rsidtbl',
    'generator',
    'xmlnstbl',
  ]);

  const base = { uc: 1, skip: false, bold: false, italic: false, underline: false, align: 'start' };
  const stack = [base];
  const html: string[] = [];
  let run = '';
  let paragraph = '';
  let encoding = new TextDecoder('windows-1252');
  let out = '';
  let skipChars = 0;

  const current = () => stack[stack.length - 1];
  const flushRun = () => {
    if (!asHtml || !run) return;
    const { bold, italic, underline } = current();
    let escaped = run.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    if (bold) escaped = `<strong>${escaped}</strong>`;
    if (italic) escaped = `<em>${escaped}</em>`;
    if (underline) escaped = `<u>${escaped}</u>`;
    paragraph += escaped;
    run = '';
  };
  const finishParagraph = () => {
    flushRun();
    if (!asHtml) return;
    html.push(`<p dir="auto" style="white-space:pre-wrap;text-align:${current().align}">${paragraph || '<br>'}</p>`);
    paragraph = '';
  };
  const append = (text: string) => {
    if (asHtml) run += text;
    else out += text;
  };

  for (let i = 0; i < raw.length; i += 1) {
    const ch = raw[i];

    if (ch === '{') {
      const prev = current();
      flushRun();
      stack.push({ ...prev });
      continue;
    }
    if (ch === '}') {
      flushRun();
      if (stack.length > 1) stack.pop();
      continue;
    }

    if (ch === '\r' || ch === '\n') {
      continue;
    }

    if (ch === '\\') {
      const next = raw[i + 1];
      if (!next) break;

      if (next === '\\' || next === '{' || next === '}') {
        i += 1;
        if (!current().skip) {
          if (skipChars > 0) skipChars -= 1;
          else append(next);
        }
        continue;
      }

      if (next === '*') {
        i += 1;
        current().skip = true;
        continue;
      }

      if (next === '~') {
        i += 1;
        if (!current().skip) append(' ');
        continue;
      }

      if (next === '-' || next === '_') {
        i += 1;
        if (!current().skip && next === '_') append('-');
        continue;
      }

      if (next === "'") {
        const hex = raw.slice(i + 2, i + 4);
        if (/^[0-9a-fA-F]{2}$/.test(hex)) {
          i += 3;
          if (!current().skip) {
            if (skipChars > 0) {
              skipChars -= 1;
            } else {
              const code = Number.parseInt(hex, 16);
              append(encoding.decode(Uint8Array.of(code)));
            }
          }
          continue;
        }
      }

      const ctrlMatch = raw.slice(i + 1).match(/^([a-zA-Z]+)(-?\d+)?[ ]?/);
      if (ctrlMatch) {
        const word = ctrlMatch[1];
        const param = ctrlMatch[2] ? Number.parseInt(ctrlMatch[2], 10) : null;
        i += ctrlMatch[0].length;

        if (skipDestinations.has(word)) {
          current().skip = true;
          continue;
        }
        if (word === 'bin' && param !== null) {
          i += Math.max(0, param);
          continue;
        }
        if (word === 'ansicpg' && param !== null) {
          try { encoding = new TextDecoder(param === 65001 ? 'utf-8' : `windows-${param}`); }
          catch { /* Use the current code page when the browser lacks the requested one. */ }
          continue;
        }
        if (word === 'uc' && param !== null) {
          current().uc = Math.max(0, param);
          continue;
        }
        if (word === 'u' && param !== null) {
          if (!current().skip) {
            const code = param < 0 ? param + 65536 : param;
            if (code >= 0 && code <= 65535) append(String.fromCharCode(code));
            skipChars = current().uc;
          }
          continue;
        }

        if (!current().skip) {
          if (word === 'par' || word === 'line') {
            if (!asHtml) append('\n\n');
            else if (word === 'par') finishParagraph();
            else { flushRun(); paragraph += '<br>'; }
          } else if (word === 'tab') {
            append(asHtml ? '\t' : ' ');
          } else if (asHtml && (word === 'b' || word === 'i' || word === 'ul' || word === 'ulnone' || word === 'plain')) {
            flushRun();
            const state = current();
            if (word === 'plain') Object.assign(state, { bold: false, italic: false, underline: false });
            else if (word === 'b') state.bold = param !== 0;
            else if (word === 'i') state.italic = param !== 0;
            else state.underline = word === 'ul' && param !== 0;
          } else if (asHtml && ['ql', 'qr', 'qc', 'qj', 'pard'].includes(word)) {
            current().align = word === 'qr' ? 'right' : word === 'qc' ? 'center' : word === 'qj' ? 'justify' : 'start';
          } else if (word === 'emdash') {
            append('—');
          } else if (word === 'endash') {
            append('–');
          } else if (word === 'lquote') {
            append('‘');
          } else if (word === 'rquote') {
            append('’');
          } else if (word === 'ldblquote') {
            append('“');
          } else if (word === 'rdblquote') {
            append('”');
          }
        }
        continue;
      }

      continue;
    }

    if (!current().skip) {
      if (skipChars > 0) {
        skipChars -= 1;
      } else {
        append(ch);
      }
    }
  }

  if (asHtml && (run || paragraph)) finishParagraph();
  return asHtml ? html.join('') : normalizeExtractedText(out);
}

const OLE_METADATA_NOISE =
  /^(Root Entry|WordDocument|1Table|0Table|SummaryInformation|DocumentSummaryInformation|CompObj|Data|ObjectPool|Microsoft Word|Normal\.dotm?|Times New Roman|Calibri|Cambria|Arial|Helvetica)$/i;

function extractPrintableRuns(bytes: Uint8Array, minLen = 6): string[] {
  const runs: string[] = [];
  let current = '';

  for (let i = 0; i < bytes.length; i += 1) {
    const b = bytes[i];
    const isPrintable = b === 9 || b === 10 || b === 13 || (b >= 32 && b <= 126);
    if (isPrintable) {
      current += b === 13 ? '\n' : String.fromCharCode(b);
    } else {
      const trimmed = current.trim();
      if (
        trimmed.length >= minLen &&
        /[a-zA-Z]{2,}/.test(trimmed) &&
        !OLE_METADATA_NOISE.test(trimmed)
      ) {
        runs.push(trimmed);
      }
      current = '';
    }
  }

  const tail = current.trim();
  if (
    tail.length >= minLen &&
    /[a-zA-Z]{2,}/.test(tail) &&
    !OLE_METADATA_NOISE.test(tail)
  ) {
    runs.push(tail);
  }
  return runs;
}

function extractUtf16LeRuns(bytes: Uint8Array, minChars = 8): string[] {
  const runs: string[] = [];
  let current = '';

  for (let i = 0; i + 1 < bytes.length; i += 2) {
    const lo = bytes[i];
    const hi = bytes[i + 1];
    const code = lo | (hi << 8);
    const isValid =
      code === 9 ||
      code === 10 ||
      code === 13 ||
      (code >= 32 && code <= 126) ||
      (code >= 0x00a0 && code <= 0x024f) ||
      (code >= 0x2010 && code <= 0x2026);

    if (isValid) {
      current += code === 13 ? '\n' : String.fromCharCode(code);
    } else {
      const trimmed = current.trim();
      if (
        trimmed.length >= minChars &&
        /[a-zA-Z]{3,}/.test(trimmed) &&
        !OLE_METADATA_NOISE.test(trimmed)
      ) {
        runs.push(trimmed);
      }
      current = '';
    }
  }

  const tail = current.trim();
  if (
    tail.length >= minChars &&
    /[a-zA-Z]{3,}/.test(tail) &&
    !OLE_METADATA_NOISE.test(tail)
  ) {
    runs.push(tail);
  }
  return runs;
}

export function parseDocBytes(bytes: Uint8Array): {
  text: string;
  suggestedTitle?: string;
  suggestedAuthor?: string;
} {
  // Check if .doc actually contains RTF, HTML, XML, or plain UTF-8 text
  const probe = new TextDecoder('utf-8', { fatal: false }).decode(bytes.subarray(0, 512)).trimStart();
  if (probe.startsWith('{\\rtf')) {
    return { text: parseRtfText(new TextDecoder('latin1').decode(bytes)) };
  }
  if (/^(<!doctype\s+html|<html|<body)/i.test(probe)) {
    return parseHtmlText(decodeDocumentText(bytes));
  }
  if (probe.startsWith('<?xml')) {
    return parseXmlText(decodeDocumentText(bytes));
  }

  // OLE2 Compound Binary (.doc): starts with D0 CF 11 E0 A1 B1 1A E1
  const isOle2 =
    bytes.length >= 8 &&
    bytes[0] === 0xd0 &&
    bytes[1] === 0xcf &&
    bytes[2] === 0x11 &&
    bytes[3] === 0xe0;

  if (!isOle2) {
    // Plain text masquerading as .doc
    const utf8 = normalizeExtractedText(
      decodeDocumentText(bytes)
    );
    if (utf8 && !/[\x01-\x08\x0E-\x1F]/.test(utf8.slice(0, 200))) {
      return { text: utf8 };
    }
  }

  const utf16Runs = extractUtf16LeRuns(bytes, 12);
  const asciiRuns = extractPrintableRuns(bytes, 10);

  // Deduplicate runs while preserving long prose
  const seen = new Set<string>();
  const combined: string[] = [];
  for (const run of [...asciiRuns, ...utf16Runs]) {
    const clean = run.replace(/\s+/g, ' ').trim();
    if (clean.length < 10) continue;
    if (/^[A-Za-z0-9_./\\-]{1,18}$/.test(clean) && !clean.includes(' ')) continue;
    if (!seen.has(clean)) {
      seen.add(clean);
      combined.push(clean);
    }
  }

  return {
    text: normalizeExtractedText(combined.join('\n\n')),
  };
}

export async function parseDocxBytes(bytes: Uint8Array): Promise<{
  text: string;
  suggestedTitle?: string;
  suggestedAuthor?: string;
}> {
  const zip = await openDocumentArchive(bytes);
  const docFile = zip.file('word/document.xml');
  if (!docFile) {
    throw new Error('Missing word/document.xml inside .docx archive');
  }

  let suggestedTitle: string | undefined;
  let suggestedAuthor: string | undefined;
  const coreXml = await zip.file('docProps/core.xml')?.text();
  if (coreXml) {
    const t = coreXml.match(/<dc:title[^>]*>([\s\S]*?)<\/dc:title>/i)?.[1]?.trim();
    const a = coreXml.match(/<dc:creator[^>]*>([\s\S]*?)<\/dc:creator>/i)?.[1]?.trim();
    if (t) suggestedTitle = decodeHtmlEntities(t);
    if (a) suggestedAuthor = decodeHtmlEntities(a);
  }

  const xml = await docFile.text();
  const paragraphs: string[] = [];
  const pMatches = xml.match(/<w:p\b[\s\S]*?<\/w:p>/g) || [];

  for (const pXml of pMatches) {
    const isHeading = /<w:pStyle[^>]+w:val=["']Heading\d+["']/i.test(pXml);
    const tokenized = pXml
      .replace(/<w:tab\b[^>]*\/>/g, ' ')
      .replace(/<w:br\b[^>]*\/>/g, '\n');

    const textParts: string[] = [];
    const tRegex = /<w:t\b[^>]*>([\s\S]*?)<\/w:t>/g;
    let m: RegExpExecArray | null = tRegex.exec(tokenized);
    while (m) {
      textParts.push(decodeHtmlEntities(m[1]));
      m = tRegex.exec(tokenized);
    }

    const line = textParts.join('').trim();
    if (line) {
      paragraphs.push(isHeading ? `# ${line}` : line);
    }
  }

  return {
    text: normalizeExtractedText(paragraphs.join('\n\n')),
    suggestedTitle,
    suggestedAuthor,
  };
}

export async function parseOdtBytes(bytes: Uint8Array): Promise<{
  text: string;
  suggestedTitle?: string;
  suggestedAuthor?: string;
}> {
  const zip = await openDocumentArchive(bytes);
  const contentFile = zip.file('content.xml');
  if (!contentFile) {
    throw new Error('Missing content.xml inside .odt archive');
  }

  let suggestedTitle: string | undefined;
  let suggestedAuthor: string | undefined;
  const metaXml = await zip.file('meta.xml')?.text();
  if (metaXml) {
    const t = metaXml.match(/<dc:title[^>]*>([\s\S]*?)<\/dc:title>/i)?.[1]?.trim();
    const a =
      metaXml.match(/<dc:creator[^>]*>([\s\S]*?)<\/dc:creator>/i)?.[1]?.trim() ||
      metaXml.match(/<meta:initial-creator[^>]*>([\s\S]*?)<\/meta:initial-creator>/i)?.[1]?.trim();
    if (t) suggestedTitle = decodeHtmlEntities(t);
    if (a) suggestedAuthor = decodeHtmlEntities(a);
  }

  const contentXml = await contentFile.text();
  const cleaned = contentXml
    .replace(/<text:s\b[^>]*\/>/g, ' ')
    .replace(/<text:tab\b[^>]*\/>/g, ' ')
    .replace(/<text:line-break\b[^>]*\/>/g, '\n')
    .replace(/<text:h\b[^>]*>([\s\S]*?)<\/text:h>/gi, (_, inner) => {
      const heading = decodeHtmlEntities(inner.replace(/<[^>]+>/g, '').trim());
      return heading ? `\n\n# ${heading}\n\n` : '\n\n';
    })
    .replace(/<\/text:p>/gi, '\n\n')
    .replace(/<[^>]+>/g, '');

  return {
    text: normalizeExtractedText(decodeHtmlEntities(cleaned)),
    suggestedTitle,
    suggestedAuthor,
  };
}

function resolveRelativePath(baseDir: string, rel: string): string {
  const combined = baseDir ? `${baseDir}/${rel}` : rel;
  const segments = combined.split('/');
  const resolved: string[] = [];
  for (const seg of segments) {
    if (!seg || seg === '.') continue;
    if (seg === '..') resolved.pop();
    else resolved.push(seg);
  }
  return resolved.join('/');
}

export async function parseEpubBytes(bytes: Uint8Array, includeLayout = false): Promise<{
  chapters?: string[];
  text: string;
  suggestedTitle?: string;
  suggestedAuthor?: string;
}> {
  const zip = await openDocumentArchive(bytes);

  let suggestedTitle: string | undefined;
  let suggestedAuthor: string | undefined;
  const chapterPaths: string[] = [];

  const containerXml = await zip.file('META-INF/container.xml')?.text();
  const rootPathMatch = containerXml?.match(/full-path=["']([^"']+)["']/i);
  const opfPath = rootPathMatch?.[1];

  if (opfPath && zip.file(opfPath)) {
    const opfXml = await zip.file(opfPath)!.text();
    const opfDir = opfPath.includes('/') ? opfPath.slice(0, opfPath.lastIndexOf('/')) : '';

    const t = opfXml.match(/<dc:title[^>]*>([\s\S]*?)<\/dc:title>/i)?.[1]?.trim();
    const a = opfXml.match(/<dc:creator[^>]*>([\s\S]*?)<\/dc:creator>/i)?.[1]?.trim();
    if (t) suggestedTitle = decodeHtmlEntities(t.replace(/<[^>]+>/g, ''));
    if (a) suggestedAuthor = decodeHtmlEntities(a.replace(/<[^>]+>/g, ''));

    const manifestMap = new Map<string, string>();
    const itemRegex = /<item\b([^>]+)\/?>/gi;
    let itemMatch: RegExpExecArray | null = itemRegex.exec(opfXml);
    while (itemMatch) {
      const attrs = itemMatch[1];
      const id = attrs.match(/\bid=["']([^"']+)["']/i)?.[1];
      const href = attrs.match(/\bhref=["']([^"']+)["']/i)?.[1];
      if (id && href) {
        manifestMap.set(id, decodeURIComponent(href));
      }
      itemMatch = itemRegex.exec(opfXml);
    }

    const spineRegex = /<itemref\b[^>]+idref=["']([^"']+)["'][^>]*\/?>/gi;
    let spineMatch: RegExpExecArray | null = spineRegex.exec(opfXml);
    while (spineMatch) {
      const href = manifestMap.get(spineMatch[1]);
      if (href) {
        chapterPaths.push(resolveRelativePath(opfDir, href));
      }
      spineMatch = spineRegex.exec(opfXml);
    }
  }

  if (chapterPaths.length === 0) {
    const fallbackFiles = Object.keys(zip.files)
      .filter((name) => /\.(xhtml|html|htm)$/i.test(name) && !zip.files[name].dir)
      .sort();
    chapterPaths.push(...fallbackFiles);
  }

  const chapterTexts: string[] = [];
  const chapters: string[] = [];
  const images = new Map<string, string>();
  let layoutSize = 0;
  const stylesheets = new Map<string, string>();
  for (const path of chapterPaths) {
    const file = zip.file(path);
    if (!file) continue;
    const html = await file.text();
    if (includeLayout) {
      const directory = path.slice(0, Math.max(0, path.lastIndexOf('/')));
      const body = html.match(/<body\b[^>]*>([\s\S]*?)<\/body>/i)?.[1] ?? html;
      const head = html.match(/<head\b[^>]*>([\s\S]*?)<\/head>/i)?.[1] ?? '';
      const styles: string[] = head.match(/<style\b[^>]*>[\s\S]*?<\/style>/gi) ?? [];
      for (const [tag] of head.matchAll(/<link\b[^>]*>/gi)) {
        if (!/\brel=["']stylesheet["']/i.test(tag)) continue;
        const href = tag.match(/\bhref=["']([^"']+)["']/i)?.[1];
        if (!href) continue;
        let asset: string;
        try { asset = resolveRelativePath(directory, decodeURIComponent(href)); }
        catch { continue; }
        if (!stylesheets.has(asset)) {
          const css = await zip.file(asset)?.text();
          if (css === undefined) continue;
          stylesheets.set(asset, `<style>${css.replace(/<(?=\/style)/gi, '\\3c ')}</style>`);
        }
        styles.push(stylesheets.get(asset)!);
      }
      const replacements = new Map<string, string>();
      for (const match of body.matchAll(/<img\b[^>]*\bsrc=["']([^"']+)["'][^>]*>/gi)) {
        const source = match[1];
        let asset: string;
        try { asset = resolveRelativePath(directory, decodeURIComponent(source)); }
        catch { continue; }
        const extension = asset.match(/\.(png|jpe?g|gif|webp|avif)$/i)?.[1]?.toLowerCase();
        if (!extension) continue;
        if (!images.has(asset)) {
          const image = await zip.file(asset)?.read();
          if (!image || images.size >= 300) continue;
          images.set(asset, `data:image/${extension === 'jpg' ? 'jpeg' : extension};base64,${bytesToBase64(image)}`);
        }
        replacements.set(match[0], match[0].replace(source, images.get(asset)!));
      }
      const chapter = styles.join('') + body.replace(/<img\b[^>]*>/gi, tag => replacements.get(tag) ?? tag);
      layoutSize += chapter.length;
      if (layoutSize > MAX_ARCHIVE_BYTES) throw new Error('EPUB rendering exceeds the preview limit.');
      chapters.push(chapter);
    }
    const parsed = parseHtmlText(html);
    if (parsed.text.trim().length > 0) {
      chapterTexts.push(parsed.text);
    }
  }

  return {
    ...(includeLayout ? { chapters } : {}),
    text: normalizeExtractedText(chapterTexts.join('\n\n')),
    suggestedTitle,
    suggestedAuthor,
  };
}

export async function extractPdfBytes(bytes: Uint8Array): Promise<{
  text: string;
  suggestedTitle?: string;
  suggestedAuthor?: string;
}> {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  if (configuredPdfWorkerSrc) {
    pdfjs.GlobalWorkerOptions.workerSrc = configuredPdfWorkerSrc;
  }

  const loadingTask = pdfjs.getDocument({
    data: new Uint8Array(bytes),
    useSystemFonts: true,
    verbosity: 0,
  });

  try {
    const pdfDoc = await loadingTask.promise;
    if (pdfDoc.numPages > MAX_PDF_PAGES) throw new Error('PDFs must contain 800 pages or fewer.');
    let suggestedTitle: string | undefined;
    let suggestedAuthor: string | undefined;

    try {
      const meta = await pdfDoc.getMetadata();
      const info = (meta?.info || {}) as Record<string, unknown>;
      if (typeof info.Title === 'string' && info.Title.trim()) {
        suggestedTitle = info.Title.trim();
      }
      if (typeof info.Author === 'string' && info.Author.trim()) {
        suggestedAuthor = info.Author.trim();
      }
    } catch {
      // Metadata optional
    }

    const pageTexts: string[] = [];
    let extractedChars = 0;
    for (let pageNum = 1; pageNum <= pdfDoc.numPages; pageNum += 1) {
      const page = await pdfDoc.getPage(pageNum);
      const content = await page.getTextContent();
      let lastY: number | null = null;
      const lines: string[] = [];
      let currentLine = '';

      for (const rawItem of content.items) {
        if (!('str' in rawItem)) continue;
        const item = rawItem as { str: string; transform?: number[]; hasEOL?: boolean };
        const y = Array.isArray(item.transform) ? item.transform[5] : null;
        if (lastY !== null && y !== null && Math.abs(y - lastY) > 4) {
          if (currentLine.trim()) lines.push(currentLine.trim());
          currentLine = item.str;
        } else {
          currentLine += (currentLine && item.str && !currentLine.endsWith(' ') ? ' ' : '') + item.str;
        }
        if (item.hasEOL && currentLine.trim()) {
          lines.push(currentLine.trim());
          currentLine = '';
        }
        if (y !== null) lastY = y;
      }
      if (currentLine.trim()) lines.push(currentLine.trim());
      const joined = lines.join('\n').trim();
      extractedChars += joined.length;
      if (extractedChars > MAX_EXTRACTED_CHARS) throw new Error('This PDF contains too much text.');
      if (joined) pageTexts.push(joined);
      page.cleanup();
    }

    return {
      text: normalizeExtractedText(pageTexts.join('\n\n')),
      suggestedTitle,
      suggestedAuthor,
    };
  } finally {
    await loadingTask.destroy();
  }
}

export async function parsePagesBytes(bytes: Uint8Array): Promise<{
  text: string;
  suggestedTitle?: string;
  suggestedAuthor?: string;
}> {
  const isZip = bytes.length >= 4 && bytes[0] === 0x50 && bytes[1] === 0x4b;
  if (!isZip) {
    // Some legacy exports or tests may pass XML/plain text
    const text = decodeDocumentText(bytes);
    if (text.trimStart().startsWith('<?xml') || text.includes('<sl:')) {
      return parseXmlText(text);
    }
    return { text: normalizeExtractedText(text) };
  }

  const zip = await openDocumentArchive(bytes);

  // 1. Check embedded Preview.pdf inside modern Apple Pages packages
  const previewPdf =
    zip.file('QuickLook/Preview.pdf') || zip.file('Preview.pdf');
  if (previewPdf) {
    try {
      const pdfBytes = await previewPdf.read();
      const pdfParsed = await extractPdfBytes(pdfBytes);
      if (pdfParsed.text.length >= 20) {
        return pdfParsed;
      }
    } catch {
      // Fallback to XML / IWA extraction below
    }
  }

  // 2. Legacy iWork .pages XML (`index.xml`)
  const indexXml = zip.file('index.xml') || zip.file('Index/Document.xml');
  if (indexXml) {
    const xmlStr = await indexXml.text();
    const xmlParsed = parseXmlText(xmlStr);
    if (xmlParsed.text.length >= 10) {
      return xmlParsed;
    }
  }

  // 3. Modern Apple Pages `.iwa` protobuf/snappy streams
  const iwaFiles = Object.keys(zip.files)
    .filter((name) => name.endsWith('.iwa') && !zip.files[name].dir)
    .sort();

  const snippets: string[] = [];
  for (const name of iwaFiles) {
    const buf = await zip.file(name)!.read();
    const runs = extractPrintableRuns(buf, 8).filter(
      (line) =>
        !/^(TSWP|TSD|TSK|TSA|TP|KN|TN)[A-Za-z0-9.]+/.test(line) &&
        line.includes(' ')
    );
    snippets.push(...runs);
  }

  return {
    text: normalizeExtractedText(snippets.join('\n\n')),
  };
}

export async function parseDocumentBuffer(
  filename: string,
  buffer: ArrayBuffer | Uint8Array
): Promise<ParsedBookDocument> {
  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  const ext = getFileExtension(filename);

  const decodeUtf8 = () => decodeDocumentText(bytes);

  // Magic-byte sniffing for ZIP/PDF/RTF when extension is ambiguous or "other"
  const isPdfMagic =
    bytes.length >= 5 &&
    bytes[0] === 0x25 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x44 &&
    bytes[3] === 0x46;
  const isZipMagic = bytes.length >= 4 && bytes[0] === 0x50 && bytes[1] === 0x4b;

  if (ext === '.pdf' || (!ext && isPdfMagic)) {
    const parsed = await extractPdfBytes(bytes);
    return { ...parsed, detectedFormat: '.pdf' };
  }

  if (ext === '.epub') {
    const parsed = await parseEpubBytes(bytes);
    return { ...parsed, detectedFormat: '.epub' };
  }

  if (ext === '.docx') {
    const parsed = await parseDocxBytes(bytes);
    return { ...parsed, detectedFormat: '.docx' };
  }

  if (ext === '.odt') {
    const parsed = await parseOdtBytes(bytes);
    return { ...parsed, detectedFormat: '.odt' };
  }

  if (ext === '.pages') {
    const parsed = await parsePagesBytes(bytes);
    return { ...parsed, detectedFormat: '.pages' };
  }

  if (ext === '.doc') {
    const parsed = parseDocBytes(bytes);
    return { ...parsed, detectedFormat: '.doc' };
  }

  if (ext === '.rtf') {
    const text = parseRtfText(new TextDecoder('latin1').decode(bytes));
    return { text, detectedFormat: '.rtf' };
  }

  if (ext === '.md' || ext === '.mdx' || ext === '.markdown') {
    const parsed = parseMarkdownText(decodeUtf8());
    return { ...parsed, detectedFormat: ext };
  }

  if (ext === '.csv') {
    return { text: parseCsvText(decodeUtf8(), ','), detectedFormat: '.csv' };
  }

  if (ext === '.tsv') {
    return { text: parseCsvText(decodeUtf8(), '\t'), detectedFormat: '.tsv' };
  }

  if (ext === '.html' || ext === '.htm' || ext === '.xhtml') {
    const parsed = parseHtmlText(decodeUtf8());
    return { ...parsed, detectedFormat: ext };
  }

  if (ext === '.xml' || ext === '.fb2' || ext === '.opml') {
    const parsed = parseXmlText(decodeUtf8());
    return { ...parsed, detectedFormat: ext };
  }

  if (ext === '.json' || ext === '.jsonl') {
    const parsed = parseJsonText(decodeUtf8());
    return { ...parsed, detectedFormat: ext };
  }

  if (ext === '.tex' || ext === '.latex') {
    const parsed = parseLatexText(decodeUtf8());
    return { ...parsed, detectedFormat: ext };
  }

  // ZIP sniffing for other/renamed ZIP-based documents
  if (isZipMagic) {
    const zip = await openDocumentArchive(bytes);
    if (zip.file('word/document.xml')) {
      const parsed = await parseDocxBytes(bytes);
      return { ...parsed, detectedFormat: '.docx' };
    }
    if (zip.file('content.xml')) {
      const parsed = await parseOdtBytes(bytes);
      return { ...parsed, detectedFormat: '.odt' };
    }
    if (zip.file('META-INF/container.xml')) {
      const parsed = await parseEpubBytes(bytes);
      return { ...parsed, detectedFormat: '.epub' };
    }
    if (zip.file('QuickLook/Preview.pdf') || zip.file('index.xml')) {
      const parsed = await parsePagesBytes(bytes);
      return { ...parsed, detectedFormat: '.pages' };
    }
  }

  const rawText = decodeUtf8();
  if (rawText.trimStart().startsWith('{\\rtf')) {
    return { text: parseRtfText(rawText), detectedFormat: '.rtf' };
  }

  return {
    text: normalizeExtractedText(rawText),
    detectedFormat: ext || '.txt',
  };
}
