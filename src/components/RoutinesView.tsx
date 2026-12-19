import { useMemo, useState } from 'react';
import {
  BookOpen,
  Check,
  CheckCircle2,
  ClipboardList,
  Pencil,
  Plus,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import type { Drill, Routine } from '../types';
import { formatShortDate } from '../lib/parsers';
import { getDrillThumbnail } from '../lib/drillThumbnails';
import { DrillDetailPanel } from './DrillDetailPanel';

interface RoutinesViewProps {
  routines: Routine[];
  drills: Drill[];
  onCreateRoutine: () => void;
  onEditRoutine: (routine: Routine) => void;
  onDeleteRoutine: (routine: Routine) => void;
  onUpdateRoutine: (routine: Routine) => void;
  onToggleDrillFocus: (drill: Drill) => void;
  onEditDrill: (drill: Drill) => void;
}

export function RoutinesView({
  routines,
  drills,
  onCreateRoutine,
  onEditRoutine,
  onDeleteRoutine,
  onUpdateRoutine,
  onToggleDrillFocus,
  onEditDrill,
}: RoutinesViewProps) {
  const [selectedId, setSelectedId] = useState<string | null>(
    routines[0]?.id ?? null
  );
  const [peekDrillId, setPeekDrillId] = useState<string | null>(null);

  const drillMap = useMemo(() => {
    const map = new Map<string, Drill>();
    for (const d of drills) map.set(d.id, d);
    return map;
  }, [drills]);

  const activeRoutine = useMemo(() => {
    if (selectedId) {
      const found = routines.find((r) => r.id === selectedId);
      if (found) return found;
    }
    return routines[0] ?? null;
  }, [routines, selectedId]);

  const groupedSections = useMemo(() => {
    if (!activeRoutine) return [];
    const groups: { section: string; items: Routine['items'] }[] = [];
    for (const item of activeRoutine.items) {
      const sec = item.section || '训练项目';
      const existing = groups.find((g) => g.section === sec);
      if (existing) existing.items.push(item);
      else groups.push({ section: sec, items: [item] });
    }
    return groups;
  }, [activeRoutine]);

  const doneCount = activeRoutine
    ? activeRoutine.items.filter((i) => i.done).length
    : 0;
  const totalCount = activeRoutine ? activeRoutine.items.length : 0;
  const progressPct =
    totalCount > 0 ? Math.round((doneCount / totalCount) * 100) : 0;

  const toggleItem = (itemId: string) => {
    if (!activeRoutine) return;
    const now = new Date().toISOString();
    const updatedItems = activeRoutine.items.map((it) =>
      it.id === itemId ? { ...it, done: !it.done } : it
    );
    const allDone =
      updatedItems.length > 0 && updatedItems.every((it) => it.done);
    onUpdateRoutine({
      ...activeRoutine,
      items: updatedItems,
      lastTrainedAt: allDone ? now : activeRoutine.lastTrainedAt,
      updatedAt: now,
    });
  };

  const resetAllChecks = () => {
    if (!activeRoutine) return;
    const now = new Date().toISOString();
    onUpdateRoutine({
      ...activeRoutine,
      items: activeRoutine.items.map((it) => ({ ...it, done: false })),
      updatedAt: now,
    });
  };

  const markSessionComplete = () => {
    if (!activeRoutine) return;
    const now = new Date().toISOString();
    onUpdateRoutine({
      ...activeRoutine,
      items: activeRoutine.items.map((it) => ({ ...it, done: true })),
      lastTrainedAt: now,
      updatedAt: now,
    });
  };

  const peekDrill = peekDrillId ? drillMap.get(peekDrillId) ?? null : null;

  return (
    <div className="mx-auto w-full max-w-6xl px-4 pb-24 pt-5 sm:px-6 md:pb-10">
      <div className="lg:grid lg:grid-cols-[minmax(0,340px)_minmax(0,1fr)] lg:items-start lg:gap-6">
        {/* Left Column: Routine selector & overview */}
        <div className="court-scroll space-y-3 lg:sticky lg:top-20 lg:max-h-[calc(100dvh-6rem)] lg:overflow-y-auto lg:overscroll-contain lg:pr-1">
          <div className="flex items-center justify-between">
            <h2 className="text-xs font-bold uppercase tracking-wider text-[#5E5D59]">
              训练课表（{routines.length}）
            </h2>
            <button
              type="button"
              onClick={onCreateRoutine}
              className="inline-flex items-center gap-1 rounded-xl bg-[#141413] px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-[#2B2B29]"
            >
              <Plus className="h-3.5 w-3.5" />
              新建课表
            </button>
          </div>

          {routines.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-[#D6D2C7] bg-white px-5 py-10 text-center">
              <ClipboardList className="mx-auto h-7 w-7 text-[#8C8A83]" />
              <p className="mt-2.5 text-sm text-[#5E5D59]">
                还没有训练课表，把动作库里的常用动作编成一套训练菜单吧。
              </p>
              <button
                type="button"
                onClick={onCreateRoutine}
                className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-[#141413] px-4 py-2 text-xs font-semibold text-white"
              >
                <Plus className="h-3.5 w-3.5" />
                创建第一套课表
              </button>
            </div>
          ) : (
            <div className="space-y-2.5">
              {routines.map((r) => {
                const isSelected = activeRoutine?.id === r.id;
                const rDone = r.items.filter((i) => i.done).length;
                const rTotal = r.items.length;
                return (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => setSelectedId(r.id)}
                    className={`w-full rounded-2xl border p-4 text-left transition ${
                      isSelected
                        ? 'border-[#141413] bg-white shadow-xs'
                        : 'border-[#E5E2D9] bg-white hover:border-[#C5C0B4]'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="text-[15px] font-bold leading-snug text-[#141413]">
                        {r.title}
                      </h3>
                      <span className="shrink-0 rounded-full bg-[#F6F5F1] px-2 py-0.5 font-mono text-[11px] font-semibold text-[#5E5D59]">
                        {rDone}/{rTotal}
                      </span>
                    </div>
                    {r.description && (
                      <p className="mt-1.5 line-clamp-2 text-xs leading-relaxed text-[#5E5D59]">
                        {r.description}
                      </p>
                    )}
                    <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-[#EFECE5]">
                      <div
                        className="h-full rounded-full bg-[#C86D2D] transition-all duration-300"
                        style={{
                          width: `${rTotal > 0 ? Math.round((rDone / rTotal) * 100) : 0}%`,
                        }}
                      />
                    </div>
                    {r.lastTrainedAt && (
                      <div className="mt-2 font-mono text-[11px] text-[#8C8A83]">
                        上次完成：{formatShortDate(r.lastTrainedAt)}
                      </div>
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Right Column: Active Routine Court-side Checklist */}
        {activeRoutine && (
          <div className="mt-5 lg:mt-0">
            <div className="overflow-hidden rounded-2xl border border-[#E5E2D9] bg-white">
              {/* Header */}
              <div className="border-b border-[#E5E2D9] px-5 py-5 sm:px-6">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <h2 className="text-xl font-bold tracking-tight text-[#141413]">
                      {activeRoutine.title}
                    </h2>
                    {activeRoutine.description && (
                      <p className="mt-1 text-sm text-[#5E5D59]">
                        {activeRoutine.description}
                      </p>
                    )}
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => onEditRoutine(activeRoutine)}
                      aria-label="编辑课表"
                      className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#E5E2D9] bg-white px-3 text-xs font-semibold text-[#5E5D59] hover:border-[#141413]/30 hover:text-[#141413]"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                      编排
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteRoutine(activeRoutine)}
                      aria-label="删除课表"
                      className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[#E5E2D9] bg-white text-[#5E5D59] hover:border-red-300 hover:bg-red-50 hover:text-red-600"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>

                {/* Progress Bar + Court Controls */}
                <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-[#F6F5F1] px-4 py-3">
                  <div className="flex items-center gap-3">
                    <span className="font-mono text-lg font-bold text-[#141413]">
                      {String(doneCount).padStart(2, '0')}
                      <span className="text-sm font-normal text-[#8C8A83]">
                        /{String(totalCount).padStart(2, '0')}
                      </span>
                    </span>
                    <div className="w-28 sm:w-40">
                      <div className="h-2 overflow-hidden rounded-full bg-[#E5E2D9]">
                        <div
                          className="h-full rounded-full bg-[#C86D2D] transition-all duration-300"
                          style={{ width: `${progressPct}%` }}
                        />
                      </div>
                    </div>
                    <span className="font-mono text-xs font-semibold text-[#C86D2D]">
                      {progressPct}%
                    </span>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={resetAllChecks}
                      disabled={doneCount === 0}
                      className="inline-flex items-center gap-1 rounded-lg border border-[#E5E2D9] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#5E5D59] transition hover:text-[#141413] disabled:opacity-40"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      重置
                    </button>
                    <button
                      type="button"
                      onClick={markSessionComplete}
                      disabled={totalCount === 0 || doneCount === totalCount}
                      className="inline-flex items-center gap-1 rounded-lg bg-[#141413] px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-[#2B2B29] disabled:opacity-40"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      全部打勾
                    </button>
                  </div>
                </div>
              </div>

              {/* Grouped Checklist */}
              <div className="divide-y divide-[#EFECE5] px-5 py-3 sm:px-6">
                {groupedSections.length === 0 ? (
                  <div className="py-10 text-center text-sm text-[#8C8A83]">
                    课表里还没有项目，点击右上角「编排」添加。
                  </div>
                ) : (
                  groupedSections.map((group) => (
                    <div key={group.section} className="py-4">
                      <div className="mb-2.5 flex items-center gap-2">
                        <span className="h-1.5 w-1.5 rounded-full bg-[#C86D2D]" />
                        <h3 className="text-xs font-bold uppercase tracking-wider text-[#5E5D59]">
                          {group.section}
                        </h3>
                      </div>

                      <div className="space-y-2">
                        {group.items.map((item) => {
                          const linkedDrill = item.drillId
                            ? drillMap.get(item.drillId)
                            : undefined;
                          return (
                            <div
                              key={item.id}
                              className={`flex items-start gap-3 rounded-xl border px-3.5 py-3 transition ${
                                item.done
                                  ? 'border-[#ECE9E1] bg-[#FAF9F5]'
                                  : 'border-[#E5E2D9] bg-white hover:border-[#CFCBC0]'
                              }`}
                            >
                              <button
                                type="button"
                                onClick={() => toggleItem(item.id)}
                                aria-label={item.done ? '取消完成' : '标记完成'}
                                className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-lg border transition ${
                                  item.done
                                    ? 'border-[#C86D2D] bg-[#C86D2D] text-white'
                                    : 'border-[#CFCBC0] bg-white text-transparent hover:border-[#C86D2D]'
                                }`}
                              >
                                <Check className="h-3.5 w-3.5 stroke-[3]" />
                              </button>

                              {linkedDrill && (
                                <button
                                  type="button"
                                  onClick={() => setPeekDrillId(linkedDrill.id)}
                                  title={`查看「${linkedDrill.title}」要点`}
                                  className="h-10 w-10 shrink-0 overflow-hidden rounded-lg border border-[#ECE9E1] bg-[#F6F5F1] transition hover:border-[#C86D2D]/50"
                                >
                                  <img
                                    src={getDrillThumbnail(linkedDrill)}
                                    alt={linkedDrill.title}
                                    loading="lazy"
                                    className="h-full w-full object-contain"
                                  />
                                </button>
                              )}

                              <div
                                onClick={() => toggleItem(item.id)}
                                className="min-w-0 flex-1 cursor-pointer select-none"
                              >
                                <div
                                  className={`text-[14.5px] font-semibold leading-snug ${
                                    item.done
                                      ? 'text-[#8C8A83] line-through'
                                      : 'text-[#141413]'
                                  }`}
                                >
                                  {item.title}
                                </div>
                                {item.cue && (
                                  <p
                                    className={`mt-1 text-xs leading-relaxed ${
                                      item.done ? 'text-[#A09E97]' : 'text-[#5E5D59]'
                                    }`}
                                  >
                                    {item.cue}
                                  </p>
                                )}
                              </div>

                              {linkedDrill && (
                                <button
                                  type="button"
                                  onClick={() => setPeekDrillId(linkedDrill.id)}
                                  className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-[#F6F5F1] px-2.5 py-1.5 text-xs font-semibold text-[#141413] transition hover:bg-[#F7EAE0] hover:text-[#A9571F]"
                                >
                                  <BookOpen className="h-3.5 w-3.5 text-[#C86D2D]" />
                                  <span>看要点</span>
                                </button>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Linked Drill Peek Drawer */}
      {peekDrill && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-end bg-[#141413]/45 backdrop-blur-[2px] sm:items-stretch"
          onClick={() => setPeekDrillId(null)}
        >
          <div
            className="court-scroll max-h-[90dvh] w-full overflow-y-auto rounded-t-2xl bg-white shadow-2xl safe-pb sm:max-h-none sm:max-w-xl sm:rounded-l-2xl sm:rounded-tr-none"
            onClick={(e) => e.stopPropagation()}
          >
            <DrillDetailPanel
              key={peekDrill.id}
              drill={peekDrill}
              compactHeader
              onToggleFocus={onToggleDrillFocus}
              onEdit={(d) => {
                setPeekDrillId(null);
                onEditDrill(d);
              }}
              onClose={() => setPeekDrillId(null)}
            />
          </div>
        </div>
      )}
    </div>
  );
}
