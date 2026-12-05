import { useLayoutEffect, useRef } from 'react';

export interface PdfTurnSnapshot {
  id: number;
  source: HTMLCanvasElement;
  direction: -1 | 1;
  left: number;
  top: number;
  width: number;
  height: number;
}

export function capturePdfTurn(stage: HTMLDivElement, direction: -1 | 1, id: number): PdfTurnSnapshot | undefined {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const canvases = Array.from(stage.querySelectorAll<HTMLCanvasElement>('[data-testid="pdf-book"] canvas'))
    .filter(canvas => getComputedStyle(canvas).visibility === 'visible');
  const outgoing = direction > 0 ? canvases.at(-1) : canvases[0];
  if (!outgoing || !outgoing.width || !outgoing.height) return;
  const box = outgoing.getBoundingClientRect();
  const origin = stage.getBoundingClientRect();
  const image = document.createElement('canvas');
  const sampleScale = Math.min(1, 1300 / Math.max(outgoing.width, outgoing.height));
  image.width = Math.max(1, Math.round(outgoing.width * sampleScale));
  image.height = Math.max(1, Math.round(outgoing.height * sampleScale));
  const context = image.getContext('2d');
  if (!context) return;
  context.drawImage(outgoing, 0, 0, image.width, image.height);
  return {
    id, source: image, direction,
    left: box.left - origin.left, top: box.top - origin.top, width: box.width, height: box.height,
  };
}

export function PdfPageTurn({ snapshot, onFinish }: { snapshot: PdfTurnSnapshot; onFinish: () => void }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useLayoutEffect(() => {
    const element = canvas.current;
    if (!element) return;
    element.width = snapshot.source.width;
    element.height = snapshot.source.height;
    element.getContext('2d')?.drawImage(snapshot.source, 0, 0);
  }, [snapshot]);
  return (
    <div aria-hidden="true" data-testid="pdf-page-turn"
      className={`nexshelf-pdf-turn-frame ${snapshot.direction > 0 ? 'nexshelf-pdf-turn-forward' : 'nexshelf-pdf-turn-backward'}`}
      style={{ top: snapshot.top, left: snapshot.left, width: snapshot.width, height: snapshot.height }}>
      <canvas ref={canvas} className="nexshelf-pdf-turn-leaf" onAnimationEnd={onFinish} />
    </div>
  );
}
