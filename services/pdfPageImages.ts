export interface DetectedPdfImage {
  id: string;
  pageIndex: number;
  x: number;      // normalized 0..1
  y: number;      // normalized 0..1
  width: number;  // normalized 0..1
  height: number; // normalized 0..1
  dataUrl?: string;
}

const matMul = (a: number[], b: number[]): number[] => [
  a[0] * b[0] + a[2] * b[1],
  a[1] * b[0] + a[3] * b[1],
  a[0] * b[2] + a[2] * b[3],
  a[1] * b[2] + a[3] * b[3],
  a[0] * b[4] + a[2] * b[5] + a[4],
  a[1] * b[4] + a[3] * b[5] + a[5],
];

const tryCanvasDataUrl = (img: any): string | undefined => {
  try {
    const w = img?.width || img?.naturalWidth;
    const h = img?.height || img?.naturalHeight;
    if (!w || !h || w > 4096 || h > 4096) return undefined;
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const ctx = c.getContext('2d');
    if (!ctx) return undefined;
    if (img instanceof HTMLCanvasElement || img instanceof HTMLImageElement || img instanceof ImageBitmap) {
      ctx.drawImage(img, 0, 0);
      return c.toDataURL('image/png');
    }
    if (img?.data && img?.kind) {
      const out = ctx.createImageData(w, h);
      const src: Uint8ClampedArray | Uint8Array = img.data;
      if (src.length === w * h * 4) {
        out.data.set(src);
        ctx.putImageData(out, 0, 0);
        return c.toDataURL('image/png');
      }
      if (src.length === w * h * 3) {
        for (let i = 0, j = 0; i < src.length; i += 3, j += 4) {
          out.data[j] = src[i];
          out.data[j + 1] = src[i + 1];
          out.data[j + 2] = src[i + 2];
          out.data[j + 3] = 255;
        }
        ctx.putImageData(out, 0, 0);
        return c.toDataURL('image/png');
      }
    }
  } catch {
    return undefined;
  }
  return undefined;
};

export const detectPageImages = async (pdfDoc: any, pageIndex: number): Promise<DetectedPdfImage[]> => {
  if (!pdfDoc) return [];
  try {
    const page = await pdfDoc.getPage(pageIndex + 1);
    const viewport = page.getViewport({ scale: 1 });
    const opList = await page.getOperatorList();
    const OPS = (await import('pdfjs-dist')).OPS;
    const stack: number[][] = [];
    let ctm = [1, 0, 0, 1, 0, 0];
    const results: DetectedPdfImage[] = [];

    for (let i = 0; i < opList.fnArray.length; i++) {
      const fn = opList.fnArray[i];
      const args = opList.argsArray[i];
      if (fn === OPS.save) {
        stack.push([...ctm]);
      } else if (fn === OPS.restore) {
        ctm = stack.pop() ?? [1, 0, 0, 1, 0, 0];
      } else if (fn === OPS.transform) {
        ctm = matMul(ctm, args);
      } else if (
        fn === OPS.paintImageXObject ||
        fn === OPS.paintImageXObjectRepeat ||
        fn === OPS.paintInlineImageXObject
      ) {
        const total = matMul(viewport.transform, ctm);
        const corners = [
          viewport.convertToViewportPoint(ctm[4], ctm[5]),
          viewport.convertToViewportPoint(ctm[0] + ctm[4], ctm[1] + ctm[5]),
          viewport.convertToViewportPoint(ctm[2] + ctm[4], ctm[3] + ctm[5]),
          viewport.convertToViewportPoint(ctm[0] + ctm[2] + ctm[4], ctm[1] + ctm[3] + ctm[5]),
        ];
        void total;
        const xs = corners.map((p: number[]) => p[0]);
        const ys = corners.map((p: number[]) => p[1]);
        const minX = Math.min(...xs);
        const maxX = Math.max(...xs);
        const minY = Math.min(...ys);
        const maxY = Math.max(...ys);
        const w = (maxX - minX) / viewport.width;
        const h = (maxY - minY) / viewport.height;
        if (w < 0.02 || h < 0.02 || w > 0.98 && h > 0.98) continue;

        let dataUrl: string | undefined;
        const objId = args?.[0];
        if (typeof objId === 'string') {
          try {
            const obj = page.objs.has(objId) ? page.objs.get(objId) : page.commonObjs.get(objId);
            dataUrl = tryCanvasDataUrl(obj);
          } catch {
            dataUrl = undefined;
          }
        } else if (args?.[0]?.data) {
          dataUrl = tryCanvasDataUrl(args[0]);
        }

        results.push({
          id: `pdfimg-${pageIndex}-${results.length}`,
          pageIndex,
          x: Math.max(0, Math.min(1, minX / viewport.width)),
          y: Math.max(0, Math.min(1, minY / viewport.height)),
          width: Math.max(0.02, Math.min(1, w)),
          height: Math.max(0.02, Math.min(1, h)),
          dataUrl,
        });
      }
    }
    return results;
  } catch {
    return [];
  }
};
