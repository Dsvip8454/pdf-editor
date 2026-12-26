import * as pdfjs from 'pdfjs-dist';
import { loadPDFDocument } from './pdfLazy';

export interface DetectedPdfImage {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
  dataUrl: string;
  pixelWidth: number;
  pixelHeight: number;
}

const mul = (m1: number[], m2: number[]): number[] => [
  m1[0] * m2[0] + m1[2] * m2[1],
  m1[1] * m2[0] + m1[3] * m2[1],
  m1[0] * m2[2] + m1[2] * m2[3],
  m1[1] * m2[2] + m1[3] * m2[3],
  m1[0] * m2[4] + m1[2] * m2[5] + m1[4],
  m1[1] * m2[4] + m1[3] * m2[5] + m1[5],
];

const applyPt = (m: number[], x: number, y: number): [number, number] => [
  m[0] * x + m[2] * y + m[4],
  m[1] * x + m[3] * y + m[5],
];

export async function detectPageImages(file: File, pageIndex: number): Promise<DetectedPdfImage[]> {
  const doc = await loadPDFDocument(file);
  const page = await doc.getPage(pageIndex + 1);
  const viewport = page.getViewport({ scale: 1 });
  const opList = await page.getOperatorList();
  const OPS = pdfjs.OPS;

  const stack: number[][] = [];
  let ctm = [1, 0, 0, 1, 0, 0];
  const rawBoxes: Array<{ x: number; y: number; width: number; height: number }> = [];

  for (let i = 0; i < opList.fnArray.length; i += 1) {
    const fn = opList.fnArray[i];
    const args = opList.argsArray[i];

    if (fn === OPS.save) {
      stack.push(ctm.slice());
    } else if (fn === OPS.restore) {
      ctm = stack.pop() ?? [1, 0, 0, 1, 0, 0];
    } else if (fn === OPS.transform && Array.isArray(args) && args.length >= 6) {
      ctm = mul(ctm, args as number[]);
    } else if (fn === OPS.paintFormXObjectBegin) {
      stack.push(ctm.slice());
      if (Array.isArray(args) && Array.isArray(args[0]) && args[0].length >= 6) {
        ctm = mul(ctm, args[0] as number[]);
      }
    } else if (fn === OPS.paintFormXObjectEnd) {
      ctm = stack.pop() ?? [1, 0, 0, 1, 0, 0];
    } else if (
      fn === OPS.paintImageXObject ||
      fn === OPS.paintImageXObjectRepeat ||
      fn === OPS.paintInlineImageXObject ||
      fn === OPS.paintImageMaskXObject
    ) {
      const corners: Array<[number, number]> = [
        [0, 0],
        [1, 0],
        [0, 1],
        [1, 1],
      ].map(([px, py]) => {
        const [ux, uy] = applyPt(ctm, px, py);
        return applyPt(viewport.transform, ux, uy);
      });

      const xs = corners.map((c) => c[0]);
      const ys = corners.map((c) => c[1]);
      const minX = Math.max(0, Math.min(...xs));
      const maxX = Math.min(viewport.width, Math.max(...xs));
      const minY = Math.max(0, Math.min(...ys));
      const maxY = Math.min(viewport.height, Math.max(...ys));

      const x = minX / viewport.width;
      const y = minY / viewport.height;
      const width = (maxX - minX) / viewport.width;
      const height = (maxY - minY) / viewport.height;

      if (width < 0.015 || height < 0.015) continue;
      if (width > 0.98 && height > 0.98) continue;

      const duplicate = rawBoxes.some(
        (b) =>
          Math.abs(b.x - x) < 0.008 &&
          Math.abs(b.y - y) < 0.008 &&
          Math.abs(b.width - width) < 0.008 &&
          Math.abs(b.height - height) < 0.008
      );
      if (!duplicate) {
        rawBoxes.push({ x, y, width, height });
      }
    }
  }

  if (rawBoxes.length === 0) return [];

  const renderScale = Math.min(2.5, Math.max(1.5, 1600 / Math.max(viewport.width, viewport.height)));
  const renderViewport = page.getViewport({ scale: renderScale });
  const fullCanvas = document.createElement('canvas');
  fullCanvas.width = Math.max(1, Math.round(renderViewport.width));
  fullCanvas.height = Math.max(1, Math.round(renderViewport.height));
  const fullCtx = fullCanvas.getContext('2d');
  if (!fullCtx) return [];

  await page.render({ canvasContext: fullCtx, canvas: fullCanvas, viewport: renderViewport } as any).promise;

  const results: DetectedPdfImage[] = [];
  rawBoxes.forEach((box, idx) => {
    const sx = Math.max(0, Math.floor(box.x * fullCanvas.width));
    const sy = Math.max(0, Math.floor(box.y * fullCanvas.height));
    const sw = Math.max(1, Math.min(fullCanvas.width - sx, Math.ceil(box.width * fullCanvas.width)));
    const sh = Math.max(1, Math.min(fullCanvas.height - sy, Math.ceil(box.height * fullCanvas.height)));

    const crop = document.createElement('canvas');
    crop.width = sw;
    crop.height = sh;
    const cropCtx = crop.getContext('2d');
    if (!cropCtx) return;
    cropCtx.drawImage(fullCanvas, sx, sy, sw, sh, 0, 0, sw, sh);

    results.push({
      id: `pdf-img-${pageIndex}-${idx}`,
      x: box.x,
      y: box.y,
      width: box.width,
      height: box.height,
      dataUrl: crop.toDataURL('image/png'),
      pixelWidth: sw,
      pixelHeight: sh,
    });
  });

  return results;
}
