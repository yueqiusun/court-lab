import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  ExternalLink,
  Flame,
  Link2,
  RotateCcw,
  X,
} from 'lucide-react';
import type { Drill, Routine, RoutineItem } from '../types';
import { getDrillThumbnail } from '../lib/drillThumbnails';
import {
  getVideoPlatformInfo,
  isPdfUrl,
} from '../lib/parsers';
import { useEscapeKey } from '../lib/useEscapeKey';
import { useBodyScrollLock } from '../lib/useBodyScrollLock';
import { FormattedNotes, renderHighlightedQuestion } from './DrillDetailPanel';
import { VideoLinkCard, VideoSourceIcon } from './VideoSourceIcon';

interface RoutineTrainingModalProps {
  routine: Routine;
  drillMap: Map<string, Drill>;
  initialIndex?: number;
  onEditItem?: (item: RoutineItem) => void;
  onToggleItemDone?: (itemId: string) => void;
  onClose: () => void;
}

function renderLargeCue(cue: string): ReactNode {
  const parts = cue.split(/(https?:\/\/[^\s]+)/g);
  return parts.map((part, idx) => {
    if (/^https?:\/\/\S+$/.test(part)) {
      const cleanUrl = part.replace(/[.,;!?]+$/, '');
      const info = getVideoPlatformInfo(cleanUrl);
      const label = isPdfUrl(cleanUrl) ? 'PDF 文档' : `${info.label} 视频`;
      return (
        <a
          key={idx}
          href={cleanUrl}
          target="_blank"
          rel="noopener noreferrer"
          className={`mx-1 inline-flex items-center gap-1 rounded-lg px-2 py-0.5 text-sm font-semibold align-baseline transition hover:opacity-85 ${info.badgeClass}`}
        >
          <VideoSourceIcon platform={info.id} className="h-3.5 w-3.5" />
          <span>{label}</span>
          <ExternalLink className="h-3 w-3" />
        </a>
      );
    }
    return <span key={idx}>{part}</span>;
  });
}

export function RoutineTrainingModal({
  routine,
  drillMap,
  initialIndex = 0,
  onEditItem,
  onToggleItemDone,
  onClose,
}: RoutineTrainingModalProps) {
  useEscapeKey(onClose);
  useBodyScrollLock(true);

  // Match RoutinesView section grouping order so newly added items in an existing section stay grouped
  const items = useMemo(() => {
    const groups: { section: string; items: RoutineItem[] }[] = [];
    for (const item of routine.items) {
      const sec = item.section || '训练项目';
      const existing = groups.find((g) => g.section === sec);
      if (existing) existing.items.push(item);
      else groups.push({ section: sec, items: [item] });
    }
    return groups.flatMap((g) => g.items);
  }, [routine.items]);

  const [index, setIndex] = useState(() =>
    Math.min(Math.max(0, initialIndex), Math.max(0, items.length - 1))
  );
  const [openCardIds, setOpenCardIds] = useState<Set<string>>(() => new Set());
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);
  const contentScrollRef = useRef<HTMLDivElement | null>(null);
  const activePillRef = useRef<HTMLButtonElement | null>(null);

  const safeIndex = Math.min(index, Math.max(0, items.length - 1));
  const currentItem = items[safeIndex] ?? null;
  const linkedDrill = currentItem?.drillId
    ? drillMap.get(currentItem.drillId) ?? null
    : null;

  const goTo = useCallback(
    (next: number) => {
      if (items.length === 0) return;
      const clamped = Math.min(Math.max(0, next), items.length - 1);
      setIndex(clamped);
      setOpenCardIds(new Set());
      contentScrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
    },
    [items.length]
  );

  const handlePrev = useCallback(() => {
    if (safeIndex > 0) goTo(safeIndex - 1);
  }, [safeIndex, goTo]);

  const handleNext = useCallback(() => {
    if (safeIndex < items.length - 1) goTo(safeIndex + 1);
    else goTo(0);
  }, [safeIndex, items.length, goTo]);

  useEffect(() => {
    activePillRef.current?.scrollIntoView({
      inline: 'center',
      block: 'nearest',
      behavior: 'smooth',
    });
  }, [safeIndex]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) {
        return;
      }
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        handlePrev();
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        handleNext();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handlePrev, handleNext]);

  const toggleCard = (id: string) => {
    setOpenCardIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const isLast = safeIndex >= items.length - 1;
  const doneCount = items.filter((it) => it.done).length;

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-[#F6F5F1] text-[#141413]">
      {/* Top Bar */}
      <header className="safe-pt shrink-0 border-b border-[#E5E2D9] bg-white/95 backdrop-blur-md">
        <div className="mx-auto flex h-14 max-w-2xl items-center justify-between gap-3 px-4">
          <div className="min-w-0 flex-1">
            <div className="truncate text-sm font-bold text-[#141413]">
              {routine.title}
            </div>
            <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[#8C8A83]">
              <span className="text-[#C86D2D]">训练模式</span>
              <span>·</span>
              <span className="font-mono text-[#5E5D59]">
                {items.length > 0 ? `${safeIndex + 1} / ${items.length}` : '0 / 0'}
              </span>
              {doneCount > 0 && (
                <>
                  <span>·</span>
                  <span className="font-mono text-emerald-600">
                    已完成 {doneCount}
                  </span>
                </>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="退出训练模式"
            className="inline-flex h-9 items-center gap-1 rounded-full border border-[#E5E2D9] bg-[#F6F5F1] px-3 text-xs font-semibold text-[#141413] hover:bg-[#EFECE5]"
          >
            <X className="h-3.5 w-3.5" />
            <span>退出</span>
          </button>
        </div>

        {/* One-tap Item Quick-Jump Strip */}
        {items.length > 1 && (
          <div className="no-scrollbar mx-auto flex max-w-2xl items-center gap-1.5 overflow-x-auto px-4 pb-2.5">
            {items.map((it, i) => {
              const active = i === safeIndex;
              return (
                <button
                  key={it.id}
                  ref={active ? activePillRef : undefined}
                  type="button"
                  onClick={() => goTo(i)}
                  className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold transition ${
                    active
                      ? 'bg-[#141413] text-white'
                      : it.done
                        ? 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                        : 'bg-[#F6F5F1] text-[#5E5D59] hover:bg-[#EFECE5]'
                  }`}
                >
                  {it.done ? (
                    <Check className="h-3 w-3 stroke-[3]" />
                  ) : (
                    <span className="font-mono text-[10.5px] opacity-75">
                      {i + 1}
                    </span>
                  )}
                  <span className="max-w-[9rem] truncate">{it.title}</span>
                </button>
              );
            })}
          </div>
        )}
      </header>

      {/* Main Swipeable Training Card */}
      <main
        ref={contentScrollRef}
        onTouchStart={(e) => {
          const t = e.touches[0];
          if (t) touchStartRef.current = { x: t.clientX, y: t.clientY };
        }}
        onTouchEnd={(e) => {
          const start = touchStartRef.current;
          touchStartRef.current = null;
          const t = e.changedTouches[0];
          if (!start || !t) return;
          const dx = t.clientX - start.x;
          const dy = t.clientY - start.y;
          if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.4) {
            if (dx < 0) handleNext();
            else handlePrev();
          }
        }}
        className="court-scroll min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-5"
      >
        <div className="mx-auto w-full max-w-2xl">
          {!currentItem ? (
            <div className="rounded-3xl border border-[#E5E2D9] bg-white px-6 py-12 text-center text-sm text-[#8C8A83]">
              这套课表还没有训练项目。
            </div>
          ) : (
            <article className="overflow-hidden rounded-3xl border border-[#E5E2D9] bg-white shadow-sm">
              {/* Hero Card Header */}
              <div className="border-b border-[#EFECE5] px-5 py-5 sm:px-7 sm:py-6">
                <div className="flex items-start gap-4">
                  {linkedDrill && (
                    <img
                      src={getDrillThumbnail(linkedDrill)}
                      alt={linkedDrill.title}
                      className="h-18 w-18 shrink-0 rounded-2xl border border-[#E5E2D9] bg-[#F6F5F1] object-contain sm:h-22 sm:w-22"
                    />
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="rounded-full bg-[#F7EAE0] px-2.5 py-0.5 text-xs font-bold text-[#A9571F]">
                        {currentItem.section || '训练项目'}
                      </span>
                      {linkedDrill?.isFocus && (
                        <span className="inline-flex items-center gap-0.5 rounded-full bg-[#C86D2D] px-2 py-0.5 text-[11px] font-bold text-white">
                          <Flame className="h-3 w-3" />
                          FOCUS
                        </span>
                      )}
                      {onEditItem && (
                        <button
                          type="button"
                          onClick={() => {
                            onClose();
                            onEditItem(currentItem);
                          }}
                          className="inline-flex items-center gap-1 rounded-full bg-[#F6F5F1] px-2.5 py-0.5 text-[11px] font-semibold text-[#5E5D59] transition hover:bg-[#EFECE5] hover:text-[#141413]"
                        >
                          <Link2 className="h-3 w-3 text-[#C86D2D]" />
                          <span>
                            {linkedDrill
                              ? `关联：${linkedDrill.title}`
                              : currentItem.drillId
                                ? '关联已失效 · 重选'
                                : '关联动作'}
                          </span>
                        </button>
                      )}
                    </div>
                    <h2 className="mt-2 text-[22px] font-extrabold leading-tight tracking-tight text-[#141413] sm:text-[26px]">
                      {currentItem.title}
                    </h2>
                  </div>
                </div>

                {/* Large Routine Cue */}
                {currentItem.cue && (
                  <div className="mt-4 rounded-2xl border border-[#EBD6C3] bg-[#FCF7F2] px-4 py-3.5 text-[16px] font-medium leading-[1.7] text-[#1F1E1C] sm:text-[17.5px]">
                    {renderLargeCue(currentItem.cue)}
                  </div>
                )}
              </div>

              {/* Body: Videos -> Recall Cues -> Notes */}
              <div className="space-y-5 px-5 py-5 sm:px-7 sm:py-6">
                {/* Large Thumb-Friendly Video Buttons */}
                {linkedDrill && linkedDrill.videoLinks.length > 0 && (
                  <section>
                    <h3 className="mb-2.5 text-xs font-bold uppercase tracking-wider text-[#5E5D59]">
                      动作视频（点击直跳）
                    </h3>
                    <div className="space-y-2.5">
                      {linkedDrill.videoLinks.map((vid) => (
                        <VideoLinkCard key={vid.id} vid={vid} large />
                      ))}
                    </div>
                  </section>
                )}

                {/* Tappable Self-Check Cues */}
                {linkedDrill && linkedDrill.recallCards.length > 0 && (
                  <section>
                    <h3 className="mb-2.5 text-xs font-bold uppercase tracking-wider text-[#5E5D59]">
                      易错点提醒（{linkedDrill.recallCards.length}）
                    </h3>
                    <div className="space-y-2">
                      {linkedDrill.recallCards.map((card) => {
                        const open = openCardIds.has(card.id);
                        return (
                          <div
                            key={card.id}
                            className={`overflow-hidden rounded-xl border transition ${
                              open
                                ? 'border-[#C86D2D]/35 bg-[#FCFBF8]'
                                : 'border-[#E5E2D9] bg-white'
                            }`}
                          >
                            <button
                              type="button"
                              onClick={() => toggleCard(card.id)}
                              className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left"
                            >
                              <span className="text-[15px] font-semibold leading-snug text-[#141413]">
                                {renderHighlightedQuestion(card.question)}
                              </span>
                              <span className="shrink-0 text-[#8C8A83]">
                                {open ? (
                                  <ChevronUp className="h-4 w-4 text-[#C86D2D]" />
                                ) : (
                                  <ChevronDown className="h-4 w-4" />
                                )}
                              </span>
                            </button>
                            {open && (
                              <div className="border-t border-[#ECE9E1] bg-white px-4 py-3 text-[15px] leading-relaxed text-[#2A2926]">
                                <div className="whitespace-pre-wrap break-words">
                                  {card.answer}
                                </div>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </section>
                )}

                {/* Full Drill Notes */}
                {linkedDrill && linkedDrill.notes.trim().length > 0 && (
                  <section>
                    <h3 className="mb-2.5 text-xs font-bold uppercase tracking-wider text-[#5E5D59]">
                      核心要点
                    </h3>
                    <div className="rounded-2xl border border-[#E5E2D9] bg-[#FCFBF8] px-4 py-4">
                      <FormattedNotes notes={linkedDrill.notes} />
                    </div>
                  </section>
                )}

                {/* Fallback when custom item has no linked drill or cue */}
                {!linkedDrill && !currentItem.cue && (
                  <p className="py-4 text-center text-sm text-[#8C8A83]">
                    此项目暂无额外要点或视频链接。
                  </p>
                )}
              </div>
            </article>
          )}
        </div>
      </main>

      {/* Bottom One-Handed Thumb Navigation */}
      {items.length > 0 && currentItem && (
        <footer className="safe-pb shrink-0 border-t border-[#E5E2D9] bg-white/95 px-4 pt-3 backdrop-blur-md">
          <div
            className={`mx-auto grid max-w-2xl gap-2.5 ${
              onToggleItemDone ? 'grid-cols-[1fr_1.3fr_1fr]' : 'grid-cols-2'
            }`}
          >
            <button
              type="button"
              onClick={handlePrev}
              disabled={safeIndex === 0}
              className="flex h-13 items-center justify-center gap-1 rounded-2xl border border-[#E5E2D9] bg-white text-[14px] font-bold text-[#141413] transition hover:bg-[#F6F5F1] active:scale-[0.99] disabled:opacity-35"
            >
              <ChevronLeft className="h-5 w-5" />
              <span>上一个</span>
            </button>

            {onToggleItemDone && (
              <button
                type="button"
                onClick={() => onToggleItemDone(currentItem.id)}
                className={`flex h-13 items-center justify-center gap-1.5 rounded-2xl border text-[14.5px] font-bold transition active:scale-[0.99] ${
                  currentItem.done
                    ? 'border-emerald-600 bg-emerald-600 text-white hover:bg-emerald-700'
                    : 'border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                }`}
              >
                <Check className="h-4.5 w-4.5 stroke-[2.5]" />
                <span>{currentItem.done ? '已完成' : '标记完成'}</span>
              </button>
            )}

            <button
              type="button"
              onClick={handleNext}
              className="flex h-13 items-center justify-center gap-1 rounded-2xl bg-[#141413] text-[14px] font-bold text-white transition hover:bg-[#2B2B29] active:scale-[0.99]"
            >
              {isLast ? (
                <>
                  <RotateCcw className="h-4 w-4" />
                  <span>第 1 项</span>
                </>
              ) : (
                <>
                  <span>下一个</span>
                  <ChevronRight className="h-5 w-5" />
                </>
              )}
            </button>
          </div>
          <div className="mt-2 hidden text-center text-[11px] text-[#8C8A83] sm:block">
            支持左右滑动或方向键切换 · Esc 退出
          </div>
        </footer>
      )}
    </div>
  );
}
