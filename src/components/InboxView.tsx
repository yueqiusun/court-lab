import { useMemo, useState, type FormEvent, type ReactNode } from 'react';
import {
  ArrowRight,
  Check,
  ChevronRight,
  ExternalLink,
  Eye,
  EyeOff,
  FolderPlus,
  Pencil,
  Plus,
  Search,
  Send,
  Sparkles,
  X,
} from 'lucide-react';
import type { Drill, InboxNote } from '../types';
import { getVideoPlatformLabel } from '../lib/parsers';

interface InboxViewProps {
  scratchpad: InboxNote | null;
  needsScratchpadMigration?: boolean;
  migratingScratchpad?: boolean;
  onMigrateScratchpad?: () => Promise<void> | void;
  drills: Drill[];
  onSaveScratchpadContent: (content: string) => Promise<void> | void;
  onPromoteSnippetToNewDrill: (title: string, body: string) => void;
  onAppendSnippetToDrill: (
    title: string,
    body: string,
    drill: Drill,
    mode: 'notes' | 'recall',
    question?: string
  ) => Promise<void> | void;
}

type BlockNode =
  | {
      type: 'toggle';
      id: string;
      title: string;
      children: BlockNode[];
      rawBody: string;
    }
  | {
      type: 'heading';
      id: string;
      text: string;
    }
  | {
      type: 'bullet';
      id: string;
      text: string;
    }
  | {
      type: 'line';
      id: string;
      text: string;
    };

function getIndent(line: string): number {
  let count = 0;
  for (let i = 0; i < line.length; i++) {
    if (line[i] === ' ') count += 1;
    else if (line[i] === '\t') count += 2;
    else break;
  }
  return count;
}

function collectRawText(nodes: BlockNode[]): string {
  const out: string[] = [];
  for (const n of nodes) {
    if (n.type === 'toggle') {
      out.push(n.title);
      if (n.rawBody) out.push(n.rawBody);
    } else {
      out.push(n.text);
    }
  }
  return out.join('\n');
}

/**
 * Parses Notion-style toggle blocks from plain text:
 *   > Toggle Title
 *     Indented child line
 *     > Nested Toggle
 *       Deeper child
 */
function parseToggleBlocks(content: string): BlockNode[] {
  const lines = content.split('\n');
  let cursor = 0;
  let seq = 0;

  function parseRange(minIndent: number): BlockNode[] {
    const nodes: BlockNode[] = [];
    while (cursor < lines.length) {
      const raw = lines[cursor];
      if (!raw.trim()) {
        cursor++;
        continue;
      }
      const indent = getIndent(raw);
      if (indent < minIndent) break;

      const trimmed = raw.trim();
      const id = `blk-${++seq}`;

      if (trimmed.startsWith('> ')) {
        const title = trimmed.slice(2).trim();
        cursor++;
        const children = parseRange(indent + 1);
        nodes.push({
          type: 'toggle',
          id,
          title: title || '未命名折叠块',
          children,
          rawBody: collectRawText(children),
        });
      } else if (trimmed.startsWith('## ') || trimmed.startsWith('# ')) {
        cursor++;
        nodes.push({
          type: 'heading',
          id,
          text: trimmed.replace(/^#+\s+/, ''),
        });
      } else if (/^[-*•]\s+/.test(trimmed)) {
        cursor++;
        nodes.push({
          type: 'bullet',
          id,
          text: trimmed.replace(/^[-*•]\s+/, ''),
        });
      } else {
        cursor++;
        nodes.push({
          type: 'line',
          id,
          text: trimmed,
        });
      }
    }
    return nodes;
  }

  return parseRange(0);
}

function collectAllToggleIds(nodes: BlockNode[]): string[] {
  const ids: string[] = [];
  for (const n of nodes) {
    if (n.type === 'toggle') {
      ids.push(n.id);
      ids.push(...collectAllToggleIds(n.children));
    }
  }
  return ids;
}

function filterTree(nodes: BlockNode[], query: string): BlockNode[] {
  if (!query) return nodes;
  const q = query.toLowerCase();
  const result: BlockNode[] = [];
  for (const n of nodes) {
    if (n.type === 'toggle') {
      const titleMatch = n.title.toLowerCase().includes(q);
      const filteredChildren = filterTree(n.children, query);
      if (titleMatch) {
        result.push(n);
      } else if (filteredChildren.length > 0) {
        result.push({ ...n, children: filteredChildren });
      }
    } else if (n.text.toLowerCase().includes(q)) {
      result.push(n);
    }
  }
  return result;
}

function renderRichInline(text: string): ReactNode {
  const parts = text.split(
    /(https?:\/\/[^\s\]）)]+|\[\]|【】|\[[^\]]{0,12}\]|【[^】]{0,12}】|\*\*[^*]+\*\*)/g
  );
  return parts.map((part, idx) => {
    if (/^https?:\/\/\S+$/.test(part)) {
      const cleanUrl = part.replace(/[.,;!?]+$/, '');
      return (
        <a
          key={idx}
          href={cleanUrl}
          target="_blank"
          rel="noopener noreferrer"
          onClick={(e) => e.stopPropagation()}
          className="mx-0.5 inline-flex items-center gap-0.5 rounded bg-[#F7EAE0] px-1.5 py-0.5 text-[11.5px] font-semibold text-[#A9571F] hover:bg-[#C86D2D] hover:text-white"
        >
          <span>{getVideoPlatformLabel(cleanUrl)}</span>
          <ExternalLink className="h-2.5 w-2.5" />
        </a>
      );
    }
    if (/^(\[\]|【】|\[[^\]]{0,12}\]|【[^】]{0,12}】)$/.test(part)) {
      return (
        <span
          key={idx}
          className="mx-0.5 inline-flex items-center rounded bg-[#F7EAE0] px-1.5 py-0.5 font-mono text-[0.82em] font-semibold text-[#A9571F]"
        >
          {part === '[]' || part === '【】' ? '___' : part}
        </span>
      );
    }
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

export function InboxView({
  scratchpad,
  needsScratchpadMigration = false,
  migratingScratchpad = false,
  onMigrateScratchpad,
  drills,
  onSaveScratchpadContent,
  onPromoteSnippetToNewDrill,
  onAppendSnippetToDrill,
}: InboxViewProps) {
  const content = scratchpad?.content ?? '';

  // Quick-append bar state
  const [composeMode, setComposeMode] = useState<'line' | 'toggle'>('line');
  const [quickLine, setQuickLine] = useState('');
  const [toggleTitle, setToggleTitle] = useState('');
  const [toggleBody, setToggleBody] = useState('');
  const [savingAppend, setSavingAppend] = useState(false);

  // Reading / Collapse / Full-edit state
  const [isEditingFull, setIsEditingFull] = useState(false);
  const [fullDraft, setFullDraft] = useState('');
  const [savingFull, setSavingFull] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [openIds, setOpenIds] = useState<Set<string>>(() => new Set());

  // Triage snippet into existing drill modal
  const [triageSnippet, setTriageSnippet] = useState<{
    title: string;
    body: string;
  } | null>(null);
  const [selectedDrillId, setSelectedDrillId] = useState('');
  const [appendMode, setAppendMode] = useState<'notes' | 'recall'>('notes');
  const [recallQuestion, setRecallQuestion] = useState('');
  const [drillFilter, setDrillFilter] = useState('');

  const parsedTree = useMemo(() => parseToggleBlocks(content), [content]);
  const allToggleIds = useMemo(
    () => collectAllToggleIds(parsedTree),
    [parsedTree]
  );
  const filteredTree = useMemo(
    () => filterTree(parsedTree, searchQuery.trim()),
    [parsedTree, searchQuery]
  );

  const allExpanded =
    allToggleIds.length > 0 && allToggleIds.every((id) => openIds.has(id));

  const toggleNode = (id: string) => {
    setOpenIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleAll = () => {
    if (allExpanded) {
      setOpenIds(new Set());
    } else {
      setOpenIds(new Set(allToggleIds));
    }
  };

  const handleQuickAdd = async (e: FormEvent) => {
    e.preventDefault();
    let insertion = '';
    if (composeMode === 'line') {
      const trimmed = quickLine.trim();
      if (!trimmed) return;
      insertion = trimmed;
    } else {
      const t = toggleTitle.trim();
      const b = toggleBody.trim();
      if (!t) return;
      if (b) {
        const indented = b
          .split('\n')
          .map((l) => `  ${l.trimEnd()}`)
          .join('\n');
        insertion = `> ${t}\n${indented}`;
      } else {
        insertion = `> ${t}`;
      }
    }

    setSavingAppend(true);
    try {
      const nextContent = content.trim()
        ? `${insertion}\n${content.trim()}`
        : insertion;
      await onSaveScratchpadContent(nextContent);
      setQuickLine('');
      setToggleTitle('');
      setToggleBody('');
    } finally {
      setSavingAppend(false);
    }
  };

  const enterFullEdit = () => {
    setFullDraft(content);
    setIsEditingFull(true);
  };

  const handleSaveFullEdit = async () => {
    setSavingFull(true);
    try {
      await onSaveScratchpadContent(fullDraft.trim() || '（随手记）');
      setIsEditingFull(false);
    } finally {
      setSavingFull(false);
    }
  };

  const openTriageModal = (title: string, body: string) => {
    setTriageSnippet({ title, body });
    setAppendMode('recall');
    setRecallQuestion(title);
    setDrillFilter('');
    setSelectedDrillId(drills[0]?.id ?? '');
  };

  const filteredDrills = useMemo(() => {
    const q = drillFilter.trim().toLowerCase();
    if (!q) return drills;
    return drills.filter(
      (d) =>
        d.title.toLowerCase().includes(q) ||
        d.tags.some((t) => t.toLowerCase().includes(q))
    );
  }, [drills, drillFilter]);

  const handleConfirmAppend = async () => {
    if (!triageSnippet || !selectedDrillId) return;
    const drill = drills.find((d) => d.id === selectedDrillId);
    if (!drill) return;
    if (appendMode === 'recall' && !recallQuestion.trim()) return;
    await onAppendSnippetToDrill(
      triageSnippet.title,
      triageSnippet.body,
      drill,
      appendMode,
      recallQuestion.trim()
    );
    setTriageSnippet(null);
  };

  const renderNodes = (nodes: BlockNode[], depth = 0): ReactNode => {
    return nodes.map((node) => {
      if (node.type === 'toggle') {
        const isOpen = searchQuery.trim().length > 0 || openIds.has(node.id);
        return (
          <div
            key={node.id}
            className={`${depth === 0 ? 'my-1' : 'my-0.5'}`}
          >
            <div className="group flex items-start gap-1 rounded-lg py-1 pr-1 transition hover:bg-[#F6F5F1]">
              <button
                type="button"
                onClick={() => toggleNode(node.id)}
                className="flex min-w-0 flex-1 items-start gap-1.5 px-1.5 text-left"
              >
                <ChevronRight
                  className={`mt-[4px] h-4 w-4 shrink-0 text-[#C86D2D] transition-transform duration-150 ${
                    isOpen ? 'rotate-90' : ''
                  }`}
                />
                <span className="text-[14.5px] font-semibold leading-relaxed text-[#141413]">
                  {renderRichInline(node.title)}
                </span>
              </button>

              {depth === 0 && drills.length > 0 && (
                <div className="flex shrink-0 items-center gap-1 opacity-100 sm:opacity-0 sm:transition sm:group-hover:opacity-100">
                  <button
                    type="button"
                    title="归入已有动作"
                    onClick={() =>
                      openTriageModal(node.title, node.rawBody || node.title)
                    }
                    className="inline-flex h-6 items-center gap-0.5 rounded-md border border-[#E5E2D9] bg-white px-1.5 text-[10.5px] font-semibold text-[#5E5D59] hover:border-[#C86D2D] hover:text-[#A9571F]"
                  >
                    <FolderPlus className="h-3 w-3" />
                    <span className="hidden sm:inline">归类</span>
                  </button>
                  <button
                    type="button"
                    title="转为新动作"
                    onClick={() =>
                      onPromoteSnippetToNewDrill(
                        node.title,
                        node.rawBody || node.title
                      )
                    }
                    className="inline-flex h-6 w-6 items-center justify-center rounded-md border border-[#E5E2D9] bg-white text-[#5E5D59] hover:border-[#141413] hover:text-[#141413]"
                  >
                    <Plus className="h-3 w-3" />
                  </button>
                </div>
              )}
            </div>

            {isOpen && node.children.length > 0 && (
              <div className="ml-3.5 border-l-2 border-[#ECE9E1] pl-3 pt-0.5 pb-1">
                {renderNodes(node.children, depth + 1)}
              </div>
            )}
          </div>
        );
      }

      if (node.type === 'heading') {
        return (
          <h3
            key={node.id}
            className="mt-4 mb-1.5 border-b border-[#EFECE5] pb-1 text-[15px] font-bold tracking-tight text-[#141413]"
          >
            {renderRichInline(node.text)}
          </h3>
        );
      }

      if (node.type === 'bullet') {
        return (
          <div
            key={node.id}
            className="flex items-start gap-2.5 py-0.5 pl-1.5 text-[14px] leading-relaxed text-[#2A2926]"
          >
            <span className="mt-[9px] h-1.5 w-1.5 shrink-0 rounded-full bg-[#C86D2D]" />
            <span className="min-w-0 flex-1">
              {renderRichInline(node.text)}
            </span>
          </div>
        );
      }

      return (
        <p
          key={node.id}
          className="py-0.5 pl-1.5 text-[14px] leading-[1.7] text-[#2A2926]"
        >
          {renderRichInline(node.text)}
        </p>
      );
    });
  };

  return (
    <div className="mx-auto w-full max-w-3xl px-4 pb-24 pt-5 sm:px-6 md:pb-12">
      {/* One-time Cloud Migration Banner (disappears permanently once consolidated) */}
      {onMigrateScratchpad && needsScratchpadMigration && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#C86D2D]/30 bg-[#FBF4EE] px-4 py-3">
          <div className="flex items-center gap-2.5 text-xs text-[#5E5D59]">
            <Sparkles className="h-4 w-4 shrink-0 text-[#C86D2D]" />
            <span>
              点击一次将 Notion「篮球训练」笔记整合为单块可折叠随手记（已移除「下次和咸鱼练」，之后无需再导）。
            </span>
          </div>
          <button
            type="button"
            onClick={onMigrateScratchpad}
            disabled={migratingScratchpad}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-[#C86D2D] px-3.5 py-1.5 text-xs font-semibold text-white transition hover:bg-[#A9571F] disabled:opacity-50"
          >
            <Sparkles className="h-3.5 w-3.5" />
            {migratingScratchpad ? '整理同步中…' : '一键整理为单块随手记'}
          </button>
        </div>
      )}

      {/* Quick Append Bar (adds directly to top of the single block) */}
      <form
        onSubmit={handleQuickAdd}
        className="mb-5 overflow-hidden rounded-2xl border border-[#E5E2D9] bg-white shadow-xs"
      >
        <div className="p-4">
          <div className="mb-2.5 flex items-center justify-between gap-2">
            <div className="inline-flex rounded-lg bg-[#EFECE5] p-0.5">
              <button
                type="button"
                onClick={() => setComposeMode('line')}
                className={`rounded-md px-2.5 py-1 text-xs font-semibold transition ${
                  composeMode === 'line'
                    ? 'bg-white text-[#141413] shadow-2xs'
                    : 'text-[#5E5D59]'
                }`}
              >
                随手记一句
              </button>
              <button
                type="button"
                onClick={() => setComposeMode('toggle')}
                className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-semibold transition ${
                  composeMode === 'toggle'
                    ? 'bg-white text-[#141413] shadow-2xs'
                    : 'text-[#5E5D59]'
                }`}
              >
                <ChevronRight className="h-3.5 w-3.5 text-[#C86D2D]" />
                新建折叠块
              </button>
            </div>
            <span className="hidden text-[11px] text-[#8C8A83] sm:inline">
              直接追加到下方总本顶部
            </span>
          </div>

          {composeMode === 'line' ? (
            <div className="flex flex-col gap-2 sm:flex-row">
              <input
                type="text"
                value={quickLine}
                onChange={(e) => setQuickLine(e.target.value)}
                placeholder="打完球随手记一句、贴视频链接…"
                className="h-10 flex-1 rounded-xl border border-[#EFECE5] bg-[#FAF9F6] px-3.5 text-sm text-[#141413] outline-none placeholder:text-[#8C8A83] focus:border-[#C86D2D] focus:bg-white"
              />
              <button
                type="submit"
                disabled={savingAppend || !quickLine.trim()}
                className="inline-flex h-10 shrink-0 items-center justify-center gap-1.5 rounded-xl bg-[#C86D2D] px-4 text-xs font-bold text-white transition hover:bg-[#A9571F] disabled:opacity-40"
              >
                <Send className="h-3.5 w-3.5" />
                {savingAppend ? '写入中…' : '记一笔'}
              </button>
            </div>
          ) : (
            <div className="space-y-2">
              <input
                type="text"
                value={toggleTitle}
                onChange={(e) => setToggleTitle(e.target.value)}
                placeholder="折叠标题（如：抢篮板时手不要 []）"
                className="h-10 w-full rounded-xl border border-[#EFECE5] bg-[#FAF9F6] px-3.5 text-sm font-medium text-[#141413] outline-none placeholder:text-[#8C8A83] focus:border-[#C86D2D] focus:bg-white"
              />
              <textarea
                rows={2}
                value={toggleBody}
                onChange={(e) => setToggleBody(e.target.value)}
                placeholder="展开后显示的内容（支持多行）"
                className="w-full resize-none rounded-xl border border-[#EFECE5] bg-[#FAF9F6] px-3.5 py-2.5 text-sm text-[#141413] outline-none placeholder:text-[#8C8A83] focus:border-[#C86D2D] focus:bg-white"
              />
              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={savingAppend || !toggleTitle.trim()}
                  className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-[#C86D2D] px-4 text-xs font-bold text-white transition hover:bg-[#A9571F] disabled:opacity-40"
                >
                  <Plus className="h-3.5 w-3.5" />
                  {savingAppend ? '插入中…' : '插入折叠块'}
                </button>
              </div>
            </div>
          )}
        </div>
      </form>

      {/* ONE Unified Single-Block Collapsible Scratchpad */}
      <section className="overflow-hidden rounded-2xl border border-[#E5E2D9] bg-white shadow-xs">
        {/* Sticky Block Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E5E2D9] bg-[#FCFBF8] px-4 py-3 sm:px-5">
          <div className="flex items-center gap-2">
            <h2 className="text-sm font-bold text-[#141413]">随手记总本</h2>
            {allToggleIds.length > 0 && !isEditingFull && (
              <span className="rounded-full bg-[#EFECE5] px-2 py-0.5 font-mono text-[11px] font-medium text-[#5E5D59]">
                {allToggleIds.length} 折叠块
              </span>
            )}
          </div>

          {!isEditingFull ? (
            <div className="flex flex-wrap items-center gap-1.5">
              <div className="relative w-36 sm:w-44">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#8C8A83]" />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="搜本页…"
                  className="h-8 w-full rounded-lg border border-[#E5E2D9] bg-white pl-7 pr-6 text-xs text-[#141413] outline-none placeholder:text-[#8C8A83] focus:border-[#C86D2D]"
                />
                {searchQuery && (
                  <button
                    type="button"
                    aria-label="清空"
                    onClick={() => setSearchQuery('')}
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-[#8C8A83]"
                  >
                    <X className="h-3 w-3" />
                  </button>
                )}
              </div>

              {allToggleIds.length > 0 && (
                <button
                  type="button"
                  onClick={toggleAll}
                  className="inline-flex h-8 items-center gap-1 rounded-lg border border-[#E5E2D9] bg-white px-2.5 text-xs font-semibold text-[#5E5D59] transition hover:border-[#C86D2D]/40 hover:text-[#C86D2D]"
                >
                  {allExpanded ? (
                    <>
                      <EyeOff className="h-3.5 w-3.5" />
                      <span className="hidden sm:inline">全部收起</span>
                    </>
                  ) : (
                    <>
                      <Eye className="h-3.5 w-3.5" />
                      <span className="hidden sm:inline">全部展开</span>
                    </>
                  )}
                </button>
              )}

              <button
                type="button"
                onClick={enterFullEdit}
                className="inline-flex h-8 items-center gap-1 rounded-lg bg-[#141413] px-3 text-xs font-semibold text-white transition hover:bg-[#2B2B29]"
              >
                <Pencil className="h-3.5 w-3.5" />
                <span>编辑全文</span>
              </button>
            </div>
          ) : (
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setIsEditingFull(false)}
                className="h-8 rounded-lg border border-[#E5E2D9] bg-white px-3 text-xs font-semibold text-[#5E5D59] hover:bg-[#F6F5F1]"
              >
                取消
              </button>
              <button
                type="button"
                onClick={handleSaveFullEdit}
                disabled={savingFull}
                className="inline-flex h-8 items-center gap-1 rounded-lg bg-[#C86D2D] px-3.5 text-xs font-semibold text-white hover:bg-[#A9571F] disabled:opacity-50"
              >
                <Check className="h-3.5 w-3.5" />
                {savingFull ? '保存中…' : '保存全文'}
              </button>
            </div>
          )}
        </div>

        {/* Single Block Body */}
        {isEditingFull ? (
          <div className="p-4 sm:p-5">
            <p className="mb-2 text-[11.5px] text-[#8C8A83]">
              折叠语法：行首写 <code className="rounded bg-[#EFECE5] px-1 font-mono text-[#141413]">&gt; 标题</code>，下面缩进两格的内容会自动折叠（支持多层嵌套）。
            </p>
            <textarea
              rows={20}
              maxLength={40000}
              value={fullDraft}
              onChange={(e) => setFullDraft(e.target.value)}
              className="court-scroll w-full rounded-xl border border-[#E5E2D9] bg-[#FAF9F6] p-3.5 font-mono text-[13px] leading-relaxed text-[#141413] outline-none focus:border-[#C86D2D] focus:bg-white"
            />
          </div>
        ) : (
          <div className="px-4 py-4 sm:px-6 sm:py-5">
            {filteredTree.length === 0 ? (
              <div className="py-12 text-center text-sm text-[#8C8A83]">
                {searchQuery
                  ? '没有匹配该关键词的随手记内容。'
                  : '随手记总本还是空的，在上方随手记一笔吧。'}
              </div>
            ) : (
              <div className="space-y-0.5">{renderNodes(filteredTree, 0)}</div>
            )}
          </div>
        )}
      </section>

      {/* Append Toggle Snippet to Existing Drill Modal */}
      {triageSnippet && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-[#141413]/45 backdrop-blur-[2px] sm:items-center sm:p-4"
          onClick={() => setTriageSnippet(null)}
        >
          <div
            className="w-full max-w-md overflow-hidden rounded-t-2xl bg-white shadow-2xl sm:rounded-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-[#E5E2D9] px-5 py-4">
              <h3 className="text-sm font-bold text-[#141413]">
                归入已有动作
              </h3>
              <button
                type="button"
                onClick={() => setTriageSnippet(null)}
                className="flex h-8 w-8 items-center justify-center rounded-lg text-[#5E5D59] hover:bg-[#EFECE5]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-4 p-5 safe-pb">
              <div className="rounded-xl bg-[#F6F5F1] px-3.5 py-2.5 text-xs leading-relaxed text-[#5E5D59]">
                <div className="font-bold text-[#141413]">
                  {triageSnippet.title}
                </div>
                {triageSnippet.body !== triageSnippet.title && (
                  <div className="mt-1 line-clamp-3 whitespace-pre-wrap">
                    {triageSnippet.body}
                  </div>
                )}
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

              <div className="grid grid-cols-2 gap-2">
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
              </div>

              {appendMode === 'recall' && (
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-[#5E5D59]">
                    自测提问
                  </label>
                  <input
                    type="text"
                    value={recallQuestion}
                    maxLength={300}
                    onChange={(e) => setRecallQuestion(e.target.value)}
                    className="w-full rounded-xl border border-[#E5E2D9] px-3 py-2 text-xs text-[#141413] outline-none focus:border-[#C86D2D]"
                  />
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setTriageSnippet(null)}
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
                  确认归入动作库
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
