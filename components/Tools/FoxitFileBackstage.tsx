import { FoxitPrintModal } from './FoxitPrintModal';
import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  Clock,
  FileDown,
  FileImage,
  FileOutput,
  FilePlus,
  FileSpreadsheet,
  FileText,
  Files,
  FolderOpen,
  Info,
  Layers,
  Minimize2,
  Monitor,
  Moon,
  Palette,
  Printer,
  RotateCcw,
  Save,
  Search,
  Settings,
  Share2,
  Sun,
  Wand2,
  X,
} from 'lucide-react';

const ROUTES = {
  "recent": "/recent",
  "settings": "/settings",
  "tools": "/",
  "metadata": "/metadata",
  "compress": "/compress",
  "ocr": "/ocr",
  "batch": "/batch",
  "merge": "/merge",
  "makePdf": "/make-pdf",
  "imageToPdf": "/image-to-pdf",
  "wordToPdf": "/word-to-pdf",
  "excelToPdf": "/excel-to-pdf",
  "pptToPdf": "/powerpoint-to-pdf",
  "pdfToWord": "/pdf-to-word",
  "pdfToImage": "/pdf-to-jpg",
  "flatten": "/flatten"
} as const;

type FileSection = 'open' | 'create' | 'properties' | 'export' | 'share' | 'skins';

export interface FoxitFileBackstageProps {
  open: boolean;
  onClose: () => void;
  file?: any;
  fileName: string;
  pageNumber: number;
  pageCount: number;
  canSave: boolean;
  onSave: () => void;
  onCloseFile?: () => void;
}

const formatBytes = (bytes?: number) => {
  if (!bytes || bytes <= 0) return '—';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
};

export const FoxitFileBackstage: React.FC<FoxitFileBackstageProps> = ({
  open,
  onClose,
  file,
  fileName,
  pageNumber,
  pageCount,
  canSave,
  onSave,
  onCloseFile,
}) => {
  const navigate = useNavigate();
  const [section, setSection] = useState<FileSection>('open');
  const [printOpen, setPrintOpen] = useState(false);
  useEffect(() => {
    const onPrintShortcut = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'p') {
        e.preventDefault(); onClose(); setPrintOpen(true);
      }
    };
    window.addEventListener('keydown', onPrintShortcut);
    return () => window.removeEventListener('keydown', onPrintShortcut);
  }, [onClose]);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [theme, setTheme] = useState<'dark' | 'light'>(() =>
    document.documentElement.classList.contains('dark') ? 'dark' : 'light'
  );

  useEffect(() => {
    if (!open) return;
    setStatusMsg(null);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const recentDocs = useMemo(() => {
    const items: Array<{ name: string; info: string }> = [];
    if (fileName) {
      items.push({
        name: fileName,
        info: `Current document · ${pageCount} page${pageCount === 1 ? '' : 's'} · ${formatBytes(file?.size)}`,
      });
    }
    try {
      for (let i = 0; i < localStorage.length; i += 1) {
        const k = localStorage.key(i) || '';
        if (!k.toLowerCase().includes('recent')) continue;
        const raw = localStorage.getItem(k);
        if (!raw) continue;
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          parsed.slice(0, 10).forEach((entry: any) => {
            const n = entry?.name || entry?.fileName || entry?.title;
            if (typeof n === 'string' && n && !items.some((x) => x.name === n)) {
              items.push({
                name: n,
                info: entry?.tool || entry?.path || 'Local recent document',
              });
            }
          });
        }
      }
    } catch {
      // ignore storage parse issues
    }
    return items;
  }, [fileName, pageCount, file?.size, open]);

  if (!open && !printOpen) return null;

  const goTo = (path: string) => {
    onClose();
    navigate(path);
  };

  const handlePrint = () => {
    onClose();
    setPrintOpen(true);
  };

  const handleRevert = () => {
    if (window.confirm('Discard unsaved edits and reload the editor?')) {
      window.location.reload();
    }
  };

  const handleNativeShare = async () => {
    try {
      if (navigator.share) {
        const shareData: ShareData = { title: fileName, text: `Sharing ${fileName}` };
        if (file && (navigator as any).canShare?.({ files: [file] })) {
          (shareData as any).files = [file];
        } else {
          shareData.url = window.location.href;
        }
        await navigator.share(shareData);
        setStatusMsg('Shared successfully.');
        return;
      }
      await navigator.clipboard.writeText(window.location.href);
      setStatusMsg('Editor link copied to clipboard.');
    } catch {
      setStatusMsg('Share cancelled.');
    }
  };

  const applySkin = (next: 'light' | 'dark') => {
    setTheme(next);
    const root = document.documentElement;
    if (next === 'dark') {
      root.classList.add('dark');
      root.setAttribute('data-theme', 'dark');
    } else {
      root.classList.remove('dark');
      root.setAttribute('data-theme', 'light');
    }
    try {
      localStorage.setItem('theme', next);
      localStorage.setItem('pdf-chef-theme', next);
    } catch {
      // ignore
    }
    setStatusMsg(`Skin switched to ${next === 'dark' ? 'Dark' : 'Light'} mode.`);
  };

  const navBtn = (active: boolean) =>
    `flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-[13px] font-medium transition ${
      active
        ? 'bg-[#8b2fc9] text-white shadow-sm'
        : 'text-[var(--text-primary)] hover:bg-[var(--surface-elevated)]'
    }`;

  return (
    <>
      {open && (
    <div
      className="fixed inset-0 z-[9998] flex flex-col bg-[var(--surface-canvas)] text-[var(--text-primary)]"
      role="dialog"
      aria-modal="true"
      aria-label="File menu"
    >
      <div className="flex h-12 shrink-0 items-center justify-between border-b border-[var(--border-strong)] px-4">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onClose}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-strong)] px-3 py-1.5 text-xs font-semibold hover:bg-[var(--surface-elevated)]"
          >
            <ArrowLeft size={15} />
            Back to Editor
          </button>
          <span className="text-sm font-bold text-[#a855f7]">File</span>
          <span className="hidden text-xs text-[var(--text-secondary)] sm:inline">— {fileName}</span>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close File menu"
          className="rounded-lg p-1.5 text-[var(--text-secondary)] hover:bg-[var(--surface-elevated)] hover:text-[var(--text-primary)]"
        >
          <X size={18} />
        </button>
      </div>

      <div className="flex min-h-0 flex-1 overflow-hidden">
        <aside className="w-56 shrink-0 overflow-y-auto border-r border-[var(--border-strong)] p-2.5">
          <div className="space-y-0.5">
            <button type="button" className={navBtn(section === 'open')} onClick={() => setSection('open')}>
              <FolderOpen size={15} /> Open
            </button>
            <button type="button" className={navBtn(section === 'create')} onClick={() => setSection('create')}>
              <FilePlus size={15} /> Create
            </button>
            <button type="button" className={navBtn(section === 'properties')} onClick={() => setSection('properties')}>
              <Info size={15} /> Properties
            </button>

            <div className="my-2 border-t border-[var(--border-strong)]" />

            <button type="button" className={navBtn(false)} onClick={() => { onSave(); onClose(); }}>
              <Save size={15} /> Save {canSave ? '•' : ''}
            </button>
            <button type="button" className={navBtn(false)} onClick={() => { onSave(); onClose(); }}>
              <FileDown size={15} /> Save As
            </button>
            <button type="button" className={navBtn(false)} onClick={handlePrint}>
              <Printer size={15} /> Print
            </button>
            <button type="button" className={navBtn(false)} onClick={() => goTo(ROUTES.batch)}>
              <Layers size={15} /> Batch Print
            </button>

            <div className="my-2 border-t border-[var(--border-strong)]" />

            <button type="button" className={navBtn(section === 'share')} onClick={() => setSection('share')}>
              <Share2 size={15} /> Share
            </button>
            <button type="button" className={navBtn(false)} onClick={handleRevert}>
              <RotateCcw size={15} /> Revert
            </button>
            <button type="button" className={navBtn(section === 'export')} onClick={() => setSection('export')}>
              <FileOutput size={15} /> Export
            </button>
            <button
              type="button"
              className={navBtn(false)}
              onClick={() => {
                onClose();
                if (onCloseFile) onCloseFile();
                else navigate(ROUTES.tools);
              }}
            >
              <X size={15} /> Close
            </button>

            <div className="my-2 border-t border-[var(--border-strong)]" />

            <button type="button" className={navBtn(false)} onClick={() => goTo(ROUTES.compress)}>
              <Minimize2 size={15} /> PDF Optimizer
            </button>
            <button type="button" className={navBtn(false)} onClick={() => goTo(ROUTES.ocr)}>
              <Search size={15} /> Index (OCR)
            </button>
            <button type="button" className={navBtn(false)} onClick={() => goTo(ROUTES.batch)}>
              <Wand2 size={15} /> Action Wizard
            </button>

            <div className="my-2 border-t border-[var(--border-strong)]" />

            <button type="button" className={navBtn(section === 'skins')} onClick={() => setSection('skins')}>
              <Palette size={15} /> Skins
            </button>
            <button type="button" className={navBtn(false)} onClick={() => goTo(ROUTES.settings)}>
              <Settings size={15} /> Preferences
            </button>
          </div>
        </aside>

        <div className="flex min-w-0 flex-1 flex-col overflow-y-auto p-6">
          {statusMsg && (
            <div className="mb-4 rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-3.5 py-2 text-xs font-medium text-emerald-400">
              {statusMsg}
            </div>
          )}

          {section === 'open' && (
            <div className="grid flex-1 grid-cols-1 gap-6 lg:grid-cols-12">
              <div className="space-y-2 lg:col-span-5">
                <h2 className="mb-4 text-xl font-semibold">Open</h2>
                <button
                  type="button"
                  onClick={() => goTo(ROUTES.recent)}
                  className="flex w-full items-center gap-3 rounded-xl border border-[#8b2fc9]/40 bg-[#8b2fc9]/10 px-4 py-3 text-left text-sm font-semibold text-[#c084fc] hover:bg-[#8b2fc9]/20"
                >
                  <Clock size={18} />
                  Recent Documents
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    if (onCloseFile) onCloseFile();
                  }}
                  className="flex w-full items-center gap-3 rounded-xl border border-[var(--border-strong)] px-4 py-3 text-left text-sm font-medium hover:bg-[var(--surface-elevated)]"
                >
                  <Monitor size={18} />
                  Computer (Choose another PDF)
                </button>
                <button
                  type="button"
                  onClick={() => goTo(ROUTES.tools)}
                  className="flex w-full items-center gap-3 rounded-xl border border-[var(--border-strong)] px-4 py-3 text-left text-sm font-medium hover:bg-[var(--surface-elevated)]"
                >
                  <Files size={18} />
                  All PDF Tools
                </button>
              </div>

              <div className="border-t border-dashed border-[var(--border-strong)] pt-4 lg:col-span-7 lg:border-l lg:border-t-0 lg:pl-6 lg:pt-0">
                <div className="mb-3 flex items-center justify-between">
                  <h3 className="text-lg font-semibold">Recent Documents</h3>
                  <button
                    type="button"
                    onClick={() => goTo(ROUTES.recent)}
                    className="text-xs font-semibold text-[#a855f7] hover:underline"
                  >
                    View all →
                  </button>
                </div>
                <div className="mb-2 text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                  Local
                </div>
                <div className="space-y-1.5">
                  {recentDocs.map((doc, idx) => (
                    <button
                      key={`${doc.name}-${idx}`}
                      type="button"
                      onClick={() => (idx === 0 ? onClose() : goTo(ROUTES.recent))}
                      className="flex w-full items-center gap-3 rounded-lg border border-transparent px-3 py-2.5 text-left hover:border-[var(--border-strong)] hover:bg-[var(--surface-elevated)]"
                    >
                      <FileText size={20} className="shrink-0 text-emerald-500" />
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-sm font-medium">{doc.name}</div>
                        <div className="truncate text-xs text-[var(--text-secondary)]">{doc.info}</div>
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {section === 'create' && (
            <div className="max-w-2xl">
              <h2 className="mb-4 text-xl font-semibold">Create PDF</h2>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {[
                  { label: 'Blank / New PDF', desc: 'Start a fresh PDF document', icon: <FilePlus size={18} />, path: ROUTES.makePdf },
                  { label: 'From Images', desc: 'Convert JPG / PNG to PDF', icon: <FileImage size={18} />, path: ROUTES.imageToPdf },
                  { label: 'From Word', desc: 'Convert DOCX to PDF', icon: <FileText size={18} />, path: ROUTES.wordToPdf },
                  { label: 'From Excel', desc: 'Convert XLSX to PDF', icon: <FileSpreadsheet size={18} />, path: ROUTES.excelToPdf },
                  { label: 'From PowerPoint', desc: 'Convert PPTX to PDF', icon: <FileOutput size={18} />, path: ROUTES.pptToPdf },
                  { label: 'Combine / Merge PDFs', desc: 'Merge multiple PDFs into one', icon: <Files size={18} />, path: ROUTES.merge },
                ].map((item) => (
                  <button
                    key={item.label}
                    type="button"
                    onClick={() => goTo(item.path)}
                    className="flex items-start gap-3 rounded-xl border border-[var(--border-strong)] p-3.5 text-left hover:border-[#a855f7] hover:bg-[var(--surface-elevated)]"
                  >
                    <span className="mt-0.5 text-emerald-500">{item.icon}</span>
                    <div>
                      <div className="text-sm font-semibold">{item.label}</div>
                      <div className="text-xs text-[var(--text-secondary)]">{item.desc}</div>
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}

          {section === 'properties' && (
            <div className="max-w-xl space-y-4">
              <h2 className="text-xl font-semibold">Document Properties</h2>
              <div className="divide-y divide-[var(--border-strong)] rounded-xl border border-[var(--border-strong)]">
                {[
                  ['File Name', fileName],
                  ['File Size', formatBytes(file?.size)],
                  ['Total Pages', String(pageCount)],
                  ['Current Page', `${pageNumber} / ${pageCount}`],
                  ['Unsaved Changes', canSave ? 'Yes (remember to Save)' : 'None'],
                ].map(([k, v]) => (
                  <div key={k} className="flex items-center justify-between gap-4 px-4 py-3 text-sm">
                    <span className="text-[var(--text-secondary)]">{k}</span>
                    <span className="truncate font-medium">{v}</span>
                  </div>
                ))}
              </div>
              <button
                type="button"
                onClick={() => goTo(ROUTES.metadata)}
                className="inline-flex items-center gap-2 rounded-lg bg-[#8b2fc9] px-4 py-2 text-xs font-semibold text-white hover:bg-[#7c22b8]"
              >
                <Info size={15} /> Edit Full PDF Metadata
              </button>
            </div>
          )}

          {section === 'export' && (
            <div className="max-w-2xl">
              <h2 className="mb-4 text-xl font-semibold">Export PDF</h2>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {[
                  { label: 'Export to Word (.docx)', desc: 'Convert this PDF to editable Word', path: ROUTES.pdfToWord },
                  { label: 'Export to Images (PNG/JPG)', desc: 'Save PDF pages as high-res images', path: ROUTES.pdfToImage },
                  { label: 'Make Searchable (OCR)', desc: 'Extract & embed searchable text', path: ROUTES.ocr },
                  { label: 'Flatten PDF', desc: 'Lock annotations & form fields permanently', path: ROUTES.flatten },
                ].map((item) => (
                  <button
                    key={item.label}
                    type="button"
                    onClick={() => goTo(item.path)}
                    className="rounded-xl border border-[var(--border-strong)] p-3.5 text-left hover:border-[#a855f7] hover:bg-[var(--surface-elevated)]"
                  >
                    <div className="text-sm font-semibold">{item.label}</div>
                    <div className="mt-0.5 text-xs text-[var(--text-secondary)]">{item.desc}</div>
                  </button>
                ))}
              </div>
            </div>
          )}

          {section === 'share' && (
            <div className="max-w-lg space-y-3">
              <h2 className="mb-2 text-xl font-semibold">Share Document</h2>
              <button
                type="button"
                onClick={() => void handleNativeShare()}
                className="flex w-full items-center gap-3 rounded-xl border border-[var(--border-strong)] px-4 py-3 text-left text-sm font-medium hover:bg-[var(--surface-elevated)]"
              >
                <Share2 size={18} className="text-emerald-500" />
                Share File / Copy Link
              </button>
              <button
                type="button"
                onClick={() => { onSave(); setStatusMsg('Downloading latest copy...'); }}
                className="flex w-full items-center gap-3 rounded-xl border border-[var(--border-strong)] px-4 py-3 text-left text-sm font-medium hover:bg-[var(--surface-elevated)]"
              >
                <FileDown size={18} className="text-emerald-500" />
                Save Copy to Share Manually
              </button>
            </div>
          )}

          {section === 'skins' && (
            <div className="max-w-lg space-y-4">
              <h2 className="text-xl font-semibold">Skins / Appearance</h2>
              <div className="grid grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => applySkin('dark')}
                  className={`flex items-center gap-3 rounded-xl border p-4 text-left ${
                    theme === 'dark' ? 'border-[#a855f7] bg-[#8b2fc9]/15' : 'border-[var(--border-strong)]'
                  }`}
                >
                  <Moon size={20} />
                  <div>
                    <div className="text-sm font-semibold">Dark Skin</div>
                    <div className="text-xs text-[var(--text-secondary)]">Easy on eyes</div>
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => applySkin('light')}
                  className={`flex items-center gap-3 rounded-xl border p-4 text-left ${
                    theme === 'light' ? 'border-[#a855f7] bg-[#8b2fc9]/15' : 'border-[var(--border-strong)]'
                  }`}
                >
                  <Sun size={20} />
                  <div>
                    <div className="text-sm font-semibold">Light Skin</div>
                    <div className="text-xs text-[var(--text-secondary)]">Classic paper</div>
                  </div>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
      )}
      <FoxitPrintModal
        open={printOpen}
        onClose={() => setPrintOpen(false)}
        file={file}
        fileName={fileName}
        pageNumber={pageNumber}
        pageCount={pageCount}
      />
    </>
  );
};
