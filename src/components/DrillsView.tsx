import { useMemo, useState } from 'react';
import {
  BookOpen,
  Film,
  Flame,
  HelpCircle,
  Layers,
  ListPlus,
  Play,
  Plus,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import { DRILL_TAGS, TAG_LABELS, type Drill, type DrillTag } from '../types';
import { getDrillThumbnail } from '../lib/drillThumbnails';
import { useEscapeKey } from '../lib/useEscapeKey';
import { useBodyScrollLock } from '../lib/useBodyScrollLock';
import { DrillDetailPanel } from './DrillDetailPanel';
import { RecallReviewModal } from './RecallReviewModal';

interface DrillsViewProps {
  drills: Drill[];
  selectedDrillId: string | null;
  onSelectDrill: (id: string | null) => void;
  onCreateDrill: () => void;
  onEditDrill: (drill: Drill) => void;
  onDeleteDrill: (drill: Drill) => void;
  onToggleFocus: (drill: Drill) => void;
  onAddToRoutine: (drill: Drill) => void;
  onImportSeed?: () => void;
  importingSeed?: boolean;
  /** True while the cloud has not yet confirmed the drills list (offline / connecting). */
  loading?: boolean;
}

export function DrillsView({
  drills,
  selectedDrillId,
  onSelectDrill,
  onCreateDrill,
  onEditDrill,
  onDeleteDrill,
  onToggleFocus,
  onAddToRoutine,
  onImportSeed,
  importingSeed = false,
  loading = false,
}: DrillsViewProps) {
  const [search, setSearch] = useState('');
  const [activeTag, setActiveTag] = useState<DrillTag | 'ALL'>('ALL');
  const [focusOnly, setFocusOnly] = useState(false);
  const [mobileDetailOpen, setMobileDetailOpen] = useState(false);
  const [reviewOpen, setReviewOpen] = useState(false);

  useEscapeKey(() => setMobileDetailOpen(false), mobileDetailOpen);
  useBodyScrollLock(mobileDetailOpen);

  const totalRecallCards = useMemo(
    () => drills.reduce((sum, d) => sum + d.recallCards.length, 0),
    [drills]
  );

  const tagCounts = useMemo(() => {
    const counts: Record<string, number> = { ALL: 0, FOCUS: 0 };
    for (const t of DRILL_TAGS) counts[t] = 0;
    for (const d of drills) {
      if (!d.tags.includes('recovery') || d.isFocus) counts.ALL++;
      if (d.isFocus) counts.FOCUS++;
      for (const t of d.tags) {
        if (counts[t] !== undefined) counts[t]++;
      }
    }
    return counts;
  }, [drills]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return drills
      .filter((d) => {
        if (focusOnly && !d.isFocus) return false;
        if (activeTag === 'ALL') {
          if (d.tags.includes('recovery') && !d.isFocus) return false;
        } else if (!d.tags.includes(activeTag)) {
          return false;
        }
        if (!q) return true;
        if (d.title.toLowerCase().includes(q)) return true;
        if (d.notes.toLowerCase().includes(q)) return true;
        if (d.tags.some((t) => t.toLowerCase().includes(q))) return true;
        if (
          d.recallCards.some(
            (c) =>
              c.question.toLowerCase().includes(q) ||
              c.answer.toLowerCase().includes(q)
          )
        ) {
          return true;
        }
        return false;
      })
      .sort((a, b) => {
        // Always sort FOCUS drills strictly to the top
        if (a.isFocus !== b.isFocus) return a.isFocus ? -1 : 1;
        return b.updatedAt.localeCompare(a.updatedAt);
      });
  }, [drills, search, activeTag, focusOnly]);

  const focusDrills = useMemo(
    () => filtered.filter((d) => d.isFocus),
    [filtered]
  );
  const regularDrills = useMemo(
    () => filtered.filter((d) => !d.isFocus),
    [filtered]
  );

  const activeDrill = useMemo(() => {
    if (selectedDrillId) {
      const found = drills.find((d) => d.id === selectedDrillId);
      if (found) return found;
    }
    return filtered[0] ?? null;
  }, [drills, selectedDrillId, filtered]);

  const handleCardClick = (drill: Drill) => {
    onSelectDrill(drill.id);
    setMobileDetailOpen(true);
  };

  const renderDrillCard = (drill: Drill) => {
    const isSelected = activeDrill?.id === drill.id;
    const thumbUrl = getDrillThumbnail(drill);
    return (
      <div
        key={drill.id}
        role="button"
        tabIndex={0}
        onClick={() => handleCardClick(drill)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            handleCardClick(drill);
          }
        }}
        className={`group flex w-full cursor-pointer items-center gap-3.5 rounded-2xl border p-2.5 text-left transition ${
          isSelected
            ? 'border-[#141413] bg-white shadow-xs'
            : drill.isFocus
              ? 'border-[#E5D3C3] bg-white hover:border-[#C86D2D]/60'
              : 'border-[#E5E2D9] bg-white hover:border-[#C5C0B4]'
        }`}
      >
        {/* Instant-scan square illustration thumbnail */}
        <div className="relative h-16 w-16 shrink-0 overflow-hidden rounded-xl border border-[#ECE9E1] bg-[#F6F5F1] sm:h-[68px] sm:w-[68px]">
          <img
            src={thumbUrl}
            alt={drill.title}
            loading="lazy"
            className="h-full w-full object-contain transition duration-300 group-hover:scale-105"
          />
          {drill.isFocus && (
            <span
              title="FOCUS 重点"
              className="absolute left-1 top-1 flex h-4 w-4 items-center justify-center rounded-full bg-[#C86D2D] text-white shadow-2xs"
            >
              <Flame className="h-2.5 w-2.5" />
            </span>
          )}
        </div>

        {/* Clean compact text metadata */}
        <div className="min-w-0 flex-1 py-0.5">
          <div className="flex items-start justify-between gap-2">
            <h3 className="truncate text-[15px] font-bold leading-snug text-[#141413]">
              {drill.title}
            </h3>

            {/* Quick Add-to-Routine button right on the card */}
            <button
              type="button"
              title="加入训练课表"
              aria-label={`将「${drill.title}」加入训练课表`}
              onClick={(e) => {
                e.stopPropagation();
                onAddToRoutine(drill);
              }}
              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-transparent text-[#8C8A83] transition hover:border-[#E5E2D9] hover:bg-[#F7EAE0] hover:text-[#A9571F]"
            >
              <ListPlus className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="mt-2 flex flex-wrap items-center justify-between gap-1.5">
            <div className="flex flex-wrap items-center gap-1">
              {drill.tags.map((tag) => (
                <span
                  key={tag}
                  className="rounded-md bg-[#F6F5F1] px-2 py-0.5 text-[11px] font-medium text-[#5E5D59]"
                >
                  {TAG_LABELS[tag]}
                </span>
              ))}
            </div>

            <div className="flex items-center gap-2 font-mono text-[11px] text-[#8C8A83]">
              {drill.recallCards.length > 0 && (
                <span
                  className="inline-flex items-center gap-0.5 text-[#5E5D59]"
                  title="自测问答卡"
                >
                  <HelpCircle className="h-3 w-3 text-[#C86D2D]" />
                  {drill.recallCards.length}
                </span>
              )}
              {drill.videoLinks.length > 0 && (
                <span
                  className="inline-flex items-center gap-0.5 text-[#5E5D59]"
                  title="外链视频"
                >
                  <Play className="h-3 w-3 text-[#141413]" />
                  {drill.videoLinks.length}
                </span>
              )}
              {drill.hasNotionMedia && (
                <span title="原 Notion 含本地视频/附件">
                  <Film className="h-3 w-3 text-[#8C8A83]" />
                </span>
              )}
            </div>
          </div>
        </div>
      </div>
    );
  };

  const showSectionHeaders =
    !focusOnly && focusDrills.length > 0 && regularDrills.length > 0;

  return (
    <div className="mx-auto w-full max-w-6xl px-4 pb-24 pt-4 sm:px-6 md:pb-10">
      {/* Sticky Filter & Category Bar */}
      <div className="sticky top-[var(--header-h)] z-20 -mx-4 mb-5 border-b border-[#E5E2D9] bg-[#F6F5F1]/95 px-4 pb-3 pt-2 backdrop-blur-md sm:-mx-6 sm:px-6">
        <div className="flex flex-wrap items-center gap-2">
          {/* Search Input */}
          <div className="relative min-w-[160px] flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#8C8A83]" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="搜索动作、自测题…"
              className="h-10 w-full rounded-xl border border-[#E5E2D9] bg-white pl-9 pr-8 text-sm text-[#141413] outline-none placeholder:text-[#8C8A83] focus:border-[#C86D2D]"
            />
            {search && (
              <button
                type="button"
                aria-label="清空搜索"
                onClick={() => setSearch('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#8C8A83] hover:text-[#141413]"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          {/* FOCUS Filter Pill */}
          <button
            type="button"
            onClick={() => setFocusOnly((v) => !v)}
            className={`inline-flex h-10 items-center gap-1.5 rounded-xl border px-3 text-xs font-bold tracking-wide transition ${
              focusOnly
                ? 'border-[#C86D2D] bg-[#C86D2D] text-white shadow-xs'
                : 'border-[#E5E2D9] bg-white text-[#141413] hover:border-[#C86D2D]/50'
            }`}
          >
            <Flame
              className={`h-3.5 w-3.5 ${focusOnly ? 'text-white' : 'text-[#C86D2D]'}`}
            />
            FOCUS
            <span
              className={`font-mono text-[11px] ${
                focusOnly ? 'text-white/85' : 'text-[#8C8A83]'
              }`}
            >
              {tagCounts.FOCUS}
            </span>
          </button>

          {/* Recall Card Review Button */}
          {totalRecallCards > 0 && (
            <button
              type="button"
              onClick={() => setReviewOpen(true)}
              title="从 FOCUS / 全部动作抽卡自测"
              className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-[#E5E2D9] bg-white px-3 text-xs font-bold text-[#141413] transition hover:border-[#C86D2D]/60 hover:bg-[#FCFBF8] hover:text-[#A9571F]"
            >
              <Layers className="h-3.5 w-3.5 text-[#C86D2D]" />
              <span>抽卡复习</span>
            </button>
          )}

          {/* Add Drill */}
          <button
            type="button"
            onClick={onCreateDrill}
            className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-[#141413] px-3.5 text-xs font-semibold text-white transition hover:bg-[#2B2B29]"
          >
            <Plus className="h-4 w-4" />
            <span>新建动作</span>
          </button>
        </div>

        {/* Category Jump Pills */}
        <div className="no-scrollbar mt-2.5 flex items-center gap-1.5 overflow-x-auto pb-0.5">
          <button
            type="button"
            onClick={() => setActiveTag('ALL')}
            className={`shrink-0 rounded-full px-3 py-1 text-xs font-semibold transition ${
              activeTag === 'ALL'
                ? 'bg-[#141413] text-white'
                : 'bg-white text-[#5E5D59] ring-1 ring-[#E5E2D9] hover:text-[#141413]'
            }`}
          >
            全部{' '}
            <span className="ml-0.5 font-mono text-[11px] opacity-75">
              {tagCounts.ALL}
            </span>
          </button>
          {DRILL_TAGS.map((tag) => {
            const active = activeTag === tag;
            return (
              <button
                key={tag}
                type="button"
                onClick={() => setActiveTag(active ? 'ALL' : tag)}
                className={`shrink-0 rounded-full px-3 py-1 text-xs font-semibold transition ${
                  active
                    ? 'bg-[#141413] text-white'
                    : 'bg-white text-[#5E5D59] ring-1 ring-[#E5E2D9] hover:text-[#141413]'
                }`}
              >
                {TAG_LABELS[tag]}{' '}
                <span className="ml-0.5 font-mono text-[11px] opacity-75">
                  {tagCounts[tag]}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Loading or empty cloud state */}
      {drills.length === 0 && loading ? (
        <div className="mx-auto max-w-lg rounded-2xl border border-[#E5E2D9] bg-white px-6 py-12 text-center">
          <div className="mx-auto h-7 w-7 animate-spin rounded-full border-2 border-[#E5E2D9] border-t-[#C86D2D]" />
          <p className="mt-3 text-sm font-semibold text-[#141413]">
            正在连接云端动作库…
          </p>
          <p className="mt-1 text-xs text-[#8C8A83]">
            若当前离线或网络受限，连上网络后将自动加载
          </p>
        </div>
      ) : drills.length === 0 ? (
        <div className="mx-auto max-w-lg rounded-2xl border border-[#E5E2D9] bg-white px-6 py-10 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#F7EAE0] text-[#C86D2D]">
            <Sparkles className="h-6 w-6" />
          </div>
          <h2 className="mt-4 text-lg font-bold text-[#141413]">
            云端动作库还是空的
          </h2>
          <p className="mt-1.5 text-sm leading-relaxed text-[#5E5D59]">
            一键导入你从 Notion 整理好的 29 个动作、57 张自测问答卡、「自己训练」课表和 67 条「篮球训练」随手记。
          </p>
          <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
            {onImportSeed && (
              <button
                type="button"
                onClick={onImportSeed}
                disabled={importingSeed}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#C86D2D] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-[#A9571F] disabled:opacity-50"
              >
                <Sparkles className="h-4 w-4" />
                {importingSeed ? '正在导入云端…' : '一键导入 Notion 初始数据'}
              </button>
            )}
            <button
              type="button"
              onClick={onCreateDrill}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#E5E2D9] bg-white px-4 py-2.5 text-sm font-semibold text-[#141413] hover:bg-[#F6F5F1]"
            >
              <Plus className="h-4 w-4" />
              手动新建
            </button>
          </div>
        </div>
      ) : (
        /* Desktop Dual-Column Independent Scroll / Mobile Single Column */
        <div className="lg:grid lg:grid-cols-[minmax(0,410px)_minmax(0,1fr)] lg:items-start lg:gap-6">
          {/* Left Column: Compact Cards List with FOCUS pinned at top */}
          <div className="court-scroll space-y-2.5 lg:sticky lg:top-[calc(var(--header-h)_+_7.25rem)] lg:max-h-[calc(100dvh_-_var(--header-h)_-_8.25rem)] lg:overflow-y-auto lg:overscroll-contain lg:pr-1">
            {filtered.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-[#D6D2C7] bg-white/70 px-5 py-10 text-center text-sm text-[#5E5D59]">
                没有匹配当前筛选条件的动作。
              </div>
            ) : showSectionHeaders ? (
              <>
                <div className="flex items-center gap-1.5 px-1 pt-0.5 text-[11px] font-bold uppercase tracking-wider text-[#C86D2D]">
                  <Flame className="h-3.5 w-3.5" />
                  <span>FOCUS 当前重点</span>
                  <span className="font-mono text-[11px] opacity-80">
                    ({focusDrills.length})
                  </span>
                </div>
                <div className="space-y-2.5">
                  {focusDrills.map(renderDrillCard)}
                </div>

                <div className="flex items-center gap-2 px-1 pt-3 text-[11px] font-bold uppercase tracking-wider text-[#8C8A83]">
                  <span>其他动作</span>
                  <span className="font-mono text-[11px]">
                    ({regularDrills.length})
                  </span>
                  <span className="h-px flex-1 bg-[#E5E2D9]" />
                </div>
                <div className="space-y-2.5">
                  {regularDrills.map(renderDrillCard)}
                </div>
              </>
            ) : (
              filtered.map(renderDrillCard)
            )}
          </div>

          {/* Right Column: Desktop Detail Pane */}
          <div className="hidden lg:block">
            <div className="court-scroll overflow-hidden rounded-2xl border border-[#E5E2D9] bg-white lg:sticky lg:top-[calc(var(--header-h)_+_7.25rem)] lg:max-h-[calc(100dvh_-_var(--header-h)_-_8.25rem)] lg:overflow-y-auto lg:overscroll-contain">
              {activeDrill ? (
                <DrillDetailPanel
                  key={activeDrill.id}
                  drill={activeDrill}
                  onToggleFocus={onToggleFocus}
                  onAddToRoutine={onAddToRoutine}
                  onEdit={onEditDrill}
                  onDelete={onDeleteDrill}
                />
              ) : (
                <div className="flex flex-col items-center justify-center px-8 py-20 text-center text-[#8C8A83]">
                  <BookOpen className="h-8 w-8 opacity-40" />
                  <p className="mt-3 text-sm">
                    从左侧选择一个动作查看完整笔记与自测卡
                  </p>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Mobile Detail Sheet (< lg) with pinned top close bar */}
      {mobileDetailOpen && activeDrill && (
        <div
          className="fixed inset-0 z-40 flex items-end bg-[#141413]/45 backdrop-blur-[2px] lg:hidden"
          onClick={() => setMobileDetailOpen(false)}
        >
          <div
            className="flex h-[90dvh] w-full flex-col overflow-hidden rounded-t-2xl bg-white shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <DrillDetailPanel
              key={activeDrill.id}
              drill={activeDrill}
              compactHeader
              onToggleFocus={onToggleFocus}
              onAddToRoutine={(d) => {
                setMobileDetailOpen(false);
                onAddToRoutine(d);
              }}
              onEdit={(d) => {
                setMobileDetailOpen(false);
                onEditDrill(d);
              }}
              onDelete={(d) => {
                setMobileDetailOpen(false);
                onDeleteDrill(d);
              }}
              onClose={() => setMobileDetailOpen(false)}
            />
          </div>
        </div>
      )}
      {/* Recall Card Review Mode */}
      {reviewOpen && (
        <RecallReviewModal
          drills={drills}
          onOpenDrill={(drill) => {
            onSelectDrill(drill.id);
            if (window.innerWidth < 1024) {
              setMobileDetailOpen(true);
            }
          }}
          onClose={() => setReviewOpen(false)}
        />
      )}
    </div>
  );
}
