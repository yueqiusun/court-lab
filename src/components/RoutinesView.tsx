import { useMemo, useState, type FormEvent, type ReactNode } from 'react';
import {
  BookOpen,
  Check,
  ClipboardList,
  ExternalLink,
  Link2,
  Pencil,
  Play,
  Plus,
  RotateCcw,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { TAG_LABELS, type Drill, type Routine, type RoutineItem } from '../types';
import { getDrillThumbnail } from '../lib/drillThumbnails';
import { createId, getVideoPlatformInfo, isPdfUrl } from '../lib/parsers';
import { useEscapeKey } from '../lib/useEscapeKey';
import { useBodyScrollLock } from '../lib/useBodyScrollLock';
import { DrillDetailPanel } from './DrillDetailPanel';
import { RoutineTrainingModal } from './RoutineTrainingModal';
import { VideoSourceIcon } from './VideoSourceIcon';

interface RoutinesViewProps {
  routines: Routine[];
  drills: Drill[];
  missingXianyuRoutine?: boolean;
  syncingRoutines?: boolean;
  onSyncMissingRoutines?: () => void;
  onCreateRoutine: () => void;
  onEditRoutine: (routine: Routine) => void;
  onUpdateRoutine: (routine: Routine, customToast?: string) => Promise<void> | void;
  onDeleteRoutine: (routine: Routine) => void;
  onToggleDrillFocus: (drill: Drill) => void;
  onAddDrillToRoutine: (drill: Drill) => void;
  onEditDrill: (drill: Drill) => void;
}

function renderCueWithLinks(cue: string): ReactNode {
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
          className={`ml-1 inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] font-semibold transition hover:opacity-80 ${info.badgeClass}`}
        >
          <VideoSourceIcon platform={info.id} className="h-3 w-3" />
          <span>{label}</span>
          <ExternalLink className="h-2.5 w-2.5" />
        </a>
      );
    }
    return <span key={idx}>{part}</span>;
  });
}

export function RoutinesView({
  routines,
  drills,
  missingXianyuRoutine = false,
  syncingRoutines = false,
  onSyncMissingRoutines,
  onCreateRoutine,
  onEditRoutine,
  onUpdateRoutine,
  onDeleteRoutine,
  onToggleDrillFocus,
  onAddDrillToRoutine,
  onEditDrill,
}: RoutinesViewProps) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [peekDrillId, setPeekDrillId] = useState<string | null>(null);
  const [trainingStartIndex, setTrainingStartIndex] = useState<number | null>(null);

  // Quick Add / Edit Item modal state
  const [itemModalOpen, setItemModalOpen] = useState(false);
  const [editingItemId, setEditingItemId] = useState<string | null>(null);
  const [selectedDrillId, setSelectedDrillId] = useState('');
  const [drillSearch, setDrillSearch] = useState('');
  const [newSection, setNewSection] = useState('');
  const [newTitle, setNewTitle] = useState('');
  const [newCue, setNewCue] = useState('');
  const [savingItem, setSavingItem] = useState(false);

  useEscapeKey(() => setItemModalOpen(false), itemModalOpen);
  useEscapeKey(() => setPeekDrillId(null), Boolean(peekDrillId));
  useBodyScrollLock(itemModalOpen || Boolean(peekDrillId));

  const drillMap = useMemo(() => {
    const map = new Map<string, Drill>();
    for (const d of drills) map.set(d.id, d);
    return map;
  }, [drills]);

  const { filteredFocusDrills, filteredOtherDrills } = useMemo(() => {
    const q = drillSearch.trim().toLowerCase();
    const focus: Drill[] = [];
    const other: Drill[] = [];
    for (const d of drills) {
      if (q) {
        const matchesTitle = d.title.toLowerCase().includes(q);
        const matchesTag = d.tags.some(
          (t) =>
            t.toLowerCase().includes(q) || TAG_LABELS[t].toLowerCase().includes(q)
        );
        if (!matchesTitle && !matchesTag && d.id !== selectedDrillId) continue;
      }
      if (d.isFocus) focus.push(d);
      else other.push(d);
    }
    return { filteredFocusDrills: focus, filteredOtherDrills: other };
  }, [drills, drillSearch, selectedDrillId]);

  const activeRoutine = useMemo(() => {
    if (selectedId) {
      const found = routines.find((r) => r.id === selectedId);
      if (found) return found;
    }
    return (
      routines.find(
        (r) => r.id === 'routine-solo-default' || r.title.includes('自己')
      ) ??
      routines[0] ??
      null
    );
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

  const existingSectionNames = useMemo(
    () => groupedSections.map((g) => g.section),
    [groupedSections]
  );

  const openQuickAddModal = () => {
    setEditingItemId(null);
    setSelectedDrillId('');
    setDrillSearch('');
    setNewSection(existingSectionNames[0] || '专项训练');
    setNewTitle('');
    setNewCue('');
    setItemModalOpen(true);
  };

  const openEditItemModal = (item: RoutineItem) => {
    setEditingItemId(item.id);
    setSelectedDrillId(item.drillId);
    setDrillSearch('');
    setNewSection(item.section || '专项训练');
    setNewTitle(item.title);
    setNewCue(item.cue);
    setItemModalOpen(true);
  };

  const handlePickDrill = (drillId: string) => {
    setSelectedDrillId(drillId);
    const d = drillMap.get(drillId);
    if (!d) return;
    // In add mode (or when title is blank), auto-fill title and matching section.
    // In edit mode, preserve the user's custom title/section unless empty.
    if (!editingItemId || !newTitle.trim()) {
      setNewTitle(d.title);
    }
    if (!editingItemId && d.tags[0]) {
      const tag = d.tags[0];
      if (tag === 'shooting') setNewSection('投篮');
      else if (tag === 'recovery') setNewSection('恢复');
      else setNewSection(TAG_LABELS[tag]);
    }
  };

  const handleSaveItem = async (e: FormEvent) => {
    e.preventDefault();
    if (!activeRoutine || !newTitle.trim()) return;
    setSavingItem(true);
    try {
      const now = new Date().toISOString();
      const cleanSection = newSection.trim() || '专项训练';
      const cleanTitle = newTitle.trim();
      const cleanCue = newCue.trim();

      if (editingItemId) {
        const updated: Routine = {
          ...activeRoutine,
          items: activeRoutine.items.map((it) =>
            it.id === editingItemId
              ? {
                  ...it,
                  section: cleanSection,
                  title: cleanTitle,
                  cue: cleanCue,
                  drillId: selectedDrillId,
                }
              : it
          ),
          updatedAt: now,
        };
        await onUpdateRoutine(updated, `已更新「${cleanTitle}」`);
      } else {
        const updated: Routine = {
          ...activeRoutine,
          items: [
            ...activeRoutine.items,
            {
              id: createId('ri'),
              section: cleanSection,
              title: cleanTitle,
              cue: cleanCue,
              drillId: selectedDrillId,
              done: false,
            },
          ],
          updatedAt: now,
        };
        await onUpdateRoutine(updated, `已添加「${cleanTitle}」到课表`);
      }
      setItemModalOpen(false);
    } finally {
      setSavingItem(false);
    }
  };

  const handleDeleteItem = async (itemId: string, itemTitle: string) => {
    if (!activeRoutine) return;
    const now = new Date().toISOString();
    const updated: Routine = {
      ...activeRoutine,
      items: activeRoutine.items.filter((it) => it.id !== itemId),
      updatedAt: now,
    };
    await onUpdateRoutine(updated, `已从课表移除「${itemTitle}」`);
  };

  const handleToggleItemDone = (itemId: string) => {
    if (!activeRoutine) return;
    const now = new Date().toISOString();
    let becomingDone = false;
    const nextItems = activeRoutine.items.map((it) => {
      if (it.id !== itemId) return it;
      becomingDone = !it.done;
      return { ...it, done: !it.done };
    });
    const allDoneNow =
      nextItems.length > 0 && nextItems.every((it) => it.done);
    const updated: Routine = {
      ...activeRoutine,
      items: nextItems,
      lastTrainedAt: becomingDone ? now : activeRoutine.lastTrainedAt,
      updatedAt: now,
    };
    void onUpdateRoutine(
      updated,
      becomingDone && allDoneNow ? '本套课表全部完成！' : ''
    );
  };

  const handleResetAllDone = () => {
    if (!activeRoutine) return;
    const now = new Date().toISOString();
    const updated: Routine = {
      ...activeRoutine,
      items: activeRoutine.items.map((it) => ({ ...it, done: false })),
      updatedAt: now,
    };
    void onUpdateRoutine(updated, '已重置完成标记');
  };

  const doneCount = useMemo(
    () => (activeRoutine ? activeRoutine.items.filter((it) => it.done).length : 0),
    [activeRoutine]
  );
  const allDone =
    Boolean(activeRoutine) &&
    activeRoutine!.items.length > 0 &&
    doneCount === activeRoutine!.items.length;

  const peekDrill = peekDrillId ? drillMap.get(peekDrillId) ?? null : null;
  const pickedDrill = selectedDrillId ? drillMap.get(selectedDrillId) ?? null : null;
  const isPickedDangling = Boolean(selectedDrillId) && !pickedDrill;

  return (
    <div className="mx-auto w-full max-w-6xl px-4 pb-24 pt-5 sm:px-6 md:pb-10">
      {/* One-time helper banner if cloud does not yet have 和咸鱼练 routine */}
      {onSyncMissingRoutines && missingXianyuRoutine && (
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#C86D2D]/30 bg-[#FBF4EE] px-4 py-3">
          <div className="flex items-center gap-2 text-xs text-[#5E5D59]">
            <Sparkles className="h-4 w-4 shrink-0 text-[#C86D2D]" />
            <span>
              已将原随手记「下次和咸鱼练」整理为独立课表，点击同步一次到云端即可。
            </span>
          </div>
          <button
            type="button"
            onClick={onSyncMissingRoutines}
            disabled={syncingRoutines}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-[#C86D2D] px-3.5 py-1.5 text-xs font-semibold text-white transition hover:bg-[#A9571F] disabled:opacity-50"
          >
            <Sparkles className="h-3.5 w-3.5" />
            {syncingRoutines ? '同步中…' : '添加「和咸鱼练」课表'}
          </button>
        </div>
      )}

      <div className="lg:grid lg:grid-cols-[minmax(0,320px)_minmax(0,1fr)] lg:items-start lg:gap-6">
        {/* Left Column: Clean Routine Selector */}
        <div className="court-scroll space-y-3 lg:sticky lg:top-[calc(var(--header-h)_+_1rem)] lg:max-h-[calc(100dvh_-_var(--header-h)_-_2rem)] lg:overflow-y-auto lg:overscroll-contain lg:pr-1">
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
            <div className="no-scrollbar -mx-4 flex items-stretch gap-2 overflow-x-auto px-4 pb-0.5 lg:mx-0 lg:grid lg:grid-cols-1 lg:gap-2.5 lg:overflow-visible lg:px-0 lg:pb-0">
              {routines.map((r) => {
                const isSelected = activeRoutine?.id === r.id;
                const rDone = r.items.filter((it) => it.done).length;
                const rAllDone = r.items.length > 0 && rDone === r.items.length;
                return (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => setSelectedId(r.id)}
                    className={`shrink-0 rounded-2xl border px-3.5 py-2.5 text-left transition lg:w-full lg:p-4 ${
                      isSelected
                        ? 'border-[#141413] bg-white shadow-xs'
                        : 'border-[#E5E2D9] bg-white hover:border-[#C5C0B4]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="max-w-[11rem] truncate text-[14.5px] font-bold leading-snug text-[#141413] lg:max-w-none lg:text-[15px]">
                        {r.title}
                      </h3>
                      <span
                        className={`shrink-0 rounded-full px-2 py-0.5 font-mono text-[11px] font-semibold ${
                          rAllDone
                            ? 'bg-emerald-50 text-emerald-700'
                            : rDone > 0
                              ? 'bg-[#F7EAE0] text-[#A9571F]'
                              : 'bg-[#F6F5F1] text-[#5E5D59]'
                        }`}
                      >
                        {rDone > 0
                          ? `${rDone}/${r.items.length}`
                          : `${r.items.length} 项`}
                      </span>
                    </div>
                    {r.description && (
                      <p className="mt-1.5 hidden line-clamp-2 text-xs leading-relaxed text-[#5E5D59] lg:block">
                        {r.description}
                      </p>
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Right Column: Clean Grouped Training Menu */}
        {activeRoutine && (
          <div className="mt-5 lg:mt-0">
            <div className="overflow-hidden rounded-2xl border border-[#E5E2D9] bg-white">
              {/* Header with prominent "+ 添加项目" button */}
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#E5E2D9] px-5 py-5 sm:px-6">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-xl font-bold tracking-tight text-[#141413]">
                      {activeRoutine.title}
                    </h2>
                    <span
                      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 font-mono text-xs font-semibold ${
                        allDone
                          ? 'bg-emerald-50 text-emerald-700'
                          : doneCount > 0
                            ? 'bg-[#F7EAE0] text-[#A9571F]'
                            : 'bg-[#EFECE5] text-[#5E5D59]'
                      }`}
                    >
                      {allDone && <Check className="h-3 w-3" />}
                      {doneCount > 0
                        ? `${doneCount}/${activeRoutine.items.length} 已完成`
                        : `${activeRoutine.items.length} 项`}
                    </span>
                  </div>
                  {activeRoutine.description && (
                    <p className="mt-1 text-sm text-[#5E5D59]">
                      {activeRoutine.description}
                    </p>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  {activeRoutine.items.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setTrainingStartIndex(0)}
                      className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#141413] px-3 text-xs font-semibold text-white transition hover:bg-[#2B2B29]"
                    >
                      <Play className="h-3.5 w-3.5 fill-current text-[#E8A26F]" />
                      <span>训练模式</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={openQuickAddModal}
                    className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#C86D2D] px-3 text-xs font-semibold text-white transition hover:bg-[#A9571F]"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>添加项目</span>
                  </button>
                  {doneCount > 0 && (
                    <button
                      type="button"
                      onClick={handleResetAllDone}
                      title="清空本套课表的完成标记"
                      className="inline-flex h-9 items-center gap-1 rounded-lg border border-[#E5E2D9] bg-white px-2.5 text-xs font-semibold text-[#5E5D59] transition hover:border-[#C86D2D]/40 hover:text-[#A9571F]"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      <span>重置</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => onEditRoutine(activeRoutine)}
                    aria-label="编排课表"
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

              {/* Grouped Items with Completion Toggle, Edit & Delete */}
              <div className="divide-y divide-[#EFECE5] px-5 py-3 sm:px-6">
                {groupedSections.length === 0 ? (
                  <div className="py-10 text-center text-sm text-[#8C8A83]">
                    课表里还没有项目，点击右上角「添加项目」或从动作库直接加入。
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
                          const isDangling = Boolean(item.drillId) && !linkedDrill;
                          return (
                            <div
                              key={item.id}
                              className={`flex items-start gap-2.5 rounded-xl border px-3 py-3 transition sm:gap-3 sm:px-3.5 ${
                                item.done
                                  ? 'border-[#ECE9E1] bg-[#FAF9F6]'
                                  : 'border-[#E5E2D9] bg-white hover:border-[#CFCBC0]'
                              }`}
                            >
                              {/* Completion Checkbox */}
                              <button
                                type="button"
                                role="checkbox"
                                aria-checked={item.done}
                                aria-label={
                                  item.done
                                    ? `取消完成「${item.title}」`
                                    : `标记完成「${item.title}」`
                                }
                                onClick={() => handleToggleItemDone(item.id)}
                                className={`mt-1 flex h-6 w-6 shrink-0 items-center justify-center rounded-full border-2 transition active:scale-95 ${
                                  item.done
                                    ? 'border-emerald-600 bg-emerald-600 text-white'
                                    : 'border-[#CFCBC0] bg-white text-transparent hover:border-emerald-500'
                                }`}
                              >
                                <Check className="h-3.5 w-3.5 stroke-[3]" />
                              </button>

                              {linkedDrill && (
                                <button
                                  type="button"
                                  onClick={() => setPeekDrillId(linkedDrill.id)}
                                  title={`查看「${linkedDrill.title}」要点`}
                                  className={`h-11 w-11 shrink-0 overflow-hidden rounded-lg border border-[#ECE9E1] bg-[#F6F5F1] transition hover:border-[#C86D2D]/50 ${
                                    item.done ? 'opacity-55' : ''
                                  }`}
                                >
                                  <img
                                    src={getDrillThumbnail(linkedDrill)}
                                    alt={linkedDrill.title}
                                    loading="lazy"
                                    className="h-full w-full object-contain"
                                  />
                                </button>
                              )}

                              <div className="min-w-0 flex-1">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <span
                                    className={`text-[14.5px] font-semibold leading-snug transition ${
                                      item.done
                                        ? 'text-[#8C8A83] line-through decoration-[#B8B4A9]'
                                        : 'text-[#141413]'
                                    }`}
                                  >
                                    {item.title}
                                  </span>
                                  {linkedDrill && (
                                    <button
                                      type="button"
                                      onClick={() => openEditItemModal(item)}
                                      title="点击修改关联动作"
                                      className={`inline-flex items-center gap-1 rounded-md bg-[#F6F5F1] px-1.5 py-0.5 text-[11px] font-medium text-[#5E5D59] transition hover:bg-[#F7EAE0] hover:text-[#A9571F] ${
                                        item.done ? 'opacity-60' : ''
                                      }`}
                                    >
                                      <Link2 className="h-3 w-3 text-[#C86D2D]" />
                                      <span>{linkedDrill.title}</span>
                                    </button>
                                  )}
                                  {isDangling && (
                                    <button
                                      type="button"
                                      onClick={() => openEditItemModal(item)}
                                      className="inline-flex items-center gap-1 rounded-md bg-amber-50 px-1.5 py-0.5 text-[11px] font-semibold text-amber-800 ring-1 ring-amber-200 hover:bg-amber-100"
                                    >
                                      <Link2 className="h-3 w-3" />
                                      关联已失效 · 点此重选
                                    </button>
                                  )}
                                </div>
                                {item.cue && (
                                  <p
                                    className={`mt-1 text-xs leading-relaxed ${
                                      item.done ? 'text-[#9C9991]' : 'text-[#5E5D59]'
                                    }`}
                                  >
                                    {renderCueWithLinks(item.cue)}
                                  </p>
                                )}
                              </div>

                              <div className="flex shrink-0 items-center gap-1">
                                {linkedDrill && (
                                  <button
                                    type="button"
                                    onClick={() => setPeekDrillId(linkedDrill.id)}
                                    className="inline-flex h-8 items-center gap-1 rounded-lg bg-[#F6F5F1] px-2.5 text-xs font-semibold text-[#141413] transition hover:bg-[#F7EAE0] hover:text-[#A9571F]"
                                  >
                                    <BookOpen className="h-3.5 w-3.5 text-[#C86D2D]" />
                                    <span className="hidden sm:inline">看要点</span>
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => openEditItemModal(item)}
                                  aria-label={`编辑「${item.title}」及关联动作`}
                                  title="编辑此项目与关联动作"
                                  className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-transparent text-[#8C8A83] transition hover:border-[#E5E2D9] hover:bg-[#F6F5F1] hover:text-[#141413]"
                                >
                                  <Pencil className="h-3.5 w-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleDeleteItem(item.id, item.title)
                                  }
                                  aria-label={`删除「${item.title}」`}
                                  title="删除此项目"
                                  className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-transparent text-[#8C8A83] transition hover:border-red-200 hover:bg-red-50 hover:text-red-600"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              </div>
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

      {/* Quick Add / Edit Item Modal */}
      {itemModalOpen && activeRoutine && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-[#141413]/45 backdrop-blur-[2px] sm:items-center sm:p-4"
          onClick={() => setItemModalOpen(false)}
        >
          <div
            className="w-full max-w-md overflow-hidden rounded-t-2xl bg-white shadow-2xl sm:rounded-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-[#E5E2D9] px-5 py-4">
              <h3 className="text-sm font-bold text-[#141413]">
                {editingItemId
                  ? '编辑训练项目与关联动作'
                  : `添加到「${activeRoutine.title}」`}
              </h3>
              <button
                type="button"
                onClick={() => setItemModalOpen(false)}
                aria-label="关闭"
                className="flex h-8 w-8 items-center justify-center rounded-lg text-[#5E5D59] hover:bg-[#EFECE5]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSaveItem} className="space-y-4 p-5 safe-pb">
              <div className="space-y-1.5">
                <label className="flex items-center gap-1.5 text-xs font-bold text-[#5E5D59]">
                  <Link2 className="h-3.5 w-3.5 text-[#C86D2D]" />
                  关联动作库（可选，也可设为不关联）
                </label>
                <input
                  type="search"
                  value={drillSearch}
                  onChange={(e) => setDrillSearch(e.target.value)}
                  placeholder="快速筛选动作名称或标签…"
                  className="w-full rounded-lg border border-[#E5E2D9] bg-[#FAF9F6] px-3 py-1.5 text-xs text-[#141413] outline-none placeholder:text-[#8C8A83] focus:border-[#C86D2D] focus:bg-white"
                />
                <select
                  value={selectedDrillId}
                  onChange={(e) => handlePickDrill(e.target.value)}
                  className={`w-full rounded-xl border px-3 py-2 text-xs outline-none focus:border-[#C86D2D] ${
                    isPickedDangling
                      ? 'border-amber-300 bg-amber-50 text-amber-900'
                      : 'border-[#E5E2D9] bg-white text-[#141413]'
                  }`}
                >
                  <option value="">不关联动作库（纯自定义）</option>
                  {isPickedDangling && (
                    <option value={selectedDrillId}>
                      原关联动作已删除（请重新选择或改为不关联）
                    </option>
                  )}
                  {filteredFocusDrills.length > 0 && (
                    <optgroup label="FOCUS 重点动作">
                      {filteredFocusDrills.map((d) => (
                        <option key={d.id} value={d.id}>
                          ★ {d.title}
                          {d.tags.length > 0
                            ? ` · ${d.tags.map((t) => TAG_LABELS[t]).join('/')}`
                            : ''}
                        </option>
                      ))}
                    </optgroup>
                  )}
                  {filteredOtherDrills.length > 0 && (
                    <optgroup label="其他动作">
                      {filteredOtherDrills.map((d) => (
                        <option key={d.id} value={d.id}>
                          {d.title}
                          {d.tags.length > 0
                            ? ` · ${d.tags.map((t) => TAG_LABELS[t]).join('/')}`
                            : ''}
                        </option>
                      ))}
                    </optgroup>
                  )}
                </select>
                {editingItemId && pickedDrill && newTitle.trim() !== pickedDrill.title && (
                  <button
                    type="button"
                    onClick={() => setNewTitle(pickedDrill.title)}
                    className="text-[11px] font-semibold text-[#C86D2D] hover:underline"
                  >
                    同步项目名称为「{pickedDrill.title}」
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-[120px_1fr]">
                <div className="space-y-1">
                  <label className="text-xs font-bold text-[#5E5D59]">板块</label>
                  <input
                    type="text"
                    maxLength={60}
                    list="routine-section-suggestions"
                    value={newSection}
                    onChange={(e) => setNewSection(e.target.value)}
                    placeholder="如 投篮 / 篮下"
                    className="w-full rounded-xl border border-[#E5E2D9] bg-white px-3 py-2 text-xs font-semibold text-[#141413] outline-none focus:border-[#C86D2D]"
                  />
                  <datalist id="routine-section-suggestions">
                    {existingSectionNames.map((sec) => (
                      <option key={sec} value={sec} />
                    ))}
                  </datalist>
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-bold text-[#5E5D59]">
                    项目名称 *
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={140}
                    value={newTitle}
                    onChange={(e) => setNewTitle(e.target.value)}
                    placeholder="例如：中距离急停跳投 / 篮下勾手"
                    className="w-full rounded-xl border border-[#E5E2D9] bg-white px-3 py-2 text-xs font-semibold text-[#141413] outline-none focus:border-[#C86D2D]"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-xs font-bold text-[#5E5D59]">
                  要点 / 组数提示（支持贴外链，可选）
                </label>
                <input
                  type="text"
                  maxLength={600}
                  value={newCue}
                  onChange={(e) => setNewCue(e.target.value)}
                  placeholder="例如：左右各 10 次，注意护球手"
                  className="w-full rounded-xl border border-[#E5E2D9] bg-white px-3 py-2 text-xs text-[#141413] outline-none focus:border-[#C86D2D]"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setItemModalOpen(false)}
                  className="rounded-xl border border-[#E5E2D9] px-4 py-2 text-xs font-semibold text-[#5E5D59]"
                >
                  取消
                </button>
                <button
                  type="submit"
                  disabled={savingItem || !newTitle.trim()}
                  className="inline-flex items-center gap-1 rounded-xl bg-[#C86D2D] px-4 py-2 text-xs font-semibold text-white hover:bg-[#A9571F] disabled:opacity-40"
                >
                  {editingItemId ? (
                    <>
                      <Check className="h-3.5 w-3.5" />
                      {savingItem ? '保存中…' : '保存修改'}
                    </>
                  ) : (
                    <>
                      <Plus className="h-3.5 w-3.5" />
                      {savingItem ? '添加中…' : '确认添加'}
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Linked Drill Peek Drawer with pinned top close X bar */}
      {peekDrill && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-end bg-[#141413]/45 backdrop-blur-[2px] sm:items-stretch"
          onClick={() => setPeekDrillId(null)}
        >
          <div
            className="flex h-[90dvh] w-full flex-col overflow-hidden rounded-t-2xl bg-white shadow-2xl sm:h-full sm:max-w-xl sm:rounded-l-2xl sm:rounded-tr-none"
            onClick={(e) => e.stopPropagation()}
          >
            <DrillDetailPanel
              key={peekDrill.id}
              drill={peekDrill}
              compactHeader
              onToggleFocus={onToggleDrillFocus}
              onAddToRoutine={(d) => {
                setPeekDrillId(null);
                onAddDrillToRoutine(d);
              }}
              onEdit={(d) => {
                setPeekDrillId(null);
                onEditDrill(d);
              }}
              onClose={() => setPeekDrillId(null)}
            />
          </div>
        </div>
      )}
      {/* Full-Screen Court Training Mode */}
      {trainingStartIndex !== null && activeRoutine && (
        <RoutineTrainingModal
          routine={activeRoutine}
          drillMap={drillMap}
          initialIndex={trainingStartIndex}
          onEditItem={openEditItemModal}
          onToggleItemDone={handleToggleItemDone}
          onClose={() => setTrainingStartIndex(null)}
        />
      )}
    </div>
  );
}
