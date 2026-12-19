import { useState, type ReactNode } from 'react';
import {
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Eye,
  EyeOff,
  FileText,
  Film,
  Flame,
  ListPlus,
  Pencil,
  Play,
  Trash2,
  X,
} from 'lucide-react';
import type { Drill } from '../types';
import { TAG_LABELS } from '../types';
import { formatShortDate, getVideoPlatformLabel, isPdfUrl } from '../lib/parsers';
import { getDrillThumbnail } from '../lib/drillThumbnails';
import { useEscapeKey } from '../lib/useEscapeKey';

interface DrillDetailPanelProps {
  drill: Drill;
  onToggleFocus: (drill: Drill) => void;
  onAddToRoutine?: (drill: Drill) => void;
  onEdit?: (drill: Drill) => void;
  onDelete?: (drill: Drill) => void;
  onClose?: () => void;
  compactHeader?: boolean;
}

function renderHighlightedQuestion(text: string): ReactNode {
  const parts = text.split(/(\[\]|【】|\[[^\]]{0,12}\]|【[^】]{0,12}】)/g);
  return parts.map((part, idx) => {
    if (/^(\[\]|【】|\[[^\]]{0,12}\]|【[^】]{0,12}】)$/.test(part)) {
      return (
        <span
          key={idx}
          className="mx-0.5 inline-flex items-center rounded bg-[#F7EAE0] px-1.5 py-0.5 font-mono text-[0.84em] font-semibold text-[#A9571F]"
        >
          {part}
        </span>
      );
    }
    return <span key={idx}>{part}</span>;
  });
}

function renderInlineBold(text: string): ReactNode {
  const parts = text.split(/(\*\*[^*]+\*\*)/g);
  return parts.map((part, idx) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return (
        <strong key={idx} className="font-semibold text-[#141413]">
          {part.slice(2, -2)}
        </strong>
      );
    }
    return <span key={idx}>{part}</span>;
  });
}

function FormattedNotes({ notes }: { notes: string }) {
  const lines = notes.split('\n');
  return (
    <div className="space-y-1.5 text-[14.5px] leading-[1.7] text-[#2A2926]">
      {lines.map((rawLine, idx) => {
        const line = rawLine.trimEnd();
        const trimmed = line.trim();
        if (!trimmed) return <div key={idx} className="h-1.5" />;

        if (trimmed === '---') {
          return <hr key={idx} className="my-3 border-[#E5E2D9]" />;
        }
        if (trimmed.startsWith('### ')) {
          return (
            <h4
              key={idx}
              className="pt-2.5 text-[14px] font-bold tracking-tight text-[#141413]"
            >
              {renderInlineBold(trimmed.slice(4))}
            </h4>
          );
        }
        if (trimmed.startsWith('## ')) {
          return (
            <h3
              key={idx}
              className="pt-3 text-[15px] font-bold tracking-tight text-[#141413]"
            >
              {renderInlineBold(trimmed.slice(3))}
            </h3>
          );
        }
        if (trimmed.startsWith('# ')) {
          return (
            <h3
              key={idx}
              className="pt-3 text-[15.5px] font-bold tracking-tight text-[#141413]"
            >
              {renderInlineBold(trimmed.slice(2))}
            </h3>
          );
        }

        const bulletMatch = line.match(/^(\s*)[-*•]\s+(.*)$/);
        if (bulletMatch) {
          const indent = bulletMatch[1].length >= 2;
          return (
            <div
              key={idx}
              className={`flex items-start gap-2.5 ${indent ? 'pl-5' : 'pl-0.5'}`}
            >
              <span
                className={`mt-[9px] shrink-0 rounded-full ${
                  indent
                    ? 'h-1 w-1 bg-[#8C8A83]'
                    : 'h-1.5 w-1.5 bg-[#C86D2D]'
                }`}
              />
              <span className="min-w-0 flex-1">
                {renderInlineBold(bulletMatch[2])}
              </span>
            </div>
          );
        }

        return (
          <p key={idx} className="whitespace-pre-wrap break-words">
            {renderInlineBold(trimmed)}
          </p>
        );
      })}
    </div>
  );
}

export function DrillDetailPanel({
  drill,
  onToggleFocus,
  onAddToRoutine,
  onEdit,
  onDelete,
  onClose,
  compactHeader = false,
}: DrillDetailPanelProps) {
  const [revealedIds, setRevealedIds] = useState<Set<string>>(() => new Set());
  const [lightboxUrl, setLightboxUrl] = useState<string | null>(null);

  useEscapeKey(() => setLightboxUrl(null), Boolean(lightboxUrl), {
    capture: true,
  });

  const thumbUrl = getDrillThumbnail(drill);

  const allRevealed =
    drill.recallCards.length > 0 &&
    drill.recallCards.every((c) => revealedIds.has(c.id));

  const toggleCard = (id: string) => {
    setRevealedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleAllCards = () => {
    if (allRevealed) {
      setRevealedIds(new Set());
    } else {
      setRevealedIds(new Set(drill.recallCards.map((c) => c.id)));
    }
  };

  return (
    <div className={onClose ? 'flex h-full min-h-0 flex-col' : 'flex flex-col'}>
      {/* Pinned Top Close Bar when rendered inside a sheet/drawer so X NEVER disappears on scroll */}
      {onClose && (
        <div className="z-20 flex shrink-0 items-center justify-between gap-3 border-b border-[#E5E2D9] bg-white/95 px-5 py-3 backdrop-blur-md">
          <div className="flex min-w-0 items-center gap-2">
            {drill.isFocus && (
              <span className="inline-flex shrink-0 items-center gap-0.5 rounded-full bg-[#C86D2D] px-2 py-0.5 text-[10px] font-bold text-white">
                <Flame className="h-2.5 w-2.5" />
                FOCUS
              </span>
            )}
            <span className="truncate text-sm font-bold text-[#141413]">
              {drill.title}
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭详情"
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-[#E5E2D9] bg-[#F6F5F1] text-[#141413] transition hover:bg-[#EFECE5]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Scrollable Inner Content */}
      <div
        className={
          onClose
            ? 'court-scroll min-h-0 flex-1 overflow-y-auto overscroll-contain safe-pb'
            : ''
        }
      >
        {/* Header with visual illustration anchor */}
        <div
          className={`border-b border-[#E5E2D9] ${
            compactHeader ? 'px-5 py-4' : 'px-6 py-5'
          }`}
        >
          <div className="flex items-start gap-4">
            <button
              type="button"
              onClick={() => setLightboxUrl(thumbUrl)}
              title="点击查看大图"
              className="h-20 w-20 shrink-0 overflow-hidden rounded-2xl border border-[#E5E2D9] bg-[#F6F5F1] transition hover:border-[#C86D2D]/50 sm:h-24 sm:w-24"
            >
              <img
                src={thumbUrl}
                alt={drill.title}
                className="h-full w-full object-contain"
              />
            </button>

            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-1.5">
                {drill.isFocus && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-[#C86D2D] px-2.5 py-0.5 text-[11px] font-semibold tracking-wide text-white">
                    <Flame className="h-3 w-3" />
                    FOCUS
                  </span>
                )}
                {drill.tags.map((tag) => (
                  <span
                    key={tag}
                    className="rounded-full bg-[#EFECE5] px-2.5 py-0.5 text-[11.5px] font-medium text-[#4A4945]"
                  >
                    {TAG_LABELS[tag]}
                  </span>
                ))}
                {drill.updatedAt && (
                  <span className="ml-0.5 font-mono text-[11px] text-[#8C8A83]">
                    {formatShortDate(drill.updatedAt)}
                  </span>
                )}
              </div>

              <h2 className="mt-1.5 text-[20px] font-bold leading-snug tracking-tight text-[#141413] sm:text-[22px]">
                {drill.title}
              </h2>

              {/* Action Toolbar */}
              <div className="mt-3 flex flex-wrap items-center gap-1.5">
                {onAddToRoutine && (
                  <button
                    type="button"
                    onClick={() => onAddToRoutine(drill)}
                    className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[#141413] px-3 text-xs font-semibold text-white transition hover:bg-[#2C2C2A]"
                  >
                    <ListPlus className="h-3.5 w-3.5 text-[#E8A26F]" />
                    <span>加入课表</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => onToggleFocus(drill)}
                  title={drill.isFocus ? '取消 FOCUS 重点' : '设为 FOCUS 重点'}
                  className={`inline-flex h-8 items-center gap-1 rounded-lg border px-2.5 text-xs font-semibold transition ${
                    drill.isFocus
                      ? 'border-[#C86D2D]/30 bg-[#F7EAE0] text-[#A9571F]'
                      : 'border-[#E5E2D9] bg-white text-[#5E5D59] hover:border-[#141413]/30 hover:text-[#141413]'
                  }`}
                >
                  <Flame className="h-3.5 w-3.5" />
                  <span>{drill.isFocus ? '已聚焦' : '设重点'}</span>
                </button>

                {onEdit && (
                  <button
                    type="button"
                    onClick={() => onEdit(drill)}
                    aria-label="编辑动作"
                    className="inline-flex h-8 items-center gap-1 rounded-lg border border-[#E5E2D9] bg-white px-2.5 text-xs font-semibold text-[#5E5D59] transition hover:border-[#141413]/30 hover:text-[#141413]"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                    <span className="hidden sm:inline">编辑</span>
                  </button>
                )}

                {onDelete && (
                  <button
                    type="button"
                    onClick={() => onDelete(drill)}
                    aria-label="删除动作"
                    className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[#E5E2D9] bg-white text-[#5E5D59] transition hover:border-red-300 hover:bg-red-50 hover:text-red-600"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Body */}
        <div className="space-y-6 px-5 py-5 sm:px-6 sm:py-6">
          {/* Recall Cards */}
          {drill.recallCards.length > 0 && (
            <section>
              <div className="mb-3 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-bold uppercase tracking-wider text-[#5E5D59]">
                    自测问答 · 易错点
                  </span>
                  <span className="rounded-full bg-[#EFECE5] px-2 py-0.5 font-mono text-[11px] font-medium text-[#5E5D59]">
                    {drill.recallCards.length}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={toggleAllCards}
                  className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-[#C86D2D] transition hover:bg-[#F7EAE0]"
                >
                  {allRevealed ? (
                    <>
                      <EyeOff className="h-3.5 w-3.5" />
                      全部收起
                    </>
                  ) : (
                    <>
                      <Eye className="h-3.5 w-3.5" />
                      全部展开
                    </>
                  )}
                </button>
              </div>

              <div className="space-y-2">
                {drill.recallCards.map((card) => {
                  const isOpen = revealedIds.has(card.id);
                  return (
                    <div
                      key={card.id}
                      className={`overflow-hidden rounded-xl border transition ${
                        isOpen
                          ? 'border-[#C86D2D]/35 bg-[#FCFBF8]'
                          : 'border-[#E5E2D9] bg-white hover:border-[#D2CEC3]'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => toggleCard(card.id)}
                        className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left"
                      >
                        <span className="text-[14px] font-semibold leading-snug text-[#141413]">
                          {renderHighlightedQuestion(card.question)}
                        </span>
                        <span className="shrink-0 text-[#8C8A83]">
                          {isOpen ? (
                            <ChevronUp className="h-4 w-4 text-[#C86D2D]" />
                          ) : (
                            <ChevronDown className="h-4 w-4" />
                          )}
                        </span>
                      </button>
                      {isOpen && (
                        <div className="border-t border-[#ECE9E1] bg-white/80 px-4 py-3 text-[14px] leading-relaxed text-[#2A2926]">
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

          {/* Core Notes */}
          {drill.notes.trim().length > 0 && (
            <section>
              <h3 className="mb-2.5 text-xs font-bold uppercase tracking-wider text-[#5E5D59]">
                核心要点与笔记
              </h3>
              <div className="rounded-xl border border-[#E5E2D9] bg-[#FCFBF8] px-4 py-4">
                <FormattedNotes notes={drill.notes} />
              </div>
            </section>
          )}

          {/* Video & PDF Reference Links */}
          {drill.videoLinks.length > 0 && (
            <section>
              <h3 className="mb-2.5 text-xs font-bold uppercase tracking-wider text-[#5E5D59]">
                {drill.videoLinks.some((v) => isPdfUrl(v.url))
                  ? '参考资料（PDF / 视频外链）'
                  : '动作视频参考（外链）'}
              </h3>
              <div className="space-y-2">
                {drill.videoLinks.map((vid) => {
                  const pdf = isPdfUrl(vid.url);
                  return (
                    <a
                      key={vid.id}
                      href={vid.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="group flex items-center justify-between gap-3 rounded-xl border border-[#E5E2D9] bg-white px-4 py-3 transition hover:border-[#C86D2D]/45 hover:bg-[#FCFBF8]"
                    >
                      <div className="flex min-w-0 items-center gap-3">
                        <span
                          className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg transition ${
                            pdf
                              ? 'bg-[#141413] text-[#F6F5F1] group-hover:bg-[#C86D2D] group-hover:text-white'
                              : 'bg-[#F7EAE0] text-[#C86D2D] group-hover:bg-[#C86D2D] group-hover:text-white'
                          }`}
                        >
                          {pdf ? (
                            <FileText className="h-4 w-4" />
                          ) : (
                            <Play className="h-4 w-4 fill-current" />
                          )}
                        </span>
                        <div className="min-w-0">
                          <div className="truncate text-[14px] font-semibold text-[#141413]">
                            {vid.title || vid.url}
                          </div>
                          <div className="mt-0.5 flex items-center gap-2 text-xs text-[#8C8A83]">
                            <span className="font-medium text-[#5E5D59]">
                              {getVideoPlatformLabel(vid.url)}
                            </span>
                            {pdf && (
                              <span className="rounded bg-[#F7EAE0] px-1.5 py-0.5 text-[10.5px] font-semibold text-[#A9571F]">
                                直接阅读
                              </span>
                            )}
                            {vid.timestamp && (
                              <span className="rounded bg-[#EFECE5] px-1.5 py-0.5 font-mono text-[11px] text-[#141413]">
                                @{vid.timestamp}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                      <ExternalLink className="h-4 w-4 shrink-0 text-[#8C8A83] transition group-hover:text-[#C86D2D]" />
                    </a>
                  );
                })}
              </div>
            </section>
          )}

          {/* User-uploaded Images */}
          {drill.images.length > 0 && (
            <section>
              <h3 className="mb-2.5 text-xs font-bold uppercase tracking-wider text-[#5E5D59]">
                自定义图解
              </h3>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {drill.images.map((img) => (
                  <button
                    key={img.id}
                    type="button"
                    onClick={() => setLightboxUrl(img.dataUrl)}
                    className="group overflow-hidden rounded-xl border border-[#E5E2D9] bg-white text-left transition hover:border-[#C86D2D]/40"
                  >
                    <img
                      src={img.dataUrl}
                      alt={img.caption || drill.title}
                      className="h-44 w-full object-cover transition duration-300 group-hover:scale-[1.02]"
                    />
                    {img.caption && (
                      <div className="px-3 py-2 text-xs text-[#5E5D59]">
                        {img.caption}
                      </div>
                    )}
                  </button>
                ))}
              </div>
            </section>
          )}

          {/* Notion original media pointer */}
          {drill.notionUrl && (
            <section className="rounded-xl border border-[#E5E2D9] bg-[#F6F5F1] px-4 py-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs text-[#5E5D59]">
                  <Film className="h-4 w-4 shrink-0 text-[#8C8A83]" />
                  <span>
                    {drill.hasNotionMedia
                      ? '原 Notion 页面含本地视频或图解附件，可直达回看或补充外链'
                      : '来源：Notion Basketball Training'}
                  </span>
                </div>
                <a
                  href={drill.notionUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-xs font-semibold text-[#141413] underline decoration-[#C86D2D]/60 underline-offset-4 hover:text-[#C86D2D]"
                >
                  打开原 Notion 页
                  <ExternalLink className="h-3 w-3" />
                </a>
              </div>
            </section>
          )}

          {/* Empty state */}
          {drill.recallCards.length === 0 &&
            !drill.notes.trim() &&
            drill.videoLinks.length === 0 &&
            drill.images.length === 0 && (
              <div className="rounded-xl border border-dashed border-[#D8D4C9] px-5 py-8 text-center">
                <p className="text-sm text-[#5E5D59]">
                  这条动作暂时还没有文字笔记或外链。
                </p>
                {onEdit && (
                  <button
                    type="button"
                    onClick={() => onEdit(drill)}
                    className="mt-3 inline-flex items-center gap-1.5 rounded-lg bg-[#141413] px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-[#2C2C2A]"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                    补充要点 / 视频链接
                  </button>
                )}
              </div>
            )}
        </div>
      </div>

      {/* Lightbox */}
      {lightboxUrl && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-xs"
          onClick={() => setLightboxUrl(null)}
        >
          <button
            type="button"
            aria-label="关闭大图"
            onClick={() => setLightboxUrl(null)}
            className="absolute right-4 top-4 flex h-10 w-10 items-center justify-center rounded-full bg-white/15 text-white hover:bg-white/25"
          >
            <X className="h-5 w-5" />
          </button>
          <img
            src={lightboxUrl}
            alt="放大图解"
            className="max-h-[88dvh] max-w-[94vw] rounded-2xl bg-[#F6F5F1] object-contain shadow-2xl"
          />
        </div>
      )}
    </div>
  );
}
