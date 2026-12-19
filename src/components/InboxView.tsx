import { useMemo, useState, type FormEvent } from 'react';
import {
  Archive,
  ArrowRight,
  ExternalLink,
  FolderPlus,
  Inbox,
  Link2,
  Plus,
  RotateCcw,
  Search,
  Send,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import {
  DRILL_TAGS,
  TAG_LABELS,
  type Drill,
  type DrillTag,
  type InboxNote,
} from '../types';
import {
  createId,
  formatShortDate,
  getVideoPlatformLabel,
  parseShareText,
} from '../lib/parsers';

interface InboxViewProps {
  notes: InboxNote[];
  drills: Drill[];
  missingNotionInboxCount?: number;
  importingInbox?: boolean;
  onImportNotionInbox?: () => void;
  onAddNote: (note: InboxNote) => Promise<void> | void;
  onUpdateNote: (note: InboxNote) => Promise<void> | void;
  onDeleteNote: (note: InboxNote) => Promise<void> | void;
  onPromoteToNewDrill: (note: InboxNote) => void;
  onAppendToDrill: (
    note: InboxNote,
    drill: Drill,
    mode: 'notes' | 'recall',
    question?: string
  ) => Promise<void> | void;
}

export function InboxView({
  notes,
  drills,
  missingNotionInboxCount = 0,
  importingInbox = false,
  onImportNotionInbox,
  onAddNote,
  onUpdateNote,
  onDeleteNote,
  onPromoteToNewDrill,
  onAppendToDrill,
}: InboxViewProps) {
  const [draft, setDraft] = useState('');
  const [suggestedTag, setSuggestedTag] = useState<DrillTag | ''>('');
  const [showArchived, setShowArchived] = useState(false);
  const [tagFilter, setTagFilter] = useState<DrillTag | 'ALL'>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Append-to-drill modal state
  const [appendTargetNote, setAppendTargetNote] = useState<InboxNote | null>(
    null
  );
  const [selectedDrillId, setSelectedDrillId] = useState('');
  const [appendMode, setAppendMode] = useState<'notes' | 'recall'>('notes');
  const [recallQuestion, setRecallQuestion] = useState('');
  const [drillFilter, setDrillFilter] = useState('');

  const parsedPreview = useMemo(() => parseShareText(draft), [draft]);

  const activeNotes = useMemo(
    () => notes.filter((n) => !n.archived),
    [notes]
  );
  const archivedNotes = useMemo(
    () => notes.filter((n) => n.archived),
    [notes]
  );

  const visibleNotes = useMemo(() => {
    const base = showArchived ? archivedNotes : activeNotes;
    const q = searchQuery.trim().toLowerCase();
    return base.filter((n) => {
      if (tagFilter !== 'ALL' && n.suggestedTag !== tagFilter) return false;
      if (!q) return true;
      return (
        n.content.toLowerCase().includes(q) ||
        n.videoTitle.toLowerCase().includes(q) ||
        n.suggestedTag.toLowerCase().includes(q)
      );
    });
  }, [showArchived, activeNotes, archivedNotes, tagFilter, searchQuery]);

  const filteredDrills = useMemo(() => {
    const q = drillFilter.trim().toLowerCase();
    if (!q) return drills;
    return drills.filter(
      (d) =>
        d.title.toLowerCase().includes(q) ||
        d.tags.some((t) => t.toLowerCase().includes(q))
    );
  }, [drills, drillFilter]);

  const handleQuickCapture = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = draft.trim();
    if (!trimmed) return;
    setSubmitting(true);
    try {
      const parsed = parseShareText(trimmed);
      const now = new Date().toISOString();
      const content = parsed.remainingText || parsed.title || trimmed;
      const note: InboxNote = {
        id: createId('inbox'),
        content: content.slice(0, 4000),
        suggestedTag,
        videoUrl: parsed.url,
        videoTitle: parsed.title,
        archived: false,
        createdAt: now,
        updatedAt: now,
      };
      await onAddNote(note);
      setDraft('');
      setSuggestedTag('');
    } finally {
      setSubmitting(false);
    }
  };

  const openAppendModal = (note: InboxNote) => {
    setAppendTargetNote(note);
    setAppendMode('notes');
    setRecallQuestion('');
    setDrillFilter('');
    const tagMatch = note.suggestedTag
      ? drills.find((d) => d.tags.includes(note.suggestedTag as DrillTag))
      : undefined;
    setSelectedDrillId(tagMatch?.id ?? drills[0]?.id ?? '');
  };

  const handleConfirmAppend = async () => {
    if (!appendTargetNote || !selectedDrillId) return;
    const drill = drills.find((d) => d.id === selectedDrillId);
    if (!drill) return;
    if (appendMode === 'recall' && !recallQuestion.trim()) return;
    await onAppendToDrill(
      appendTargetNote,
      drill,
      appendMode,
      recallQuestion.trim()
    );
    setAppendTargetNote(null);
  };

  return (
    <div className="mx-auto w-full max-w-3xl px-4 pb-24 pt-5 sm:px-6 md:pb-12">
      {/* Zero-friction Quick Capture Card */}
      <form
        onSubmit={handleQuickCapture}
        className="overflow-hidden rounded-2xl border border-[#E5E2D9] bg-white shadow-xs"
      >
        <div className="p-4 sm:p-5">
          <div className="mb-2 flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-[#5E5D59]">
              球场随手记 · Inbox
            </span>
            <span className="text-[11px] text-[#8C8A83]">
              先记下来，有空再归类到动作库
            </span>
          </div>

          <textarea
            rows={3}
            maxLength={4000}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder="打完球想到的一句体感、易错点，或直接粘贴 B站 / 小红书 / YouTube 分享文案…"
            className="w-full resize-none rounded-xl border border-[#EFECE5] bg-[#FAF9F6] px-3.5 py-3 text-[15px] leading-relaxed text-[#141413] outline-none placeholder:text-[#8C8A83] focus:border-[#C86D2D] focus:bg-white"
          />

          {/* Auto-detected external URL preview */}
          {parsedPreview.url && (
            <div className="mt-2.5 flex items-center gap-2 rounded-lg bg-[#F7EAE0]/70 px-3 py-1.5 text-xs text-[#A9571F]">
              <Link2 className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate font-medium">
                已识别 {getVideoPlatformLabel(parsedPreview.url)} 链接：
                {parsedPreview.title || parsedPreview.url}
              </span>
            </div>
          )}

          {/* Optional quick tag pills + submit */}
          <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
            <div className="no-scrollbar flex flex-1 items-center gap-1.5 overflow-x-auto py-0.5">
              {DRILL_TAGS.map((tag) => {
                const active = suggestedTag === tag;
                return (
                  <button
                    key={tag}
                    type="button"
                    onClick={() => setSuggestedTag(active ? '' : tag)}
                    className={`shrink-0 rounded-full px-2.5 py-1 text-[11.5px] font-medium transition ${
                      active
                        ? 'bg-[#141413] text-white'
                        : 'bg-[#F6F5F1] text-[#5E5D59] hover:text-[#141413]'
                    }`}
                  >
                    {TAG_LABELS[tag]}
                  </button>
                );
              })}
            </div>

            <button
              type="submit"
              disabled={submitting || !draft.trim()}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-[#C86D2D] px-4 py-2 text-xs font-bold text-white transition hover:bg-[#A9571F] disabled:opacity-40"
            >
              <Send className="h-3.5 w-3.5" />
              {submitting ? '保存中…' : '记入 Inbox'}
            </button>
          </div>
        </div>
      </form>

      {/* One-tap Notion 篮球训练 notes sync banner (shown when cloud inbox is missing seed notes) */}
      {onImportNotionInbox && missingNotionInboxCount > 0 && (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#C86D2D]/30 bg-[#FBF4EE] px-4 py-3">
          <div className="flex items-center gap-2.5 text-xs text-[#5E5D59]">
            <Sparkles className="h-4 w-4 shrink-0 text-[#C86D2D]" />
            <span>
              Notion「篮球训练」页面还有{' '}
              <strong className="font-mono text-[#141413]">
                {missingNotionInboxCount}
              </strong>{' '}
              条历史随手笔记未导入云端
            </span>
          </div>
          <button
            type="button"
            onClick={onImportNotionInbox}
            disabled={importingInbox}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-[#C86D2D] px-3.5 py-1.5 text-xs font-semibold text-white transition hover:bg-[#A9571F] disabled:opacity-50"
          >
            <Sparkles className="h-3.5 w-3.5" />
            {importingInbox ? '正在导入…' : '一键导入随手记'}
          </button>
        </div>
      )}

      {/* Filter Bar: Active vs Archived + Search + Tag filter */}
      <div className="mt-5 mb-3 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="inline-flex rounded-xl bg-[#EFECE5] p-1">
            <button
              type="button"
              onClick={() => setShowArchived(false)}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                !showArchived
                  ? 'bg-white text-[#141413] shadow-2xs'
                  : 'text-[#5E5D59] hover:text-[#141413]'
              }`}
            >
              待整理{' '}
              <span className="ml-0.5 font-mono text-[11px]">
                {activeNotes.length}
              </span>
            </button>
            <button
              type="button"
              onClick={() => setShowArchived(true)}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                showArchived
                  ? 'bg-white text-[#141413] shadow-2xs'
                  : 'text-[#5E5D59] hover:text-[#141413]'
              }`}
            >
              已归档{' '}
              <span className="ml-0.5 font-mono text-[11px]">
                {archivedNotes.length}
              </span>
            </button>
          </div>

          <div className="relative min-w-[160px] flex-1 sm:max-w-[240px]">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#8C8A83]" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="搜索随手记…"
              className="h-9 w-full rounded-xl border border-[#E5E2D9] bg-white pl-8 pr-7 text-xs text-[#141413] outline-none placeholder:text-[#8C8A83] focus:border-[#C86D2D]"
            />
            {searchQuery && (
              <button
                type="button"
                aria-label="清空搜索"
                onClick={() => setSearchQuery('')}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-[#8C8A83]"
              >
                <X className="h-3 w-3" />
              </button>
            )}
          </div>
        </div>

        {/* Tag filter pills for easy batch triage */}
        <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto pb-0.5">
          <button
            type="button"
            onClick={() => setTagFilter('ALL')}
            className={`shrink-0 rounded-full px-2.5 py-1 text-[11px] font-semibold transition ${
              tagFilter === 'ALL'
                ? 'bg-[#141413] text-white'
                : 'bg-white text-[#5E5D59] ring-1 ring-[#E5E2D9] hover:text-[#141413]'
            }`}
          >
            全部标签
          </button>
          {DRILL_TAGS.map((tag) => {
            const active = tagFilter === tag;
            return (
              <button
                key={tag}
                type="button"
                onClick={() => setTagFilter(active ? 'ALL' : tag)}
                className={`shrink-0 rounded-full px-2.5 py-1 text-[11px] font-semibold transition ${
                  active
                    ? 'bg-[#141413] text-white'
                    : 'bg-white text-[#5E5D59] ring-1 ring-[#E5E2D9] hover:text-[#141413]'
                }`}
              >
                {TAG_LABELS[tag]}
              </button>
            );
          })}
        </div>
      </div>

      {/* Notes List */}
      {visibleNotes.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[#D6D2C7] bg-white/70 px-6 py-12 text-center">
          <Inbox className="mx-auto h-7 w-7 text-[#8C8A83]" />
          <p className="mt-2.5 text-sm text-[#5E5D59]">
            {searchQuery || tagFilter !== 'ALL'
              ? '当前筛选条件下没有随手记。'
              : showArchived
                ? '还没有已归档的随手记。'
                : 'Inbox 清空了！下次打球有灵感直接丢在上面。'}
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {visibleNotes.map((note) => (
            <article
              key={note.id}
              className="rounded-2xl border border-[#E5E2D9] bg-white p-4 transition hover:border-[#CFCBC0]"
            >
              <div className="flex items-start justify-between gap-3">
                <p className="whitespace-pre-wrap break-words text-[14.5px] leading-relaxed text-[#141413]">
                  {note.content}
                </p>
                <span className="shrink-0 font-mono text-[11px] text-[#8C8A83]">
                  {formatShortDate(note.createdAt)}
                </span>
              </div>

              {note.videoUrl && (
                <a
                  href={note.videoUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mt-2.5 inline-flex max-w-full items-center gap-1.5 rounded-lg bg-[#F6F5F1] px-2.5 py-1.5 text-xs font-medium text-[#141413] hover:bg-[#F7EAE0] hover:text-[#A9571F]"
                >
                  <Link2 className="h-3.5 w-3.5 shrink-0 text-[#C86D2D]" />
                  <span className="truncate">
                    {note.videoTitle || note.videoUrl}
                  </span>
                  <ExternalLink className="h-3 w-3 shrink-0 opacity-60" />
                </a>
              )}

              <div className="mt-3.5 flex flex-wrap items-center justify-between gap-2 border-t border-[#F0EDE5] pt-3">
                <div className="flex items-center gap-1.5">
                  {note.suggestedTag && (
                    <span className="rounded-full bg-[#EFECE5] px-2.5 py-0.5 text-[11px] font-semibold text-[#5E5D59]">
                      {TAG_LABELS[note.suggestedTag as DrillTag] ??
                        note.suggestedTag}
                    </span>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  {!note.archived ? (
                    <>
                      <button
                        type="button"
                        onClick={() => onPromoteToNewDrill(note)}
                        className="inline-flex items-center gap-1 rounded-lg bg-[#141413] px-2.5 py-1.5 text-xs font-semibold text-white transition hover:bg-[#2B2B29]"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        转为新动作
                      </button>
                      {drills.length > 0 && (
                        <button
                          type="button"
                          onClick={() => openAppendModal(note)}
                          className="inline-flex items-center gap-1 rounded-lg border border-[#E5E2D9] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#141413] transition hover:border-[#C86D2D] hover:text-[#A9571F]"
                        >
                          <FolderPlus className="h-3.5 w-3.5 text-[#C86D2D]" />
                          归入已有动作
                        </button>
                      )}
                      <button
                        type="button"
                        aria-label="归档"
                        title="归档"
                        onClick={() =>
                          onUpdateNote({
                            ...note,
                            archived: true,
                            updatedAt: new Date().toISOString(),
                          })
                        }
                        className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[#E5E2D9] bg-white text-[#5E5D59] hover:bg-[#F6F5F1] hover:text-[#141413]"
                      >
                        <Archive className="h-3.5 w-3.5" />
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateNote({
                          ...note,
                          archived: false,
                          updatedAt: new Date().toISOString(),
                        })
                      }
                      className="inline-flex items-center gap-1 rounded-lg border border-[#E5E2D9] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#5E5D59] hover:text-[#141413]"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      移回待整理
                    </button>
                  )}

                  <button
                    type="button"
                    aria-label="删除随手记"
                    title="彻底删除"
                    onClick={() => onDeleteNote(note)}
                    className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[#E5E2D9] bg-white text-[#8C8A83] hover:border-red-300 hover:bg-red-50 hover:text-red-600"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}

      {/* Append to Existing Drill Modal */}
      {appendTargetNote && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-[#141413]/45 backdrop-blur-[2px] sm:items-center sm:p-4">
          <div className="w-full max-w-md overflow-hidden rounded-t-2xl bg-white shadow-2xl sm:rounded-2xl">
            <div className="flex items-center justify-between border-b border-[#E5E2D9] px-5 py-4">
              <h3 className="text-sm font-bold text-[#141413]">
                归入已有动作
              </h3>
              <button
                type="button"
                onClick={() => setAppendTargetNote(null)}
                className="flex h-8 w-8 items-center justify-center rounded-lg text-[#5E5D59] hover:bg-[#EFECE5]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-4 p-5">
              <div className="rounded-xl bg-[#F6F5F1] px-3.5 py-2.5 text-xs leading-relaxed text-[#5E5D59]">
                “{appendTargetNote.content.slice(0, 120)}
                {appendTargetNote.content.length > 120 ? '…' : ''}”
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-bold text-[#5E5D59]">
                  选择目标动作
                </label>
                <input
                  type="search"
                  value={drillFilter}
                  onChange={(e) => setDrillFilter(e.target.value)}
                  placeholder="快速筛选动作…"
                  className="w-full rounded-lg border border-[#E5E2D9] px-3 py-1.5 text-xs outline-none focus:border-[#C86D2D]"
                />
                <select
                  value={selectedDrillId}
                  onChange={(e) => setSelectedDrillId(e.target.value)}
                  className="w-full rounded-xl border border-[#E5E2D9] bg-white px-3 py-2 text-sm text-[#141413] outline-none focus:border-[#C86D2D]"
                >
                  {filteredDrills.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.title}
                      {d.tags.length > 0 ? ` (${d.tags.join('/')})` : ''}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <span className="text-xs font-bold text-[#5E5D59]">
                  追加形式
                </span>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setAppendMode('notes')}
                    className={`rounded-xl border px-3 py-2 text-xs font-semibold transition ${
                      appendMode === 'notes'
                        ? 'border-[#141413] bg-[#141413] text-white'
                        : 'border-[#E5E2D9] bg-white text-[#5E5D59]'
                    }`}
                  >
                    追加为要点笔记
                  </button>
                  <button
                    type="button"
                    onClick={() => setAppendMode('recall')}
                    className={`rounded-xl border px-3 py-2 text-xs font-semibold transition ${
                      appendMode === 'recall'
                        ? 'border-[#141413] bg-[#141413] text-white'
                        : 'border-[#E5E2D9] bg-white text-[#5E5D59]'
                    }`}
                  >
                    存为自测问答卡
                  </button>
                </div>
              </div>

              {appendMode === 'recall' && (
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-[#5E5D59]">
                    自测提问（原随手记将作为答案）
                  </label>
                  <input
                    type="text"
                    value={recallQuestion}
                    maxLength={300}
                    onChange={(e) => setRecallQuestion(e.target.value)}
                    placeholder="例如：对抗转身时注意 []"
                    className="w-full rounded-xl border border-[#E5E2D9] px-3 py-2 text-xs text-[#141413] outline-none focus:border-[#C86D2D]"
                  />
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setAppendTargetNote(null)}
                  className="rounded-xl border border-[#E5E2D9] px-4 py-2 text-xs font-semibold text-[#5E5D59]"
                >
                  取消
                </button>
                <button
                  type="button"
                  onClick={handleConfirmAppend}
                  disabled={
                    !selectedDrillId ||
                    (appendMode === 'recall' && !recallQuestion.trim())
                  }
                  className="inline-flex items-center gap-1 rounded-xl bg-[#C86D2D] px-4 py-2 text-xs font-semibold text-white hover:bg-[#A9571F] disabled:opacity-40"
                >
                  确认归入并归档
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
