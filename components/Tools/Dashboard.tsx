import { t } from '../../services/i18n/core.ts';
import { useI18n } from '../../services/i18n/react';
import React, { useCallback, useDeferredValue, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowRight, Database, Lock, Search, ShieldCheck, Sparkles, X } from 'lucide-react';
import { useAppearance } from '../../hooks/useAppearance';
import { categoryOrder, tools } from './toolCatalog';
import type { ToolCardData, ToolCategory } from './toolCatalog';
import { matchesToolSearchQuery, toolSearchScore } from '../../services/toolSearch';
import { TabHeader } from '../Layout/AppShell';
import { Badge, BetaBadge, Button, EmptyState, cx } from '../UI/Primitives';
import { useHaptics, useWorkspacePlatform } from '../../hooks/useWorkspaceRuntime';
import { useMonetization } from '../../hooks/useMonetization';
import { ToolIdentity } from './ToolIdentity';
import { isConfirmEnter } from '../UI/keys';
import { getRecentTools, getWorkspaceSettings } from '../../services/workspace';

type CategoryFilter = 'All' | ToolCategory;

/**
 * Tools home as it was left: the search, the category and how far down the
 * list it was. Kept for this session, so Back from a tool, or the Tools tab,
 * lands in the same place instead of the top of 'All'.
 */
const toolsHome: { query: string; category: CategoryFilter; scrollY: number } = { query: '', category: 'All', scrollY: 0 };

/**
 * The bubble wash behind each mark, recovered from the Android app's
 * `ToolVisuals.kt` palette seeds. Category tinting was tried here and failed on
 * two counts: the four tints said nothing the counted filter above the list did
 * not already say, and they disagreed with the artwork inside them — a green
 * bubble under a red-and-grey compressor. Worse, in dark theme the Edit tint
 * resolved to `--ink-900`, so fourteen of the thirty-four rows carried a
 * saturated maroon block and the catalog read as a list of errors.
 *
 * These seeds are the colours the marks were drawn from, so the wash agrees
 * with its icon instead of competing with it. Stored as `R G B` and composited
 * at 13% over whatever surface is behind them, which is Android's own dark
 * formula and within a point of its light one — and, unlike `color-mix`, it
 * adapts to both themes on the WebKit versions this app still supports.
 */
const TOOL_TINT: Record<string, string> = {
  MAKE_PDF: '228 33 33',
  COMPRESS: '111 124 144',
  MERGE: '228 33 33',
  SPLIT: '215 106 69',
  EDIT_PDF: '231 90 107',
  MAKE_FILLABLE: '46 141 138',
  SIGN_PDF: '231 90 107',
  WATERMARK: '228 33 33',
  PROTECT: '111 124 144',
  UNLOCK: '209 138 31',
  DELETE_PAGES: '228 33 33',
  PAGE_NUMBERS: '111 124 144',
  REORDER_PAGES: '111 124 144',
  ROTATE_PAGES: '209 138 31',
  FLATTEN_PDF: '111 124 144',
  EXTRACT_PAGES: '209 138 31',
  JPG_TO_PDF: '46 141 138',
  PDF_TO_JPG: '83 170 144',
  PDF_TO_DOC: '46 141 138',
  DOC_TO_PDF: '46 141 138',
  PPTX_TO_PDF: '215 106 69',
  OCR_TEXT: '46 141 138',
  METADATA: '111 124 144',
  REPAIR_PDF: '215 106 69',
  COMPARE_PDF: '115 148 59',
};

/**
 * Reader and the web-only tools have no generated mark to take a colour from,
 * so they take the product's own logo red rather than an invented hue. Android
 * seeds five of its tools from exactly this colour, so the rows sit in the same
 * family instead of reading as a lesser tier of the catalog.
 */
const BRAND_TINT = '228 33 33';

const tintFor = (tool: ToolCardData) =>
  (tool.androidTool && TOOL_TINT[tool.androidTool]) || BRAND_TINT;

const homeTools: ToolCardData[] = [
  ...tools.filter((tool) => tool.path === '/make-pdf'),
  ...tools.filter((tool) => tool.path === '/view'),
  ...tools.filter((tool) => tool.path !== '/make-pdf' && tool.path !== '/view'),
];

/**
 * Android's proportional segment weights, so the strip keeps the same shape:
 * the longest label gets the most room instead of every option getting a sixth
 * of the width. They are grow factors over natural width, so a label is never
 * squeezed — if the six no longer fit on one line the strip scrolls.
 */
const CATEGORY_WEIGHT: Record<CategoryFilter, number> = {
  All: 4,
  Create: 6,
  Edit: 4,
  Optimize: 8,
  Convert: 7,
  Secure: 6,
};

/**
 * Android's home row, to the dp: 72px minimum, 14x10 padding, a 48px bubble
 * carrying 32px of generated artwork, 14px to the text, a 14/20 SemiBold name
 * and a 22px chevron. The bubble, its radius and the paddings stay in px so the
 * icon column, and therefore the divider, holds its position while the type
 * scales; the row's own height is a minimum, so it grows.
 *
 * The row is a name and a mark. The subtitle under each one restated what the
 * name already said, thirty-four times down a phone screen.
 */
/** The Android home catalogue wording, kept byte-for-byte for shared identity. */
const ANDROID_HOME_SUBTITLES: Record<string, string> = {
  get MAKE_PDF() { return t("dashboard.scan.paper.with.the.camera.3eef24"); },
  get COMPRESS() { return t("dashboard.same.pages.smaller.file.06c228"); },
  get MERGE() { return t("dashboard.several.files.in.one.out.e4229a"); },
  get SPLIT() { return t("dashboard.chops.one.file.into.several.2ad879"); },
  get EDIT_PDF() { return t("dashboard.retype.text.add.shapes.and.images.39d7b7"); },
  get MAKE_FILLABLE() { return t("dashboard.detects.and.adds.fillable.fields.0bb856"); },
  get SIGN_PDF() { return t("dashboard.handwritten.not.a.certificate.d06a2e"); },
  get WATERMARK() { return t("dashboard.stamps.your.mark.on.every.page.73057d"); },
  get PROTECT() { return t("dashboard.adds.a.password.to.open.it.f7c2c9"); },
  get UNLOCK() { return t("dashboard.needs.the.current.password.97bbe6"); },
  get DELETE_PAGES() { return t("dashboard.drops.the.pages.you.pick.2e1c86"); },
  get PAGE_NUMBERS() { return t("dashboard.numbers.every.page.for.you.87e1ba"); },
  get REORDER_PAGES() { return t("dashboard.drag.pages.into.a.better.order.154b84"); },
  get ROTATE_PAGES() { return t("dashboard.for.pages.that.came.out.sideways.b91873"); },
  get FLATTEN_PDF() { return t("dashboard.bakes.form.fields.into.the.page.9b32b7"); },
  get EXTRACT_PAGES() { return t("dashboard.keeps.only.the.pages.you.pick.e0d67e"); },
  get JPG_TO_PDF() { return t("dashboard.photos.in.one.tidy.pdf.out.a7716d"); },
  get PDF_TO_JPG() { return t("dashboard.every.page.becomes.a.picture.c57b65"); },
  get PDF_TO_DOC() { return t("dashboard.a.word.file.needs.real.text.not.4eda1d"); },
  get DOC_TO_PDF() { return t("dashboard.text.only.and.docx.files.only.3f3c4e"); },
  get PPTX_TO_PDF() { return t("dashboard.pptx.slides.only.review.font.substitutions.87078d"); },
  get OCR_TEXT() { return t("dashboard.lifts.the.words.out.as.plain.text.cf5602"); },
  get METADATA() { return t("dashboard.title.author.and.other.quiet.details.6115d1"); },
  get REPAIR_PDF() { return t("dashboard.fixes.minor.issues.only.79af0d"); },
  get COMPARE_PDF() { return t("dashboard.a.quick.overview.not.a.page.by.13efce"); },
};

const subtitleFor = (tool: ToolCardData) =>
  tool.androidTool ? ANDROID_HOME_SUBTITLES[tool.androidTool] ?? tool.description : tool.description;

const ToolRow: React.FC<{
  tool: ToolCardData;
  eager?: boolean;
  availableOnDevice?: boolean;
}> = ({ tool, eager = false, availableOnDevice = true }) => {
  useI18n();
  const haptic = useHaptics();
  const displayName = tool.path === '/view' ? t("dashboard.read.pdf.b00d88") : tool.name;
  const subtitle = subtitleFor(tool);

  return (
    <Link
      to={tool.path}
      state={tool.path === '/view' ? { readAnother: true } : undefined}
      onPointerDown={() => haptic('selection')}
      className="ik-tool-card chef-pressable flex h-full min-h-[78px] items-center gap-3.5 px-4 py-3.5 outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
    >
      <span
        aria-hidden
        style={{ backgroundColor: `rgb(${tintFor(tool)} / 0.14)` }}
        className="grid h-11 w-11 shrink-0 place-items-center rounded-xl"
      >
        <ToolIdentity
          tool={tool}
          eager={eager}
          size={21}
          assetSize={28}
          className="text-[var(--accent-on-quiet)]"
          assetClassName="h-7 w-7 object-contain"
        />
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
          <span className="chef-wrap-words text-[0.9375rem] font-bold leading-snug text-[var(--text-primary)]">
            {displayName}
          </span>
          {tool.beta && (
            <BetaBadge>{t("dashboard.beta.703390")}</BetaBadge>
          )}
          {tool.availability === 'native-only' && !availableOnDevice && (
            <Badge tone="neutral" className="!px-1.5 !text-[0.75rem] !tracking-[0.06em]">{t("dashboard.not.available.67a926")}</Badge>
          )}
        </span>
        {subtitle && (
          <span className="chef-clamp-2 mt-0.5 block text-[0.78rem] font-normal leading-snug text-[var(--text-secondary)]">
            {subtitle}
          </span>
        )}
      </span>
    </Link>
  );
};

/** How many recently used tools Home offers above the list. */
const RECENT_TOOL_COUNT = 4;

/**
 * The tools last opened on this device, newest first (path to 9, part 2): read once when Home
 * opens, from the local list the app keeps. None while "Keep results in Recent" is off.
 */
const readRecentTools = (): ToolCardData[] => {
  try {
    if (!getWorkspaceSettings().keepLocalHistory) return [];
    return getRecentTools()
      .map((record) => tools.find((tool) => tool.path === record.path))
      .filter((tool): tool is ToolCardData => Boolean(tool))
      .slice(0, RECENT_TOOL_COUNT);
  } catch {
    return [];
  }
};

/** One recently used tool: its mark and name, one tap to open it. */
const RecentToolLink: React.FC<{ tool: ToolCardData }> = ({ tool }) => {
  useI18n();
  const haptic = useHaptics();
  return (
    <Link
      to={tool.path}
      state={tool.path === '/view' ? { readAnother: true } : undefined}
      onPointerDown={() => haptic('selection')}
      className="ik-tool-card chef-pressable flex w-full items-center gap-3 px-4 py-2.5 text-[0.875rem] font-semibold text-[var(--text-primary)] outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
    >
      <span
        aria-hidden
        style={{ backgroundColor: `rgb(${tintFor(tool)} / 0.14)` }}
        className="grid h-8 w-8 shrink-0 place-items-center rounded-lg"
      >
        <ToolIdentity tool={tool} size={16} assetSize={20} className="text-[var(--accent-on-quiet)]" assetClassName="h-5 w-5 object-contain" />
      </span>
      <span className="chef-wrap-words min-w-0 truncate">{tool.path === '/view' ? t("dashboard.read.pdf.b00d88") : tool.name}</span>
    </Link>
  );
};

/** The rows for a query and a category: today's list order at rest, best match first while searching. */
const rankTools = (trimmed: string, category: CategoryFilter) => {
  const searching = trimmed.length > 0;
  const matches = (searching ? tools : homeTools).filter(
    (tool) => (category === 'All' || tool.category === category) && matchesToolSearchQuery(tool, trimmed),
  );
  if (!searching) return matches;
  return matches.sort((left, right) => {
    const scoreDelta = toolSearchScore(right, trimmed) - toolSearchScore(left, trimmed);
    if (scoreDelta !== 0) return scoreDelta;
    return tools.indexOf(left) - tools.indexOf(right);
  });
};

export const Dashboard: React.FC = () => {
  const { revision } = useI18n();
  const { theme, setTheme } = useAppearance();
  const isDark = theme === 'dark' || (theme === 'system' && typeof document !== 'undefined' && document.documentElement.classList.contains('dark'));
  const toggleTheme = () => setTheme(isDark ? 'light' : 'dark');
  const platform = useWorkspacePlatform();
  const { available: monetizationAvailable, loading: monetizationLoading, access, freeRemaining } = useMonetization();
  const [query, setQuery] = useState(toolsHome.query);
  const [category, setCategory] = useState<CategoryFilter>(toolsHome.category);
  const deferredQuery = useDeferredValue(query);
  const searchRef = useRef<HTMLInputElement>(null);
  const [recentTools] = useState(readRecentTools);

  useEffect(() => {
    toolsHome.query = query;
    toolsHome.category = category;
  }, [query, category]);

  // Before paint, so the list never shows a frame at the top before it jumps back.
  useLayoutEffect(() => {
    window.scrollTo({ top: toolsHome.scrollY, behavior: 'auto' });
    const remember = () => {
      toolsHome.scrollY = window.scrollY;
    };
    window.addEventListener('scroll', remember, { passive: true });
    return () => window.removeEventListener('scroll', remember);
  }, []);

  // The six category chips: one row when they fit. When they do not (German, a narrow phone),
  // equal columns, so six chips make full rows and none drops onto a row alone (fix round
  // 2 Dec 2026, item 11). Measured from each label's own width and the space the bar may take,
  // so the choice never depends on the layout it picks.
  const categoryBarRef = useRef<HTMLDivElement>(null);
  const [categoryColumns, setCategoryColumns] = useState(0);
  useLayoutEffect(() => {
    const bar = categoryBarRef.current;
    const holder = bar?.parentElement;
    if (!bar || !holder) return undefined;
    const px = (value: string) => parseFloat(value) || 0;
    const measure = () => {
      const barStyle = getComputedStyle(bar);
      const holderStyle = getComputedStyle(holder);
      const space = holder.clientWidth - px(holderStyle.paddingLeft) - px(holderStyle.paddingRight)
        - px(barStyle.paddingLeft) - px(barStyle.paddingRight) - px(barStyle.borderLeftWidth) - px(barStyle.borderRightWidth);
      const gap = px(barStyle.columnGap);
      const widths = (Array.from(bar.children) as HTMLElement[]).map((chip) => {
        const chipStyle = getComputedStyle(chip);
        const label = chip.firstElementChild as HTMLElement | null;
        return Math.max(px(chipStyle.minWidth), (label?.getBoundingClientRect().width ?? 0) + px(chipStyle.paddingLeft) + px(chipStyle.paddingRight));
      });
      const row = widths.reduce((sum, width) => sum + width, 0) + gap * Math.max(0, widths.length - 1);
      const widest = Math.max(0, ...widths);
      setCategoryColumns(row <= space + 0.5 ? 0 : widest * 3 + gap * 2 <= space + 0.5 ? 3 : 2);
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return undefined;
    const observer = new ResizeObserver(measure);
    observer.observe(holder);
    (Array.from(bar.children) as HTMLElement[]).forEach((chip) => { if (chip.firstElementChild) observer.observe(chip.firstElementChild); });
    return () => observer.disconnect();
  }, [revision]);

  const categoryCounts = useMemo(() => {
    const counts: Record<CategoryFilter, number> = { All: tools.length, Create: 0, Edit: 0, Convert: 0, Secure: 0, Optimize: 0 };
    for (const tool of tools) counts[tool.category] += 1;
    return counts;
  }, []);

  const trimmed = deferredQuery.trim();
  const searching = trimmed.length > 0;

  const filteredTools = useMemo(() => rankTools(trimmed, category), [category, trimmed, revision]);

  // Enter in the search opens the first match, the row a keyboard user would otherwise Tab eight
  // times to reach (research r1, desktop-06). The live query, not the deferred one.
  const navigate = useNavigate();
  const openFirstMatch = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (!isConfirmEnter(event) || !query.trim()) return;
    const first = rankTools(query.trim(), category)[0];
    if (!first) return;
    event.preventDefault();
    navigate(first.path, { state: first.path === '/view' ? { readAnother: true } : undefined });
  };

  const reset = useCallback(() => {
    setQuery('');
    setCategory('All');
    searchRef.current?.focus();
  }, []);

  // Now that this line is read as well as announced, it has to parse as a
  // sentence and it has to say which query it is reporting on.
  const resultSummary = searching
    ? t("dashboard..357c24", { v2: trimmed, count: filteredTools.length })
    : '';

  return (
    <div className="px-4 pb-10 pt-5 md:px-8 md:pt-7">
      <div className="mx-auto max-w-6xl">
        {/* Title Row */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-[1.65rem] font-extrabold tracking-tight text-[var(--text-primary)] md:text-[2.1rem]">
            All-in-One PDF Editor
          </h1>
          <div className="inline-flex items-center gap-1.5 text-[0.84rem] font-medium text-[var(--text-secondary)]">
            <ShieldCheck size={17} aria-hidden className="text-[var(--accent-rest)]" />
            <span>Files stay on your device</span>
          </div>
        </div>

        {monetizationAvailable && (
          <p className="mt-1.5 flex flex-wrap items-baseline gap-x-2 text-xs leading-5 text-[var(--text-secondary)]">
            <span>
              {access?.unlocked
                ? t("dashboard.pro.access.is.active.194781")
                : access || !monetizationLoading
                  ? t("dashboard.full.job.left.in.this.7.day.252761", { v0: freeRemaining ?? 0, count: freeRemaining })
                  : null}
            </span>
            <Link
              to="/settings"
              className="chef-pressable font-semibold text-[var(--accent-text)] underline underline-offset-2"
            >
              {access?.unlocked ? t("dashboard.manage.pro.9af89a") : t("dashboard.unlock.pro.3d173f")}
            </Link>
          </p>
        )}

        {/* Emerald Sage Hero Banner */}
        <section className="ik-hero-banner relative mt-4 overflow-hidden rounded-2xl px-6 py-6 md:px-10 md:py-8">
          <div className="relative z-10 flex flex-col items-start justify-between gap-6 sm:flex-row sm:items-center">
            <div className="max-w-xl space-y-3">
              <div className="inline-flex items-center gap-1.5 rounded-full bg-[#11665a]/10 px-3 py-1 text-[0.76rem] font-semibold text-[#11665a] dark:bg-[#1fa38d]/15 dark:text-[#5eead4]">
                <Sparkles size={13} aria-hidden />
                <span>Limited-period free access · {tools.length} PDF tools</span>
              </div>
              <h2 className="text-[1.45rem] font-extrabold leading-tight tracking-tight text-[var(--text-primary)] md:text-[1.85rem]">
                Edit, Merge &amp; Convert PDFs Instantly
              </h2>
              <p className="text-[0.9rem] leading-relaxed text-[var(--text-secondary)]">
                Fast, private &amp; browser-based — your documents stay 100% on your device.
              </p>
              <div className="flex flex-wrap items-center gap-2 pt-1">
                {(['EDIT_PDF', 'MERGE', 'COMPRESS', 'SIGN_PDF'] as const)
                  .map((code) => tools.find((item) => item.androidTool === code))
                  .filter((item): item is ToolCardData => Boolean(item))
                  .map((item, idx) => (
                    <Link
                      key={item.id}
                      to={item.path}
                      className={cx(
                        'chef-pressable inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-[0.84rem] font-semibold transition-colors',
                        idx === 0
                          ? 'bg-[#11665a] text-white shadow-sm hover:bg-[#0d5248]'
                          : 'border border-[var(--border-hairline)] bg-[var(--surface-raised)] text-[var(--text-primary)] hover:border-[#11665a] hover:text-[#11665a] dark:hover:border-[#1fa38d] dark:hover:text-[#5eead4]',
                      )}
                    >
                      <span>{item.name}</span>
                      {idx === 0 && <ArrowRight size={15} aria-hidden />}
                    </Link>
                  ))}
              </div>
              <div className="flex flex-wrap items-center gap-x-3.5 gap-y-1.5 pt-1 text-[0.82rem] font-medium text-[var(--text-secondary)]">
                <span className="inline-flex items-center gap-1.5">
                  <Database size={14} aria-hidden className="text-[var(--accent-rest)]" />
                  <span>No data store</span>
                </span>
                <span aria-hidden className="opacity-40">•</span>
                <span className="inline-flex items-center gap-1.5">
                  <Lock size={14} aria-hidden className="text-[var(--accent-rest)]" />
                  <span>100% safe and secure</span>
                </span>
              </div>
            </div>

            {/* Crisp 3D-style PDF Folder SVG Illustration */}
            <div aria-hidden="true" className="pointer-events-none hidden select-none sm:block md:me-6">
              <svg width="240" height="146" viewBox="0 0 240 146" fill="none">
                <defs>
                  <linearGradient id="ikFolderBack" x1="40" y1="30" x2="200" y2="130" gradientUnits="userSpaceOnUse">
                    <stop stopColor="#5BB89A" />
                    <stop offset="1" stopColor="#2E8B73" />
                  </linearGradient>
                  <linearGradient id="ikFolderFront" x1="36" y1="68" x2="188" y2="138" gradientUnits="userSpaceOnUse">
                    <stop stopColor="#9EDEC5" stopOpacity="0.92" />
                    <stop offset="1" stopColor="#58B393" stopOpacity="0.95" />
                  </linearGradient>
                  <filter id="ikShadow" x="20" y="10" width="200" height="134" filterUnits="userSpaceOnUse">
                    <feDropShadow dx="0" dy="10" stdDeviation="8" floodColor="#193633" floodOpacity="0.16" />
                  </filter>
                </defs>
                {/* Decorative orbit */}
                <ellipse cx="122" cy="84" rx="108" ry="34" transform="rotate(-14 122 84)" stroke="#11665a" strokeOpacity="0.18" strokeWidth="1.2" />
                {/* Sparkles */}
                <path d="M48 24l2.2 6.8L57 33l-6.8 2.2L48 42l-2.2-6.8L39 33l6.8-2.2L48 24z" fill="#C99B3B" />
                <path d="M204 102l1.6 4.8 4.8 1.6-4.8 1.6-1.6 4.8-1.6-4.8-4.8-1.6 4.8-1.6 1.6-4.8z" fill="#C99B3B" />
                <g filter="url(#ikShadow)">
                  {/* Back folder flap */}
                  <path d="M56 50c0-6 5-10 11-10h116c6 0 11 5 10 11l-12 72c-1 6-6 10-12 10H64c-6 0-11-5-11-11V50z" fill="url(#ikFolderBack)" />
                  {/* Back paper */}
                  <rect x="74" y="26" width="84" height="82" rx="8" transform="rotate(-6 74 26)" fill="#F3EFE6" stroke="#E2DCD0" />
                  {/* Front PDF sheet */}
                  <g transform="rotate(8 128 56)">
                    <rect x="92" y="16" width="84" height="92" rx="8" fill="#FFFDF9" stroke="#E5E0D5" />
                    <rect x="108" y="32" width="38" height="20" rx="4" fill="#D4583B" />
                    <text x="127" y="46" textAnchor="middle" fill="#FFFFFF" fontSize="11" fontWeight="700" fontFamily="Inter, sans-serif">PDF</text>
                    <rect x="106" y="62" width="52" height="5" rx="2.5" fill="#D8D2C6" />
                    <rect x="106" y="73" width="44" height="5" rx="2.5" fill="#E3DED4" />
                    <rect x="106" y="84" width="36" height="5" rx="2.5" fill="#E3DED4" />
                  </g>
                  {/* Front translucent folder glass */}
                  <path d="M40 72c-1-6 4-11 10-11h124c6 0 11 5 10 11l-8 50c-1 6-6 11-12 11H62c-6 0-11-4-12-10L40 72z" fill="url(#ikFolderFront)" stroke="#C6F0DF" strokeOpacity="0.7" />
                </g>
              </svg>
            </div>
          </div>
        </section>

        {/* Recently Used */}
        {!searching && category === 'All' && recentTools.length > 0 && (
          <section aria-labelledby="home-recent-tools" className="mt-6">
            <h2 id="home-recent-tools" className="text-[1.02rem] font-bold text-[var(--text-primary)]">
              {t('home.recentTools')}
            </h2>
            <ul role="list" className="mt-2.5 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {recentTools.slice(0, 3).map((tool) => (
                <li key={tool.id}>
                  <RecentToolLink tool={tool} />
                </li>
              ))}
            </ul>
          </section>
        )}

        {/* Category Pills + Search Row */}
        <div className="mt-6 flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
          <div
            ref={categoryBarRef}
            role="group"
            aria-label={t("dashboard.filter.tools.by.category.72789b")}
            className="flex flex-wrap items-center gap-1.5"
          >
            {categoryOrder.map((item) => {
              const selected = item === category;
              const count = categoryCounts[item];
              return (
                <button
                  key={item}
                  type="button"
                  aria-pressed={selected}
                  aria-label={t("dashboard..baa7b4", { v0: t(`category.${item}`), count: count })}
                  onClick={() => setCategory(item)}
                  className={cx(
                    'ik-cat-pill chef-pressable inline-flex min-h-[36px] items-center justify-center rounded-full px-4 py-1.5 text-[0.875rem] font-semibold transition-colors',
                    selected
                      ? 'bg-[#11665a] text-white'
                      : 'text-[var(--text-secondary)] hover:bg-[var(--surface-sunken)] hover:text-[var(--text-primary)]',
                  )}
                >
                  <span>{item === 'All' ? 'All tools' : t(`category.${item}`)}</span>
                </button>
              );
            })}
          </div>

          <label htmlFor="tool-search" className="relative flex w-full items-center md:w-72">
            <Search
              aria-hidden
              size={17}
              className="pointer-events-none absolute start-3.5 top-1/2 -translate-y-1/2 text-[var(--text-tertiary)]"
            />
            <input
              ref={searchRef}
              id="tool-search"
              type="search"
              inputMode="search"
              enterKeyHint="search"
              autoComplete="off"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              onKeyDown={openFirstMatch}
              placeholder="Search tools"
              aria-label={t("dashboard.search.2fba3d", { count: tools.length })}
              aria-describedby="tool-search-status"
              className={cx(
                'w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-raised)] py-2 ps-10 text-[0.9rem] font-medium text-[var(--text-primary)] outline-none placeholder:text-[var(--text-tertiary)]',
                query ? 'pe-10' : 'pe-3.5',
              )}
            />
            {query && (
              <button
                type="button"
                onClick={reset}
                aria-label={t("dashboard.clear.search.3b7ea5")}
                className="chef-pressable absolute end-1.5 top-1/2 grid h-7 w-7 -translate-y-1/2 place-items-center rounded-full text-[var(--text-secondary)]"
              >
                <X aria-hidden size={16} />
              </button>
            )}
          </label>
        </div>

        <p
          id="tool-search-status"
          role="status"
          aria-live="polite"
          className={cx(
            searching && filteredTools.length > 0
              ? 'mt-2 text-[0.78rem] font-medium text-[var(--text-secondary)]'
              : 'sr-only',
          )}
        >
          {resultSummary}
        </p>

        {/* 3-Column Tool Cards Grid */}
        {filteredTools.length === 0 ? (
          <EmptyState
            icon={<Search size={30} />}
            title={t("dashboard.no.tool.matches.that.918414")}
            body={t("dashboard.try.a.plainer.word.for.what.you.4c542c")}
            action={
              <Button tone="secondary" onClick={reset}>
                {category === 'All' ? t("dashboard.clear.search.3b7ea5") : t("dashboard.clear.search.and.filter.747a23")}
              </Button>
            }
          />
        ) : (
          <ul className="mt-4 grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
            {filteredTools.map((tool, index) => (
              <li key={tool.id} className="h-full">
                <ToolRow tool={tool} eager={index < 9} availableOnDevice={true} />
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
};
