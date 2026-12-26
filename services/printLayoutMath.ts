export type PaperKey = 'letter' | 'a4' | 'legal' | 'a5' | 'a3' | 'executive';
export type OrientationMode = 'auto' | 'portrait' | 'landscape';
export type ScaleMode = 'none' | 'fit' | 'reduce' | 'custom';
export type HandlingTab = 'scale' | 'multiple' | 'booklet';
export type RangeMode = 'current' | 'all' | 'custom';
export type SubsetMode = 'all' | 'odd' | 'even';

export const PAPER_SIZES: Record<PaperKey, { label: string; w: number; h: number }> = {
  a4: { label: 'A4', w: 8.27, h: 11.69 },
  letter: { label: 'Letter', w: 8.5, h: 11.0 },
  legal: { label: 'Legal', w: 8.5, h: 14.0 },
  a5: { label: 'A5', w: 5.83, h: 8.27 },
  a3: { label: 'A3', w: 11.69, h: 16.54 },
  executive: { label: 'Executive', w: 7.25, h: 10.5 },
};

export function computePaperDimensions(
  paperKey: PaperKey,
  orientation: OrientationMode,
  autoRotate: boolean,
  pageOrientation: 'portrait' | 'landscape',
  docW: number,
  docH: number
): { paperW: number; paperH: number; isLandscape: boolean } {
  const base = PAPER_SIZES[paperKey];
  const isLandscape =
    orientation === 'landscape'
      ? true
      : orientation === 'portrait'
      ? false
      : autoRotate
      ? docW > docH
      : pageOrientation === 'landscape';

  const paperW = isLandscape ? Math.max(base.w, base.h) : Math.min(base.w, base.h);
  const paperH = isLandscape ? Math.min(base.w, base.h) : Math.max(base.w, base.h);
  return { paperW, paperH, isLandscape };
}

export function shouldRotatePageContent(
  docW: number,
  docH: number,
  paperW: number,
  paperH: number,
  autoRotate: boolean
): boolean {
  if (!autoRotate) return false;
  const docIsLandscape = docW > docH;
  const paperIsLandscape = paperW > paperH;
  return docIsLandscape !== paperIsLandscape;
}

export function computeDocumentDrawSize(
  docW: number,
  docH: number,
  printableW: number,
  printableH: number,
  scaleMode: ScaleMode,
  customScalePct: number
): { zoomPct: number; drawW: number; drawH: number } {
  const safeDocW = Math.max(0.1, docW);
  const safeDocH = Math.max(0.1, docH);
  const safePrintW = Math.max(0.2, printableW);
  const safePrintH = Math.max(0.2, printableH);
  const fitFactor = Math.min(safePrintW / safeDocW, safePrintH / safeDocH);

  let factor = 1;
  if (scaleMode === 'none') {
    factor = 1;
  } else if (scaleMode === 'fit') {
    factor = fitFactor;
  } else if (scaleMode === 'reduce') {
    factor = Math.min(1, fitFactor);
  } else {
    factor = Math.max(0.1, Math.min(4, (customScalePct || 100) / 100));
  }

  return {
    zoomPct: factor * 100,
    drawW: safeDocW * factor,
    drawH: safeDocH * factor,
  };
}

export function parsePageRange(
  mode: RangeMode,
  customText: string,
  currentPage: number,
  totalPages: number,
  subset: SubsetMode,
  reverse: boolean
): number[] {
  const maxP = Math.max(1, totalPages);
  let pages: number[] = [];

  if (mode === 'current') {
    pages = [Math.min(maxP, Math.max(1, currentPage))];
  } else if (mode === 'all') {
    for (let i = 1; i <= maxP; i += 1) pages.push(i);
  } else {
    const seen = new Set<number>();
    const parts = customText.split(',').map((s) => s.trim()).filter(Boolean);
    for (const part of parts) {
      const m = part.match(/^(\d+)\s*-\s*(\d+)$/);
      if (m) {
        const a = Math.max(1, Math.min(maxP, Number(m[1])));
        const b = Math.max(1, Math.min(maxP, Number(m[2])));
        const step = a <= b ? 1 : -1;
        for (let p = a; step > 0 ? p <= b : p >= b; p += step) {
          if (!seen.has(p)) {
            seen.add(p);
            pages.push(p);
          }
        }
      } else if (/^\d+$/.test(part)) {
        const p = Math.max(1, Math.min(maxP, Number(part)));
        if (!seen.has(p)) {
          seen.add(p);
          pages.push(p);
        }
      }
    }
    if (pages.length === 0) {
      for (let i = 1; i <= maxP; i += 1) pages.push(i);
    }
  }

  if (subset === 'odd') pages = pages.filter((p) => p % 2 === 1);
  if (subset === 'even') pages = pages.filter((p) => p % 2 === 0);
  if (reverse) pages = [...pages].reverse();
  return pages;
}

export function getGridDims(handlingTab: HandlingTab, pagesPerSheet: 2 | 4 | 6 | 9): { cols: number; rows: number; perSheet: number } {
  if (handlingTab === 'booklet') return { cols: 2, rows: 1, perSheet: 2 };
  if (handlingTab === 'multiple') {
    if (pagesPerSheet === 4) return { cols: 2, rows: 2, perSheet: 4 };
    if (pagesPerSheet === 6) return { cols: 3, rows: 2, perSheet: 6 };
    if (pagesPerSheet === 9) return { cols: 3, rows: 3, perSheet: 9 };
    return { cols: 2, rows: 1, perSheet: 2 };
  }
  return { cols: 1, rows: 1, perSheet: 1 };
}

export function buildPrintSheets(
  selectedPages: number[],
  copies: number,
  collate: boolean,
  handlingTab: HandlingTab,
  pagesPerSheet: 2 | 4 | 6 | 9
): Array<Array<number | null>> {
  if (selectedPages.length === 0) return [];
  const safeCopies = Math.max(1, Math.min(50, Math.floor(copies) || 1));

  if (handlingTab === 'booklet') {
    const singleCopySheets: Array<Array<number | null>> = [];
    if (selectedPages.length <= 2) {
      singleCopySheets.push([selectedPages[0] ?? null, selectedPages[1] ?? null]);
    } else {
      const padded: Array<number | null> = [...selectedPages];
      while (padded.length % 4 !== 0) padded.push(null);
      let left = 0;
      let right = padded.length - 1;
      let front = true;
      while (left < right) {
        if (front) {
          singleCopySheets.push([padded[right], padded[left]]);
        } else {
          singleCopySheets.push([padded[left], padded[right]]);
        }
        left += 1;
        right -= 1;
        front = !front;
      }
    }
    const out: Array<Array<number | null>> = [];
    if (collate) {
      for (let c = 0; c < safeCopies; c += 1) out.push(...singleCopySheets);
    } else {
      for (const sheet of singleCopySheets) {
        for (let c = 0; c < safeCopies; c += 1) out.push(sheet);
      }
    }
    return out;
  }

  const seq: number[] = [];
  if (collate) {
    for (let c = 0; c < safeCopies; c += 1) seq.push(...selectedPages);
  } else {
    for (const p of selectedPages) {
      for (let c = 0; c < safeCopies; c += 1) seq.push(p);
    }
  }

  if (handlingTab === 'scale') {
    return seq.map((p) => [p]);
  }

  const { perSheet } = getGridDims('multiple', pagesPerSheet);
  const sheets: Array<Array<number | null>> = [];
  for (let i = 0; i < seq.length; i += perSheet) {
    const chunk: Array<number | null> = seq.slice(i, i + perSheet);
    while (chunk.length < perSheet) chunk.push(null);
    sheets.push(chunk);
  }
  return sheets;
}

export interface PrintHtmlOptions {
  fileName: string; paperW: number; paperH: number;
  marginTop: number; marginRight: number; marginBottom: number; marginLeft: number;
  autoCenter: boolean; bleedMarks: boolean; handlingTab: HandlingTab;
  pagesPerSheet: 2 | 4 | 6 | 9; scaleMode: ScaleMode; customScale: number;
  printSheets: Array<Array<number | null>>;
  renderedMap: Map<number, { dataUrl: string; wIn: number; hIn: number }>;
}

const escHtml = (s: string) =>
  String(s || 'document.pdf')
    .split('\x26').join('\x26amp;')
    .split('<').join('\x26lt;')
    .split('>').join('\x26gt;')
    .split('"').join('\x26quot;');

export function buildPrintHtmlDocument(o: PrintHtmlOptions): string {
  const pW = Math.max(0.5, o.paperW - o.marginLeft - o.marginRight);
  const pH = Math.max(0.5, o.paperH - o.marginTop - o.marginBottom);
  const safeH = Math.max(1, o.paperH - 0.02);
  const bleed = o.bleedMarks ? 'outline:1px dashed #555;outline-offset:-1px;' : '';
  let body = '';
  if (o.handlingTab === 'multiple' || o.handlingTab === 'booklet') {
    const { cols, rows } = getGridDims(o.handlingTab, o.pagesPerSheet);
    body = o.printSheets.map((sh) => {
      const cells = sh.map((p) => {
        const it = p === null ? null : o.renderedMap.get(p);
        return it ? `<div class="cell"><img src="${it.dataUrl}" style="${bleed}" /></div>` : '<div class="cell"></div>';
      }).join('');
      return `<div class="sheet nup" style="grid-template-columns:repeat(${cols},1fr);grid-template-rows:repeat(${rows},1fr);">${cells}</div>`;
    }).join('');
  } else {
    body = o.printSheets.map((sh) => {
      const it = sh[0] === null ? null : o.renderedMap.get(sh[0]);
      if (!it) return '';
      const d = computeDocumentDrawSize(it.wIn, it.hIn, pW, pH, o.scaleMode, o.customScale);
      return `<div class="sheet single"><div class="printable"><img src="${it.dataUrl}" style="width:${d.drawW.toFixed(3)}in;height:${d.drawH.toFixed(3)}in;${bleed}" /></div></div>`;
    }).join('');
  }
  const align = o.autoCenter ? 'align-items:center;justify-content:center;' : 'align-items:flex-start;justify-content:flex-start;';
  return `<!doctype html><html><head><meta charset="utf-8" /><title>${escHtml(o.fileName)}</title><style>
@page{size:${o.paperW.toFixed(2)}in ${o.paperH.toFixed(2)}in;margin:0;}
html,body{margin:0;padding:0;background:#fff;-webkit-print-color-adjust:exact;print-color-adjust:exact;}
.sheet{width:${o.paperW.toFixed(2)}in;height:${safeH.toFixed(2)}in;padding:${o.marginTop.toFixed(3)}in ${o.marginRight.toFixed(3)}in ${o.marginBottom.toFixed(3)}in ${o.marginLeft.toFixed(3)}in;box-sizing:border-box;overflow:hidden;break-inside:avoid;page-break-inside:avoid;page-break-after:always;break-after:page;}
.sheet:last-child{page-break-after:auto;break-after:auto;}
.printable{width:100%;height:100%;overflow:hidden;display:flex;${align}}
.printable img{display:block;flex:none;max-width:none;max-height:none;}
.sheet.nup{display:grid;gap:0.08in;}
.cell{display:flex;align-items:center;justify-content:center;overflow:hidden;width:100%;height:100%;}
.cell img{max-width:100%;max-height:100%;object-fit:contain;}
</style></head><body>${body}</body></html>`;
}
