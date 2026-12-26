import React, { useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Loader2, Printer, SlidersHorizontal, X } from 'lucide-react';
import {
  loadDisposablePDFDocument,
  loadPDFDocument,
  releasePDFDocument,
  renderPageAsImage,
} from '../../services/pdfLazy';
import {
  PAPER_SIZES,
  buildPrintHtmlDocument,
  buildPrintSheets,
  computeDocumentDrawSize,
  computePaperDimensions,
  getGridDims,
  parsePageRange,
  shouldRotatePageContent,
  type HandlingTab,
  type OrientationMode,
  type PaperKey,
  type RangeMode,
  type ScaleMode,
  type SubsetMode,
} from '../../services/printLayoutMath';

export interface FoxitPrintModalProps {
  open: boolean;
  onClose: () => void;
  file?: any;
  fileName: string;
  pageNumber: number;
  pageCount: number;
}

interface RenderedPageInfo {
  dataUrl: string;
  wIn: number;
  hIn: number;
}

async function resolvePdfFile(input: any, fallbackName: string): Promise<File | null> {
  if (!input) return null;
  if (input instanceof File) return input;
  if (input instanceof Blob) {
    return new File([input], fallbackName || 'document.pdf', { type: 'application/pdf' });
  }
  if (input instanceof Uint8Array || input instanceof ArrayBuffer) {
    return new File([input], fallbackName || 'document.pdf', { type: 'application/pdf' });
  }
  const candidateKeys = ['file', 'rawFile', 'originalFile', 'blob', 'sourceFile', 'pdfFile', 'data', 'bytes', 'buffer'];
  for (const key of candidateKeys) {
    const v = input?.[key];
    if (!v) continue;
    if (v instanceof File) return v;
    if (v instanceof Blob) {
      return new File([v], fallbackName || 'document.pdf', { type: 'application/pdf' });
    }
    if (v instanceof Uint8Array || v instanceof ArrayBuffer) {
      return new File([v], fallbackName || 'document.pdf', { type: 'application/pdf' });
    }
  }
  if (typeof input?.arrayBuffer === 'function') {
    const buf = await input.arrayBuffer();
    return new File([buf], fallbackName || 'document.pdf', { type: 'application/pdf' });
  }
  if (typeof input?.url === 'string' && input.url) {
    const res = await fetch(input.url);
    const b = await res.blob();
    return new File([b], fallbackName || 'document.pdf', { type: 'application/pdf' });
  }
  return null;
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Failed to read rendered page image.'));
    reader.readAsDataURL(blob);
  });
}

async function applyGrayscaleDataUrl(dataUrl: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = img.naturalWidth || img.width;
      canvas.height = img.naturalHeight || img.height;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        resolve(dataUrl);
        return;
      }
      ctx.drawImage(img, 0, 0);
      const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const d = imgData.data;
      for (let i = 0; i < d.length; i += 4) {
        const g = Math.round(0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]);
        d[i] = g;
        d[i + 1] = g;
        d[i + 2] = g;
      }
      ctx.putImageData(imgData, 0, 0);
      resolve(canvas.toDataURL('image/png'));
    };
    img.onerror = () => reject(new Error('Grayscale conversion failed.'));
    img.src = dataUrl;
  });
}

async function rotateDataUrl90CCW(dataUrl: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const w = img.naturalWidth || img.width;
      const h = img.naturalHeight || img.height;
      const canvas = document.createElement('canvas');
      canvas.width = h;
      canvas.height = w;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        resolve(dataUrl);
        return;
      }
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.translate(0, canvas.height);
      ctx.rotate(-Math.PI / 2);
      ctx.drawImage(img, 0, 0, w, h);
      resolve(canvas.toDataURL('image/png'));
    };
    img.onerror = () => reject(new Error('Image rotation failed.'));
    img.src = dataUrl;
  });
}

async function renderPdfPageDataUrl(
  doc: any,
  pageNumber1Based: number,
  scale: number,
  fullSize: boolean,
  includeMarkups: boolean
): Promise<RenderedPageInfo> {
  const page = await doc.getPage(pageNumber1Based);
  const vp1 = page.getViewport({ scale: 1 });
  const wIn = vp1.width / 72;
  const hIn = vp1.height / 72;

  if (includeMarkups) {
    try {
      const rendered = await renderPageAsImage(
        doc,
        pageNumber1Based - 1,
        { format: fullSize ? 'image/png' : 'image/jpeg', quality: fullSize ? 1 : 0.9, scale } as any,
        { fullSize }
      );
      try {
        const dataUrl = await blobToDataUrl(rendered.blob);
        return { dataUrl, wIn, hIn };
      } finally {
        if (rendered.objectUrl) URL.revokeObjectURL(rendered.objectUrl);
      }
    } catch {
      // Fallback to direct canvas render below
    }
  }

  const vp = page.getViewport({ scale });
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(vp.width));
  canvas.height = Math.max(1, Math.round(vp.height));
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas context unavailable.');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  await page.render({
    canvasContext: ctx,
    viewport: vp,
    annotationMode: includeMarkups ? 2 : 0,
  } as any).promise;

  return {
    dataUrl: canvas.toDataURL(fullSize ? 'image/png' : 'image/jpeg', fullSize ? 1 : 0.9),
    wIn,
    hIn,
  };
}

export const FoxitPrintModal: React.FC<FoxitPrintModalProps> = ({
  open,
  onClose,
  file,
  fileName,
  pageNumber,
  pageCount,
}) => {
  const [copies, setCopies] = useState(1);
  const [collate, setCollate] = useState(true);
  const [grayscale, setGrayscale] = useState(false);
  const [printAsImage, setPrintAsImage] = useState(true);
  const [bleedMarks, setBleedMarks] = useState(false);

  const [rangeMode, setRangeMode] = useState<RangeMode>('all');
  const [customRange, setCustomRange] = useState(`1-${Math.max(1, pageCount)}`);
  const [subset, setSubset] = useState<SubsetMode>('all');
  const [reversePages, setReversePages] = useState(false);

  const [handlingTab, setHandlingTab] = useState<HandlingTab>('scale');
  const [scaleMode, setScaleMode] = useState<ScaleMode>('fit');
  const [customScale, setCustomScale] = useState(100);
  const [pagesPerSheet, setPagesPerSheet] = useState<2 | 4 | 6 | 9>(2);

  const [autoRotate, setAutoRotate] = useState(true);
  const [autoCenter, setAutoCenter] = useState(true);
  const [orientation, setOrientation] = useState<OrientationMode>('auto');
  const [printWhat, setPrintWhat] = useState<'doc-markups' | 'doc'>('doc-markups');

  const [paperSize, setPaperSize] = useState<PaperKey>('a4');
  const [pageOrientation, setPageOrientation] = useState<'portrait' | 'landscape'>('portrait');
  const [marginLeft, setMarginLeft] = useState(0.02);
  const [marginRight, setMarginRight] = useState(0.02);
  const [marginTop, setMarginTop] = useState(0.02);
  const [marginBottom, setMarginBottom] = useState(0.02);

  const [pageSettingOpen, setPageSettingOpen] = useState(false);
  const [draftPaperSize, setDraftPaperSize] = useState<PaperKey>('a4');
  const [draftOrientation, setDraftOrientation] = useState<'portrait' | 'landscape'>('portrait');
  const [draftLeft, setDraftLeft] = useState(0.02);
  const [draftRight, setDraftRight] = useState(0.02);
  const [draftTop, setDraftTop] = useState(0.02);
  const [draftBottom, setDraftBottom] = useState(0.02);

  const [previewSheetIdx, setPreviewSheetIdx] = useState(0);
  const [previewPages, setPreviewPages] = useState<Record<number, RenderedPageInfo>>({});
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [printing, setPrinting] = useState(false);
  const [printProgress, setPrintProgress] = useState('');
  const [printError, setPrintError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setCustomRange(`1-${Math.max(1, pageCount)}`);
      setPreviewSheetIdx(0);
      setPreviewPages({});
      setPrintError(null);
      setPrintProgress('');
      setPreviewError(null);
    }
  }, [open, pageCount, file]);

  useEffect(() => {
    setPreviewPages({});
  }, [printWhat]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (pageSettingOpen) setPageSettingOpen(false);
        else if (!printing) onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, pageSettingOpen, printing, onClose]);

  const selectedPages = useMemo(
    () => parsePageRange(rangeMode, customRange, pageNumber, pageCount, subset, reversePages),
    [rangeMode, customRange, pageNumber, pageCount, subset, reversePages]
  );

  const previewSheets = useMemo(
    () => buildPrintSheets(selectedPages, 1, true, handlingTab, pagesPerSheet),
    [selectedPages, handlingTab, pagesPerSheet]
  );

  const safeSheetIdx = Math.min(Math.max(0, previewSheetIdx), Math.max(0, previewSheets.length - 1));
  const activeSheet = previewSheets[safeSheetIdx] ?? [];
  const activeSheetKey = activeSheet.map((p) => (p === null ? 'x' : String(p))).join(',');

  useEffect(() => {
    if (!open) return;
    if (!file) {
      setPreviewError('No PDF file loaded.');
      return;
    }
    const needed = activeSheet.filter((p): p is number => typeof p === 'number' && !previewPages[p]);
    if (needed.length === 0) return;

    let cancelled = false;
    setPreviewLoading(true);
    setPreviewError(null);

    (async () => {
      let usedShared = false;
      let disposableDoc: any = null;
      let realFile: File | null = null;
      try {
        realFile = await resolvePdfFile(file, fileName);
        if (!realFile) {
          throw new Error('Could not access PDF file for preview.');
        }
        let doc: any;
        try {
          doc = await loadPDFDocument(realFile);
          usedShared = true;
        } catch {
          disposableDoc = await loadDisposablePDFDocument(realFile);
          doc = disposableDoc;
        }

        const updates: Record<number, RenderedPageInfo> = {};
        for (const pNum of needed) {
          if (cancelled) break;
          updates[pNum] = await renderPdfPageDataUrl(doc, pNum, 1.35, false, printWhat === 'doc-markups');
        }
        if (!cancelled && Object.keys(updates).length > 0) {
          setPreviewPages((prev) => ({ ...prev, ...updates }));
        }
      } catch (err: any) {
        console.error('Print preview render error:', err);
        if (!cancelled) {
          setPreviewError(err?.message || 'Could not render page preview.');
        }
      } finally {
        if (usedShared && realFile) void releasePDFDocument(realFile).catch(() => undefined);
        if (disposableDoc?.destroy) void disposableDoc.destroy().catch(() => undefined);
        if (!cancelled) setPreviewLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [open, file, fileName, activeSheetKey, printWhat]);

  if (!open) return null;

  const firstPageNum = activeSheet.find((p): p is number => typeof p === 'number');
  const firstPageInfo = firstPageNum ? previewPages[firstPageNum] : undefined;
  const docW = firstPageInfo?.wIn ?? 8.27;
  const docH = firstPageInfo?.hIn ?? 11.69;

  const { paperW, paperH } = computePaperDimensions(
    paperSize,
    orientation,
    autoRotate,
    pageOrientation,
    docW,
    docH
  );

  const printableW = Math.max(0.5, paperW - marginLeft - marginRight);
  const printableH = Math.max(0.5, paperH - marginTop - marginBottom);

  const rotateContent = shouldRotatePageContent(docW, docH, paperW, paperH, autoRotate);
  const effDocW = rotateContent ? docH : docW;
  const effDocH = rotateContent ? docW : docH;

  const { zoomPct, drawW, drawH } = computeDocumentDrawSize(
    effDocW,
    effDocH,
    printableW,
    printableH,
    scaleMode,
    customScale
  );

  const PREVIEW_MAX_W = 248;
  const PREVIEW_MAX_H = 264;
  const pxPerIn = Math.min(PREVIEW_MAX_W / paperW, PREVIEW_MAX_H / paperH);
  const paperBoxW = Math.max(40, Math.round(paperW * pxPerIn));
  const paperBoxH = Math.max(40, Math.round(paperH * pxPerIn));
  const padT = Math.round(marginTop * pxPerIn);
  const padR = Math.round(marginRight * pxPerIn);
  const padB = Math.round(marginBottom * pxPerIn);
  const padL = Math.round(marginLeft * pxPerIn);
  const imgBoxW = Math.max(4, Math.round(drawW * pxPerIn));
  const imgBoxH = Math.max(4, Math.round(drawH * pxPerIn));

  const gridDims = getGridDims(handlingTab, pagesPerSheet);

  const openPageSetting = () => {
    setDraftPaperSize(paperSize);
    setDraftOrientation(orientation === 'landscape' ? 'landscape' : orientation === 'portrait' ? 'portrait' : pageOrientation);
    setDraftLeft(marginLeft);
    setDraftRight(marginRight);
    setDraftTop(marginTop);
    setDraftBottom(marginBottom);
    setPageSettingOpen(true);
  };

  const applyPageSetting = () => {
    setPaperSize(draftPaperSize);
    setPageOrientation(draftOrientation);
    setOrientation(draftOrientation);
    setMarginLeft(draftLeft);
    setMarginRight(draftRight);
    setMarginTop(draftTop);
    setMarginBottom(draftBottom);
    setPageSettingOpen(false);
  };

  const handlePrintNow = async () => {
    if (!file) {
      window.print();
      onClose();
      return;
    }
    if (selectedPages.length === 0) {
      setPrintError('No pages match the selected Print Range / Subset.');
      return;
    }

    setPrinting(true);
    setPrintError(null);
    setPrintProgress(`Preparing 0 / ${selectedPages.length} pages...`);

    let usedShared = false;
    let disposableDoc: any = null;
    let realFile: File | null = null;

    try {
      realFile = await resolvePdfFile(file, fileName);
      if (!realFile) {
        throw new Error('Could not access raw PDF file for printing.');
      }
      let doc: any;
      try {
        doc = await loadPDFDocument(realFile);
        usedShared = true;
      } catch {
        disposableDoc = await loadDisposablePDFDocument(realFile);
        doc = disposableDoc;
      }

      const uniquePages = Array.from(new Set(selectedPages));
      const renderedMap = new Map<number, RenderedPageInfo>();

      for (let i = 0; i < uniquePages.length; i += 1) {
        const pNum = uniquePages[i];
        setPrintProgress(`Rendering page ${i + 1} / ${uniquePages.length}...`);
        const scaleForPrint = printAsImage ? 2.4 : 1.9;
        const rendered = await renderPdfPageDataUrl(doc, pNum, scaleForPrint, true, printWhat === 'doc-markups');
        let finalUrl = grayscale ? await applyGrayscaleDataUrl(rendered.dataUrl) : rendered.dataUrl;
        let outW = rendered.wIn;
        let outH = rendered.hIn;
        if (handlingTab === 'scale' && shouldRotatePageContent(outW, outH, paperW, paperH, autoRotate)) {
          finalUrl = await rotateDataUrl90CCW(finalUrl);
          const tmp = outW;
          outW = outH;
          outH = tmp;
        }
        renderedMap.set(pNum, {
          dataUrl: finalUrl,
          wIn: outW,
          hIn: outH,
        });
      }

      const printSheets = buildPrintSheets(selectedPages, copies, collate, handlingTab, pagesPerSheet);
      const printHtml = buildPrintHtmlDocument({
        fileName, paperW, paperH, marginTop, marginRight, marginBottom, marginLeft,
        autoCenter, bleedMarks, handlingTab, pagesPerSheet, scaleMode, customScale,
        printSheets, renderedMap,
      });
      setPrintProgress('Opening system printer dialog...');

      const iframe = document.createElement('iframe');
      iframe.style.position = 'fixed';
      iframe.style.right = '0';
      iframe.style.bottom = '0';
      iframe.style.width = '1px';
      iframe.style.height = '1px';
      iframe.style.opacity = '0';
      iframe.style.pointerEvents = 'none';
      iframe.style.border = '0';
      document.body.appendChild(iframe);

      const docWin = iframe.contentWindow;
      const docRef = iframe.contentDocument || docWin?.document;
      if (!docWin || !docRef) {
        iframe.remove();
        throw new Error('Could not initialize print frame.');
      }

      docRef.open();
      docRef.write(printHtml);
      docRef.close();

      await new Promise<void>((resolve) => {
        const imgs = Array.from(docRef.images);
        if (imgs.length === 0) {
          setTimeout(resolve, 150);
          return;
        }
        let done = 0;
        const finish = () => {
          done += 1;
          if (done >= imgs.length) setTimeout(resolve, 120);
        };
        imgs.forEach((img) => {
          if (img.complete) finish();
          else {
            img.onload = finish;
            img.onerror = finish;
          }
        });
        setTimeout(resolve, 5000);
      });

      let cleaned = false;
      const cleanupFrame = () => { if (!cleaned) { cleaned = true; iframe.remove(); } };
      docWin.addEventListener('afterprint', () => setTimeout(cleanupFrame, 500), { once: true });
      setTimeout(cleanupFrame, 600000);
      docWin.focus();
      docWin.print();

      setPrinting(false);
      setPrintProgress('');
      onClose();
    } catch (err: any) {
      console.error('Print failed:', err);
      setPrintError(err?.message || 'Failed to prepare pages for printing.');
      setPrinting(false);
      setPrintProgress('');
    } finally {
      if (usedShared && realFile) void releasePDFDocument(realFile).catch(() => undefined);
      if (disposableDoc?.destroy) void disposableDoc.destroy().catch(() => undefined);
    }
  };

  const psBase = PAPER_SIZES[draftPaperSize];
  const psW = draftOrientation === 'landscape' ? Math.max(psBase.w, psBase.h) : Math.min(psBase.w, psBase.h);
  const psH = draftOrientation === 'landscape' ? Math.min(psBase.w, psBase.h) : Math.max(psBase.w, psBase.h);
  const psPrintW = Math.max(0, psW - draftLeft - draftRight);
  const psPrintH = Math.max(0, psH - draftTop - draftBottom);
  const psPx = Math.min(110 / psW, 130 / psH);

  return (
    <div
      className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/60 p-3 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="Print PDF"
    >
      <div className="flex max-h-[94vh] w-full max-w-[980px] flex-col overflow-hidden rounded-xl border border-[var(--border-strong)] bg-[var(--surface-canvas)] text-[var(--text-primary)] shadow-2xl">
        <div className="flex h-11 shrink-0 items-center justify-between border-b border-[var(--border-strong)] px-4">
          <div className="flex items-center gap-2 text-sm font-bold">
            <Printer size={16} className="text-emerald-500" />
            <span>Print</span>
            <span className="hidden truncate text-xs font-normal text-[var(--text-secondary)] sm:inline">
              — {fileName}
            </span>
          </div>
          <button
            type="button"
            disabled={printing}
            onClick={onClose}
            className="rounded p-1 text-[var(--text-secondary)] hover:bg-[var(--surface-elevated)] hover:text-[var(--text-primary)]"
          >
            <X size={16} />
          </button>
        </div>

        <div className="grid min-h-0 flex-1 grid-cols-1 gap-3 overflow-y-auto p-3.5 lg:grid-cols-12">
          <div className="space-y-3 lg:col-span-8">
            <div className="rounded-lg border border-[var(--border-strong)] p-3">
              <div className="mb-2.5 flex flex-wrap items-center gap-2">
                <label className="text-xs font-semibold text-[var(--text-secondary)]">Printer:</label>
                <div className="min-w-[200px] flex-1 rounded border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-2.5 py-1.5 text-xs font-medium">
                  System Default Printer (select physical printer on OK)
                </div>
                <button
                  type="button"
                  onClick={openPageSetting}
                  className="rounded border border-[var(--border-strong)] px-2.5 py-1.5 text-xs font-medium hover:bg-[var(--surface-elevated)]"
                >
                  Properties
                </button>
              </div>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs">
                <label className="inline-flex items-center gap-1.5">
                  <span className="text-[var(--text-secondary)]">Copies:</span>
                  <input
                    type="number"
                    min={1}
                    max={50}
                    value={copies}
                    onChange={(e) => setCopies(Math.max(1, Math.min(50, Number(e.target.value) || 1)))}
                    className="w-14 rounded border border-[var(--border-strong)] bg-[var(--surface-canvas)] px-2 py-1 text-xs"
                  />
                </label>
                <label className="inline-flex items-center gap-1.5">
                  <input type="checkbox" checked={collate} onChange={(e) => setCollate(e.target.checked)} />
                  Collate
                </label>
                <label className="inline-flex items-center gap-1.5">
                  <input type="checkbox" checked={grayscale} onChange={(e) => setGrayscale(e.target.checked)} />
                  Print as grayscale
                </label>
                <label className="inline-flex items-center gap-1.5">
                  <input type="checkbox" checked={printAsImage} onChange={(e) => setPrintAsImage(e.target.checked)} />
                  Print as image
                </label>
                <label className="inline-flex items-center gap-1.5">
                  <input type="checkbox" checked={bleedMarks} onChange={(e) => setBleedMarks(e.target.checked)} />
                  Bleed Marks
                </label>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              <div className="rounded-lg border border-[var(--border-strong)] p-3 text-xs">
                <div className="mb-2 font-bold text-[var(--text-secondary)]">Print Range</div>
                <div className="space-y-1.5">
                  <label className="flex items-center gap-2">
                    <input type="radio" name="prange" checked={rangeMode === 'current'} onChange={() => setRangeMode('current')} />
                    Current page ({pageNumber})
                  </label>
                  <label className="flex items-center gap-2">
                    <input type="radio" name="prange" checked={rangeMode === 'all'} onChange={() => setRangeMode('all')} />
                    All pages (1 - {pageCount})
                  </label>
                  <div className="flex items-center gap-2">
                    <label className="inline-flex items-center gap-2">
                      <input type="radio" name="prange" checked={rangeMode === 'custom'} onChange={() => setRangeMode('custom')} />
                      Pages:
                    </label>
                    <input
                      type="text"
                      value={customRange}
                      onFocus={() => setRangeMode('custom')}
                      onChange={(e) => { setRangeMode('custom'); setCustomRange(e.target.value); }}
                      placeholder="1, 3-5"
                      className="min-w-0 flex-1 rounded border border-[var(--border-strong)] bg-[var(--surface-canvas)] px-2 py-1 text-xs"
                    />
                    <span className="text-[var(--text-secondary)]">/ {pageCount}</span>
                  </div>
                  <div className="pl-5 text-[11px] text-[var(--text-secondary)]">Sample: 1,5-9,12</div>
                  <div className="flex items-center gap-2 pt-1">
                    <span className="text-[var(--text-secondary)]">Subset:</span>
                    <select
                      value={subset}
                      onChange={(e) => setSubset(e.target.value as SubsetMode)}
                      className="flex-1 rounded border border-[var(--border-strong)] bg-[var(--surface-canvas)] px-2 py-1 text-xs"
                    >
                      <option value="all">All pages in range</option>
                      <option value="odd">Odd pages only</option>
                      <option value="even">Even pages only</option>
                    </select>
                  </div>
                  <label className="flex items-center gap-2 pt-0.5">
                    <input type="checkbox" checked={reversePages} onChange={(e) => setReversePages(e.target.checked)} />
                    Reverse pages
                  </label>
                </div>
              </div>

              <div className="space-y-3">
                <div className="rounded-lg border border-[var(--border-strong)] p-3 text-xs">
                  <div className="mb-2 space-y-1.5">
                    <label className="flex items-center gap-2">
                      <input type="checkbox" checked={autoRotate} onChange={(e) => setAutoRotate(e.target.checked)} />
                      Auto-Rotate
                    </label>
                    <label className="flex items-center gap-2">
                      <input type="checkbox" checked={autoCenter} onChange={(e) => setAutoCenter(e.target.checked)} />
                      Auto-Center
                    </label>
                  </div>
                  <div className="mb-1 font-bold text-[var(--text-secondary)]">Orientation</div>
                  <select
                    value={orientation}
                    onChange={(e) => {
                      const next = e.target.value as OrientationMode;
                      setOrientation(next);
                      if (next === 'portrait' || next === 'landscape') {
                        setPageOrientation(next);
                      }
                    }}
                    className="w-full rounded border border-[var(--border-strong)] bg-[var(--surface-canvas)] px-2 py-1.5 text-xs"
                  >
                    <option value="auto">Auto portrait/landscape</option>
                    <option value="portrait">Portrait</option>
                    <option value="landscape">Landscape</option>
                  </select>
                </div>

                <div className="rounded-lg border border-[var(--border-strong)] p-3 text-xs space-y-2.5">
                  <div>
                    <div className="mb-1 font-bold text-[var(--text-secondary)]">Color Mode</div>
                    <select
                      value={grayscale ? 'bw' : 'color'}
                      onChange={(e) => setGrayscale(e.target.value === 'bw')}
                      className="w-full rounded border border-[var(--border-strong)] bg-[var(--surface-canvas)] px-2 py-1.5 text-xs"
                    >
                      <option value="color">Color</option>
                      <option value="bw">Black & White (Grayscale)</option>
                    </select>
                  </div>
                  <div>
                    <div className="mb-1 font-bold text-[var(--text-secondary)]">Print What</div>
                    <select
                      value={printWhat}
                      onChange={(e) => setPrintWhat(e.target.value as 'doc-markups' | 'doc')}
                      className="w-full rounded border border-[var(--border-strong)] bg-[var(--surface-canvas)] px-2 py-1.5 text-xs"
                    >
                      <option value="doc-markups">Document and markups</option>
                      <option value="doc">Document only</option>
                    </select>
                  </div>
                </div>
              </div>
            </div>

            <div className="rounded-lg border border-[var(--border-strong)] p-3 text-xs">
              <div className="mb-2 font-bold text-[var(--text-secondary)]">Print Handling</div>
              <div className="mb-3 grid grid-cols-3 gap-2">
                {[
                  { id: 'scale', label: 'Scale' },
                  { id: 'multiple', label: 'Multiple Pages Per Sheet' },
                  { id: 'booklet', label: 'Booklet' },
                ].map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => {
                      setHandlingTab(tab.id as HandlingTab);
                      setPreviewSheetIdx(0);
                    }}
                    className={`rounded-md border px-2 py-1.5 text-center text-xs font-semibold transition ${
                      handlingTab === tab.id
                        ? 'border-emerald-500 bg-emerald-500/15 text-emerald-400'
                        : 'border-[var(--border-strong)] hover:bg-[var(--surface-elevated)]'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              {handlingTab === 'scale' && (
                <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                  <label className="flex items-center gap-2">
                    <input type="radio" name="pscale" checked={scaleMode === 'none'} onChange={() => setScaleMode('none')} />
                    None (Actual size)
                  </label>
                  <label className="flex items-center gap-2">
                    <input type="radio" name="pscale" checked={scaleMode === 'fit'} onChange={() => setScaleMode('fit')} />
                    Fit to printer margins
                  </label>
                  <label className="flex items-center gap-2">
                    <input type="radio" name="pscale" checked={scaleMode === 'reduce'} onChange={() => setScaleMode('reduce')} />
                    Reduce to printer margins
                  </label>
                  <div className="flex items-center gap-2">
                    <label className="inline-flex items-center gap-2">
                      <input type="radio" name="pscale" checked={scaleMode === 'custom'} onChange={() => setScaleMode('custom')} />
                      Custom scale:
                    </label>
                    <input
                      type="number"
                      min={10}
                      max={400}
                      value={customScale}
                      onFocus={() => setScaleMode('custom')}
                      onChange={(e) => { setScaleMode('custom'); setCustomScale(Math.max(10, Math.min(400, Number(e.target.value) || 100))); }}
                      className="w-16 rounded border border-[var(--border-strong)] bg-[var(--surface-canvas)] px-2 py-0.5 text-xs"
                    />
                    <span>%</span>
                  </div>
                </div>
              )}

              {handlingTab === 'multiple' && (
                <div className="flex items-center gap-3">
                  <span className="text-[var(--text-secondary)]">Pages per sheet:</span>
                  <select
                    value={pagesPerSheet}
                    onChange={(e) => {
                      setPagesPerSheet(Number(e.target.value) as 2 | 4 | 6 | 9);
                      setPreviewSheetIdx(0);
                    }}
                    className="rounded border border-[var(--border-strong)] bg-[var(--surface-canvas)] px-2 py-1 text-xs"
                  >
                    <option value={2}>2 pages per sheet (2×1)</option>
                    <option value={4}>4 pages per sheet (2×2)</option>
                    <option value={6}>6 pages per sheet (3×2)</option>
                    <option value={9}>9 pages per sheet (3×3)</option>
                  </select>
                </div>
              )}

              {handlingTab === 'booklet' && (
                <div className="text-[var(--text-secondary)]">
                  Booklet 2-up spread layout on {PAPER_SIZES[paperSize].label} ({paperW.toFixed(2)} × {paperH.toFixed(2)} in).
                </div>
              )}
            </div>
          </div>

          <div className="flex flex-col rounded-lg border border-[var(--border-strong)] p-3 text-xs lg:col-span-4">
            <div className="mb-1 flex items-center justify-between">
              <span className="font-bold text-[var(--text-secondary)]">Preview</span>
              <span className="rounded bg-[var(--surface-elevated)] px-1.5 py-0.5 text-[10px] font-semibold uppercase text-emerald-400">
                {paperW > paperH ? 'Landscape' : 'Portrait'}
              </span>
            </div>
            <div className="mb-2 space-y-0.5 text-[11px] text-[var(--text-secondary)]">
              <div>
                Zoom: <strong className="text-[var(--text-primary)]">{handlingTab === 'scale' ? `${zoomPct.toFixed(1)}%` : `${gridDims.perSheet}-up Fit`}</strong>
              </div>
              <div>Document: {effDocW.toFixed(2)} × {effDocH.toFixed(2)} in</div>
              <div>Paper: {paperW.toFixed(2)} × {paperH.toFixed(2)} in ({PAPER_SIZES[paperSize].label})</div>
            </div>

            <div className="flex min-h-[276px] flex-1 items-center justify-center rounded border border-[var(--border-strong)] bg-neutral-200/90 p-2 dark:bg-neutral-900">
              {previewSheets.length === 0 ? (
                <span className="px-3 text-center text-xs text-neutral-500">
                  No pages match selected Range / Subset.
                </span>
              ) : (
                <div
                  style={{
                    width: `${paperBoxW}px`,
                    height: `${paperBoxH}px`,
                    padding: `${padT}px ${padR}px ${padB}px ${padL}px`,
                  }}
                  className="relative box-border overflow-hidden bg-white shadow-lg transition-all duration-150"
                >
                  {previewLoading && activeSheet.some((p) => typeof p === 'number' && !previewPages[p]) ? (
                    <div className="flex h-full w-full items-center justify-center">
                      <Loader2 size={22} className="animate-spin text-neutral-500" />
                    </div>
                  ) : previewError ? (
                    <div className="flex h-full w-full items-center justify-center px-2 text-center text-[11px] text-red-600">
                      {previewError}
                    </div>
                  ) : handlingTab === 'scale' ? (
                    <div
                      className={`flex h-full w-full overflow-hidden ${
                        autoCenter ? 'items-center justify-center' : 'items-start justify-start'
                      }`}
                    >
                      {firstPageInfo ? (
                        rotateContent ? (
                          <div
                            style={{
                              width: `${imgBoxW}px`,
                              height: `${imgBoxH}px`,
                              outline: bleedMarks ? '1px dashed #555' : 'none',
                              outlineOffset: '-1px',
                            }}
                            className="relative flex shrink-0 items-center justify-center overflow-hidden"
                          >
                            <img
                              src={firstPageInfo.dataUrl}
                              alt={`Preview page ${firstPageNum}`}
                              style={{
                                width: `${imgBoxH}px`,
                                height: `${imgBoxW}px`,
                                maxWidth: 'none',
                                maxHeight: 'none',
                                transform: 'rotate(-90deg)',
                                filter: grayscale ? 'grayscale(100%)' : 'none',
                              }}
                              className="block shrink-0"
                            />
                          </div>
                        ) : (
                          <img
                            src={firstPageInfo.dataUrl}
                            alt={`Preview page ${firstPageNum}`}
                            style={{
                              width: `${imgBoxW}px`,
                              height: `${imgBoxH}px`,
                              filter: grayscale ? 'grayscale(100%)' : 'none',
                              outline: bleedMarks ? '1px dashed #555' : 'none',
                              outlineOffset: '-1px',
                            }}
                            className="block shrink-0"
                          />
                        )
                      ) : (
                        <span className="text-[11px] text-neutral-500">Loading...</span>
                      )}
                    </div>
                  ) : (
                    <div
                      style={{
                        display: 'grid',
                        gridTemplateColumns: `repeat(${gridDims.cols}, 1fr)`,
                        gridTemplateRows: `repeat(${gridDims.rows}, 1fr)`,
                        gap: '3px',
                      }}
                      className="h-full w-full overflow-hidden"
                    >
                      {activeSheet.map((pNum, idx) => {
                        const info = typeof pNum === 'number' ? previewPages[pNum] : undefined;
                        return (
                          <div key={`${pNum ?? 'blank'}-${idx}`} className="flex h-full w-full items-center justify-center overflow-hidden border border-neutral-200/70">
                            {info ? (
                              <img
                                src={info.dataUrl}
                                alt={`Page ${pNum}`}
                                style={{
                                  filter: grayscale ? 'grayscale(100%)' : 'none',
                                  outline: bleedMarks ? '1px dashed #555' : 'none',
                                }}
                                className="max-h-full max-w-full object-contain"
                              />
                            ) : (
                              <span className="text-[9px] text-neutral-400">{pNum === null ? 'Blank' : '...'}</span>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </div>

            <div className="mt-2.5 flex items-center justify-between gap-2">
              <button
                type="button"
                disabled={safeSheetIdx <= 0}
                onClick={() => setPreviewSheetIdx((i) => Math.max(0, i - 1))}
                className="rounded border border-[var(--border-strong)] p-1 disabled:opacity-40"
              >
                <ChevronLeft size={14} />
              </button>
              <input
                type="range"
                min={0}
                max={Math.max(0, previewSheets.length - 1)}
                disabled={previewSheets.length <= 1}
                value={safeSheetIdx}
                onChange={(e) => setPreviewSheetIdx(Number(e.target.value))}
                className="min-w-0 flex-1 accent-emerald-500 disabled:opacity-40"
              />
              <button
                type="button"
                disabled={safeSheetIdx >= previewSheets.length - 1}
                onClick={() => setPreviewSheetIdx((i) => Math.min(previewSheets.length - 1, i + 1))}
                className="rounded border border-[var(--border-strong)] p-1 disabled:opacity-40"
              >
                <ChevronRight size={14} />
              </button>
              <span className="shrink-0 text-[11px] text-[var(--text-secondary)]">
                {previewSheets.length === 0
                  ? '0 of 0'
                  : handlingTab === 'scale'
                  ? `Page ${firstPageNum ?? 1} of ${previewSheets.length}`
                  : `Sheet ${safeSheetIdx + 1} of ${previewSheets.length}`}
              </span>
            </div>
          </div>
        </div>

        {(printError || printProgress) && (
          <div className="border-t border-[var(--border-strong)] px-4 py-2 text-xs">
            {printError ? (
              <span className="font-medium text-red-400">{printError}</span>
            ) : (
              <span className="inline-flex items-center gap-2 font-medium text-emerald-400">
                <Loader2 size={14} className="animate-spin" />
                {printProgress}
              </span>
            )}
          </div>
        )}

        <div className="flex shrink-0 items-center justify-between border-t border-[var(--border-strong)] px-4 py-2.5">
          <button
            type="button"
            disabled={printing}
            onClick={openPageSetting}
            className="inline-flex items-center gap-1.5 rounded-md border border-[var(--border-strong)] px-3 py-1.5 text-xs font-semibold hover:bg-[var(--surface-elevated)]"
          >
            <SlidersHorizontal size={14} />
            Page Setting
          </button>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={printing || selectedPages.length === 0}
              onClick={() => void handlePrintNow()}
              className="inline-flex items-center gap-1.5 rounded-md bg-emerald-600 px-5 py-1.5 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
            >
              {printing ? <Loader2 size={14} className="animate-spin" /> : <Printer size={14} />}
              {printing ? 'Preparing...' : 'OK (Print)'}
            </button>
            <button
              type="button"
              disabled={printing}
              onClick={onClose}
              className="rounded-md border border-[var(--border-strong)] px-4 py-1.5 text-xs font-semibold hover:bg-[var(--surface-elevated)]"
            >
              Cancel
            </button>
          </div>
        </div>
      </div>

      {pageSettingOpen && (
        <div className="fixed inset-0 z-[10000] flex items-center justify-center bg-black/50 p-3">
          <div className="w-full max-w-[540px] rounded-xl border border-[var(--border-strong)] bg-[var(--surface-canvas)] text-[var(--text-primary)] shadow-2xl">
            <div className="flex h-10 items-center justify-between border-b border-[var(--border-strong)] px-4 text-xs font-bold">
              <span>Page Setting</span>
              <button type="button" onClick={() => setPageSettingOpen(false)} className="rounded p-1 hover:bg-[var(--surface-elevated)]">
                <X size={15} />
              </button>
            </div>
            <div className="grid grid-cols-1 gap-4 p-4 text-xs sm:grid-cols-12">
              <div className="space-y-3 sm:col-span-7">
                <div className="flex items-center gap-4">
                  <span className="w-20 text-[var(--text-secondary)]">Orientation:</span>
                  <label className="inline-flex items-center gap-1.5">
                    <input
                      type="radio"
                      name="ps-orient"
                      checked={draftOrientation === 'portrait'}
                      onChange={() => setDraftOrientation('portrait')}
                    />
                    Portrait
                  </label>
                  <label className="inline-flex items-center gap-1.5">
                    <input
                      type="radio"
                      name="ps-orient"
                      checked={draftOrientation === 'landscape'}
                      onChange={() => setDraftOrientation('landscape')}
                    />
                    Landscape
                  </label>
                </div>

                <div className="flex items-center gap-4">
                  <span className="w-20 text-[var(--text-secondary)]">Page Size:</span>
                  <select
                    value={draftPaperSize}
                    onChange={(e) => setDraftPaperSize(e.target.value as PaperKey)}
                    className="flex-1 rounded border border-[var(--border-strong)] bg-[var(--surface-canvas)] px-2 py-1.5 text-xs"
                  >
                    {Object.entries(PAPER_SIZES).map(([key, info]) => (
                      <option key={key} value={key}>
                        {info.label} ({info.w} × {info.h} in)
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1.5 pt-1">
                  <div className="font-semibold text-[var(--text-secondary)]">Page Margins (inch):</div>
                  {[
                    ['Left', draftLeft, setDraftLeft],
                    ['Right', draftRight, setDraftRight],
                    ['Top', draftTop, setDraftTop],
                    ['Bottom', draftBottom, setDraftBottom],
                  ].map(([lbl, val, setter]: any) => (
                    <div key={lbl} className="flex items-center gap-3 pl-6">
                      <span className="w-14 text-[var(--text-secondary)]">{lbl}</span>
                      <input
                        type="number"
                        step="0.01"
                        min={0}
                        max={3}
                        value={val}
                        onChange={(e) => setter(Math.max(0, Math.min(3, Number(e.target.value) || 0)))}
                        className="w-20 rounded border border-[var(--border-strong)] bg-[var(--surface-canvas)] px-2 py-1 text-xs"
                      />
                      <span className="text-[var(--text-secondary)]">inch</span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="flex flex-col items-center justify-center rounded-lg border border-[var(--border-strong)] p-3 sm:col-span-5">
                <div className="mb-1 text-[11px] font-semibold text-[var(--text-secondary)]">Preview</div>
                <div className="mb-1 text-[10px] text-[var(--text-secondary)]">← {psPrintW.toFixed(3)} in →</div>
                <div className="flex items-center gap-1.5">
                  <div className="text-[10px] text-[var(--text-secondary)] [writing-mode:vertical-rl]">
                    {psPrintH.toFixed(3)} in
                  </div>
                  <div
                    style={{
                      width: `${Math.round(psW * psPx)}px`,
                      height: `${Math.round(psH * psPx)}px`,
                    }}
                    className="border-2 border-[var(--text-primary)] bg-white shadow-inner transition-all duration-150"
                  />
                </div>
              </div>
            </div>

            <div className="flex justify-end gap-2 border-t border-[var(--border-strong)] px-4 py-2.5">
              <button
                type="button"
                onClick={applyPageSetting}
                className="rounded-md bg-emerald-600 px-4 py-1.5 text-xs font-bold text-white hover:bg-emerald-700"
              >
                OK
              </button>
              <button
                type="button"
                onClick={() => setPageSettingOpen(false)}
                className="rounded-md border border-[var(--border-strong)] px-4 py-1.5 text-xs font-semibold hover:bg-[var(--surface-elevated)]"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
