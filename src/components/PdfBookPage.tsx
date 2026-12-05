import { useEffect, useRef, useState } from 'react';
import type { PDFPageProxy, RenderTask, TextLayer } from 'pdfjs-dist';
import { useLocale } from '../utils/locale';

interface Props {
  page: PDFPageProxy;
  pageCount: number;
  scale: number;
}

export function PdfBookPage({ page, pageCount, scale }: Props) {
  const { t } = useLocale();
  const canvas = useRef<HTMLCanvasElement>(null);
  const textLayer = useRef<HTMLDivElement>(null);
  const [paintedScale, setPaintedScale] = useState<number>();
  const [failedScale, setFailedScale] = useState<number>();
  const { width, height } = page.getViewport({ scale });
  const painted = paintedScale === scale;
  const failed = failedScale === scale && !painted;

  useEffect(() => {
    const element = canvas.current;
    const textContainer = textLayer.current;
    if (!element || !textContainer) return;
    let disposed = false;
    let renderTask: RenderTask | undefined;
    let layer: TextLayer | undefined;
    textContainer.replaceChildren();
    setPaintedScale(undefined);
    setFailedScale(undefined);
    const display = page.getViewport({ scale });
    const ratio = Math.min(window.devicePixelRatio || 1, 2, Math.sqrt(8_000_000 / (display.width * display.height)));
    element.width = Math.max(1, Math.floor(display.width * ratio));
    element.height = Math.max(1, Math.floor(display.height * ratio));

    void (async () => {
      try {
        renderTask = page.render({ canvas: element, viewport: display, transform: [ratio, 0, 0, ratio, 0, 0] });
        await renderTask.promise;
      } catch {
        if (!disposed) setFailedScale(scale);
        return;
      }
      if (disposed) return;
      setPaintedScale(scale);
      try {
        const { TextLayer } = await import('pdfjs-dist/legacy/build/pdf.mjs');
        if (disposed) return;
        textContainer.style.setProperty('--total-scale-factor', String(display.scale * display.userUnit));
        layer = new TextLayer({
          textContentSource: page.streamTextContent({ includeMarkedContent: true }),
          container: textContainer,
          viewport: display,
        });
        await layer.render();
      } catch {
        // The painted original remains readable when the optional text overlay fails.
      }
    })();
    return () => {
      disposed = true;
      renderTask?.cancel();
      layer?.cancel();
    };
  }, [page, scale]);

  return (
    <div className="relative bg-white" style={{ width, height }}>
      {!painted && <p role={failed ? 'alert' : 'status'} className="absolute inset-0 grid place-items-center p-4 text-center text-sm text-slate-700">
        {t(failed ? 'Could not display this PDF page.' : 'Rendering PDF page…')}
      </p>}
      <canvas ref={canvas} role="img" aria-label={`Original PDF page ${page.pageNumber} of ${pageCount}`}
        className={painted ? 'block h-full w-full' : 'invisible block h-full w-full'} />
      <div ref={textLayer} className={`textLayer nexshelf-pdf-text-layer ${painted ? '' : 'invisible'}`} />
    </div>
  );
}
