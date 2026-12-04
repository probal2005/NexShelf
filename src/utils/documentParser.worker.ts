import pdfWorkerUrl from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url';
import { parseDocumentBuffer, setPdfWorkerSrc } from './documentParser';

setPdfWorkerSrc(new URL(pdfWorkerUrl, self.location.href).href);

self.onmessage = async (event: MessageEvent<{ name: string; buffer: ArrayBuffer }>) => {
  if (typeof event.data?.name !== 'string' || !(event.data.buffer instanceof ArrayBuffer)) return;
  try {
    self.postMessage({ result: await parseDocumentBuffer(event.data.name, event.data.buffer) });
  } catch (error) {
    self.postMessage({ error: error instanceof Error ? error.message : 'Unable to parse this document.' });
  }
};
