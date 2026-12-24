import { useMemo, useState, type FormEvent } from 'react';
import { Check, ClipboardList, Plus, X } from 'lucide-react';
import { TAG_LABELS, type Drill, type Routine } from '../types';
import { createId } from '../lib/parsers';
import { getDrillThumbnail } from '../lib/drillThumbnails';
import { useEscapeKey } from '../lib/useEscapeKey';
import { useBodyScrollLock } from '../lib/useBodyScrollLock';

interface AddToRoutineModalProps {
  drill: Drill;
  routines: Routine[];
  onSaveRoutine: (routine: Routine) => Promise<void> | void;
  onClose: () => void;
}

export function AddToRoutineModal({
  drill,
  routines,
  onSaveRoutine,
  onClose,
}: AddToRoutineModalProps) {
  useEscapeKey(onClose);
  useBodyScrollLock(true);
  const firstTag = drill.tags[0];
  const defaultSection = !firstTag
    ? '专项训练'
    : firstTag === 'shooting'
      ? '投篮'
      : firstTag === 'recovery'
        ? '恢复'
        : TAG_LABELS[firstTag];

  const [mode, setMode] = useState<'existing' | 'new'>(
    routines.length > 0 ? 'existing' : 'new'
  );
  const [selectedRoutineId, setSelectedRoutineId] = useState<string>(
    routines[0]?.id ?? ''
  );
  const [newRoutineTitle, setNewRoutineTitle] = useState('');
  const [section, setSection] = useState(defaultSection);
  const [itemTitle, setItemTitle] = useState(drill.title);
  const [cue, setCue] = useState(() => {
    // Suggest a concise default cue from the first non-heading line of notes
    const firstLine = drill.notes
      .split('\n')
      .map((l) => l.replace(/^[-*•#\s]+/, '').trim())
      .find((l) => l.length > 0 && l.length <= 90);
    return firstLine ? firstLine.slice(0, 120) : '';
  });
  const [saving, setSaving] = useState(false);

  const selectedRoutine = useMemo(
    () => routines.find((r) => r.id === selectedRoutineId) ?? null,
    [routines, selectedRoutineId]
  );

  const alreadyInSelected = useMemo(() => {
    if (!selectedRoutine) return false;
    return selectedRoutine.items.some((it) => it.drillId === drill.id);
  }, [selectedRoutine, drill.id]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!itemTitle.trim()) return;
    setSaving(true);
    try {
      const now = new Date().toISOString();
      const newItem = {
        id: createId('ri'),
        section: section.trim() || '专项训练',
        title: itemTitle.trim(),
        cue: cue.trim(),
        drillId: drill.id,
        done: false,
      };

      if (mode === 'existing' && selectedRoutine) {
        await onSaveRoutine({
          ...selectedRoutine,
          items: [...selectedRoutine.items, newItem],
          updatedAt: now,
        });
      } else {
        const title = newRoutineTitle.trim() || `${defaultSection}专项课表`;
        await onSaveRoutine({
          id: createId('routine'),
          title,
          description: '',
          items: [newItem],
          lastTrainedAt: '',
          createdAt: now,
          updatedAt: now,
        });
      }
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-[#141413]/45 backdrop-blur-[2px] sm:items-center sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md overflow-hidden rounded-t-2xl bg-white shadow-2xl sm:rounded-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-[#E5E2D9] px-5 py-4">
          <div className="flex items-center gap-2">
            <ClipboardList className="h-4 w-4 text-[#C86D2D]" />
            <h3 className="text-sm font-bold text-[#141413]">加入训练课表</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭"
            className="flex h-8 w-8 items-center justify-center rounded-lg text-[#5E5D59] hover:bg-[#EFECE5]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 p-5 safe-pb">
          {/* Selected Drill Summary */}
          <div className="flex items-center gap-3 rounded-xl border border-[#EFECE5] bg-[#F6F5F1] p-2.5">
            <img
              src={getDrillThumbnail(drill)}
              alt={drill.title}
              className="h-12 w-12 shrink-0 rounded-lg border border-[#E5E2D9] bg-[#F6F5F1] object-contain"
            />
            <div className="min-w-0 flex-1">
              <div className="truncate text-sm font-bold text-[#141413]">
                {drill.title}
              </div>
              <div className="mt-0.5 flex flex-wrap gap-1">
                {drill.tags.map((t) => (
                  <span
                    key={t}
                    className="rounded bg-white px-1.5 py-0.5 text-[10.5px] font-medium text-[#5E5D59]"
                  >
                    {TAG_LABELS[t]}
                  </span>
                ))}
              </div>
            </div>
          </div>

          {/* Target Routine Mode */}
          {routines.length > 0 && (
            <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-[#EFECE5] p-1">
              <button
                type="button"
                onClick={() => setMode('existing')}
                className={`rounded-lg py-1.5 text-xs font-semibold transition ${
                  mode === 'existing'
                    ? 'bg-white text-[#141413] shadow-2xs'
                    : 'text-[#5E5D59]'
                }`}
              >
                加入已有课表
              </button>
              <button
                type="button"
                onClick={() => setMode('new')}
                className={`rounded-lg py-1.5 text-xs font-semibold transition ${
                  mode === 'new'
                    ? 'bg-white text-[#141413] shadow-2xs'
                    : 'text-[#5E5D59]'
                }`}
              >
                新建课表并加入
              </button>
            </div>
          )}

          {mode === 'existing' && routines.length > 0 ? (
            <div className="space-y-1.5">
              <label className="text-xs font-bold text-[#5E5D59]">
                选择目标课表
              </label>
              <select
                value={selectedRoutineId}
                onChange={(e) => setSelectedRoutineId(e.target.value)}
                className="w-full rounded-xl border border-[#E5E2D9] bg-white px-3 py-2.5 text-sm font-medium text-[#141413] outline-none focus:border-[#C86D2D]"
              >
                {routines.map((r) => {
                  const hasIt = r.items.some((it) => it.drillId === drill.id);
                  return (
                    <option key={r.id} value={r.id}>
                      {r.title}（{r.items.length} 项{hasIt ? ' · 已包含' : ''}）
                    </option>
                  );
                })}
              </select>
              {alreadyInSelected && (
                <p className="flex items-center gap-1 text-[11.5px] text-[#C86D2D]">
                  <Check className="h-3.5 w-3.5" />
                  该课表中已关联此动作，仍可继续添加一条不同侧重点的练习项。
                </p>
              )}
            </div>
          ) : (
            <div className="space-y-1.5">
              <label className="text-xs font-bold text-[#5E5D59]">
                新课表名称
              </label>
              <input
                type="text"
                maxLength={120}
                value={newRoutineTitle}
                onChange={(e) => setNewRoutineTitle(e.target.value)}
                placeholder={`例如：${defaultSection}专项课表`}
                className="w-full rounded-xl border border-[#E5E2D9] bg-white px-3 py-2 text-sm text-[#141413] outline-none focus:border-[#C86D2D]"
              />
            </div>
          )}

          {/* Section + Title */}
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-[120px_1fr]">
            <div className="space-y-1">
              <label className="text-xs font-bold text-[#5E5D59]">板块</label>
              <input
                type="text"
                maxLength={60}
                value={section}
                onChange={(e) => setSection(e.target.value)}
                placeholder="如 投篮/篮下"
                className="w-full rounded-xl border border-[#E5E2D9] bg-white px-3 py-2 text-xs font-semibold text-[#141413] outline-none focus:border-[#C86D2D]"
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-bold text-[#5E5D59]">
                课表项标题
              </label>
              <input
                type="text"
                required
                maxLength={140}
                value={itemTitle}
                onChange={(e) => setItemTitle(e.target.value)}
                className="w-full rounded-xl border border-[#E5E2D9] bg-white px-3 py-2 text-xs font-semibold text-[#141413] outline-none focus:border-[#C86D2D]"
              />
            </div>
          </div>

          {/* Cue */}
          <div className="space-y-1">
            <label className="text-xs font-bold text-[#5E5D59]">
              训练要点 / 组数提示（可选）
            </label>
            <input
              type="text"
              maxLength={600}
              value={cue}
              onChange={(e) => setCue(e.target.value)}
              placeholder="例如：左右侧各进 10 个，注意护球手与起跳"
              className="w-full rounded-xl border border-[#E5E2D9] bg-white px-3 py-2 text-xs text-[#141413] outline-none placeholder:text-[#8C8A83] focus:border-[#C86D2D]"
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-[#E5E2D9] px-4 py-2 text-xs font-semibold text-[#5E5D59] hover:bg-[#F6F5F1]"
            >
              取消
            </button>
            <button
              type="submit"
              disabled={saving || !itemTitle.trim()}
              className="inline-flex items-center gap-1 rounded-xl bg-[#C86D2D] px-4 py-2 text-xs font-semibold text-white transition hover:bg-[#A9571F] disabled:opacity-40"
            >
              <Plus className="h-3.5 w-3.5" />
              {saving ? '加入中…' : '确认加入课表'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
