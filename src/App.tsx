import { useEffect, useMemo, useState, type ChangeEvent } from 'react';
import {
  AlertTriangle,
  BookOpen,
  ClipboardList,
  Cloud,
  CloudOff,
  Download,
  Inbox,
  Plus,
  Upload,
  X,
} from 'lucide-react';
import type {
  ActiveTab,
  Drill,
  DrillTag,
  InboxNote,
  Routine,
  SyncStatus,
} from './types';
import { firebaseProjectId, isFirebaseConfigured } from './lib/firebase';
import {
  SCRATCHPAD_ID,
  importNotionSeedToCloud,
  loadInitialLocalData,
  parseBackupPayload,
  removeDrill,
  removeRoutine,
  restoreBackupData,
  sanitizeDrill,
  sanitizeInboxNote,
  sanitizeRoutine,
  saveLocalSnapshot,
  subscribeCloudData,
  syncMissingRoutinesToCloud,
  syncUnifiedInboxScratchpad,
  upsertDrill,
  upsertInboxNote,
  upsertRoutine,
  type ParsedBackup,
} from './lib/store';
import { createId, parseShareText } from './lib/parsers';
import { DrillsView } from './components/DrillsView';
import { DrillEditorModal } from './components/DrillEditorModal';
import { RoutinesView } from './components/RoutinesView';
import { RoutineEditorModal } from './components/RoutineEditorModal';
import { InboxView } from './components/InboxView';
import { AddToRoutineModal } from './components/AddToRoutineModal';
import { useEscapeKey } from './lib/useEscapeKey';
import { useBodyScrollLock } from './lib/useBodyScrollLock';
import { useVersionCheck } from './lib/useVersionCheck';

export function App() {
  const updateAvailable = useVersionCheck();
  const [activeTab, setActiveTab] = useState<ActiveTab>('drills');
  const [drills, setDrills] = useState<Drill[]>([]);
  const [routines, setRoutines] = useState<Routine[]>([]);
  const [inbox, setInbox] = useState<InboxNote[]>([]);
  const [selectedDrillId, setSelectedDrillId] = useState<string | null>(null);

  // Per-collection cloud snapshot metadata:
  //  - server: has received at least one server-confirmed snapshot (sticky)
  //  - cache: the latest snapshot came only from the local cache (offline / reconnecting)
  const [cloudMeta, setCloudMeta] = useState<
    Record<'drills' | 'routines' | 'inbox', { server: boolean; cache: boolean } | null>
  >({ drills: null, routines: null, inbox: null });
  const [syncError, setSyncError] = useState<string | null>(null);

  const markCloudMeta = (
    key: 'drills' | 'routines' | 'inbox',
    fromCache: boolean
  ) => {
    setCloudMeta((prev) => {
      const old = prev[key];
      const server = Boolean(old?.server) || !fromCache;
      if (old && old.server === server && old.cache === fromCache) return prev;
      return { ...prev, [key]: { server, cache: fromCache } };
    });
    if (!fromCache) setSyncError(null);
  };

  const serverLoaded = {
    drills: Boolean(cloudMeta.drills?.server),
    routines: Boolean(cloudMeta.routines?.server),
    inbox: Boolean(cloudMeta.inbox?.server),
  };
  // Only when every collection has been confirmed by the server is it safe to treat
  // "missing" docs as truly missing (seed import / migration / empty states).
  const cloudReady =
    !isFirebaseConfigured ||
    (serverLoaded.drills && serverLoaded.routines && serverLoaded.inbox);

  const syncStatus: SyncStatus = useMemo(() => {
    if (!isFirebaseConfigured) return { mode: 'local', state: 'ready' };
    if (syncError) return { mode: 'cloud', state: 'error', message: syncError };
    const metas = [cloudMeta.drills, cloudMeta.routines, cloudMeta.inbox];
    if (metas.some((m) => !m)) return { mode: 'cloud', state: 'connecting' };
    if (metas.some((m) => m?.cache)) {
      return metas.every((m) => m?.server)
        ? { mode: 'cloud', state: 'offline' }
        : { mode: 'cloud', state: 'connecting' };
    }
    return { mode: 'cloud', state: 'synced' };
  }, [cloudMeta, syncError]);

  // Modals
  const [drillEditorOpen, setDrillEditorOpen] = useState(false);
  const [editingDrill, setEditingDrill] = useState<Drill | null>(null);
  const [promotePrefill, setPromotePrefill] = useState<{
    title: string;
    notes: string;
    tags?: DrillTag[];
    videoLinks?: Drill['videoLinks'];
  } | null>(null);

  const [routineEditorOpen, setRoutineEditorOpen] = useState(false);
  const [editingRoutine, setEditingRoutine] = useState<Routine | null>(null);
  const [addingDrillToRoutine, setAddingDrillToRoutine] =
    useState<Drill | null>(null);

  // Safe drill delete confirmation (detects routine references & supports 1-click unlink)
  const [deletingDrill, setDeletingDrill] = useState<Drill | null>(null);
  const [unlinkOnDelete, setUnlinkOnDelete] = useState(true);

  const [dataSheetOpen, setDataSheetOpen] = useState(false);
  const [pendingBackup, setPendingBackup] = useState<ParsedBackup | null>(null);
  const [backupError, setBackupError] = useState<string | null>(null);
  const [restoringBackup, setRestoringBackup] = useState(false);

  const [importingSeed, setImportingSeed] = useState(false);
  const [migratingScratchpad, setMigratingScratchpad] = useState(false);
  const [syncingRoutines, setSyncingRoutines] = useState(false);
  const [pendingWrites, setPendingWrites] = useState(0);
  const [toast, setToast] = useState<string | null>(null);

  const closeDataSheet = () => {
    if (restoringBackup) return;
    setDataSheetOpen(false);
    setPendingBackup(null);
    setBackupError(null);
  };

  useEscapeKey(closeDataSheet, dataSheetOpen);
  useEscapeKey(() => setDeletingDrill(null), Boolean(deletingDrill));
  useBodyScrollLock(dataSheetOpen || Boolean(deletingDrill));

  // iOS standalone PWA: after a form input blurs and the virtual keyboard closes,
  // WebKit can occasionally leave `fixed bottom-0` displaced downward by ~30px.
  // Re-anchoring scroll position after blur forces fixed bars back into place.
  useEffect(() => {
    let timer: number | null = null;
    const onFocusOut = () => {
      if (timer) window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        const el = document.activeElement;
        const isInputFocused =
          el instanceof HTMLElement &&
          ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName);
        if (!isInputFocused && document.body.style.position !== 'fixed') {
          window.scrollTo(window.scrollX, window.scrollY);
        }
      }, 220);
    };
    window.addEventListener('focusout', onFocusOut);
    return () => {
      window.removeEventListener('focusout', onFocusOut);
      if (timer) window.clearTimeout(timer);
    };
  }, []);

  const showToast = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => {
      setToast((prev) => (prev === msg ? null : prev));
    }, 3200);
  };

  const trackCloudWrite = (
    task: () => Promise<unknown>,
    onFail: (err: unknown) => void
  ) => {
    if (!isFirebaseConfigured) return;
    setPendingWrites((c) => c + 1);
    void task()
      .catch((err) => onFail(err))
      .finally(() => {
        setPendingWrites((c) => Math.max(0, c - 1));
      });
  };

  // Initialize local or cloud subscriptions
  useEffect(() => {
    if (!isFirebaseConfigured) {
      const initial = loadInitialLocalData();
      setDrills(initial.drills);
      setRoutines(initial.routines);
      setInbox(initial.inbox);
      setSelectedDrillId(initial.drills[0]?.id ?? null);
      return;
    }

    const unsub = subscribeCloudData({
      onDrills: (list, fromCache) => {
        setDrills(list);
        markCloudMeta('drills', fromCache);
      },
      onRoutines: (list, fromCache) => {
        setRoutines(list);
        markCloudMeta('routines', fromCache);
      },
      onInbox: (list, fromCache) => {
        setInbox(list);
        markCloudMeta('inbox', fromCache);
      },
      onError: (err) => {
        setSyncError(
          err.message || 'Firestore 连接失败，请检查安全规则是否已发布'
        );
      },
    });
    return () => {
      unsub?.();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const scratchpad = useMemo(() => {
    const exact = inbox.find((n) => n.id === SCRATCHPAD_ID);
    if (exact) return exact;
    return inbox[0] ?? null;
  }, [inbox]);

  const needsScratchpadMigration = useMemo(() => {
    if (!isFirebaseConfigured || !serverLoaded.inbox) return false;
    const hasUnified = inbox.some((n) => n.id === SCRATCHPAD_ID);
    const hasLegacy = inbox.some((n) => n.id !== SCRATCHPAD_ID);
    return !hasUnified || hasLegacy;
  }, [inbox, serverLoaded.inbox]);

  const missingXianyuRoutine = useMemo(() => {
    if (!isFirebaseConfigured || !serverLoaded.routines) return false;
    return !routines.some((r) => r.id === 'routine-xianyu');
  }, [routines, serverLoaded.routines]);

  // Drill CRUD (instant optimistic UI + background cloud sync)
  const handleSaveDrill = (drill: Drill) => {
    const clean = sanitizeDrill(drill);
    const prevSnapshot = drills;
    setDrills((prev) => {
      const exists = prev.some((d) => d.id === clean.id);
      const next = (
        exists ? prev.map((d) => (d.id === clean.id ? clean : d)) : [clean, ...prev]
      ).sort((a, b) => {
        if (a.isFocus !== b.isFocus) return a.isFocus ? -1 : 1;
        return b.updatedAt.localeCompare(a.updatedAt);
      });
      if (!isFirebaseConfigured) saveLocalSnapshot({ drills: next });
      return next;
    });
    setSelectedDrillId(clean.id);

    if (promotePrefill) {
      setPromotePrefill(null);
      setActiveTab('drills');
      showToast(`已转为动作「${clean.title}」`);
    } else {
      showToast(editingDrill ? '动作已更新' : `已新建动作「${clean.title}」`);
    }

    trackCloudWrite(
      () => upsertDrill(clean),
      (err) => {
        setDrills(prevSnapshot);
        showToast(
          err instanceof Error ? `云端保存失败：${err.message}` : '云端保存动作失败'
        );
      }
    );
  };

  const handleDeleteDrill = (drill: Drill) => {
    setUnlinkOnDelete(true);
    setDeletingDrill(drill);
  };

  const deletingDrillRefs = useMemo(() => {
    if (!deletingDrill) return [];
    return routines
      .map((r) => ({
        routine: r,
        count: r.items.filter((it) => it.drillId === deletingDrill.id).length,
      }))
      .filter((x) => x.count > 0);
  }, [deletingDrill, routines]);

  const handleConfirmDeleteDrill = () => {
    if (!deletingDrill) return;
    const drill = deletingDrill;
    const refsToUnlink = unlinkOnDelete ? deletingDrillRefs : [];
    setDeletingDrill(null);

    const prevDrills = drills;
    const prevRoutines = routines;
    const now = new Date().toISOString();

    const updatedRoutines: Routine[] = refsToUnlink.map(({ routine }) =>
      sanitizeRoutine({
        ...routine,
        items: routine.items.map((it) =>
          it.drillId === drill.id ? { ...it, drillId: '' } : it
        ),
        updatedAt: now,
      })
    );
    const updatedRoutineMap = new Map(updatedRoutines.map((r) => [r.id, r]));

    setDrills((prev) => {
      const next = prev.filter((d) => d.id !== drill.id);
      if (!isFirebaseConfigured) saveLocalSnapshot({ drills: next });
      return next;
    });
    if (updatedRoutines.length > 0) {
      setRoutines((prev) => {
        const next = prev.map((r) => updatedRoutineMap.get(r.id) ?? r);
        if (!isFirebaseConfigured) saveLocalSnapshot({ routines: next });
        return next;
      });
    }
    if (selectedDrillId === drill.id) {
      setSelectedDrillId(null);
    }

    showToast(
      updatedRoutines.length > 0
        ? `已删除「${drill.title}」并解除 ${updatedRoutines.length} 套课表关联`
        : `已删除「${drill.title}」`
    );

    trackCloudWrite(
      async () => {
        await Promise.all([
          removeDrill(drill.id),
          ...updatedRoutines.map((r) => upsertRoutine(r)),
        ]);
      },
      (err) => {
        setDrills(prevDrills);
        setRoutines(prevRoutines);
        showToast(
          err instanceof Error ? `云端删除失败：${err.message}` : '云端删除失败'
        );
      }
    );
  };

  const handleToggleDrillFocus = (drill: Drill) => {
    const clean = sanitizeDrill({
      ...drill,
      isFocus: !drill.isFocus,
      updatedAt: new Date().toISOString(),
    });
    const prevSnapshot = drills;
    setDrills((prev) => {
      const next = prev
        .map((d) => (d.id === clean.id ? clean : d))
        .sort((a, b) => {
          if (a.isFocus !== b.isFocus) return a.isFocus ? -1 : 1;
          return b.updatedAt.localeCompare(a.updatedAt);
        });
      if (!isFirebaseConfigured) saveLocalSnapshot({ drills: next });
      return next;
    });
    showToast(clean.isFocus ? '已加入 FOCUS 重点并置顶' : '已取消 FOCUS');

    trackCloudWrite(
      () => upsertDrill(clean),
      (err) => {
        setDrills(prevSnapshot);
        showToast(
          err instanceof Error ? `云端更新失败：${err.message}` : '云端更新失败'
        );
      }
    );
  };

  // Routine CRUD (instant 0ms optimistic UI + background cloud sync)
  const handleSaveRoutine = (routine: Routine, customToast?: string) => {
    const clean = sanitizeRoutine(routine);
    const prevSnapshot = routines;
    setRoutines((prev) => {
      const exists = prev.some((r) => r.id === clean.id);
      const next = exists
        ? prev.map((r) => (r.id === clean.id ? clean : r))
        : [clean, ...prev];
      if (!isFirebaseConfigured) saveLocalSnapshot({ routines: next });
      return next;
    });

    if (customToast === '') {
      // silent optimistic update (e.g. toggling item completion)
    } else if (customToast) {
      showToast(customToast);
    } else {
      showToast(editingRoutine ? '课表已保存' : `已保存课表「${clean.title}」`);
    }

    trackCloudWrite(
      () => upsertRoutine(clean),
      (err) => {
        setRoutines(prevSnapshot);
        showToast(
          err instanceof Error ? `云端保存失败：${err.message}` : '云端保存课表失败'
        );
      }
    );
  };

  const handleDeleteRoutine = (routine: Routine) => {
    if (!window.confirm(`确定删除课表「${routine.title}」吗？`)) return;
    const prevSnapshot = routines;
    setRoutines((prev) => {
      const next = prev.filter((r) => r.id !== routine.id);
      if (!isFirebaseConfigured) saveLocalSnapshot({ routines: next });
      return next;
    });
    showToast(`已删除课表「${routine.title}」`);

    trackCloudWrite(
      () => removeRoutine(routine.id),
      (err) => {
        setRoutines(prevSnapshot);
        showToast(
          err instanceof Error ? `云端删除失败：${err.message}` : '云端删除失败'
        );
      }
    );
  };

  // Unified Inbox Scratchpad save (optimistic + background cloud sync)
  const handleSaveScratchpadContent = (
    nextContent: string,
    options?: { silent?: boolean }
  ) => {
    const now = new Date().toISOString();
    const clean = sanitizeInboxNote({
      id: SCRATCHPAD_ID,
      content: nextContent,
      suggestedTag: '',
      videoUrl: '',
      videoTitle: '',
      archived: false,
      createdAt: scratchpad?.createdAt ?? now,
      updatedAt: now,
    });
    const prevSnapshot = inbox;
    setInbox((prev) => {
      const exists = prev.some((n) => n.id === clean.id);
      const next = exists
        ? prev.map((n) => (n.id === clean.id ? clean : n))
        : [clean, ...prev];
      if (!isFirebaseConfigured) saveLocalSnapshot({ inbox: next });
      return next;
    });
    if (!options?.silent) {
      showToast('随手记已保存');
    }

    trackCloudWrite(
      () => upsertInboxNote(clean),
      (err) => {
        setInbox(prevSnapshot);
        showToast(
          err instanceof Error ? `随手记云端保存失败：${err.message}` : '保存随手记失败'
        );
      }
    );
  };

  // Seed / migration writes compare against local state, so they are only safe once
  // the server has confirmed what actually exists (never from an empty offline cache).
  const ensureCloudReady = () => {
    if (cloudReady) return true;
    showToast('还没连上云端（离线或连接中），为避免覆盖云端数据，请联网后再试');
    return false;
  };

  const handleMigrateScratchpad = async () => {
    if (!ensureCloudReady()) return;
    setMigratingScratchpad(true);
    try {
      const unified = await syncUnifiedInboxScratchpad(inbox);
      if (!isFirebaseConfigured) {
        setInbox([unified]);
        saveLocalSnapshot({ inbox: [unified] });
      }
      showToast('已整理为单块可折叠随手记，以后无需再导入');
    } catch (err) {
      showToast(
        err instanceof Error
          ? `整理失败：${err.message}（请确认已发布新版 firestore.rules）`
          : '整理随手记失败'
      );
    } finally {
      setMigratingScratchpad(false);
    }
  };

  const handleSyncMissingRoutines = async () => {
    if (!ensureCloudReady()) return;
    setSyncingRoutines(true);
    try {
      const added = await syncMissingRoutinesToCloud(
        new Set(routines.map((r) => r.id))
      );
      if (added > 0) {
        showToast('已添加「和咸鱼练」课表到云端');
      } else {
        showToast('课表已是最新');
      }
    } catch (err) {
      showToast(
        err instanceof Error ? `同步失败：${err.message}` : '同步课表失败'
      );
    } finally {
      setSyncingRoutines(false);
    }
  };

  const handleAppendSnippetToDrill = async (
    title: string,
    body: string,
    drill: Drill,
    mode: 'notes' | 'recall',
    question?: string
  ) => {
    const now = new Date().toISOString();
    const parsed = parseShareText(`${title}\n${body}`);
    const updatedLinks = [...drill.videoLinks];
    if (parsed.url && !updatedLinks.some((v) => v.url === parsed.url)) {
      updatedLinks.push({
        id: createId('vid'),
        title: parsed.title || title || '参考视频',
        url: parsed.url,
        timestamp: parsed.timestamp,
      });
    }

    const updatedDrill: Drill =
      mode === 'recall' && question
        ? {
            ...drill,
            recallCards: [
              ...drill.recallCards,
              { id: createId('rc'), question, answer: body || title },
            ],
            videoLinks: updatedLinks,
            updatedAt: now,
          }
        : {
            ...drill,
            notes: drill.notes.trim()
              ? `${drill.notes.trim()}\n- ${title}${body && body !== title ? `\n  ${body}` : ''}`
              : `- ${title}${body && body !== title ? `\n  ${body}` : ''}`,
            videoLinks: updatedLinks,
            updatedAt: now,
          };

    await handleSaveDrill(updatedDrill);
    showToast(`已归入「${drill.title}」`);
  };

  const handleImportSeedToCloud = async () => {
    if (!isFirebaseConfigured) return;
    if (!ensureCloudReady()) return;
    setImportingSeed(true);
    try {
      const res = await importNotionSeedToCloud(
        new Set(drills.map((d) => d.id)),
        new Set(routines.map((r) => r.id)),
        new Set(inbox.map((n) => n.id))
      );
      if (needsScratchpadMigration) {
        await syncUnifiedInboxScratchpad(inbox);
      }
      if (
        res.addedDrills === 0 &&
        res.addedRoutines === 0 &&
        res.addedInbox === 0 &&
        !needsScratchpadMigration
      ) {
        showToast('云端数据已是最新，无需重复导入');
      } else {
        showToast('Notion 数据已同步到云端（只需导入这一次）');
      }
      setDataSheetOpen(false);
    } catch (err) {
      showToast(
        err instanceof Error
          ? `导入失败：${err.message}`
          : '导入失败，请确认 Firestore 安全规则已发布'
      );
    } finally {
      setImportingSeed(false);
    }
  };

  const handleExportJson = () => {
    const payload = {
      exportedAt: new Date().toISOString(),
      app: 'Court Lab',
      drills,
      routines,
      inbox,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `court-lab-backup-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
    showToast('已导出 JSON 备份');
  };

  const handleSelectBackupFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setBackupError(null);
    try {
      const text = await file.text();
      const parsed = parseBackupPayload(text);
      setPendingBackup(parsed);
    } catch (err) {
      setPendingBackup(null);
      setBackupError(err instanceof Error ? err.message : '读取备份文件失败');
    }
  };

  const handleConfirmRestoreBackup = async () => {
    if (!pendingBackup) return;
    if (isFirebaseConfigured && !ensureCloudReady()) return;
    setRestoringBackup(true);
    setBackupError(null);
    try {
      const merged = await restoreBackupData(pendingBackup, {
        drills,
        routines,
        inbox,
      });
      if (!isFirebaseConfigured) {
        setDrills(merged.drills);
        setRoutines(merged.routines);
        setInbox(merged.inbox);
      }
      showToast(
        `已恢复 ${pendingBackup.drills.length} 个动作、${pendingBackup.routines.length} 套课表、${pendingBackup.inbox.length} 条随手记`
      );
      setPendingBackup(null);
      setDataSheetOpen(false);
    } catch (err) {
      setBackupError(
        err instanceof Error ? `恢复失败：${err.message}` : '恢复备份失败'
      );
    } finally {
      setRestoringBackup(false);
    }
  };

  return (
    <div className="min-h-dvh bg-[#F6F5F1] text-[#141413]">
      {/* Top Bar */}
      <header className="safe-pt sticky top-0 z-30 border-b border-[#E5E2D9] bg-[#F6F5F1]/90 backdrop-blur-md">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-3 px-4 sm:px-6">
          {/* Brand */}
          <div className="flex items-center gap-2.5">
            <img
              src="/favicon.svg"
              alt="Court Lab"
              className="h-8 w-8 rounded-lg shadow-2xs"
            />
            <div className="leading-none">
              <h1 className="text-[15px] font-extrabold tracking-tight text-[#141413]">
                COURT LAB
              </h1>
              <p className="mt-0.5 hidden text-[10.5px] font-medium tracking-wide text-[#8C8A83] sm:block">
                个人篮球训练动作与笔记
              </p>
            </div>
          </div>

          {/* Desktop Navigation Tabs */}
          <nav
            aria-label="主导航"
            className="hidden items-center gap-1 rounded-xl bg-[#EFECE5] p-1 md:flex"
          >
            <button
              type="button"
              onClick={() => setActiveTab('drills')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold transition ${
                activeTab === 'drills'
                  ? 'bg-white text-[#141413] shadow-2xs'
                  : 'text-[#5E5D59] hover:text-[#141413]'
              }`}
            >
              <BookOpen className="h-3.5 w-3.5" />
              动作库
              <span className="font-mono text-[11px] opacity-70">
                {drills.length}
              </span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('routines')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold transition ${
                activeTab === 'routines'
                  ? 'bg-white text-[#141413] shadow-2xs'
                  : 'text-[#5E5D59] hover:text-[#141413]'
              }`}
            >
              <ClipboardList className="h-3.5 w-3.5" />
              训练课表
              <span className="font-mono text-[11px] opacity-70">
                {routines.length}
              </span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('inbox')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold transition ${
                activeTab === 'inbox'
                  ? 'bg-white text-[#141413] shadow-2xs'
                  : 'text-[#5E5D59] hover:text-[#141413]'
              }`}
            >
              <Inbox className="h-3.5 w-3.5" />
              随手记
            </button>
          </nav>

          {/* Right Controls: Sync Pill + Quick Capture */}
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setDataSheetOpen(true)}
              className="inline-flex h-8 items-center gap-1.5 rounded-full border border-[#E5E2D9] bg-white px-2.5 text-[11px] font-semibold text-[#5E5D59] transition hover:border-[#141413]/30 hover:text-[#141413]"
              title="同步状态与数据管理"
            >
              {syncStatus.mode === 'cloud' ? (
                <>
                  <span
                    className={`h-2 w-2 rounded-full ${
                      syncStatus.state === 'error'
                        ? 'bg-red-500'
                        : syncStatus.state === 'offline'
                          ? 'bg-[#8C8A83]'
                          : pendingWrites > 0
                            ? 'animate-pulse bg-amber-400'
                            : syncStatus.state === 'synced'
                              ? 'bg-emerald-500'
                              : 'animate-pulse bg-amber-400'
                    }`}
                  />
                  {syncStatus.state === 'offline' ? (
                    <CloudOff className="h-3.5 w-3.5" />
                  ) : (
                    <Cloud className="h-3.5 w-3.5" />
                  )}
                  <span className="hidden sm:inline">
                    {syncStatus.state === 'error'
                      ? '同步异常'
                      : syncStatus.state === 'offline'
                        ? '离线'
                        : pendingWrites > 0
                          ? '同步中'
                          : syncStatus.state === 'synced'
                            ? '云端同步'
                            : '连接中'}
                  </span>
                </>
              ) : (
                <>
                  <span className="h-2 w-2 rounded-full bg-amber-500" />
                  <CloudOff className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">本地预览</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('inbox')}
              className="inline-flex h-8 items-center gap-1 rounded-full bg-[#C86D2D] px-3 text-xs font-semibold text-white transition hover:bg-[#A9571F]"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>随手记</span>
            </button>
          </div>
        </div>
      </header>

      {/* Cloud error alert banner */}
      {syncStatus.mode === 'cloud' && syncStatus.state === 'error' && (
        <div
          role="alert"
          className="border-b border-red-200 bg-red-50 px-4 py-2.5 text-center text-xs font-medium text-red-700"
        >
          Firestore 同步异常：{syncStatus.message}（请确认已在 Firebase 控制台发布新版 firestore.rules）
        </div>
      )}

      {updateAvailable && (
        <button
          type="button"
          onClick={() => window.location.reload()}
          className="block w-full border-b border-[#E9C9AE] bg-[#F7EAE0] px-4 py-2.5 text-center text-xs font-semibold text-[#A9571F]"
        >
          有新版本 · 点这里刷新
        </button>
      )}

      {/* Active View */}
      <main>
        {activeTab === 'drills' && (
          <DrillsView
            drills={drills}
            selectedDrillId={selectedDrillId}
            onSelectDrill={setSelectedDrillId}
            onCreateDrill={() => {
              setEditingDrill(null);
              setPromotePrefill(null);
              setDrillEditorOpen(true);
            }}
            onEditDrill={(drill) => {
              setEditingDrill(drill);
              setPromotePrefill(null);
              setDrillEditorOpen(true);
            }}
            onDeleteDrill={handleDeleteDrill}
            onToggleFocus={handleToggleDrillFocus}
            onAddToRoutine={(drill) => setAddingDrillToRoutine(drill)}
            onImportSeed={
              isFirebaseConfigured ? handleImportSeedToCloud : undefined
            }
            importingSeed={importingSeed}
            loading={isFirebaseConfigured && !serverLoaded.drills}
          />
        )}

        {activeTab === 'routines' && (
          <RoutinesView
            routines={routines}
            drills={drills}
            missingXianyuRoutine={missingXianyuRoutine}
            syncingRoutines={syncingRoutines}
            onSyncMissingRoutines={
              isFirebaseConfigured ? handleSyncMissingRoutines : undefined
            }
            onCreateRoutine={() => {
              setEditingRoutine(null);
              setRoutineEditorOpen(true);
            }}
            onEditRoutine={(r) => {
              setEditingRoutine(r);
              setRoutineEditorOpen(true);
            }}
            onUpdateRoutine={handleSaveRoutine}
            onDeleteRoutine={handleDeleteRoutine}
            onToggleDrillFocus={handleToggleDrillFocus}
            onAddDrillToRoutine={(drill) => setAddingDrillToRoutine(drill)}
            onEditDrill={(drill) => {
              setEditingDrill(drill);
              setPromotePrefill(null);
              setDrillEditorOpen(true);
            }}
          />
        )}

        {activeTab === 'inbox' && (
          <InboxView
            scratchpad={scratchpad}
            loading={isFirebaseConfigured && !scratchpad && !serverLoaded.inbox}
            needsScratchpadMigration={needsScratchpadMigration}
            migratingScratchpad={migratingScratchpad}
            onMigrateScratchpad={
              isFirebaseConfigured ? handleMigrateScratchpad : undefined
            }
            drills={drills}
            onSaveScratchpadContent={handleSaveScratchpadContent}
            onPromoteSnippetToNewDrill={(title, body, suggestedTag) => {
              const parsed = parseShareText(`${title}\n${body}`);
              setEditingDrill(null);
              setPromotePrefill({
                title: title.slice(0, 120),
                notes: body,
                tags: suggestedTag ? [suggestedTag] : undefined,
                videoLinks: parsed.url
                  ? [
                      {
                        id: createId('vid'),
                        title: parsed.title || title || '参考视频',
                        url: parsed.url,
                        timestamp: parsed.timestamp,
                      },
                    ]
                  : [],
              });
              setDrillEditorOpen(true);
            }}
            onAppendSnippetToDrill={handleAppendSnippetToDrill}
          />
        )}
      </main>

      {/* Mobile Bottom Tab Bar (iOS PWA safe-area) */}
      <nav
        aria-label="移动端底部导航"
        className="safe-pb fixed inset-x-0 bottom-0 z-30 transform-gpu border-t border-[#E5E2D9] bg-[#F6F5F1]/95 backdrop-blur-md md:hidden"
      >
        <div className="grid grid-cols-3 px-2 pt-1.5">
          <button
            type="button"
            onClick={() => setActiveTab('drills')}
            className={`flex flex-col items-center gap-0.5 rounded-xl py-1.5 text-[11px] font-semibold transition ${
              activeTab === 'drills' ? 'text-[#C86D2D]' : 'text-[#5E5D59]'
            }`}
          >
            <BookOpen className="h-5 w-5" />
            <span>动作库</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('routines')}
            className={`flex flex-col items-center gap-0.5 rounded-xl py-1.5 text-[11px] font-semibold transition ${
              activeTab === 'routines' ? 'text-[#C86D2D]' : 'text-[#5E5D59]'
            }`}
          >
            <ClipboardList className="h-5 w-5" />
            <span>训练课表</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('inbox')}
            className={`flex flex-col items-center gap-0.5 rounded-xl py-1.5 text-[11px] font-semibold transition ${
              activeTab === 'inbox' ? 'text-[#C86D2D]' : 'text-[#5E5D59]'
            }`}
          >
            <Inbox className="h-5 w-5" />
            <span>随手记</span>
          </button>
        </div>
      </nav>

      {/* Drill Editor Modal */}
      {drillEditorOpen && (
        <DrillEditorModal
          initialDrill={editingDrill}
          prefill={promotePrefill ?? undefined}
          onSave={handleSaveDrill}
          onClose={() => {
            setDrillEditorOpen(false);
            setEditingDrill(null);
            setPromotePrefill(null);
          }}
        />
      )}

      {/* Routine Editor Modal */}
      {routineEditorOpen && (
        <RoutineEditorModal
          initialRoutine={editingRoutine}
          drills={drills}
          onSave={(r) => handleSaveRoutine(r)}
          onClose={() => {
            setRoutineEditorOpen(false);
            setEditingRoutine(null);
          }}
        />
      )}

      {/* Add Drill to Routine Modal */}
      {addingDrillToRoutine && (
        <AddToRoutineModal
          drill={addingDrillToRoutine}
          routines={routines}
          onSaveRoutine={(r) =>
            handleSaveRoutine(
              r,
              `已将「${addingDrillToRoutine.title}」加入课表「${r.title}」`
            )
          }
          onClose={() => setAddingDrillToRoutine(null)}
        />
      )}

      {/* Safe Drill Delete Modal (shows referencing routines & 1-click unlink) */}
      {deletingDrill && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-[#141413]/45 backdrop-blur-[2px] sm:items-center sm:p-4"
          onClick={() => setDeletingDrill(null)}
        >
          <div
            className="w-full max-w-md overflow-hidden rounded-t-2xl bg-white shadow-2xl sm:rounded-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-[#E5E2D9] px-5 py-4">
              <div className="flex items-center gap-2">
                <AlertTriangle className="h-4 w-4 text-red-600" />
                <h3 className="text-sm font-bold text-[#141413]">
                  确认删除动作
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setDeletingDrill(null)}
                aria-label="关闭"
                className="flex h-8 w-8 items-center justify-center rounded-lg text-[#5E5D59] hover:bg-[#EFECE5]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="space-y-4 p-5 safe-pb text-sm">
              <p className="leading-relaxed text-[#2A2926]">
                确定删除动作「<span className="font-bold text-[#141413]">{deletingDrill.title}</span>」吗？删除后无法恢复。
              </p>

              {deletingDrillRefs.length > 0 && (
                <div className="space-y-2.5 rounded-xl border border-amber-200 bg-amber-50/80 p-3.5 text-xs">
                  <div className="font-bold text-amber-900">
                    有 {deletingDrillRefs.length} 套课表引用了这个动作：
                  </div>
                  <ul className="space-y-1 text-amber-900/85">
                    {deletingDrillRefs.map(({ routine, count }) => (
                      <li key={routine.id} className="flex items-center justify-between gap-2">
                        <span className="truncate font-medium">· {routine.title}</span>
                        <span className="shrink-0 font-mono text-[11px]">
                          {count} 处
                        </span>
                      </li>
                    ))}
                  </ul>
                  <label className="flex cursor-pointer items-start gap-2 border-t border-amber-200/80 pt-2.5 text-amber-950">
                    <input
                      type="checkbox"
                      checked={unlinkOnDelete}
                      onChange={(e) => setUnlinkOnDelete(e.target.checked)}
                      className="mt-0.5 h-3.5 w-3.5 accent-[#C86D2D]"
                    />
                    <span>
                      同时一键解除这些课表里的关联（保留课表项目名称与要点）
                    </span>
                  </label>
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setDeletingDrill(null)}
                  className="rounded-xl border border-[#E5E2D9] px-4 py-2 text-xs font-semibold text-[#5E5D59] hover:bg-[#F6F5F1]"
                >
                  取消
                </button>
                <button
                  type="button"
                  onClick={handleConfirmDeleteDrill}
                  className="rounded-xl bg-red-600 px-4 py-2 text-xs font-semibold text-white transition hover:bg-red-700"
                >
                  {deletingDrillRefs.length > 0 && unlinkOnDelete
                    ? '删除并解除关联'
                    : '确认删除'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Data & Sync Info Sheet */}
      {dataSheetOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-[#141413]/45 backdrop-blur-[2px] sm:items-center sm:p-4"
          onClick={closeDataSheet}
        >
          <div
            className="w-full max-w-md overflow-hidden rounded-t-2xl bg-white shadow-2xl sm:rounded-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-[#E5E2D9] px-5 py-4">
              <h3 className="text-sm font-bold text-[#141413]">
                数据同步与备份
              </h3>
              <button
                type="button"
                onClick={closeDataSheet}
                className="flex h-8 w-8 items-center justify-center rounded-lg text-[#5E5D59] hover:bg-[#EFECE5]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="space-y-4 p-5 safe-pb text-sm">
              <div className="rounded-xl bg-[#F6F5F1] p-3.5 text-xs leading-relaxed text-[#5E5D59]">
                {isFirebaseConfigured ? (
                  <>
                    <div className="font-bold text-[#141413]">
                      云端模式（免登录 Firestore 实时同步）
                    </div>
                    <div className="mt-1">
                      所有动作、课表与随手记均实时保存在云端，手机和电脑自动同步。
                    </div>
                    <div className="mt-1 font-mono text-[11px] text-[#8C8A83]">
                      Project: {firebaseProjectId}
                    </div>
                  </>
                ) : (
                  <>
                    <div className="font-bold text-[#141413]">
                      本地预览模式（localStorage）
                    </div>
                    <div className="mt-1">
                      尚未检测到 <code className="font-mono">VITE_FIREBASE_*</code> 环境变量；配置独立 Firebase 项目并部署后将自动切换为手机/电脑实时云端同步。
                    </div>
                  </>
                )}
              </div>

              <div className="space-y-2">
                <button
                  type="button"
                  onClick={handleExportJson}
                  className="flex w-full items-center justify-center gap-2 rounded-xl border border-[#E5E2D9] bg-white px-4 py-2.5 text-xs font-semibold text-[#141413] hover:bg-[#F6F5F1]"
                >
                  <Download className="h-4 w-4" />
                  导出全部数据为 JSON 备份
                </button>

                <label className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl border border-[#E5E2D9] bg-white px-4 py-2.5 text-xs font-semibold text-[#141413] hover:bg-[#F6F5F1]">
                  <Upload className="h-4 w-4 text-[#C86D2D]" />
                  <span>从 JSON 备份导入 / 恢复</span>
                  <input
                    type="file"
                    accept="application/json,.json"
                    onChange={handleSelectBackupFile}
                    disabled={restoringBackup}
                    className="hidden"
                  />
                </label>

                {backupError && (
                  <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700">
                    {backupError}
                  </div>
                )}

                {pendingBackup && (
                  <div className="space-y-2.5 rounded-xl border border-[#E5C9B0] bg-[#FBF4EE] p-3.5 text-xs">
                    <div className="font-bold text-[#141413]">
                      已解析备份文件
                      {pendingBackup.exportedAt && (
                        <span className="ml-1.5 font-mono text-[11px] font-normal text-[#8C8A83]">
                          ({pendingBackup.exportedAt.slice(0, 10)})
                        </span>
                      )}
                    </div>
                    <p className="leading-relaxed text-[#5E5D59]">
                      包含{' '}
                      <span className="font-mono font-bold text-[#141413]">
                        {pendingBackup.drills.length}
                      </span>{' '}
                      个动作、
                      <span className="font-mono font-bold text-[#141413]">
                        {pendingBackup.routines.length}
                      </span>{' '}
                      套课表、
                      <span className="font-mono font-bold text-[#141413]">
                        {pendingBackup.inbox.length}
                      </span>{' '}
                      条随手记。将按 ID 合并覆盖，不会删除备份里没有的新数据。
                    </p>
                    <div className="flex items-center justify-end gap-2">
                      <button
                        type="button"
                        disabled={restoringBackup}
                        onClick={() => setPendingBackup(null)}
                        className="rounded-lg border border-[#E5E2D9] bg-white px-3 py-1.5 text-xs font-semibold text-[#5E5D59]"
                      >
                        取消
                      </button>
                      <button
                        type="button"
                        disabled={restoringBackup}
                        onClick={handleConfirmRestoreBackup}
                        className="rounded-lg bg-[#C86D2D] px-3.5 py-1.5 text-xs font-semibold text-white transition hover:bg-[#A9571F] disabled:opacity-50"
                      >
                        {restoringBackup ? '正在恢复…' : '确认恢复'}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Toast */}
      {toast && (
        <div className="pointer-events-none fixed inset-x-0 bottom-20 z-50 flex justify-center px-4 md:bottom-6">
          <div className="rounded-full bg-[#141413] px-4 py-2 text-xs font-semibold text-white shadow-lg">
            {toast}
          </div>
        </div>
      )}
    </div>
  );
}

export default App;
