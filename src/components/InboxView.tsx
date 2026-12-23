import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import {
  ArrowRight,
  Check,
  ChevronRight,
  Code2,
  Eye,
  EyeOff,
  FolderPlus,
  Plus,
  Redo2,
  Search,
  Send,
  Sparkles,
  Trash2,
  Undo2,
  X,
} from 'lucide-react';
import { TAG_LABELS, type Drill, type DrillTag, type InboxNote } from '../types';
import { createId, inferTagFromHeading } from '../lib/parsers';
import { useEscapeKey } from '../lib/useEscapeKey';
import { useBodyScrollLock } from '../lib/useBodyScrollLock';

interface InboxViewProps {
  scratchpad: InboxNote | null;
  loading?: boolean;
  needsScratchpadMigration?: boolean;
  migratingScratchpad?: boolean;
  onMigrateScratchpad?: () => Promise<void> | void;
  drills: Drill[];
  onSaveScratchpadContent: (
    content: string,
    options?: { silent?: boolean }
  ) => Promise<void> | void;
  onPromoteSnippetToNewDrill: (
    title: string,
    body: string,
    suggestedTag?: DrillTag
  ) => void;
  onAppendSnippetToDrill: (
    title: string,
    body: string,
    drill: Drill,
    mode: 'notes' | 'recall',
    question?: string
  ) => Promise<void> | void;
}

type EditableNode =
  | {
      type: 'heading';
      id: string;
      text: string;
    }
  | {
      type: 'toggle';
      id: string;
      title: string;
      children: EditableNode[];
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

function parseToEditableTree(content: string): EditableNode[] {
  const lines = content.split('\n');
  let cursor = 0;
  let seq = 0;

  function parseRange(minIndent: number): EditableNode[] {
    const nodes: EditableNode[] = [];
    while (cursor < lines.length) {
      const raw = lines[cursor];
      if (!raw.trim()) {
        cursor++;
        continue;
      }
      const indent = getIndent(raw);
      if (indent < minIndent) break;

      const trimmed = raw.trim();
      const id = `n-${++seq}`;

      if (trimmed.startsWith('> ')) {
        const title = trimmed.slice(2).trim();
        cursor++;
        const children = parseRange(indent + 1);
        nodes.push({
          type: 'toggle',
          id,
          title,
          children,
        });
      } else if (indent === 0 && (trimmed.startsWith('## ') || trimmed.startsWith('# '))) {
        cursor++;
        nodes.push({
          type: 'heading',
          id,
          text: trimmed.replace(/^#+\s+/, ''),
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

function serializeTree(nodes: EditableNode[], indent = 0): string {
  const pad = '  '.repeat(indent);
  const out: string[] = [];

  for (let i = 0; i < nodes.length; i++) {
    const node = nodes[i];
    if (node.type === 'heading') {
      if (out.length > 0 && indent === 0) out.push('');
      const clean = node.text.replace(/\n+/g, ' ').trim();
      if (clean) out.push(`## ${clean}`);
    } else if (node.type === 'toggle') {
      const cleanTitle = node.title.replace(/\n+/g, ' ').trim();
      out.push(`${pad}> ${cleanTitle || '未命名折叠块'}`);
      if (node.children.length > 0) {
        const childStr = serializeTree(node.children, indent + 1);
        if (childStr) out.push(childStr);
      }
    } else {
      const lines = node.text.split('\n');
      for (const l of lines) {
        out.push(`${pad}${l}`);
      }
    }
  }
  return out.join('\n');
}

function collectRawBody(nodes: EditableNode[]): string {
  const out: string[] = [];
  for (const n of nodes) {
    if (n.type === 'toggle') {
      out.push(n.title);
      const inner = collectRawBody(n.children);
      if (inner) out.push(inner);
    } else {
      out.push(n.text);
    }
  }
  return out.join('\n');
}

function collectAllToggleIds(nodes: EditableNode[]): string[] {
  const ids: string[] = [];
  for (const n of nodes) {
    if (n.type === 'toggle') {
      ids.push(n.id);
      ids.push(...collectAllToggleIds(n.children));
    }
  }
  return ids;
}

function nodeMatchesQuery(node: EditableNode, q: string): boolean {
  if (!q) return true;
  if (node.type === 'toggle') {
    return (
      node.title.toLowerCase().includes(q) ||
      node.children.some((c) => nodeMatchesQuery(c, q))
    );
  }
  return node.text.toLowerCase().includes(q);
}

// Immutable tree mutation helpers
function updateNodeText(
  nodes: EditableNode[],
  targetId: string,
  value: string
): EditableNode[] {
  return nodes.map((n) => {
    if (n.id === targetId) {
      if (n.type === 'toggle') return { ...n, title: value };
      return { ...n, text: value };
    }
    if (n.type === 'toggle') {
      return { ...n, children: updateNodeText(n.children, targetId, value) };
    }
    return n;
  });
}

function deleteNodeById(
  nodes: EditableNode[],
  targetId: string
): EditableNode[] {
  const next: EditableNode[] = [];
  for (const n of nodes) {
    if (n.id === targetId) continue;
    if (n.type === 'toggle') {
      next.push({ ...n, children: deleteNodeById(n.children, targetId) });
    } else {
      next.push(n);
    }
  }
  return next;
}

function insertAfterNode(
  nodes: EditableNode[],
  targetId: string,
  newNode: EditableNode
): EditableNode[] {
  const next: EditableNode[] = [];
  for (const n of nodes) {
    if (n.id === targetId) {
      next.push(n, newNode);
    } else if (n.type === 'toggle') {
      next.push({
        ...n,
        children: insertAfterNode(n.children, targetId, newNode),
      });
    } else {
      next.push(n);
    }
  }
  return next;
}

function appendChildToToggle(
  nodes: EditableNode[],
  toggleId: string,
  newNode: EditableNode
): EditableNode[] {
  return nodes.map((n) => {
    if (n.type === 'toggle') {
      if (n.id === toggleId) {
        return { ...n, children: [...n.children, newNode] };
      }
      return {
        ...n,
        children: appendChildToToggle(n.children, toggleId, newNode),
      };
    }
    return n;
  });
}

/**
 * Seamless borderless auto-resizing textarea that looks identical to reading text
 * and lets users tap/click anywhere to edit directly without clicking an "Edit" button.
 */
function AutoGrowInput({
  value,
  onChange,
  onBlur,
  onKeyDown,
  placeholder,
  className,
  autoFocus = false,
}: {
  value: string;
  onChange: (val: string) => void;
  onBlur?: () => void;
  onKeyDown?: (e: KeyboardEvent<HTMLTextAreaElement>) => void;
  placeholder?: string;
  className?: string;
  autoFocus?: boolean;
}) {
  const ref = useRef<HTMLTextAreaElement | null>(null);

  const resize = useCallback(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight}px`;
  }, []);

  useEffect(() => {
    resize();
  }, [value, resize]);

  useEffect(() => {
    if (autoFocus && ref.current) {
      ref.current.focus();
      const len = ref.current.value.length;
      ref.current.setSelectionRange(len, len);
    }
  }, [autoFocus]);

  return (
    <textarea
      ref={ref}
      rows={1}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      onBlur={onBlur}
      onKeyDown={onKeyDown}
      placeholder={placeholder}
      className={`w-full resize-none overflow-hidden bg-transparent outline-none ${className ?? ''}`}
    />
  );
}

export function InboxView({
  scratchpad,
  loading = false,
  needsScratchpadMigration = false,
  migratingScratchpad = false,
  onMigrateScratchpad,
  drills,
  onSaveScratchpadContent,
  onPromoteSnippetToNewDrill,
  onAppendSnippetToDrill,
}: InboxViewProps) {
  const remoteContent = scratchpad?.content ?? '';

  const [nodes, setNodes] = useState<EditableNode[]>(() =>
    parseToEditableTree(remoteContent)
  );
  const [focusNodeId, setFocusNodeId] = useState<string | null>(null);
  // Child effects (AutoGrowInput focus) run before this parent effect, so the target
  // has already been focused; clear it so later remounts don't re-focus it.
  useEffect(() => {
    if (focusNodeId) setFocusNodeId(null);
  }, [focusNodeId]);
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved'>('idle');
  const lastSerializedRef = useRef<string>(remoteContent);
  const isDirtyRef = useRef<boolean>(false);
  const debounceTimerRef = useRef<number | null>(null);
  const onSaveRef = useRef(onSaveScratchpadContent);
  onSaveRef.current = onSaveScratchpadContent;

  // Undo / Redo history (keeps at least 30 steps; coalesces rapid typing on the same node)
  const MAX_HISTORY_STEPS = 30;
  const undoStackRef = useRef<string[]>([]);
  const redoStackRef = useRef<string[]>([]);
  const lastEditGroupRef = useRef<{ nodeId: string | null; at: number }>({
    nodeId: null,
    at: 0,
  });
  const [historyCounts, setHistoryCounts] = useState({ undo: 0, redo: 0 });

  // Sync incoming remote changes (e.g., from another device or initial cloud load)
  useEffect(() => {
    if (remoteContent !== lastSerializedRef.current) {
      lastSerializedRef.current = remoteContent;
      isDirtyRef.current = false;
      setNodes(parseToEditableTree(remoteContent));
    }
  }, [remoteContent]);

  const flushSave = useCallback(
    async (textToSave: string) => {
      if (debounceTimerRef.current) {
        window.clearTimeout(debounceTimerRef.current);
        debounceTimerRef.current = null;
      }
      isDirtyRef.current = false;
      const trimmed = textToSave.trim() || '（随手记）';
      lastSerializedRef.current = trimmed;
      setSaveState('saving');
      try {
        await onSaveScratchpadContent(trimmed, { silent: true });
        setSaveState('saved');
      } catch {
        setSaveState('idle');
      }
    },
    [onSaveScratchpadContent]
  );

  const flushIfDirty = useCallback(() => {
    if (!isDirtyRef.current) return;
    void flushSave(serializeTree(nodes));
  }, [flushSave, nodes]);

  const commitTree = useCallback(
    (
      nextNodes: EditableNode[],
      immediate = false,
      options?: { editNodeId?: string; skipHistory?: boolean }
    ) => {
      setNodes(nextNodes);
      const prevSerialized = lastSerializedRef.current;
      const serialized = serializeTree(nextNodes).trim() || '（随手记）';
      if (serialized === prevSerialized) return;

      if (!options?.skipHistory) {
        const now = Date.now();
        const isSameTypingBurst =
          Boolean(options?.editNodeId) &&
          lastEditGroupRef.current.nodeId === options?.editNodeId &&
          now - lastEditGroupRef.current.at < 1200;

        if (!isSameTypingBurst) {
          const nextUndo = [...undoStackRef.current, prevSerialized].slice(
            -MAX_HISTORY_STEPS
          );
          undoStackRef.current = nextUndo;
          redoStackRef.current = [];
          setHistoryCounts({ undo: nextUndo.length, redo: 0 });
        }
        lastEditGroupRef.current = {
          nodeId: options?.editNodeId ?? null,
          at: now,
        };
      }

      lastSerializedRef.current = serialized;
      isDirtyRef.current = true;
      setSaveState('saving');

      if (debounceTimerRef.current) {
        window.clearTimeout(debounceTimerRef.current);
        debounceTimerRef.current = null;
      }

      if (immediate) {
        void flushSave(serialized);
      } else {
        debounceTimerRef.current = window.setTimeout(() => {
          void flushSave(serialized);
        }, 700);
      }
    },
    [flushSave]
  );

  const handleUndo = useCallback(() => {
    if (undoStackRef.current.length === 0) return;
    const prevContent = undoStackRef.current.pop()!;
    const currentContent = lastSerializedRef.current;
    redoStackRef.current = [...redoStackRef.current, currentContent].slice(
      -MAX_HISTORY_STEPS
    );
    lastEditGroupRef.current = { nodeId: null, at: 0 };
    setHistoryCounts({
      undo: undoStackRef.current.length,
      redo: redoStackRef.current.length,
    });
    commitTree(parseToEditableTree(prevContent), true, { skipHistory: true });
  }, [commitTree]);

  const handleRedo = useCallback(() => {
    if (redoStackRef.current.length === 0) return;
    const nextContent = redoStackRef.current.pop()!;
    const currentContent = lastSerializedRef.current;
    undoStackRef.current = [...undoStackRef.current, currentContent].slice(
      -MAX_HISTORY_STEPS
    );
    lastEditGroupRef.current = { nodeId: null, at: 0 };
    setHistoryCounts({
      undo: undoStackRef.current.length,
      redo: redoStackRef.current.length,
    });
    commitTree(parseToEditableTree(nextContent), true, { skipHistory: true });
  }, [commitTree]);

  useEffect(() => {
    return () => {
      if (debounceTimerRef.current) {
        window.clearTimeout(debounceTimerRef.current);
        debounceTimerRef.current = null;
      }
      if (isDirtyRef.current) {
        isDirtyRef.current = false;
        void onSaveRef.current(lastSerializedRef.current, { silent: true });
      }
    };
  }, []);

  // Quick-append bar state
  const [composeMode, setComposeMode] = useState<'line' | 'toggle'>('line');
  const [quickLine, setQuickLine] = useState('');
  const [toggleTitle, setToggleTitle] = useState('');
  const [toggleBody, setToggleBody] = useState('');
  const [targetHeadingId, setTargetHeadingId] = useState<string>('TOP');

  // View controls
  const [rawMode, setRawMode] = useState(false);
  const [rawDraft, setRawDraft] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [openIds, setOpenIds] = useState<Set<string>>(() => new Set());

  // Triage snippet into existing drill modal
  const [triageSnippet, setTriageSnippet] = useState<{
    title: string;
    body: string;
    suggestedTag: DrillTag | null;
  } | null>(null);
  const [selectedDrillId, setSelectedDrillId] = useState('');
  const [appendMode, setAppendMode] = useState<'notes' | 'recall'>('recall');
  const [recallQuestion, setRecallQuestion] = useState('');
  const [drillFilter, setDrillFilter] = useState('');

  useEscapeKey(() => setTriageSnippet(null), Boolean(triageSnippet));
  useBodyScrollLock(Boolean(triageSnippet));

  // Global Cmd+Z / Ctrl+Z undo & Cmd+Shift+Z / Ctrl+Y redo for the scratchpad tree
  useEffect(() => {
    const onKeyDown = (e: globalThis.KeyboardEvent) => {
      if (e.isComposing || rawMode || triageSnippet) return;
      const target = e.target as HTMLElement | null;
      if (target?.closest('[data-inbox-ignore-undo="true"]')) return;

      const key = e.key.toLowerCase();
      if ((e.metaKey || e.ctrlKey) && key === 'z') {
        if (!e.shiftKey && undoStackRef.current.length > 0) {
          e.preventDefault();
          handleUndo();
        } else if (e.shiftKey && redoStackRef.current.length > 0) {
          e.preventDefault();
          handleRedo();
        }
      } else if (e.ctrlKey && !e.metaKey && key === 'y') {
        if (redoStackRef.current.length > 0) {
          e.preventDefault();
          handleRedo();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [rawMode, triageSnippet, handleUndo, handleRedo]);

  const headings = useMemo(
    () =>
      nodes.filter(
        (n): n is Extract<EditableNode, { type: 'heading' }> =>
          n.type === 'heading'
      ),
    [nodes]
  );

  const effectiveTargetHeadingId = useMemo(
    () =>
      headings.some((h) => h.id === targetHeadingId) ? targetHeadingId : 'TOP',
    [headings, targetHeadingId]
  );

  const allToggleIds = useMemo(() => collectAllToggleIds(nodes), [nodes]);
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
    if (allExpanded) setOpenIds(new Set());
    else setOpenIds(new Set(allToggleIds));
  };

  const handleQuickAdd = (e: FormEvent) => {
    e.preventDefault();
    if (loading) return;
    let newNode: EditableNode | null = null;
    if (composeMode === 'line') {
      const trimmed = quickLine.trim();
      if (!trimmed) return;
      newNode = { type: 'line', id: createId('n'), text: trimmed };
      setQuickLine('');
    } else {
      const t = toggleTitle.trim();
      if (!t) return;
      const b = toggleBody.trim();
      const children: EditableNode[] = b
        ? b
            .split('\n')
            .map((l) => l.trim())
            .filter(Boolean)
            .map((l) => ({ type: 'line' as const, id: createId('n'), text: l }))
        : [];
      const newId = createId('n');
      newNode = { type: 'toggle', id: newId, title: t, children };
      setOpenIds((prev) => new Set(prev).add(newId));
      setToggleTitle('');
      setToggleBody('');
    }

    if (!newNode) return;
    const nextNodes =
      effectiveTargetHeadingId === 'TOP'
        ? [newNode, ...nodes]
        : insertAfterNode(nodes, effectiveTargetHeadingId, newNode);
    commitTree(nextNodes, true);
  };

  const handleToggleRawMode = () => {
    if (!rawMode) {
      if (debounceTimerRef.current) {
        window.clearTimeout(debounceTimerRef.current);
        debounceTimerRef.current = null;
      }
      setRawDraft(serializeTree(nodes));
      setRawMode(true);
    } else {
      const parsed = parseToEditableTree(rawDraft);
      commitTree(parsed, true);
      setRawMode(false);
    }
  };

  const openTriageModal = (
    title: string,
    body: string,
    suggestedTag: DrillTag | null
  ) => {
    setTriageSnippet({ title, body, suggestedTag });
    setAppendMode('recall');
    setRecallQuestion(title);
    setDrillFilter('');
    const matchedDrill = suggestedTag
      ? drills.find((d) => d.tags.includes(suggestedTag))
      : undefined;
    setSelectedDrillId(matchedDrill?.id ?? drills[0]?.id ?? '');
  };

  const filteredDrills = useMemo(() => {
    const q = drillFilter.trim().toLowerCase();
    if (!q) return drills;
    return drills.filter(
      (d) =>
        d.title.toLowerCase().includes(q) ||
        d.tags.some(
          (t) =>
            t.toLowerCase().includes(q) ||
            TAG_LABELS[t].toLowerCase().includes(q)
        )
    );
  }, [drills, drillFilter]);

  const { matchingTagDrills, otherDrills } = useMemo(() => {
    const tag = triageSnippet?.suggestedTag ?? null;
    if (!tag) return { matchingTagDrills: [] as Drill[], otherDrills: filteredDrills };
    const matching: Drill[] = [];
    const others: Drill[] = [];
    for (const d of filteredDrills) {
      if (d.tags.includes(tag)) matching.push(d);
      else others.push(d);
    }
    return { matchingTagDrills: matching, otherDrills: others };
  }, [filteredDrills, triageSnippet?.suggestedTag]);

  const effectiveSelectedDrillId = useMemo(() => {
    if (filteredDrills.some((d) => d.id === selectedDrillId)) {
      return selectedDrillId;
    }
    return matchingTagDrills[0]?.id ?? otherDrills[0]?.id ?? '';
  }, [filteredDrills, matchingTagDrills, otherDrills, selectedDrillId]);

  const handleConfirmAppend = async () => {
    if (!triageSnippet || !effectiveSelectedDrillId) return;
    const drill = drills.find((d) => d.id === effectiveSelectedDrillId);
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

  const qLower = searchQuery.trim().toLowerCase();

  const renderEditableNodes = (
    list: EditableNode[],
    depth = 0,
    forceShow = false,
    inheritedTag: DrillTag | null = null
  ): ReactNode => {
    let activeSectionTag: DrillTag | null = inheritedTag;

    return list.map((node, index) => {
      if (node.type === 'heading' && depth === 0) {
        activeSectionTag = inferTagFromHeading(node.text);
      }
      const sectionTagForNode = activeSectionTag;

      if (
        qLower &&
        !forceShow &&
        node.type !== 'heading' &&
        !nodeMatchesQuery(node, qLower)
      ) {
        return null;
      }

      if (node.type === 'heading') {
        const mappedTag = inferTagFromHeading(node.text);
        return (
          <div
            key={node.id}
            id={`inbox-sec-${node.id}`}
            className="group mt-5 mb-2 flex items-center gap-2 border-b border-[#ECE9E1] pb-1.5 first:mt-0 scroll-mt-[calc(var(--header-h)_+_3.25rem)]"
          >
            <span className="h-2 w-2 shrink-0 rounded-full bg-[#C86D2D]" />
            <AutoGrowInput
              value={node.text}
              autoFocus={focusNodeId === node.id}
              onChange={(val) =>
                commitTree(updateNodeText(nodes, node.id, val), false, {
                  editNodeId: node.id,
                })
              }
              onBlur={flushIfDirty}
              placeholder="分类标题…"
              className="text-[15.5px] font-bold tracking-tight text-[#141413] placeholder:text-[#8C8A83]"
            />
            {mappedTag && (
              <span
                title={`归类时将自动优先匹配「${TAG_LABELS[mappedTag]}」动作`}
                className="hidden shrink-0 rounded-md bg-[#F6F5F1] px-1.5 py-0.5 text-[10px] font-semibold text-[#8C8A83] sm:inline-block"
              >
                → {TAG_LABELS[mappedTag]}
              </span>
            )}
            <div className="flex shrink-0 items-center gap-1 opacity-100 sm:opacity-0 sm:transition sm:group-hover:opacity-100">
              <button
                type="button"
                title="在此分类下新增一行"
                onClick={() => {
                  const id = createId('n');
                  commitTree(
                    insertAfterNode(nodes, node.id, {
                      type: 'line',
                      id,
                      text: '',
                    })
                  );
                  setFocusNodeId(id);
                }}
                className="inline-flex h-6 items-center gap-0.5 rounded-md border border-[#E5E2D9] bg-white px-1.5 text-[10.5px] font-semibold text-[#5E5D59] hover:border-[#C86D2D] hover:text-[#A9571F]"
              >
                <Plus className="h-3 w-3" />
                行
              </button>
              <button
                type="button"
                title="在此分类下新增折叠块"
                onClick={() => {
                  const id = createId('n');
                  const childId = createId('n');
                  commitTree(
                    insertAfterNode(nodes, node.id, {
                      type: 'toggle',
                      id,
                      title: '',
                      children: [{ type: 'line', id: childId, text: '' }],
                    })
                  );
                  setOpenIds((prev) => new Set(prev).add(id));
                  setFocusNodeId(id);
                }}
                className="inline-flex h-6 items-center gap-0.5 rounded-md border border-[#E5E2D9] bg-white px-1.5 text-[10.5px] font-semibold text-[#5E5D59] hover:border-[#C86D2D] hover:text-[#A9571F]"
              >
                <ChevronRight className="h-3 w-3 text-[#C86D2D]" />
                折叠
              </button>
            </div>
          </div>
        );
      }

      if (node.type === 'toggle') {
        const isOpen = qLower.length > 0 || openIds.has(node.id);
        return (
          <div key={node.id} className={depth === 0 ? 'my-1' : 'my-0.5'}>
            <div className="group flex items-start gap-1 rounded-lg px-1 py-1 transition hover:bg-[#F6F5F1]/80 focus-within:bg-[#F6F5F1]">
              <button
                type="button"
                onClick={() => toggleNode(node.id)}
                aria-label={isOpen ? '收起折叠块' : '展开折叠块'}
                className="mt-[2px] flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-[#C86D2D] hover:bg-[#F7EAE0]"
              >
                <ChevronRight
                  className={`h-4 w-4 transition-transform duration-150 ${
                    isOpen ? 'rotate-90' : ''
                  }`}
                />
              </button>

              <div className="min-w-0 flex-1 pt-0.5">
                <AutoGrowInput
                  value={node.title}
                  autoFocus={focusNodeId === node.id}
                  onChange={(val) =>
                    commitTree(updateNodeText(nodes, node.id, val), false, {
                      editNodeId: node.id,
                    })
                  }
                  onBlur={flushIfDirty}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault();
                      const childId = createId('n');
                      setOpenIds((prev) => new Set(prev).add(node.id));
                      commitTree(
                        appendChildToToggle(nodes, node.id, {
                          type: 'line',
                          id: childId,
                          text: '',
                        })
                      );
                      setFocusNodeId(childId);
                    }
                  }}
                  placeholder="折叠块标题（点击直接编辑）…"
                  className="text-[14.5px] font-semibold leading-relaxed text-[#141413] placeholder:text-[#8C8A83]"
                />
              </div>

              <div className="flex shrink-0 items-center gap-1 pt-0.5 opacity-100 sm:opacity-0 sm:transition sm:group-hover:opacity-100 sm:group-focus-within:opacity-100">
                {depth === 0 && drills.length > 0 && (
                  <>
                    <button
                      type="button"
                      title={
                        sectionTagForNode
                          ? `归入已有动作（默认匹配「${TAG_LABELS[sectionTagForNode]}」）`
                          : '归入已有动作'
                      }
                      onClick={() =>
                        openTriageModal(
                          node.title,
                          collectRawBody(node.children) || node.title,
                          sectionTagForNode
                        )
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
                          collectRawBody(node.children) || node.title,
                          sectionTagForNode ?? undefined
                        )
                      }
                      className="inline-flex h-6 w-6 items-center justify-center rounded-md border border-[#E5E2D9] bg-white text-[#5E5D59] hover:border-[#141413] hover:text-[#141413]"
                    >
                      <Plus className="h-3 w-3" />
                    </button>
                  </>
                )}
                <button
                  type="button"
                  title="删除此折叠块"
                  aria-label="删除折叠块"
                  onClick={() => {
                    const body = collectRawBody(node.children).trim();
                    if (
                      body &&
                      !window.confirm(
                        `删除折叠块「${node.title || '未命名'}」及其全部内容？`
                      )
                    ) {
                      return;
                    }
                    commitTree(deleteNodeById(nodes, node.id), true);
                  }}
                  className="inline-flex h-6 w-6 items-center justify-center rounded-md text-[#8C8A83] hover:bg-red-50 hover:text-red-600"
                >
                  <Trash2 className="h-3 w-3" />
                </button>
              </div>
            </div>

            {isOpen && (
              <div className="ml-3.5 border-l-2 border-[#ECE9E1] pl-3 pt-0.5 pb-1">
                {renderEditableNodes(
                  node.children,
                  depth + 1,
                  forceShow ||
                    (qLower.length > 0 && node.title.toLowerCase().includes(qLower)),
                  sectionTagForNode
                )}
                <div className="mt-1 flex items-center gap-2 pl-1">
                  <button
                    type="button"
                    onClick={() => {
                      const childId = createId('n');
                      commitTree(
                        appendChildToToggle(nodes, node.id, {
                          type: 'line',
                          id: childId,
                          text: '',
                        })
                      );
                      setFocusNodeId(childId);
                    }}
                    className="inline-flex items-center gap-0.5 text-[11px] font-medium text-[#8C8A83] hover:text-[#C86D2D]"
                  >
                    <Plus className="h-3 w-3" />
                    添一行
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const subId = createId('n');
                      const leafId = createId('n');
                      commitTree(
                        appendChildToToggle(nodes, node.id, {
                          type: 'toggle',
                          id: subId,
                          title: '',
                          children: [{ type: 'line', id: leafId, text: '' }],
                        })
                      );
                      setOpenIds((prev) => new Set(prev).add(subId));
                      setFocusNodeId(subId);
                    }}
                    className="inline-flex items-center gap-0.5 text-[11px] font-medium text-[#8C8A83] hover:text-[#C86D2D]"
                  >
                    <ChevronRight className="h-3 w-3" />
                    嵌套折叠
                  </button>
                </div>
              </div>
            )}
          </div>
        );
      }

      // Plain line — directly editable inline!
      return (
        <div
          key={node.id}
          className="group flex items-start gap-2 rounded-lg px-2 py-0.5 transition hover:bg-[#F6F5F1]/70 focus-within:bg-[#F6F5F1]"
        >
          <span className="mt-[10px] h-1.5 w-1.5 shrink-0 rounded-full bg-[#D2CEC3] group-focus-within:bg-[#C86D2D]" />
          <AutoGrowInput
            value={node.text}
            autoFocus={focusNodeId === node.id}
            onChange={(val) =>
              commitTree(updateNodeText(nodes, node.id, val), false, {
                editNodeId: node.id,
              })
            }
            onBlur={flushIfDirty}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                const newId = createId('n');
                commitTree(
                  insertAfterNode(nodes, node.id, {
                    type: 'line',
                    id: newId,
                    text: '',
                  })
                );
                setFocusNodeId(newId);
              } else if (e.key === 'Backspace' && node.text === '') {
                e.preventDefault();
                const prev = index > 0 ? list[index - 1] : null;
                commitTree(deleteNodeById(nodes, node.id), true);
                if (prev && prev.type !== 'heading') setFocusNodeId(prev.id);
              }
            }}
            placeholder="输入笔记（回车新增下一行）…"
            className="text-[14px] leading-[1.65] text-[#2A2926] placeholder:text-[#A09E97]"
          />
          <button
            type="button"
            title="删除该行"
            aria-label="删除该行"
            onClick={() => commitTree(deleteNodeById(nodes, node.id), true)}
            className="mt-1 flex h-5 w-5 shrink-0 items-center justify-center rounded text-[#8C8A83] opacity-0 transition hover:bg-red-50 hover:text-red-600 group-hover:opacity-100 group-focus-within:opacity-100"
          >
            <X className="h-3 w-3" />
          </button>
        </div>
      );
    });
  };

  if (loading) {
    return (
      <div className="mx-auto w-full max-w-3xl px-4 pb-24 pt-5 sm:px-6 md:pb-12">
        <div className="rounded-2xl border border-[#E5E2D9] bg-white px-6 py-14 text-center shadow-xs">
          <div className="mx-auto h-7 w-7 animate-spin rounded-full border-2 border-[#E5E2D9] border-t-[#C86D2D]" />
          <p className="mt-3 text-sm font-semibold text-[#141413]">
            正在加载云端随手记…
          </p>
          <p className="mt-1 text-xs text-[#8C8A83]">
            为防止离线空白覆盖云端笔记，连上云端后即可直接编辑
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto w-full max-w-3xl px-4 pb-24 pt-5 sm:px-6 md:pb-12">
      {/* One-time Cloud Migration Banner */}
      {onMigrateScratchpad && needsScratchpadMigration && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#C86D2D]/30 bg-[#FBF4EE] px-4 py-3">
          <div className="flex items-center gap-2.5 text-xs text-[#5E5D59]">
            <Sparkles className="h-4 w-4 shrink-0 text-[#C86D2D]" />
            <span>
              点击一次将随手记整合为单块分类可折叠总本（之后无需再导）。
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

      {/* Quick Append Bar */}
      <form
        onSubmit={handleQuickAdd}
        data-inbox-ignore-undo="true"
        className="mb-4 overflow-hidden rounded-2xl border border-[#E5E2D9] bg-white shadow-xs"
      >
        <div className="p-4">
          <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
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

            {headings.length > 0 && (
              <select
                aria-label="插入位置"
                value={effectiveTargetHeadingId}
                onChange={(e) => setTargetHeadingId(e.target.value)}
                className="h-7 rounded-lg border border-[#E5E2D9] bg-[#FAF9F6] px-2 text-[11.5px] font-medium text-[#5E5D59] outline-none focus:border-[#C86D2D]"
              >
                <option value="TOP">插入到顶部</option>
                {headings.map((h) => (
                  <option key={h.id} value={h.id}>
                    插入到「{h.text}」
                  </option>
                ))}
              </select>
            )}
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
                disabled={!quickLine.trim()}
                className="inline-flex h-10 shrink-0 items-center justify-center gap-1.5 rounded-xl bg-[#C86D2D] px-4 text-xs font-bold text-white transition hover:bg-[#A9571F] disabled:opacity-40"
              >
                <Send className="h-3.5 w-3.5" />
                记一笔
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
                  disabled={!toggleTitle.trim()}
                  className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-[#C86D2D] px-4 text-xs font-bold text-white transition hover:bg-[#A9571F] disabled:opacity-40"
                >
                  <Plus className="h-3.5 w-3.5" />
                  插入折叠块
                </button>
              </div>
            </div>
          )}
        </div>
      </form>

      {/* Sticky Category Quick-Jump Pills */}
      {headings.length > 0 && !rawMode && (
        <div className="no-scrollbar sticky top-[var(--header-h)] z-20 -mx-4 mb-3 flex items-center gap-1.5 overflow-x-auto bg-[#F6F5F1]/95 px-4 py-2 backdrop-blur-md sm:-mx-6 sm:px-6">
          {headings.map((h) => (
            <button
              key={h.id}
              type="button"
              onClick={() => {
                document
                  .getElementById(`inbox-sec-${h.id}`)
                  ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
              }}
              className="shrink-0 rounded-full bg-white px-3 py-1 text-xs font-semibold text-[#5E5D59] ring-1 ring-[#E5E2D9] transition hover:text-[#141413] hover:ring-[#C86D2D]/50"
            >
              {h.text}
            </button>
          ))}
        </div>
      )}

      {/* ONE Unified Directly Inline-Editable Collapsible Scratchpad Block */}
      <section className="overflow-hidden rounded-2xl border border-[#E5E2D9] bg-white shadow-xs">
        {/* Block Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E5E2D9] bg-[#FCFBF8] px-4 py-3 sm:px-5">
          <div className="flex items-center gap-2">
            <h2 className="text-sm font-bold text-[#141413]">随手记总本</h2>
            <span className="text-[11px] text-[#8C8A83]">
              {saveState === 'saving' ? (
                '自动保存中…'
              ) : saveState === 'saved' ? (
                <span className="inline-flex items-center gap-0.5 text-emerald-600">
                  <Check className="h-3 w-3" />
                  已同步
                </span>
              ) : (
                '点任意文字直接编辑'
              )}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {!rawMode && (
              <>
                <div className="relative w-32 sm:w-40" data-inbox-ignore-undo="true">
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

                <button
                  type="button"
                  onClick={handleUndo}
                  disabled={historyCounts.undo === 0}
                  title={`撤销（⌘Z / Ctrl+Z，剩余 ${historyCounts.undo} 步）`}
                  aria-label="撤销"
                  className="inline-flex h-8 items-center gap-1 rounded-lg border border-[#E5E2D9] bg-white px-2 text-xs font-semibold text-[#5E5D59] transition hover:border-[#C86D2D]/40 hover:text-[#C86D2D] disabled:opacity-35"
                >
                  <Undo2 className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">撤销</span>
                </button>

                {historyCounts.redo > 0 && (
                  <button
                    type="button"
                    onClick={handleRedo}
                    title="重做（⌘⇧Z / Ctrl+Y）"
                    aria-label="重做"
                    className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[#E5E2D9] bg-white text-[#5E5D59] transition hover:border-[#C86D2D]/40 hover:text-[#C86D2D]"
                  >
                    <Redo2 className="h-3.5 w-3.5" />
                  </button>
                )}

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
              </>
            )}

            <button
              type="button"
              onClick={handleToggleRawMode}
              title={rawMode ? '保存并返回折叠视图' : '切换为纯文本源码模式'}
              className={`inline-flex h-8 items-center gap-1 rounded-lg px-2.5 text-xs font-semibold transition ${
                rawMode
                  ? 'bg-[#C86D2D] text-white hover:bg-[#A9571F]'
                  : 'border border-[#E5E2D9] bg-white text-[#5E5D59] hover:text-[#141413]'
              }`}
            >
              {rawMode ? (
                <>
                  <Check className="h-3.5 w-3.5" />
                  完成源码编辑
                </>
              ) : (
                <>
                  <Code2 className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">纯文本</span>
                </>
              )}
            </button>
          </div>
        </div>

        {/* Body: Direct Inline Editable Block Tree OR Raw Text Fallback */}
        {rawMode ? (
          <div className="p-4 sm:p-5">
            <p className="mb-2 text-[11.5px] text-[#8C8A83]">
              折叠语法：行首写 <code className="rounded bg-[#EFECE5] px-1 font-mono text-[#141413]">&gt; 标题</code>，下面缩进两格即可折叠；分类标题用 <code className="rounded bg-[#EFECE5] px-1 font-mono text-[#141413]">## 分类名</code>。
            </p>
            <textarea
              rows={24}
              maxLength={40000}
              value={rawDraft}
              onChange={(e) => setRawDraft(e.target.value)}
              className="court-scroll w-full rounded-xl border border-[#E5E2D9] bg-[#FAF9F6] p-3.5 font-mono text-[13px] leading-relaxed text-[#141413] outline-none focus:border-[#C86D2D] focus:bg-white"
            />
          </div>
        ) : (
          <div className="px-4 py-4 sm:px-6 sm:py-5">
            {nodes.length === 0 ? (
              <div className="py-12 text-center text-sm text-[#8C8A83]">
                随手记总本还是空的，在上方随手记一笔吧。
              </div>
            ) : (
              <div className="space-y-0.5">{renderEditableNodes(nodes, 0)}</div>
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
                <div className="flex items-center justify-between gap-2">
                  <label className="text-xs font-bold text-[#5E5D59]">
                    选择目标动作
                  </label>
                  {triageSnippet.suggestedTag && matchingTagDrills.length > 0 && (
                    <span className="rounded-full bg-[#F7EAE0] px-2 py-0.5 text-[10.5px] font-semibold text-[#A9571F]">
                      已按标题匹配：{TAG_LABELS[triageSnippet.suggestedTag]}
                    </span>
                  )}
                </div>
                <input
                  type="search"
                  value={drillFilter}
                  onChange={(e) => setDrillFilter(e.target.value)}
                  placeholder="快速筛选动作…"
                  className="w-full rounded-lg border border-[#E5E2D9] px-3 py-1.5 text-xs outline-none focus:border-[#C86D2D]"
                />
                <select
                  value={effectiveSelectedDrillId}
                  onChange={(e) => setSelectedDrillId(e.target.value)}
                  className="w-full rounded-xl border border-[#E5E2D9] bg-white px-3 py-2 text-sm text-[#141413] outline-none focus:border-[#C86D2D]"
                >
                  {triageSnippet.suggestedTag && matchingTagDrills.length > 0 ? (
                    <>
                      <optgroup
                        label={`同类动作（${TAG_LABELS[triageSnippet.suggestedTag]}）`}
                      >
                        {matchingTagDrills.map((d) => (
                          <option key={d.id} value={d.id}>
                            {d.isFocus ? '★ ' : ''}
                            {d.title}
                            {d.tags.length > 0 ? ` (${d.tags.join('/')})` : ''}
                          </option>
                        ))}
                      </optgroup>
                      {otherDrills.length > 0 && (
                        <optgroup label="其他动作">
                          {otherDrills.map((d) => (
                            <option key={d.id} value={d.id}>
                              {d.isFocus ? '★ ' : ''}
                              {d.title}
                              {d.tags.length > 0 ? ` (${d.tags.join('/')})` : ''}
                            </option>
                          ))}
                        </optgroup>
                      )}
                    </>
                  ) : (
                    filteredDrills.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.isFocus ? '★ ' : ''}
                        {d.title}
                        {d.tags.length > 0 ? ` (${d.tags.join('/')})` : ''}
                      </option>
                    ))
                  )}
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
                    !effectiveSelectedDrillId ||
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
