import { useMemo, useRef, useState, type FormEvent } from 'react';
import { ArrowDown, ArrowUp, Link2, Plus, Trash2, X } from 'lucide-react';
import { TAG_LABELS, type Drill, type Routine, type RoutineItem } from '../types';
import { createId } from '../lib/parsers';
import { useEscapeKey } from '../lib/useEscapeKey';
import { useBodyScrollLock } from '../lib/useBodyScrollLock';

interface RoutineEditorModalProps {
  initialRoutine?: Routine | null;
  drills: Drill[];
  onSave: (routine: Routine) => Promise<void> | void;
  onClose: () => void;
}

export function RoutineEditorModal({
  initialRoutine,
  drills,
  onSave,
  onClose,
}: RoutineEditorModalProps) {
  useBodyScrollLock(true);
  const isEditing = Boolean(initialRoutine);
  const [title, setTitle] = useState(initialRoutine?.title ?? '');
  const [description, setDescription] = useState(initialRoutine?.description ?? '');
  const [items, setItems] = useState<RoutineItem[]>(initialRoutine?.items ?? []);

  // Add item controls
  const [newSection, setNewSection] = useState('投篮');
  const [newTitle, setNewTitle] = useState('');
  const [newCue, setNewCue] = useState('');
  const [selectedDrillId, setSelectedDrillId] = useState('');
  const [saving, setSaving] = useState(false);

  const initialSnapshotRef = useRef<string | null>(null);
  const currentSnapshot = useMemo(
    () => JSON.stringify({ title, description, items }),
    [title, description, items]
  );
  if (initialSnapshotRef.current === null) {
    initialSnapshotRef.current = currentSnapshot;
  }

  const isDirty =
    currentSnapshot !== initialSnapshotRef.current ||
    Boolean(newTitle.trim() || newCue.trim() || selectedDrillId);

  const handleAttemptClose = () => {
    if (saving) return;
    if (isDirty && !window.confirm('有未保存的修改，确定放弃并关闭吗？')) {
      return;
    }
    onClose();
  };

  useEscapeKey(handleAttemptClose);

  const drillMap = useMemo(() => {
    const map = new Map<string, Drill>();
    for (const d of drills) map.set(d.id, d);
    return map;
  }, [drills]);

  const { focusDrills, otherDrills } = useMemo(() => {
    const focus: Drill[] = [];
    const other: Drill[] = [];
    for (const d of drills) {
      if (d.isFocus) focus.push(d);
      else other.push(d);
    }
    return { focusDrills: focus, otherDrills: other };
  }, [drills]);

  const handleSelectDrill = (drillId: string) => {
    setSelectedDrillId(drillId);
    const drill = drillMap.get(drillId);
    if (drill) {
      setNewTitle(drill.title);
      if (drill.tags.length > 0) {
        const tag = drill.tags[0];
        if (tag === 'shooting') setNewSection('投篮');
        else if (tag === 'recovery') setNewSection('恢复');
        else setNewSection(TAG_LABELS[tag]);
      }
    }
  };

  const handleAddItem = () => {
    const cleanTitle = newTitle.trim();
    if (!cleanTitle) return;
    setItems((prev) => [
      ...prev,
      {
        id: createId('ri'),
        section: newSection.trim() || '训练项目',
        title: cleanTitle,
        cue: newCue.trim(),
        drillId: selectedDrillId,
        done: false,
      },
    ]);
    setNewTitle('');
    setNewCue('');
    setSelectedDrillId('');
  };

  const moveItem = (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= items.length) return;
    setItems((prev) => {
      const next = [...prev];
      const [moved] = next.splice(index, 1);
      next.splice(target, 0, moved);
      return next;
    });
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    setSaving(true);
    try {
      const now = new Date().toISOString();
      const finalItems = [...items];
      if (newTitle.trim()) {
        finalItems.push({
          id: createId('ri'),
          section: newSection.trim() || '训练项目',
          title: newTitle.trim(),
          cue: newCue.trim(),
          drillId: selectedDrillId,
          done: false,
        });
      }
      const payload: Routine = {
        id: initialRoutine?.id ?? createId('routine'),
        title: title.trim(),
        description: description.trim(),
        items: finalItems,
        lastTrainedAt: initialRoutine?.lastTrainedAt ?? '',
        createdAt: initialRoutine?.createdAt ?? now,
        updatedAt: now,
      };
      await onSave(payload);
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-[#141413]/45 backdrop-blur-[2px] sm:items-center sm:p-4">
      <div className="flex max-h-[92dvh] w-full max-w-2xl flex-col overflow-hidden rounded-t-2xl bg-[#F6F5F1] shadow-2xl sm:rounded-2xl">
        <div className="flex items-center justify-between border-b border-[#E5E2D9] bg-white px-5 py-4">
          <h2 className="text-base font-bold text-[#141413]">
            {isEditing ? '编辑训练课表' : '新建训练课表'}
          </h2>
          <button
            type="button"
            onClick={handleAttemptClose}
            aria-label="关闭"
            className="flex h-8 w-8 items-center justify-center rounded-lg text-[#5E5D59] hover:bg-[#EFECE5]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form
          onSubmit={handleSubmit}
          className="court-scroll flex-1 space-y-5 overflow-y-auto px-5 py-5"
        >
          <div className="space-y-2">
            <label
              htmlFor="routine-title"
              className="text-xs font-bold uppercase tracking-wider text-[#5E5D59]"
            >
              课表名称 *
            </label>
            <input
              id="routine-title"
              type="text"
              required
              maxLength={120}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="例如：投篮热身 30 分钟 / 篮下终结专项 / 居家协调…"
              className="w-full rounded-xl border border-[#E5E2D9] bg-white px-3.5 py-2.5 text-base font-medium text-[#141413] outline-none placeholder:text-[#8C8A83] focus:border-[#C86D2D] sm:text-[15px]"
            />
          </div>

          <div className="space-y-2">
            <label
              htmlFor="routine-desc"
              className="text-xs font-bold uppercase tracking-wider text-[#5E5D59]"
            >
              课表说明（可选）
            </label>
            <input
              id="routine-desc"
              type="text"
              maxLength={600}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="适用场景、预计时长或重点目标"
              className="w-full rounded-xl border border-[#E5E2D9] bg-white px-3.5 py-2 text-base text-[#141413] outline-none placeholder:text-[#8C8A83] focus:border-[#C86D2D] sm:text-sm"
            />
          </div>

          {/* Existing Items */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-[#5E5D59]">
                训练项目列表
              </span>
              <span className="font-mono text-[11px] text-[#8C8A83]">
                {items.length} / 80
              </span>
            </div>

            {items.map((item, idx) => {
              const isDangling = Boolean(item.drillId) && !drillMap.has(item.drillId);
              const isLinked = Boolean(item.drillId) && drillMap.has(item.drillId);
              return (
                <div
                  key={item.id}
                  className="space-y-2 rounded-xl border border-[#E5E2D9] bg-white p-3"
                >
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      value={item.section}
                      maxLength={60}
                      onChange={(e) => {
                        const val = e.target.value;
                        setItems((prev) =>
                          prev.map((it, i) => (i === idx ? { ...it, section: val } : it))
                        );
                      }}
                      placeholder="分组"
                      className="w-24 rounded-lg bg-[#F6F5F1] px-2 py-1 text-xs font-semibold text-[#C86D2D] outline-none focus:ring-1 focus:ring-[#C86D2D]"
                    />
                    <input
                      type="text"
                      value={item.title}
                      maxLength={140}
                      onChange={(e) => {
                        const val = e.target.value;
                        setItems((prev) =>
                          prev.map((it, i) => (i === idx ? { ...it, title: val } : it))
                        );
                      }}
                      placeholder="项目名称"
                      className="min-w-0 flex-1 rounded-lg bg-[#F6F5F1] px-2.5 py-1 text-xs font-semibold text-[#141413] outline-none focus:ring-1 focus:ring-[#C86D2D]"
                    />
                    <button
                      type="button"
                      aria-label="上移"
                      disabled={idx === 0}
                      onClick={() => moveItem(idx, -1)}
                      className="flex h-7 w-7 items-center justify-center rounded-md text-[#5E5D59] hover:bg-[#EFECE5] disabled:opacity-30"
                    >
                      <ArrowUp className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      aria-label="下移"
                      disabled={idx === items.length - 1}
                      onClick={() => moveItem(idx, 1)}
                      className="flex h-7 w-7 items-center justify-center rounded-md text-[#5E5D59] hover:bg-[#EFECE5] disabled:opacity-30"
                    >
                      <ArrowDown className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      aria-label="删除项目"
                      onClick={() =>
                        setItems((prev) => prev.filter((_, i) => i !== idx))
                      }
                      className="flex h-7 w-7 items-center justify-center rounded-md text-[#8C8A83] hover:bg-red-50 hover:text-red-600"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  <input
                    type="text"
                    value={item.cue}
                    maxLength={600}
                    onChange={(e) => {
                      const val = e.target.value;
                      setItems((prev) =>
                        prev.map((it, i) => (i === idx ? { ...it, cue: val } : it))
                      );
                    }}
                    placeholder="组数 / 核心动作提示（可选）"
                    className="w-full rounded-lg bg-[#F6F5F1] px-2.5 py-1.5 text-xs text-[#5E5D59] outline-none focus:ring-1 focus:ring-[#C86D2D]"
                  />
                  <div className="flex items-center gap-2">
                    <Link2
                      className={`h-3.5 w-3.5 shrink-0 ${
                        isDangling
                          ? 'text-amber-600'
                          : isLinked
                            ? 'text-[#C86D2D]'
                            : 'text-[#8C8A83]'
                      }`}
                    />
                    <select
                      aria-label={`「${item.title || '项目'}」关联动作`}
                      value={item.drillId}
                      onChange={(e) => {
                        const nextDrillId = e.target.value;
                        setItems((prev) =>
                          prev.map((it, i) =>
                            i === idx ? { ...it, drillId: nextDrillId } : it
                          )
                        );
                      }}
                      className={`min-w-0 flex-1 rounded-lg border px-2.5 py-1.5 text-xs outline-none focus:border-[#C86D2D] ${
                        isDangling
                          ? 'border-amber-300 bg-amber-50 text-amber-900'
                          : 'border-[#E5E2D9] bg-[#FAF9F6] text-[#141413]'
                      }`}
                    >
                      <option value="">不关联动作库</option>
                      {isDangling && (
                        <option value={item.drillId}>
                          原关联动作已删除（请选择新动作或取消关联）
                        </option>
                      )}
                      {focusDrills.length > 0 && (
                        <optgroup label="FOCUS 重点动作">
                          {focusDrills.map((d) => (
                            <option key={d.id} value={d.id}>
                              ★ {d.title}
                              {d.tags.length > 0
                                ? ` · ${d.tags.map((t) => TAG_LABELS[t]).join('/')}`
                                : ''}
                            </option>
                          ))}
                        </optgroup>
                      )}
                      {otherDrills.length > 0 && (
                        <optgroup label="其他动作">
                          {otherDrills.map((d) => (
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
                    {item.drillId && (
                      <button
                        type="button"
                        title="取消关联动作"
                        aria-label="取消关联动作"
                        onClick={() =>
                          setItems((prev) =>
                            prev.map((it, i) =>
                              i === idx ? { ...it, drillId: '' } : it
                            )
                          )
                        }
                        className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-[#8C8A83] hover:bg-[#EFECE5] hover:text-[#141413]"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}

            {/* Add new item box */}
            <div className="space-y-2.5 rounded-xl border border-dashed border-[#D6D2C7] bg-white/70 p-3.5">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-[#5E5D59]">
                <Link2 className="h-3.5 w-3.5 text-[#C86D2D]" />
                从动作库关联（或直接手填自定义项目）
              </div>
              <select
                value={selectedDrillId}
                onChange={(e) => handleSelectDrill(e.target.value)}
                className="w-full rounded-lg border border-[#E5E2D9] bg-white px-3 py-2 text-xs text-[#141413] outline-none focus:border-[#C86D2D]"
              >
                <option value="">不关联动作库（纯自定义训练项）</option>
                {focusDrills.length > 0 && (
                  <optgroup label="FOCUS 重点动作">
                    {focusDrills.map((d) => (
                      <option key={d.id} value={d.id}>
                        ★ {d.title}
                        {d.tags.length > 0
                          ? ` · ${d.tags.map((t) => TAG_LABELS[t]).join('/')}`
                          : ''}
                      </option>
                    ))}
                  </optgroup>
                )}
                {otherDrills.length > 0 && (
                  <optgroup label="其他动作">
                    {otherDrills.map((d) => (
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

              <div className="grid grid-cols-1 gap-2 sm:grid-cols-[120px_1fr]">
                <input
                  type="text"
                  value={newSection}
                  maxLength={60}
                  onChange={(e) => setNewSection(e.target.value)}
                  placeholder="板块（如 投篮）"
                  className="rounded-lg border border-[#E5E2D9] bg-white px-3 py-2 text-xs text-[#141413] outline-none focus:border-[#C86D2D]"
                />
                <input
                  type="text"
                  value={newTitle}
                  maxLength={140}
                  onChange={(e) => setNewTitle(e.target.value)}
                  placeholder="训练项目标题"
                  className="rounded-lg border border-[#E5E2D9] bg-white px-3 py-2 text-xs text-[#141413] outline-none focus:border-[#C86D2D]"
                />
              </div>

              <input
                type="text"
                value={newCue}
                maxLength={600}
                onChange={(e) => setNewCue(e.target.value)}
                placeholder="要点 / 组数（例如：左右手各 30 秒 × 3 组）"
                className="w-full rounded-lg border border-[#E5E2D9] bg-white px-3 py-2 text-xs text-[#141413] outline-none focus:border-[#C86D2D]"
              />

              <button
                type="button"
                onClick={handleAddItem}
                disabled={!newTitle.trim()}
                className="inline-flex items-center gap-1 rounded-lg bg-[#141413] px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-[#2B2B29] disabled:opacity-40"
              >
                <Plus className="h-3.5 w-3.5" />
                加入课表
              </button>
            </div>
          </div>

          <div className="sticky bottom-0 -mx-5 -mb-5 flex items-center justify-end gap-2.5 border-t border-[#E5E2D9] bg-white px-5 py-3.5 safe-pb">
            <button
              type="button"
              onClick={handleAttemptClose}
              className="rounded-xl border border-[#E5E2D9] bg-white px-4 py-2 text-sm font-semibold text-[#5E5D59] hover:bg-[#F6F5F1]"
            >
              取消
            </button>
            <button
              type="submit"
              disabled={saving || !title.trim()}
              className="rounded-xl bg-[#141413] px-5 py-2 text-sm font-semibold text-white transition hover:bg-[#2B2B29] disabled:opacity-40"
            >
              {saving ? '保存中…' : isEditing ? '保存课表' : '创建课表'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
