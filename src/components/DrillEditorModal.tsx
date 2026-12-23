import { useMemo, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { Flame, ImagePlus, Link2, Plus, Trash2, X } from 'lucide-react';
import {
  DRILL_TAGS,
  TAG_LABELS,
  type Drill,
  type DrillImage,
  type DrillTag,
  type RecallCard,
  type VideoLink,
} from '../types';
import { createId, isValidHttpUrl, parseShareText } from '../lib/parsers';
import { compressImageToDataUrl } from '../lib/imageCompression';
import { useEscapeKey } from '../lib/useEscapeKey';
import { useBodyScrollLock } from '../lib/useBodyScrollLock';

interface DrillEditorModalProps {
  initialDrill?: Drill | null;
  prefill?: {
    title?: string;
    notes?: string;
    tags?: DrillTag[];
    videoLinks?: VideoLink[];
  };
  onSave: (drill: Drill) => Promise<void> | void;
  onClose: () => void;
}

export function DrillEditorModal({
  initialDrill,
  prefill,
  onSave,
  onClose,
}: DrillEditorModalProps) {
  useBodyScrollLock(true);
  const isEditing = Boolean(initialDrill);

  const [title, setTitle] = useState(initialDrill?.title ?? prefill?.title ?? '');
  const [tags, setTags] = useState<DrillTag[]>(
    initialDrill?.tags ?? prefill?.tags ?? []
  );
  const [isFocus, setIsFocus] = useState(initialDrill?.isFocus ?? false);
  const [notes, setNotes] = useState(initialDrill?.notes ?? prefill?.notes ?? '');
  const [recallCards, setRecallCards] = useState<RecallCard[]>(
    initialDrill?.recallCards ?? []
  );
  const [videoLinks, setVideoLinks] = useState<VideoLink[]>(
    initialDrill?.videoLinks ?? prefill?.videoLinks ?? []
  );
  const [images, setImages] = useState<DrillImage[]>(initialDrill?.images ?? []);
  const [notionUrl, setNotionUrl] = useState(initialDrill?.notionUrl ?? '');

  // Quick add video state
  const [rawVideoInput, setRawVideoInput] = useState('');
  const [videoTitleInput, setVideoTitleInput] = useState('');
  const [videoTsInput, setVideoTsInput] = useState('');
  const [videoError, setVideoError] = useState('');

  // Quick add recall card state
  const [newQ, setNewQ] = useState('');
  const [newA, setNewA] = useState('');

  // Image state
  const [imageError, setImageError] = useState('');
  const [compressing, setCompressing] = useState(false);
  const [saving, setSaving] = useState(false);

  const initialSnapshotRef = useRef<string | null>(null);
  const currentSnapshot = useMemo(
    () =>
      JSON.stringify({
        title,
        tags,
        isFocus,
        notes,
        recallCards,
        videoLinks,
        images,
        notionUrl,
      }),
    [title, tags, isFocus, notes, recallCards, videoLinks, images, notionUrl]
  );
  if (initialSnapshotRef.current === null) {
    initialSnapshotRef.current = currentSnapshot;
  }

  const isDirty =
    currentSnapshot !== initialSnapshotRef.current ||
    Boolean(
      newQ.trim() ||
        newA.trim() ||
        rawVideoInput.trim() ||
        videoTitleInput.trim() ||
        videoTsInput.trim()
    );

  const handleAttemptClose = () => {
    if (saving) return;
    if (isDirty && !window.confirm('有未保存的修改，确定放弃并关闭吗？')) {
      return;
    }
    onClose();
  };

  useEscapeKey(handleAttemptClose);

  const toggleTag = (tag: DrillTag) => {
    setTags((prev) =>
      prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag]
    );
  };

  const handleAddRecallCard = () => {
    const q = newQ.trim();
    const a = newA.trim();
    if (!q || !a) return;
    setRecallCards((prev) => [...prev, { id: createId('rc'), question: q, answer: a }]);
    setNewQ('');
    setNewA('');
  };

  const handleAddVideo = () => {
    setVideoError('');
    const parsed = parseShareText(rawVideoInput);
    const url = parsed.url || rawVideoInput.trim();
    if (!isValidHttpUrl(url)) {
      setVideoError('请粘贴以 https:// 或 http:// 开头的有效视频链接（支持直接粘贴 B站/小红书/YouTube 分享文案）');
      return;
    }
    const finalTitle =
      videoTitleInput.trim() || parsed.title || '动作参考视频';
    const finalTs = videoTsInput.trim() || parsed.timestamp;
    setVideoLinks((prev) => [
      ...prev,
      {
        id: createId('vid'),
        title: finalTitle.slice(0, 200),
        url: url.slice(0, 1000),
        timestamp: finalTs.slice(0, 40),
      },
    ]);
    setRawVideoInput('');
    setVideoTitleInput('');
    setVideoTsInput('');
  };

  const handleImageUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (images.length >= 2) {
      setImageError('每条动作最多上传 2 张压缩图解，以保证 Firestore 1 MB 零成本额度内流畅同步');
      return;
    }
    setImageError('');
    setCompressing(true);
    try {
      const dataUrl = await compressImageToDataUrl(file);
      setImages((prev) => [
        ...prev,
        { id: createId('img'), dataUrl, caption: '' },
      ]);
    } catch (err) {
      setImageError(err instanceof Error ? err.message : '图片压缩失败');
    } finally {
      setCompressing(false);
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    setSaving(true);
    try {
      const now = new Date().toISOString();
      // Include pending recall card if user typed both fields
      const finalCards = [...recallCards];
      if (newQ.trim() && newA.trim()) {
        finalCards.push({
          id: createId('rc'),
          question: newQ.trim(),
          answer: newA.trim(),
        });
      }
      // Include pending video if valid
      const finalVideos = [...videoLinks];
      if (rawVideoInput.trim()) {
        const parsed = parseShareText(rawVideoInput);
        const url = parsed.url || rawVideoInput.trim();
        if (isValidHttpUrl(url)) {
          finalVideos.push({
            id: createId('vid'),
            title: (videoTitleInput.trim() || parsed.title || '动作参考视频').slice(0, 200),
            url: url.slice(0, 1000),
            timestamp: (videoTsInput.trim() || parsed.timestamp).slice(0, 40),
          });
        }
      }

      const payload: Drill = {
        id: initialDrill?.id ?? createId('drill'),
        title: title.trim(),
        tags,
        isFocus,
        notes: notes.trim(),
        recallCards: finalCards,
        videoLinks: finalVideos,
        images,
        notionUrl: isValidHttpUrl(notionUrl) ? notionUrl.trim() : '',
        hasNotionMedia: initialDrill?.hasNotionMedia ?? false,
        createdAt: initialDrill?.createdAt ?? now,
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
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[#E5E2D9] bg-white px-5 py-4">
          <h2 className="text-base font-bold text-[#141413]">
            {isEditing ? '编辑动作与笔记' : '新建训练动作'}
          </h2>
          <button
            type="button"
            onClick={handleAttemptClose}
            aria-label="关闭弹窗"
            className="flex h-8 w-8 items-center justify-center rounded-lg text-[#5E5D59] hover:bg-[#EFECE5] hover:text-[#141413]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Form Body */}
        <form
          onSubmit={handleSubmit}
          className="court-scroll flex-1 space-y-5 overflow-y-auto px-5 py-5"
        >
          {/* Title + Focus */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label
                htmlFor="drill-title"
                className="text-xs font-bold uppercase tracking-wider text-[#5E5D59]"
              >
                动作名称 *
              </label>
              <button
                type="button"
                onClick={() => setIsFocus((v) => !v)}
                className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold transition ${
                  isFocus
                    ? 'bg-[#C86D2D] text-white'
                    : 'bg-white text-[#5E5D59] ring-1 ring-[#E5E2D9] hover:text-[#141413]'
                }`}
              >
                <Flame className="h-3.5 w-3.5" />
                {isFocus ? 'FOCUS 重点中' : '标记 FOCUS'}
              </button>
            </div>
            <input
              id="drill-title"
              type="text"
              required
              maxLength={120}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="例如：勾手终结、下压接球投篮、挡拆防守抢位…"
              className="w-full rounded-xl border border-[#E5E2D9] bg-white px-3.5 py-2.5 text-[15px] font-medium text-[#141413] outline-none placeholder:text-[#8C8A83] focus:border-[#C86D2D]"
            />
          </div>

          {/* Tags */}
          <div className="space-y-2">
            <div className="text-xs font-bold uppercase tracking-wider text-[#5E5D59]">
              分类标签
            </div>
            <div className="flex flex-wrap gap-2">
              {DRILL_TAGS.map((tag) => {
                const active = tags.includes(tag);
                return (
                  <button
                    key={tag}
                    type="button"
                    onClick={() => toggleTag(tag)}
                    className={`rounded-full px-3 py-1.5 text-xs font-semibold transition ${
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

          {/* Notes */}
          <div className="space-y-2">
            <label
              htmlFor="drill-notes"
              className="text-xs font-bold uppercase tracking-wider text-[#5E5D59]"
            >
              核心要点与笔记
            </label>
            <textarea
              id="drill-notes"
              rows={5}
              maxLength={12000}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="支持 - 列表与 ## 小标题，记录发力顺序、脚步细节、训练组数…"
              className="w-full rounded-xl border border-[#E5E2D9] bg-white px-3.5 py-2.5 text-sm leading-relaxed text-[#141413] outline-none placeholder:text-[#8C8A83] focus:border-[#C86D2D]"
            />
          </div>

          {/* Recall Cards */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-[#5E5D59]">
                自测问答卡 / 易错点（支持 [] 填空）
              </span>
              <span className="font-mono text-[11px] text-[#8C8A83]">
                {recallCards.length} / 40
              </span>
            </div>

            {recallCards.map((card, idx) => (
              <div
                key={card.id}
                className="space-y-1.5 rounded-xl border border-[#E5E2D9] bg-white p-3"
              >
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={card.question}
                    maxLength={300}
                    onChange={(e) => {
                      const val = e.target.value;
                      setRecallCards((prev) =>
                        prev.map((c, i) => (i === idx ? { ...c, question: val } : c))
                      );
                    }}
                    className="flex-1 rounded-lg bg-[#F6F5F1] px-2.5 py-1.5 text-xs font-semibold text-[#141413] outline-none focus:ring-1 focus:ring-[#C86D2D]"
                    placeholder="问题 / 易错提示"
                  />
                  <button
                    type="button"
                    aria-label="删除自测卡"
                    onClick={() =>
                      setRecallCards((prev) => prev.filter((_, i) => i !== idx))
                    }
                    className="flex h-7 w-7 items-center justify-center rounded-md text-[#8C8A83] hover:bg-red-50 hover:text-red-600"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
                <textarea
                  rows={2}
                  value={card.answer}
                  maxLength={2000}
                  onChange={(e) => {
                    const val = e.target.value;
                    setRecallCards((prev) =>
                      prev.map((c, i) => (i === idx ? { ...c, answer: val } : c))
                    );
                  }}
                  className="w-full rounded-lg bg-[#F6F5F1] px-2.5 py-1.5 text-xs leading-relaxed text-[#2A2926] outline-none focus:ring-1 focus:ring-[#C86D2D]"
                  placeholder="答案 / 正确动作要领"
                />
              </div>
            ))}

            <div className="space-y-2 rounded-xl border border-dashed border-[#D6D2C7] bg-white/60 p-3">
              <input
                type="text"
                value={newQ}
                maxLength={300}
                onChange={(e) => setNewQ(e.target.value)}
                placeholder="新增提问，如：抢篮板时手臂不要 []，要 []"
                className="w-full rounded-lg border border-[#E5E2D9] bg-white px-3 py-2 text-xs text-[#141413] outline-none placeholder:text-[#8C8A83] focus:border-[#C86D2D]"
              />
              <textarea
                rows={2}
                value={newA}
                maxLength={2000}
                onChange={(e) => setNewA(e.target.value)}
                placeholder="对应答案（点击展开时显示）"
                className="w-full rounded-lg border border-[#E5E2D9] bg-white px-3 py-2 text-xs text-[#141413] outline-none placeholder:text-[#8C8A83] focus:border-[#C86D2D]"
              />
              <button
                type="button"
                onClick={handleAddRecallCard}
                disabled={!newQ.trim() || !newA.trim()}
                className="inline-flex items-center gap-1 rounded-lg bg-[#141413] px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-[#2C2C2A] disabled:opacity-40"
              >
                <Plus className="h-3.5 w-3.5" />
                添加这张自测卡
              </button>
            </div>
          </div>

          {/* Video Links */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-[#5E5D59]">
                动作视频外链（B站 / YouTube / 小红书）
              </span>
              <span className="font-mono text-[11px] text-[#8C8A83]">
                {videoLinks.length} / 15
              </span>
            </div>

            {videoLinks.map((vid) => (
              <div
                key={vid.id}
                className="flex items-center justify-between gap-2 rounded-xl border border-[#E5E2D9] bg-white px-3 py-2"
              >
                <div className="min-w-0 flex-1">
                  <div className="truncate text-xs font-semibold text-[#141413]">
                    {vid.title}
                    {vid.timestamp && (
                      <span className="ml-1.5 rounded bg-[#EFECE5] px-1.5 py-0.5 font-mono text-[10px]">
                        @{vid.timestamp}
                      </span>
                    )}
                  </div>
                  <div className="truncate font-mono text-[11px] text-[#8C8A83]">
                    {vid.url}
                  </div>
                </div>
                <button
                  type="button"
                  aria-label="删除视频链接"
                  onClick={() =>
                    setVideoLinks((prev) => prev.filter((v) => v.id !== vid.id))
                  }
                  className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-[#8C8A83] hover:bg-red-50 hover:text-red-600"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}

            <div className="space-y-2 rounded-xl border border-dashed border-[#D6D2C7] bg-white/60 p-3">
              <input
                type="text"
                value={rawVideoInput}
                onChange={(e) => {
                  const val = e.target.value;
                  setRawVideoInput(val);
                  setVideoError('');
                  const parsed = parseShareText(val);
                  if (parsed.title && !videoTitleInput) {
                    setVideoTitleInput(parsed.title);
                  }
                  if (parsed.timestamp && !videoTsInput) {
                    setVideoTsInput(parsed.timestamp);
                  }
                }}
                placeholder="直接粘贴视频链接或 B站/小红书分享整段文案（自动提取链接与标题）"
                className="w-full rounded-lg border border-[#E5E2D9] bg-white px-3 py-2 text-xs text-[#141413] outline-none placeholder:text-[#8C8A83] focus:border-[#C86D2D]"
              />
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-[1fr_110px_auto]">
                <input
                  type="text"
                  value={videoTitleInput}
                  maxLength={200}
                  onChange={(e) => setVideoTitleInput(e.target.value)}
                  placeholder="标题（可选，自动识别）"
                  className="rounded-lg border border-[#E5E2D9] bg-white px-3 py-1.5 text-xs text-[#141413] outline-none placeholder:text-[#8C8A83] focus:border-[#C86D2D]"
                />
                <input
                  type="text"
                  value={videoTsInput}
                  maxLength={40}
                  onChange={(e) => setVideoTsInput(e.target.value)}
                  placeholder="时间点 02:47"
                  className="rounded-lg border border-[#E5E2D9] bg-white px-3 py-1.5 font-mono text-xs text-[#141413] outline-none placeholder:text-[#8C8A83] focus:border-[#C86D2D]"
                />
                <button
                  type="button"
                  onClick={handleAddVideo}
                  disabled={!rawVideoInput.trim()}
                  className="inline-flex items-center justify-center gap-1 rounded-lg bg-[#141413] px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-[#2C2C2A] disabled:opacity-40"
                >
                  <Link2 className="h-3.5 w-3.5" />
                  添加外链
                </button>
              </div>
              {videoError && (
                <p className="text-xs text-red-600">{videoError}</p>
              )}
            </div>
          </div>

          {/* Images (Canvas WebP Base64) */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-[#5E5D59]">
                动作图解（前端自动压缩 WebP，最多 2 张）
              </span>
              <span className="font-mono text-[11px] text-[#8C8A83]">
                {images.length} / 2
              </span>
            </div>

            {images.length > 0 && (
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                {images.map((img, idx) => (
                  <div
                    key={img.id}
                    className="overflow-hidden rounded-xl border border-[#E5E2D9] bg-white"
                  >
                    <div className="relative">
                      <img
                        src={img.dataUrl}
                        alt={img.caption || '图解'}
                        className="h-32 w-full object-cover"
                      />
                      <button
                        type="button"
                        aria-label="删除图解"
                        onClick={() =>
                          setImages((prev) => prev.filter((_, i) => i !== idx))
                        }
                        className="absolute right-2 top-2 flex h-7 w-7 items-center justify-center rounded-full bg-black/65 text-white hover:bg-red-600"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                      <span className="absolute bottom-2 right-2 rounded bg-black/65 px-1.5 py-0.5 font-mono text-[10px] text-white">
                        {Math.round((img.dataUrl.length * 0.75) / 1024)} KB
                      </span>
                    </div>
                    <input
                      type="text"
                      value={img.caption}
                      maxLength={160}
                      onChange={(e) => {
                        const val = e.target.value;
                        setImages((prev) =>
                          prev.map((item, i) =>
                            i === idx ? { ...item, caption: val } : item
                          )
                        );
                      }}
                      placeholder="图解说明（可选）"
                      className="w-full border-t border-[#E5E2D9] px-2.5 py-1.5 text-xs text-[#141413] outline-none"
                    />
                  </div>
                ))}
              </div>
            )}

            {images.length < 2 && (
              <label className="flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-[#D6D2C7] bg-white/60 px-4 py-3 text-xs font-medium text-[#5E5D59] transition hover:border-[#C86D2D] hover:text-[#141413]">
                <ImagePlus className="h-4 w-4 text-[#C86D2D]" />
                <span>{compressing ? '正在压缩为 WebP…' : '选择图片 / 截图上传'}</span>
                <input
                  type="file"
                  accept="image/*"
                  onChange={handleImageUpload}
                  disabled={compressing}
                  className="hidden"
                />
              </label>
            )}
            {imageError && <p className="text-xs text-red-600">{imageError}</p>}
          </div>

          {/* Optional Notion source URL */}
          <div className="space-y-1.5">
            <label
              htmlFor="drill-notion-url"
              className="text-xs font-bold uppercase tracking-wider text-[#5E5D59]"
            >
              原 Notion 页面链接（可选）
            </label>
            <input
              id="drill-notion-url"
              type="url"
              value={notionUrl}
              onChange={(e) => setNotionUrl(e.target.value)}
              placeholder="https://www.notion.so/..."
              className="w-full rounded-xl border border-[#E5E2D9] bg-white px-3.5 py-2 font-mono text-xs text-[#141413] outline-none placeholder:text-[#8C8A83] focus:border-[#C86D2D]"
            />
          </div>

          {/* Footer Buttons */}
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
              disabled={saving || compressing || !title.trim()}
              className="rounded-xl bg-[#141413] px-5 py-2 text-sm font-semibold text-white transition hover:bg-[#2B2B29] disabled:opacity-40"
            >
              {saving ? '保存中…' : isEditing ? '保存修改' : '创建动作'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
