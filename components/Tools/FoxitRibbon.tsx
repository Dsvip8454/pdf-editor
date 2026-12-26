import { t } from '../../services/i18n/core.ts';
import type { NavigationMode } from './editorNavigation';
import { FoxitFileBackstage } from './FoxitFileBackstage';
import { createContext as createIKContext } from 'react';
export const IKTextMode = createIKContext<{active:boolean; disabled:boolean; start:()=>void} | null>(null);
import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Hand, ArrowDown, ArrowRight, BookOpen, Camera, CheckSquare, ChevronDown, ChevronLeft, ChevronRight, Circle, Crop, Eraser, Eye,
  FileImage, FilePlus, FileSpreadsheet, FileText, Files, Hash, HelpCircle,
  Highlighter, ImagePlus, Layers, Lock, Minus, PenTool, Redo2, RotateCcw,
  RotateCw, Ruler, Save, Scissors, Search, Share2, ShieldCheck, Sparkles,
  Square, Stamp, StickyNote, Trash2, Type, Undo2, Unlock, Volume2, VolumeX,
  Wrench, ZoomIn, ZoomOut,
} from 'lucide-react';

export type QuickPresetKind =
  | 'highlight'
  | 'whiteout'
  | 'redact'
  | 'note'
  | 'stamp-approved'
  | 'stamp-paid'
  | 'stamp-confidential'
  | 'stamp-draft'
  | 'shape-rectangle'
  | 'shape-rounded-rect'
  | 'shape-ellipse'
  | 'shape-triangle'
  | 'shape-diamond'
  | 'shape-pentagon'
  | 'shape-hexagon'
  | 'shape-star'
  | 'shape-heart'
  | 'shape-line'
  | 'shape-arrow'
  | 'shape-double-arrow'
  | 'shape-checkmark'
  | 'shape-cross';

type RibbonTab =
  | 'home'
  | 'convert'
  | 'edit'
  | 'organize'
  | 'comment'
  | 'view'
  | 'form'
  | 'protect'
  | 'share';

interface FoxitRibbonProps {
  objectSession: boolean;
  navigation: NavigationMode;
  onNavigation: (mode: NavigationMode) => void;
  canUndo: boolean;
  canRedo: boolean;
  canSave: boolean;
  isProcessing: boolean;
  findOpen: boolean;
  editObjectsOpen: boolean;
  onToggleEditObjects: () => void;
  zoom: number;
  pageNumber: number;
  pageCount: number;
  fileName: string;
  file?: any;
  onCloseFile?: () => void;
  onUndo: () => void;
  onRedo: () => void;
  onToggleFind: () => void;
  onAddText: () => void;
  onAddImage: () => void;
  onQuickPreset: (preset: QuickPresetKind) => void;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onResetZoom: () => void;
  onGoToPage: (pageIndex: number) => void;
  onSave: () => void;
  getPageText: () => string;
}

const TABS: Array<{ id: RibbonTab; label: string }> = [
  { id: 'home', label: 'Home' },
  { id: 'convert', label: 'Convert' },
  { id: 'edit', label: 'Edit' },
  { id: 'organize', label: 'Organize' },
  { id: 'comment', label: 'Comment' },
  { id: 'view', label: 'View' },
  { id: 'form', label: 'Form' },
  { id: 'protect', label: 'Protect' },
  { id: 'share', label: 'Share' },
];

const RibbonButton: React.FC<{
  icon: React.ReactNode;
  label: string;
  onClick: () => void;
  disabled?: boolean;
  active?: boolean;
  primary?: boolean;
  title?: string;
}> = ({ icon, label, onClick, disabled, active, primary, title }) => (
  <button
    type="button"
    onClick={onClick}
    disabled={disabled}
    aria-pressed={active}
    title={title ?? label}
    className={`chef-pressable flex min-w-[60px] shrink-0 flex-col items-center justify-center gap-1 rounded-xl px-2.5 py-1.5 text-[11px] font-semibold leading-tight transition-colors disabled:opacity-45 ${
      primary
        ? 'bg-[#11665a] text-white hover:bg-[#0d5248] dark:bg-[#1fa38d] dark:text-[#06211d]'
        : active
          ? 'bg-[var(--accent-quiet)] text-[var(--accent-on-quiet)] ring-1 ring-inset ring-[var(--accent-rest)]/40'
          : 'text-[var(--text-primary)] hover:bg-[var(--surface-sunken)]'
    }`}
  >
    <span className={primary ? 'text-white dark:text-[#06211d]' : 'text-[var(--accent-rest)]'}>{icon}</span>
    <span className="whitespace-nowrap">{label}</span>
  </button>
);

const RibbonLink: React.FC<{
  to: string;
  icon: React.ReactNode;
  label: string;
  title?: string;
}> = ({ to, icon, label, title }) => (
  <Link
    to={to}
    title={title ?? label}
    className="chef-pressable flex min-w-[60px] shrink-0 flex-col items-center justify-center gap-1 rounded-xl px-2.5 py-1.5 text-[11px] font-semibold leading-tight text-[var(--text-primary)] transition-colors hover:bg-[var(--surface-sunken)]"
  >
    <span className="text-[var(--accent-rest)]">{icon}</span>
    <span className="whitespace-nowrap">{label}</span>
  </Link>
);

const Divider = () => <span aria-hidden className="mx-1 h-9 w-px shrink-0 bg-[var(--border-hairline)]" />;

const SHAPE_OPTIONS: Array<{ preset: QuickPresetKind; label: string; svg: React.ReactNode }> = [
  { preset: 'shape-rectangle', label: 'Rectangle', svg: <rect x="3" y="5" width="18" height="14" rx="1" fill="none" stroke="currentColor" strokeWidth="1.8" /> },
  { preset: 'shape-rounded-rect', label: 'Rounded', svg: <rect x="3" y="5" width="18" height="14" rx="4.5" fill="none" stroke="currentColor" strokeWidth="1.8" /> },
  { preset: 'shape-ellipse', label: 'Circle / Oval', svg: <ellipse cx="12" cy="12" rx="9" ry="7" fill="none" stroke="currentColor" strokeWidth="1.8" /> },
  { preset: 'shape-triangle', label: 'Triangle', svg: <polygon points="12,3 21,20 3,20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" /> },
  { preset: 'shape-diamond', label: 'Diamond', svg: <polygon points="12,2.5 21.5,12 12,21.5 2.5,12" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" /> },
  { preset: 'shape-pentagon', label: 'Pentagon', svg: <polygon points="12,2.5 21,9.5 17.5,20.5 6.5,20.5 3,9.5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" /> },
  { preset: 'shape-hexagon', label: 'Hexagon', svg: <polygon points="7,3.5 17,3.5 21.5,12 17,20.5 7,20.5 2.5,12" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" /> },
  { preset: 'shape-star', label: 'Star', svg: <polygon points="12,2.5 14.8,9 21.5,9.5 16.4,14 18,20.8 12,17.2 6,20.8 7.6,14 2.5,9.5 9.2,9" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" /> },
  { preset: 'shape-heart', label: 'Heart', svg: <path d="M12 20.5 L5.5 14.2 C2.8 11.5 3 7.2 6.2 5.4 C8.4 4.2 10.8 5.2 12 7.2 C13.2 5.2 15.6 4.2 17.8 5.4 C21 7.2 21.2 11.5 18.5 14.2 Z" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" /> },
  { preset: 'shape-line', label: 'Line', svg: <line x1="4" y1="20" x2="20" y2="4" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /> },
  { preset: 'shape-arrow', label: 'Arrow', svg: <><line x1="4" y1="19" x2="19" y2="5" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" /><polyline points="12,5 19,5 19,12" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" /></> },
  { preset: 'shape-double-arrow', label: '2-Way Arrow', svg: <><line x1="5" y1="19" x2="19" y2="5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" /><polyline points="13,5 19,5 19,11" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /><polyline points="11,19 5,19 5,13" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></> },
  { preset: 'shape-checkmark', label: 'Checkmark', svg: <polyline points="4,13 9.5,18.5 20,6" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" /> },
  { preset: 'shape-cross', label: 'Cross', svg: <><line x1="5" y1="5" x2="19" y2="19" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /><line x1="19" y1="5" x2="5" y2="19" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></> },
];

const AddShapeMenu: React.FC<{ onPick: (preset: QuickPresetKind) => void }> = ({ onPick }) => {
  const [open, setOpen] = React.useState(false);
  const [pos, setPos] = React.useState<{ top: number; left: number }>({ top: 0, left: 0 });
  const wrapRef = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    if (!open) return;
    const onDocDown = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onDocDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDocDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const toggle = () => {
    if (!open && wrapRef.current) {
      const r = wrapRef.current.getBoundingClientRect();
      setPos({ top: r.bottom + 6, left: Math.max(8, Math.min(r.left, window.innerWidth - 310)) });
    }
    setOpen((v) => !v);
  };

  return (
    <div ref={wrapRef} className="relative inline-flex">
      <RibbonButton
        icon={
          <span className="inline-flex items-center gap-0.5">
            <Square size={16} />
            <ChevronDown size={12} />
          </span>
        }
        label="Add Shape"
        active={open}
        onClick={toggle}
        title="Insert shapes (rectangle, circle, triangle, star, arrow, etc.)"
      />
      {open && (
        <div
          style={{ position: 'fixed', top: pos.top, left: pos.left, zIndex: 9999 }}
          className="w-[296px] rounded-xl border border-[var(--border-strong)] bg-[var(--surface-canvas)] p-2.5 shadow-2xl"
        >
          <div className="mb-2 flex items-center justify-between px-1">
            <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--text-secondary)]">Choose Shape</span>
            <span className="text-[10px] text-[var(--text-secondary)]">Click to add</span>
          </div>
          <div className="grid grid-cols-3 gap-1.5">
            {SHAPE_OPTIONS.map((item) => (
              <button
                key={item.preset}
                type="button"
                onClick={() => {
                  onPick(item.preset);
                  setOpen(false);
                }}
                className="flex flex-col items-center justify-center gap-1 rounded-lg border border-transparent px-1.5 py-2 text-[var(--text-primary)] transition hover:border-[var(--accent-rest)] hover:bg-[var(--surface-elevated)]"
              >
                <svg viewBox="0 0 24 24" className="h-5 w-5 text-emerald-500">
                  {item.svg}
                </svg>
                <span className="text-[11px] font-medium leading-tight text-[var(--text-secondary)]">{item.label}</span>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};

export const FoxitRibbon: React.FC<FoxitRibbonProps> = ({
  objectSession, navigation, onNavigation, file, onCloseFile, canUndo,
  canRedo,
  canSave,
  isProcessing,
  findOpen,
  editObjectsOpen,
  onToggleEditObjects,
  zoom,
  pageNumber,
  pageCount,
  fileName,
  onUndo,
  onRedo,
  onToggleFind,
  onAddText,
  onAddImage,
  onQuickPreset,
  onZoomIn,
  onZoomOut,
  onResetZoom,
  onGoToPage,
  onSave,
  getPageText,
}) => {
  const [fileMenuOpen, setFileMenuOpen] = React.useState(false);

  const [activeTab, setActiveTab] = useState<RibbonTab>('home');
  const [notice, setNotice] = useState<string | null>(null);
  const [speaking, setSpeaking] = useState(false);
  const [showRuler, setShowRuler] = useState(false);

  const flash = (msg: string) => {
    setNotice(msg);
    window.setTimeout(() => setNotice((curr) => (curr === msg ? null : curr)), 4000);
  };

  useEffect(() => {
    return () => {
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  const handleSnapshot = () => {
    const canvas = document.querySelector<HTMLCanvasElement>('[data-testid="pdf-zoom-viewport"] canvas, main canvas');
    if (!canvas) {
      flash('Page canvas is still loading. Try again in a moment.');
      return;
    }
    try {
      const url = canvas.toDataURL('image/png');
      const a = document.createElement('a');
      const base = fileName.replace(/\.pdf$/i, '') || 'document';
      a.href = url;
      a.download = `${base}-page-${pageNumber}.png`;
      a.click();
      flash(`Snapshot saved (${base}-page-${pageNumber}.png)`);
    } catch {
      flash('Could not capture snapshot on this browser.');
    }
  };

  const handleWordCount = () => {
    const raw = getPageText().trim();
    const words = raw ? raw.split(/\s+/).filter(Boolean).length : 0;
    const chars = raw.length;
    flash(`Page ${pageNumber}/${pageCount}: ${words} words · ${chars} characters`);
  };

  const handleReadAloud = () => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      flash('Read Aloud is not supported in this browser.');
      return;
    }
    if (speaking) {
      window.speechSynthesis.cancel();
      setSpeaking(false);
      flash('Read Aloud stopped.');
      return;
    }
    const text = getPageText().trim();
    if (!text) {
      flash('No selectable text found on this page.');
      return;
    }
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text.slice(0, 4000));
    utter.onend = () => setSpeaking(false);
    utter.onerror = () => setSpeaking(false);
    setSpeaking(true);
    window.speechSynthesis.speak(utter);
    flash(`Reading Page ${pageNumber} aloud…`);
  };

  const handleWebShare = async () => {
    const shareUrl = window.location.href;
    if (navigator.share) {
      try {
        await navigator.share({ title: `ImagesKart PDF — ${fileName}`, url: shareUrl });
        return;
      } catch {
        // User dismissed share sheet
      }
    }
    try {
      await navigator.clipboard.writeText(shareUrl);
      flash('Editor link copied to clipboard.');
    } catch {
      flash('Use Save PDF to download and share your file.');
    }
  };

  return (
    <div
      data-testid="foxit-ribbon"
      className="w-full rounded-2xl border border-[var(--border-hairline)] bg-[var(--surface-raised)] shadow-sm"
    >
      {/* Tab Strip */}
      <div data-ik-tabs="" className="flex items-center justify-between gap-2 overflow-x-auto border-b border-[var(--border-hairline)] px-2 pt-1.5">
        <div role="tablist" aria-label="PDF Editor Ribbon Tabs" className="flex items-center gap-0.5">
                    <button
            type="button"
            onClick={() => setFileMenuOpen(true)}
            className="mr-1 rounded-md bg-[#8b2fc9] px-3 py-1 text-xs font-bold text-white transition hover:bg-[#7c22b8]"
            title="File menu (Open, Create, Properties, Save, Print, Export, Skins)"
          >
            File
          </button>
{TABS.map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setActiveTab(tab.id)}
                className={`relative shrink-0 rounded-t-lg px-3 py-1.5 text-xs font-bold transition-colors ${
                  active
                    ? 'bg-[var(--accent-quiet)]/60 text-[var(--accent-on-quiet)]'
                    : 'text-[var(--text-secondary)] hover:bg-[var(--surface-sunken)] hover:text-[var(--text-primary)]'
                }`}
              >
                {tab.label}
                {active && (
                  <span aria-hidden className="absolute inset-x-1.5 bottom-0 h-[2.5px] rounded-full bg-[var(--accent-rest)]" />
                )}
              </button>
            );
          })}
        </div>
        <div className="flex shrink-0 items-center gap-1 pb-1 pe-1.5 text-[11px] font-semibold text-[var(--text-secondary)]">
          <button
            type="button"
            onClick={() => onGoToPage(pageNumber - 2)}
            disabled={pageNumber <= 1}
            aria-label="Previous page"
            className="chef-pressable grid h-6 w-6 place-items-center rounded-md border border-[var(--border-hairline)] text-[var(--text-secondary)] hover:bg-[var(--surface-sunken)] disabled:opacity-40"
          >
            <ChevronLeft size={14} aria-hidden />
          </button>
          <select
            value={pageNumber - 1}
            onChange={(e) => onGoToPage(Number(e.target.value))}
            aria-label="Current page"
            className="h-6 rounded-md border border-[var(--border-hairline)] bg-[var(--surface-raised)] px-1.5 text-[11px] font-bold text-[var(--text-primary)] outline-none"
          >
            {Array.from({ length: pageCount }, (_, i) => (
              <option key={i} value={i}>
                Page {i + 1} / {pageCount}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => onGoToPage(pageNumber)}
            disabled={pageNumber >= pageCount}
            aria-label="Next page"
            className="chef-pressable grid h-6 w-6 place-items-center rounded-md border border-[var(--border-hairline)] text-[var(--text-secondary)] hover:bg-[var(--surface-sunken)] disabled:opacity-40"
          >
            <ChevronRight size={14} aria-hidden />
          </button>
        </div>
      </div>

      {/* Action Bar */}
      <div className="flex items-center gap-1 overflow-x-auto px-2.5 py-2">
        {(activeTab === 'home' || activeTab === 'view') && <>
          <RibbonButton icon={<Hand size={17} />} label={t('editor.hand')} disabled={isProcessing || editObjectsOpen}
            active={navigation === 'hand'} onClick={() => onNavigation(navigation === 'hand' ? 'off' : 'hand')} />
          <RibbonButton icon={<ArrowDown size={17} />} label={t('editor.autoScroll')} disabled={isProcessing || editObjectsOpen}
            active={navigation === 'auto'} onClick={() => onNavigation(navigation === 'auto' ? 'off' : 'auto')} />
          <Divider />
        </>}
        {activeTab === 'home' && (
          <>
            <RibbonButton icon={<Undo2 size={17} />} label="Undo" onClick={onUndo} disabled={!canUndo} />
            <RibbonButton icon={<Redo2 size={17} />} label="Redo" onClick={onRedo} disabled={!canRedo} />
            <Divider />
            <RibbonButton icon={<Type size={17} />} label="Add Text" disabled={objectSession} onClick={onAddText} />
            <RibbonButton icon={<ImagePlus size={17} />} label="Add Image" disabled={objectSession} onClick={onAddImage} />
            <RibbonButton icon={<Highlighter size={17} />} label="Highlight" disabled={objectSession} onClick={() => onQuickPreset('highlight')} />
            <RibbonButton icon={<Eraser size={17} />} label="Whiteout" disabled={objectSession} onClick={() => onQuickPreset('whiteout')} />
            <Divider />
            <RibbonButton icon={<Search size={17} />} label="Find/Replace" disabled={objectSession} onClick={onToggleFind} active={findOpen} />
            <RibbonButton icon={<Camera size={17} />} label="SnapShot" onClick={handleSnapshot} />
            <Divider />
            <RibbonLink to="/sign" icon={<PenTool size={17} />} label="Fill & Sign" />
            <RibbonLink to="/ocr" icon={<Sparkles size={17} />} label="OCR" />
            <RibbonButton icon={<Save size={17} />} label="Save PDF" onClick={onSave} disabled={isProcessing || !canSave} primary />
          </>
        )}

        {activeTab === 'convert' && (
          <>
            <RibbonLink to="/make-pdf" icon={<FilePlus size={17} />} label="Create PDF" />
            <RibbonLink to="/image-to-pdf" icon={<FileImage size={17} />} label="Image to PDF" />
            <RibbonLink to="/word-to-pdf" icon={<FileText size={17} />} label="Word to PDF" />
            <RibbonLink to="/excel-to-pdf" icon={<FileSpreadsheet size={17} />} label="Excel to PDF" />
            <RibbonLink to="/powerpoint-to-pdf" icon={<Files size={17} />} label="PPT to PDF" />
            <Divider />
            <RibbonLink to="/pdf-to-word" icon={<FileText size={17} />} label="To Word" />
            <RibbonLink to="/pdf-to-jpg" icon={<FileImage size={17} />} label="To Image" />
            <RibbonLink to="/extract-images" icon={<Camera size={17} />} label="Export Images" />
            <RibbonLink to="/ocr" icon={<Sparkles size={17} />} label="OCR Text" />
            <Divider />
            <RibbonLink to="/invoice" icon={<FileText size={17} />} label="Invoice" />
            <RibbonLink to="/receipt" icon={<FileText size={17} />} label="Receipt" />
          </>
        )}

        {activeTab === 'edit' && (
          <>
            <RibbonButton icon={<Type size={17} />} label="Add Text" disabled={objectSession} onClick={onAddText} />
            <RibbonButton icon={<ImagePlus size={17} />} label="Add Image" disabled={objectSession} onClick={onAddImage} />
            <IKTextMode.Consumer>{mode => mode && (
               <RibbonButton icon={<span style={{display:'inline-flex',border:'1px dashed currentColor',padding:1}}><Type size={15}/></span>}
                 label="Edit Text" title="Edit an existing PDF paragraph using its original font when available"
                 disabled={mode.disabled} active={mode.active} onClick={mode.start} />
             )}</IKTextMode.Consumer>
             <RibbonButton icon={<Layers size={17} />} label="Edit Objects" onClick={onToggleEditObjects} active={editObjectsOpen} title="Select, move, or remove existing PDF images" />
            <Divider />
            {!objectSession && <AddShapeMenu onPick={onQuickPreset} />}
            <Divider />
            <RibbonButton icon={<Search size={17} />} label="Search & Replace" disabled={objectSession} onClick={onToggleFind} active={findOpen} />
            <RibbonLink to="/metadata" icon={<FileText size={17} />} label="Metadata" />
            <RibbonLink to="/repair" icon={<Wrench size={17} />} label="Repair PDF" />
          </>
        )}

        {activeTab === 'organize' && (
          <>
            <RibbonLink to="/merge" icon={<Files size={17} />} label="Merge" />
            <RibbonLink to="/split" icon={<Scissors size={17} />} label="Split" />
            <RibbonLink to="/crop" icon={<Crop size={17} />} label="Crop Pages" />
            <RibbonLink to="/rotate" icon={<RotateCw size={17} />} label="Rotate" />
            <RibbonLink to="/reorder" icon={<Layers size={17} />} label="Reorder" />
            <RibbonLink to="/delete-pages" icon={<Trash2 size={17} />} label="Delete Pages" />
            <RibbonLink to="/extract" icon={<FilePlus size={17} />} label="Extract" />
            <Divider />
            <RibbonLink to="/header-footer" icon={<FileText size={17} />} label="Header/Footer" />
            <RibbonLink to="/page-numbers" icon={<Hash size={17} />} label="Page No." />
            <RibbonLink to="/watermark" icon={<Stamp size={17} />} label="Watermark" />
            <RibbonLink to="/flatten" icon={<Layers size={17} />} label="Flatten" />
            <RibbonLink to="/remove-blank-pages" icon={<Eraser size={17} />} label="Blank Pages" />
          </>
        )}

        {activeTab === 'comment' && (
          <>
            <RibbonButton icon={<Highlighter size={17} />} label="Highlight" disabled={objectSession} onClick={() => onQuickPreset('highlight')} />
            <RibbonButton icon={<StickyNote size={17} />} label="Sticky Note" disabled={objectSession} onClick={() => onQuickPreset('note')} />
            <RibbonButton icon={<ArrowRight size={17} />} label="Arrow" disabled={objectSession} onClick={() => onQuickPreset('shape-arrow')} />
            <RibbonButton icon={<Square size={17} />} label="Box" disabled={objectSession} onClick={() => onQuickPreset('shape-rectangle')} />
            <Divider />
            <RibbonButton icon={<Stamp size={17} />} label="APPROVED" disabled={objectSession} onClick={() => onQuickPreset('stamp-approved')} />
            <RibbonButton icon={<Stamp size={17} />} label="PAID" disabled={objectSession} onClick={() => onQuickPreset('stamp-paid')} />
            <RibbonButton icon={<Stamp size={17} />} label="CONFIDENTIAL" disabled={objectSession} onClick={() => onQuickPreset('stamp-confidential')} />
            <RibbonButton icon={<Stamp size={17} />} label="DRAFT" disabled={objectSession} onClick={() => onQuickPreset('stamp-draft')} />
            <Divider />
            <RibbonLink to="/remove-annotations" icon={<Trash2 size={17} />} label="Clear Notes" />
          </>
        )}

        {activeTab === 'view' && (
          <>
            <RibbonButton icon={<ZoomIn size={17} />} label="Zoom In" onClick={onZoomIn} />
            <RibbonButton icon={<ZoomOut size={17} />} label="Zoom Out" onClick={onZoomOut} />
            <RibbonButton icon={<RotateCcw size={17} />} label="Reset 100%" onClick={onResetZoom} />
            <Divider />
            <RibbonButton icon={<Hash size={17} />} label="Word Count" onClick={handleWordCount} />
            <RibbonButton
              icon={speaking ? <VolumeX size={17} /> : <Volume2 size={17} />}
              label={speaking ? 'Stop Voice' : 'Read Aloud'}
              onClick={handleReadAloud}
              active={speaking}
            />
            <RibbonButton
              icon={<Ruler size={17} />}
              label="Ruler"
              onClick={() => setShowRuler((r) => !r)}
              active={showRuler}
            />
            <Divider />
            <RibbonLink to="/compare" icon={<Eye size={17} />} label="Compare PDF" />
            <RibbonLink to="/view" icon={<BookOpen size={17} />} label="Read Mode" />
          </>
        )}

        {activeTab === 'form' && (
          <>
            <RibbonLink to="/make-fillable" icon={<CheckSquare size={17} />} label="Make Fillable" />
            <RibbonLink to="/sign" icon={<PenTool size={17} />} label="Sign Form" />
            <RibbonLink to="/flatten" icon={<Layers size={17} />} label="Flatten Form" />
            <RibbonLink to="/id-card" icon={<FileImage size={17} />} label="ID Card" />
          </>
        )}

        {activeTab === 'protect' && (
          <>
            <RibbonButton icon={<Eraser size={17} />} label="Whiteout" disabled={objectSession} onClick={() => onQuickPreset('whiteout')} />
            <RibbonButton icon={<Square size={17} />} label="Redact Box" disabled={objectSession} onClick={() => onQuickPreset('redact')} />
            <Divider />
            <RibbonLink to="/protect" icon={<Lock size={17} />} label="Protect PDF" />
            <RibbonLink to="/unlock" icon={<Unlock size={17} />} label="Unlock PDF" />
            <RibbonLink to="/sanitize" icon={<ShieldCheck size={17} />} label="Sanitize" />
            <RibbonLink to="/remove-metadata" icon={<Trash2 size={17} />} label="Hidden Data" />
            <RibbonLink to="/verify-signatures" icon={<ShieldCheck size={17} />} label="Verify Sign" />
          </>
        )}

        {activeTab === 'share' && (
          <>
            <RibbonButton icon={<Share2 size={17} />} label="Share Link" onClick={handleWebShare} />
            <RibbonButton icon={<Save size={17} />} label="Save & Export" onClick={onSave} disabled={isProcessing || !canSave} primary />
            <Divider />
            <RibbonLink to="/compress" icon={<Layers size={17} />} label="Compress" />
            <RibbonLink to="/batch" icon={<Files size={17} />} label="Batch Tools" />
            <RibbonLink to="/help" icon={<HelpCircle size={17} />} label="Help" />
          </>
        )}
      </div>

      {/* Optional Horizontal Ruler */}
      {showRuler && (
        <div
          aria-hidden="true"
          className="flex h-5 items-end justify-between overflow-hidden border-t border-[var(--border-hairline)] bg-[var(--surface-sunken)] px-3 font-mono text-[9px] text-[var(--text-tertiary)] select-none"
        >
          {Array.from({ length: 17 }, (_, i) => (
            <span key={i} className="flex flex-col items-center">
              <span>{i}</span>
              <span className="h-1.5 w-px bg-[var(--border-strong)]" />
            </span>
          ))}
        </div>
      )}

      {/* Live Feedback Notice */}
      {notice && (
        <div
          role="status"
          aria-live="polite"
          className="border-t border-[var(--border-hairline)] bg-[var(--accent-quiet)]/50 px-3 py-1.5 text-xs font-semibold text-[var(--accent-on-quiet)]"
        >
          {notice}
        </div>
      )}
    
      <FoxitFileBackstage
        open={fileMenuOpen}
        onClose={() => setFileMenuOpen(false)}
        file={file}
        fileName={fileName}
        pageNumber={pageNumber}
        pageCount={pageCount}
        canSave={canSave}
        onSave={onSave}
        onCloseFile={onCloseFile}
      />
</div>
  );
};
