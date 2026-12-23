import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  BookOpen,
  Check,
  Eye,
  Flame,
  Layers,
  RotateCcw,
  X,
} from 'lucide-react';
import { TAG_LABELS, type Drill, type RecallCard } from '../types';
import { getDrillThumbnail } from '../lib/drillThumbnails';
import { useEscapeKey } from '../lib/useEscapeKey';
import { useBodyScrollLock } from '../lib/useBodyScrollLock';
import { renderHighlightedQuestion } from './DrillDetailPanel';

const STORAGE_KEY = 'court-lab:v1:recall-stats';

interface CardStat {
  missed: number;
  streak: number;
  lastReviewedAt: number;
  needsReview: boolean;
}

type StatsMap = Record<string, CardStat>;

interface DeckItem {
  key: string;
  drill: Drill;
  card: RecallCard;
}

function readStats(): StatsMap {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as StatsMap) : {};
  } catch {
    return {};
  }
}

function writeStats(stats: StatsMap): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(stats));
  } catch {
    // ignore storage quota errors in private mode
  }
}

function shuffle<T>(list: T[]): T[] {
  const arr = [...list];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

/**
 * Prioritizes cards marked "没记住", then unreviewed cards, then lowest-streak / oldest cards.
 */
function buildPriorityDeck(items: DeckItem[], stats: StatsMap): DeckItem[] {
  const needsReview: DeckItem[] = [];
  const fresh: DeckItem[] = [];
  const known: DeckItem[] = [];

  for (const item of items) {
    const s = stats[item.key];
    if (!s) fresh.push(item);
    else if (s.needsReview) needsReview.push(item);
    else known.push(item);
  }

  // Within needsReview, randomize slightly while keeping higher miss counts near the front
  const orderedMissed = shuffle(needsReview).sort(
    (a, b) => (stats[b.key]?.missed ?? 0) - (stats[a.key]?.missed ?? 0)
  );
  const orderedFresh = shuffle(fresh);
  const orderedKnown = shuffle(known).sort((a, b) => {
    const sa = stats[a.key];
    const sb = stats[b.key];
    if (sa.streak !== sb.streak) return sa.streak - sb.streak;
    return sa.lastReviewedAt - sb.lastReviewedAt;
  });

  return [...orderedMissed, ...orderedFresh, ...orderedKnown];
}

interface RecallReviewModalProps {
  drills: Drill[];
  onOpenDrill: (drill: Drill) => void;
  onClose: () => void;
}

export function RecallReviewModal({
  drills,
  onOpenDrill,
  onClose,
}: RecallReviewModalProps) {
  useEscapeKey(onClose);
  useBodyScrollLock(true);

  const focusItems = useMemo<DeckItem[]>(() => {
    const out: DeckItem[] = [];
    for (const d of drills) {
      if (!d.isFocus) continue;
      for (const c of d.recallCards) {
        out.push({ key: `${d.id}::${c.id}`, drill: d, card: c });
      }
    }
    return out;
  }, [drills]);

  const allItems = useMemo<DeckItem[]>(() => {
    const out: DeckItem[] = [];
    for (const d of drills) {
      for (const c of d.recallCards) {
        out.push({ key: `${d.id}::${c.id}`, drill: d, card: c });
      }
    }
    return out;
  }, [drills]);

  const [scope, setScope] = useState<'focus' | 'all'>(() =>
    focusItems.length > 0 ? 'focus' : 'all'
  );
  const [stats, setStats] = useState<StatsMap>(() => readStats());
  const [deck, setDeck] = useState<DeckItem[]>(() =>
    buildPriorityDeck(
      focusItems.length > 0 ? focusItems : allItems,
      readStats()
    )
  );
  const [cursor, setCursor] = useState(0);
  const [revealed, setRevealed] = useState(false);
  const [reviewedCount, setReviewedCount] = useState(0);
  const [rememberedCount, setRememberedCount] = useState(0);

  const scopedItems = scope === 'focus' ? focusItems : allItems;

  const startRound = useCallback(
    (nextScope: 'focus' | 'all', latestStats: StatsMap) => {
      const pool = nextScope === 'focus' ? focusItems : allItems;
      setDeck(buildPriorityDeck(pool, latestStats));
      setCursor(0);
      setRevealed(false);
    },
    [focusItems, allItems]
  );

  const handleSwitchScope = (nextScope: 'focus' | 'all') => {
    if (nextScope === scope) return;
    setScope(nextScope);
    setReviewedCount(0);
    setRememberedCount(0);
    startRound(nextScope, stats);
  };

  const current = cursor < deck.length ? deck[cursor] : null;
  const currentStat = current ? stats[current.key] : undefined;

  const needsReviewTotal = useMemo(
    () => scopedItems.filter((it) => stats[it.key]?.needsReview).length,
    [scopedItems, stats]
  );

  const handleRate = useCallback(
    (remembered: boolean) => {
      if (!current) return;
      const prev = stats[current.key] ?? {
        missed: 0,
        streak: 0,
        lastReviewedAt: 0,
        needsReview: false,
      };
      const updatedStat: CardStat = remembered
        ? {
            missed: prev.missed,
            streak: prev.streak + 1,
            lastReviewedAt: Date.now(),
            needsReview: false,
          }
        : {
            missed: prev.missed + 1,
            streak: 0,
            lastReviewedAt: Date.now(),
            needsReview: true,
          };

      const nextStats: StatsMap = { ...stats, [current.key]: updatedStat };
      setStats(nextStats);
      writeStats(nextStats);

      setReviewedCount((c) => c + 1);
      if (remembered) {
        setRememberedCount((c) => c + 1);
      } else {
        // Re-queue missed cards 2-3 positions ahead so the user gets an extra rep this session
        setDeck((prevDeck) => {
          const insertAt = Math.min(prevDeck.length, cursor + 3);
          const alreadySoon = prevDeck
            .slice(cursor + 1, insertAt + 1)
            .some((it) => it.key === current.key);
          if (alreadySoon) return prevDeck;
          const next = [...prevDeck];
          next.splice(insertAt, 0, current);
          return next;
        });
      }

      setRevealed(false);
      setCursor((idx) => idx + 1);
    },
    [current, cursor, stats]
  );

  const handleResetStats = () => {
    if (!window.confirm('清空本地复习记录（不影响云端动作与问答卡）？')) return;
    const empty: StatsMap = {};
    setStats(empty);
    writeStats(empty);
    setReviewedCount(0);
    setRememberedCount(0);
    startRound(scope, empty);
  };

  // Keyboard shortcuts: Space to flip, 1 = 没记住, 2 = 记住了
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (!current) return;
      const target = e.target as HTMLElement | null;
      if (target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) {
        return;
      }
      if (e.code === 'Space' && !revealed) {
        e.preventDefault();
        setRevealed(true);
      } else if (revealed && (e.key === '1' || e.key === 'ArrowLeft')) {
        e.preventDefault();
        handleRate(false);
      } else if (revealed && (e.key === '2' || e.key === 'ArrowRight')) {
        e.preventDefault();
        handleRate(true);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [current, revealed, handleRate]);

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-[#F6F5F1] text-[#141413]">
      {/* Top Bar */}
      <header className="safe-pt shrink-0 border-b border-[#E5E2D9] bg-white/95 backdrop-blur-md">
        <div className="mx-auto flex h-14 max-w-2xl items-center justify-between gap-2 px-4">
          <div className="flex items-center gap-2">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#F7EAE0] text-[#C86D2D]">
              <Layers className="h-4 w-4" />
            </span>
            <div className="leading-tight">
              <div className="text-sm font-bold text-[#141413]">自测卡复习</div>
              <div className="font-mono text-[11px] text-[#8C8A83]">
                已刷 {reviewedCount} · 待强化 {needsReviewTotal}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {/* Scope Toggle */}
            <div className="inline-flex rounded-lg bg-[#EFECE5] p-0.5 text-[11.5px] font-semibold">
              <button
                type="button"
                disabled={focusItems.length === 0}
                onClick={() => handleSwitchScope('focus')}
                className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 transition disabled:opacity-40 ${
                  scope === 'focus'
                    ? 'bg-white text-[#C86D2D] shadow-2xs'
                    : 'text-[#5E5D59]'
                }`}
              >
                <Flame className="h-3 w-3" />
                FOCUS ({focusItems.length})
              </button>
              <button
                type="button"
                onClick={() => handleSwitchScope('all')}
                className={`rounded-md px-2.5 py-1 transition ${
                  scope === 'all'
                    ? 'bg-white text-[#141413] shadow-2xs'
                    : 'text-[#5E5D59]'
                }`}
              >
                全部 ({allItems.length})
              </button>
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label="退出复习"
              className="flex h-8 w-8 items-center justify-center rounded-full border border-[#E5E2D9] bg-[#F6F5F1] text-[#141413] hover:bg-[#EFECE5]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
      </header>

      {/* Main Card Area */}
      <main className="court-scroll flex flex-1 flex-col overflow-y-auto px-4 py-5">
        <div className="mx-auto flex w-full max-w-2xl flex-1 flex-col justify-center">
          {scopedItems.length === 0 ? (
            <div className="rounded-2xl border border-[#E5E2D9] bg-white px-6 py-12 text-center">
              <p className="text-sm font-semibold text-[#141413]">
                当前范围内还没有自测问答卡
              </p>
              <p className="mt-1 text-xs text-[#8C8A83]">
                可以切换到「全部」或给动作添加自测问答卡后再来抽卡。
              </p>
            </div>
          ) : current ? (
            <div className="flex flex-col gap-4">
              {/* Progress indicator */}
              <div className="flex items-center justify-between px-1 text-xs text-[#8C8A83]">
                <span className="font-mono">
                  第 {Math.min(cursor + 1, deck.length)} / {deck.length} 张
                </span>
                <div className="flex items-center gap-2">
                  {currentStat?.needsReview && (
                    <span className="rounded-full bg-[#F7EAE0] px-2 py-0.5 text-[11px] font-semibold text-[#A9571F]">
                      待强化 · 优先出题
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      onOpenDrill(current.drill);
                      onClose();
                    }}
                    className="inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11.5px] font-semibold text-[#5E5D59] hover:bg-[#EFECE5] hover:text-[#141413]"
                  >
                    <BookOpen className="h-3 w-3 text-[#C86D2D]" />
                    看原动作
                  </button>
                </div>
              </div>

              {/* Flashcard */}
              <div
                role={!revealed ? 'button' : undefined}
                tabIndex={!revealed ? 0 : undefined}
                onClick={() => {
                  if (!revealed) setRevealed(true);
                }}
                onKeyDown={(e) => {
                  if (!revealed && (e.key === 'Enter' || e.key === ' ')) {
                    e.preventDefault();
                    setRevealed(true);
                  }
                }}
                className={`overflow-hidden rounded-3xl border bg-white shadow-sm transition ${
                  revealed
                    ? 'border-[#C86D2D]/40'
                    : 'cursor-pointer border-[#E5E2D9] hover:border-[#C86D2D]/45'
                }`}
              >
                {/* Drill Source Header */}
                <div className="flex items-center gap-3 border-b border-[#EFECE5] bg-[#FCFBF8] px-5 py-3.5">
                  <img
                    src={getDrillThumbnail(current.drill)}
                    alt={current.drill.title}
                    className="h-10 w-10 shrink-0 rounded-xl border border-[#E5E2D9] bg-[#F6F5F1] object-contain"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      {current.drill.isFocus && (
                        <Flame className="h-3.5 w-3.5 shrink-0 text-[#C86D2D]" />
                      )}
                      <span className="truncate text-sm font-bold text-[#141413]">
                        {current.drill.title}
                      </span>
                    </div>
                    <div className="mt-0.5 flex flex-wrap gap-1">
                      {current.drill.tags.map((t) => (
                        <span
                          key={t}
                          className="rounded bg-[#EFECE5] px-1.5 py-0.5 text-[10.5px] font-medium text-[#5E5D59]"
                        >
                          {TAG_LABELS[t]}
                        </span>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Question */}
                <div className="px-6 py-7 sm:px-8 sm:py-9">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-[#8C8A83]">
                    提问 / 场景触发
                  </div>
                  <div className="mt-2.5 text-[19px] font-bold leading-snug text-[#141413] sm:text-[22px]">
                    {renderHighlightedQuestion(current.card.question)}
                  </div>
                </div>

                {/* Answer */}
                {revealed ? (
                  <div className="border-t border-[#ECE9E1] bg-[#FCFBF8] px-6 py-6 sm:px-8">
                    <div className="text-[11px] font-bold uppercase tracking-wider text-[#C86D2D]">
                      正确要领
                    </div>
                    <div className="mt-2 whitespace-pre-wrap break-words text-[16px] leading-[1.75] text-[#2A2926] sm:text-[17px]">
                      {current.card.answer}
                    </div>
                  </div>
                ) : (
                  <div className="border-t border-dashed border-[#E5E2D9] bg-[#FAF9F6] px-6 py-4 text-center text-xs font-medium text-[#8C8A83]">
                    先在脑子里回忆一下，点卡片或下方按钮看答案
                  </div>
                )}
              </div>
            </div>
          ) : (
            /* Round Complete */
            <div className="rounded-3xl border border-[#E5E2D9] bg-white px-6 py-10 text-center shadow-xs">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-600">
                <Check className="h-6 w-6" />
              </div>
              <h3 className="mt-4 text-lg font-bold text-[#141413]">
                这一轮刷完了
              </h3>
              <p className="mt-1.5 text-sm text-[#5E5D59]">
                本轮共复习 <span className="font-mono font-bold text-[#141413]">{reviewedCount}</span> 次，记住{' '}
                <span className="font-mono font-bold text-emerald-600">{rememberedCount}</span> 次
                {needsReviewTotal > 0 && (
                  <>
                    ，还有{' '}
                    <span className="font-mono font-bold text-[#C86D2D]">
                      {needsReviewTotal}
                    </span>{' '}
                    张待强化
                  </>
                )}
              </p>
              <div className="mt-6 flex flex-wrap items-center justify-center gap-2.5">
                <button
                  type="button"
                  onClick={() => startRound(scope, stats)}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#141413] px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-[#2B2B29]"
                >
                  <RotateCcw className="h-4 w-4" />
                  再来一轮
                </button>
                <button
                  type="button"
                  onClick={handleResetStats}
                  className="rounded-xl border border-[#E5E2D9] bg-white px-4 py-2.5 text-sm font-semibold text-[#5E5D59] hover:bg-[#F6F5F1]"
                >
                  重置本地记录
                </button>
              </div>
            </div>
          )}
        </div>
      </main>

      {/* Bottom Ergonomic Action Bar */}
      {current && (
        <footer className="safe-pb shrink-0 border-t border-[#E5E2D9] bg-white/95 px-4 pt-3 backdrop-blur-md">
          <div className="mx-auto max-w-2xl">
            {!revealed ? (
              <button
                type="button"
                onClick={() => setRevealed(true)}
                className="flex h-13 w-full items-center justify-center gap-2 rounded-2xl bg-[#141413] text-[15px] font-bold text-white transition hover:bg-[#2B2B29] active:scale-[0.99]"
              >
                <Eye className="h-4.5 w-4.5" />
                翻面看答案
              </button>
            ) : (
              <div className="grid grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => handleRate(false)}
                  className="flex h-13 items-center justify-center gap-1.5 rounded-2xl border border-[#E8C5AA] bg-[#FBF1E8] text-[15px] font-bold text-[#A9571F] transition hover:bg-[#F7E5D6] active:scale-[0.99]"
                >
                  <RotateCcw className="h-4 w-4" />
                  没记住
                </button>
                <button
                  type="button"
                  onClick={() => handleRate(true)}
                  className="flex h-13 items-center justify-center gap-1.5 rounded-2xl bg-emerald-600 text-[15px] font-bold text-white transition hover:bg-emerald-700 active:scale-[0.99]"
                >
                  <Check className="h-4.5 w-4.5" />
                  记住了
                </button>
              </div>
            )}
            <div className="mt-2 hidden text-center text-[11px] text-[#8C8A83] sm:block">
              快捷键：空格翻面 · 1 没记住 · 2 记住了 · Esc 退出
            </div>
          </div>
        </footer>
      )}
    </div>
  );
}
