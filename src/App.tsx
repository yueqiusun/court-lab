import { useEffect, useMemo, useState } from 'react';
import {
  BookOpen,
  ClipboardList,
  Cloud,
  CloudOff,
  Download,
  Inbox,
  Plus,
  Sparkles,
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
  importNotionInboxToCloud,
  importNotionSeedToCloud,
  loadInitialLocalData,
  removeDrill,
  removeInboxNote,
  removeRoutine,
  saveLocalSnapshot,
  subscribeCloudData,
  upsertDrill,
  upsertInboxNote,
  upsertRoutine,
} from './lib/store';
import { SEED_INBOX } from './data/seedData';
import { createId, isValidDrillTag } from './lib/parsers';
import { DrillsView } from './components/DrillsView';
import { DrillEditorModal } from './components/DrillEditorModal';
import { RoutinesView } from './components/RoutinesView';
import { RoutineEditorModal } from './components/RoutineEditorModal';
import { InboxView } from './components/InboxView';
import { AddToRoutineModal } from './components/AddToRoutineModal';

export function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('drills');
  const [drills, setDrills] = useState<Drill[]>([]);
  const [routines, setRoutines] = useState<Routine[]>([]);
  const [inbox, setInbox] = useState<InboxNote[]>([]);
  const [selectedDrillId, setSelectedDrillId] = useState<string | null>(null);

  const [syncStatus, setSyncStatus] = useState<SyncStatus>(
    isFirebaseConfigured
      ? { mode: 'cloud', state: 'connecting' }
      : { mode: 'local', state: 'ready' }
  );

  // Modals
  const [drillEditorOpen, setDrillEditorOpen] = useState(false);
  const [editingDrill, setEditingDrill] = useState<Drill | null>(null);
  const [promotingInboxNote, setPromotingInboxNote] =
    useState<InboxNote | null>(null);

  const [routineEditorOpen, setRoutineEditorOpen] = useState(false);
  const [editingRoutine, setEditingRoutine] = useState<Routine | null>(null);
  const [addingDrillToRoutine, setAddingDrillToRoutine] =
    useState<Drill | null>(null);

  const [dataSheetOpen, setDataSheetOpen] = useState(false);
  const [importingSeed, setImportingSeed] = useState(false);
  const [importingInbox, setImportingInbox] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => {
      setToast((prev) => (prev === msg ? null : prev));
    }, 3200);
  };

  // Initialize local or cloud subscriptions
  useEffect(() => {
    if (!isFirebaseConfigured) {
      const initial = loadInitialLocalData();
      setDrills(initial.drills);
      setRoutines(initial.routines);
      setInbox(initial.inbox);
      setSelectedDrillId(initial.drills[0]?.id ?? null);
      setSyncStatus({ mode: 'local', state: 'ready' });
      return;
    }

    setSyncStatus({ mode: 'cloud', state: 'connecting' });
    const unsub = subscribeCloudData({
      onDrills: (list) => {
        setDrills(list);
        setSyncStatus({ mode: 'cloud', state: 'synced' });
      },
      onRoutines: (list) => {
        setRoutines(list);
        setSyncStatus({ mode: 'cloud', state: 'synced' });
      },
      onInbox: (list) => {
        setInbox(list);
        setSyncStatus({ mode: 'cloud', state: 'synced' });
      },
      onError: (err) => {
        setSyncStatus({
          mode: 'cloud',
          state: 'error',
          message: err.message || 'Firestore 连接失败，请检查安全规则是否已发布',
        });
      },
    });
    return () => {
      unsub?.();
    };
  }, []);

  const activeInboxCount = useMemo(
    () => inbox.filter((n) => !n.archived).length,
    [inbox]
  );

  const missingNotionInboxCount = useMemo(() => {
    if (!isFirebaseConfigured) return 0;
    const existing = new Set(inbox.map((n) => n.id));
    return SEED_INBOX.filter((n) => !existing.has(n.id)).length;
  }, [inbox]);

  // Drill CRUD
  const handleSaveDrill = async (drill: Drill) => {
    try {
      const clean = await upsertDrill(drill);
      if (!isFirebaseConfigured) {
        setDrills((prev) => {
          const exists = prev.some((d) => d.id === clean.id);
          const next = exists
            ? prev.map((d) => (d.id === clean.id ? clean : d))
            : [clean, ...prev];
          saveLocalSnapshot({ drills: next });
          return next;
        });
      }
      setSelectedDrillId(clean.id);

      if (promotingInboxNote) {
        const archivedNote: InboxNote = {
          ...promotingInboxNote,
          archived: true,
          updatedAt: new Date().toISOString(),
        };
        await handleUpdateInboxNote(archivedNote);
        setPromotingInboxNote(null);
        setActiveTab('drills');
        showToast(`已将随手记转为动作「${clean.title}」`);
      } else {
        showToast(editingDrill ? '动作已更新' : `已新建动作「${clean.title}」`);
      }
    } catch (err) {
      showToast(
        err instanceof Error ? `保存失败：${err.message}` : '保存动作失败'
      );
    }
  };

  const handleDeleteDrill = async (drill: Drill) => {
    if (!window.confirm(`确定删除动作「${drill.title}」吗？删除后无法恢复。`)) {
      return;
    }
    try {
      await removeDrill(drill.id);
      if (!isFirebaseConfigured) {
        setDrills((prev) => {
          const next = prev.filter((d) => d.id !== drill.id);
          saveLocalSnapshot({ drills: next });
          return next;
        });
      }
      if (selectedDrillId === drill.id) {
        setSelectedDrillId(null);
      }
      showToast(`已删除「${drill.title}」`);
    } catch (err) {
      showToast(
        err instanceof Error ? `删除失败：${err.message}` : '删除失败'
      );
    }
  };

  const handleToggleDrillFocus = async (drill: Drill) => {
    const updated: Drill = {
      ...drill,
      isFocus: !drill.isFocus,
      updatedAt: new Date().toISOString(),
    };
    try {
      const clean = await upsertDrill(updated);
      if (!isFirebaseConfigured) {
        setDrills((prev) => {
          const next = prev.map((d) => (d.id === clean.id ? clean : d));
          saveLocalSnapshot({ drills: next });
          return next;
        });
      }
      showToast(clean.isFocus ? '已加入 FOCUS 重点并置顶' : '已取消 FOCUS');
    } catch (err) {
      showToast(
        err instanceof Error ? `更新失败：${err.message}` : '更新失败'
      );
    }
  };

  // Routine CRUD
  const handleSaveRoutine = async (routine: Routine, customToast?: string) => {
    try {
      const clean = await upsertRoutine(routine);
      if (!isFirebaseConfigured) {
        setRoutines((prev) => {
          const exists = prev.some((r) => r.id === clean.id);
          const next = exists
            ? prev.map((r) => (r.id === clean.id ? clean : r))
            : [clean, ...prev];
          saveLocalSnapshot({ routines: next });
          return next;
        });
      }
      if (customToast) {
        showToast(customToast);
      } else {
        showToast(
          editingRoutine ? '课表已保存' : `已保存课表「${clean.title}」`
        );
      }
    } catch (err) {
      showToast(
        err instanceof Error ? `保存失败：${err.message}` : '保存课表失败'
      );
    }
  };

  const handleDeleteRoutine = async (routine: Routine) => {
    if (!window.confirm(`确定删除课表「${routine.title}」吗？`)) return;
    try {
      await removeRoutine(routine.id);
      if (!isFirebaseConfigured) {
        setRoutines((prev) => {
          const next = prev.filter((r) => r.id !== routine.id);
          saveLocalSnapshot({ routines: next });
          return next;
        });
      }
      showToast(`已删除课表「${routine.title}」`);
    } catch (err) {
      showToast(
        err instanceof Error ? `删除失败：${err.message}` : '删除失败'
      );
    }
  };

  // Inbox CRUD
  const handleAddInboxNote = async (note: InboxNote) => {
    try {
      const clean = await upsertInboxNote(note);
      if (!isFirebaseConfigured) {
        setInbox((prev) => {
          const next = [clean, ...prev];
          saveLocalSnapshot({ inbox: next });
          return next;
        });
      }
      showToast('已记入 Inbox');
    } catch (err) {
      showToast(
        err instanceof Error ? `保存失败：${err.message}` : '保存随手记失败'
      );
    }
  };

  const handleUpdateInboxNote = async (note: InboxNote) => {
    try {
      const clean = await upsertInboxNote(note);
      if (!isFirebaseConfigured) {
        setInbox((prev) => {
          const next = prev.map((n) => (n.id === clean.id ? clean : n));
          saveLocalSnapshot({ inbox: next });
          return next;
        });
      }
    } catch (err) {
      showToast(
        err instanceof Error ? `更新失败：${err.message}` : '更新随手记失败'
      );
    }
  };

  const handleDeleteInboxNote = async (note: InboxNote) => {
    try {
      await removeInboxNote(note.id);
      if (!isFirebaseConfigured) {
        setInbox((prev) => {
          const next = prev.filter((n) => n.id !== note.id);
          saveLocalSnapshot({ inbox: next });
          return next;
        });
      }
      showToast('已删除随手记');
    } catch (err) {
      showToast(
        err instanceof Error ? `删除失败：${err.message}` : '删除失败'
      );
    }
  };

  const handleAppendInboxToDrill = async (
    note: InboxNote,
    drill: Drill,
    mode: 'notes' | 'recall',
    question?: string
  ) => {
    const now = new Date().toISOString();
    const updatedLinks = [...drill.videoLinks];
    if (note.videoUrl && !updatedLinks.some((v) => v.url === note.videoUrl)) {
      updatedLinks.push({
        id: createId('vid'),
        title: note.videoTitle || '随手记附带视频',
        url: note.videoUrl,
        timestamp: '',
      });
    }

    const updatedDrill: Drill =
      mode === 'recall' && question
        ? {
            ...drill,
            recallCards: [
              ...drill.recallCards,
              { id: createId('rc'), question, answer: note.content },
            ],
            videoLinks: updatedLinks,
            updatedAt: now,
          }
        : {
            ...drill,
            notes: drill.notes.trim()
              ? `${drill.notes.trim()}\n- ${note.content}`
              : `- ${note.content}`,
            videoLinks: updatedLinks,
            updatedAt: now,
          };

    await handleSaveDrill(updatedDrill);
    await handleUpdateInboxNote({ ...note, archived: true, updatedAt: now });
    showToast(`已归入「${drill.title}」并归档`);
  };

  const handleImportSeedToCloud = async () => {
    if (!isFirebaseConfigured) return;
    setImportingSeed(true);
    try {
      const res = await importNotionSeedToCloud(
        new Set(drills.map((d) => d.id)),
        new Set(routines.map((r) => r.id)),
        new Set(inbox.map((n) => n.id))
      );
      if (
        res.addedDrills === 0 &&
        res.addedRoutines === 0 &&
        res.addedInbox === 0
      ) {
        showToast('Notion 初始数据已全部在云端，无需重复导入');
      } else {
        showToast(
          `已补齐导入 ${res.addedDrills} 动作 · ${res.addedRoutines} 课表 · ${res.addedInbox} 条随手记`
        );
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

  const handleImportNotionInboxOnly = async () => {
    if (!isFirebaseConfigured) return;
    setImportingInbox(true);
    try {
      const added = await importNotionInboxToCloud(
        new Set(inbox.map((n) => n.id))
      );
      if (added === 0) {
        showToast('Notion「篮球训练」笔记已全部在随手记里');
      } else {
        showToast(`已导入 ${added} 条 Notion「篮球训练」笔记到随手记`);
      }
    } catch (err) {
      showToast(
        err instanceof Error ? `导入失败：${err.message}` : '导入随手记失败'
      );
    } finally {
      setImportingInbox(false);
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
    a.click();
    URL.revokeObjectURL(url);
    showToast('已导出 JSON 备份');
  };

  const promotePrefill = useMemo(() => {
    if (!promotingInboxNote) return undefined;
    const firstLine = promotingInboxNote.content.split('\n')[0] || '';
    const cleanFirst = firstLine.replace(/^[【#\s]+|[】\s]+$/g, '');
    const titleGuess =
      promotingInboxNote.videoTitle ||
      (cleanFirst.length <= 24 ? cleanFirst : '');
    const tags: DrillTag[] = isValidDrillTag(promotingInboxNote.suggestedTag)
      ? [promotingInboxNote.suggestedTag]
      : [];
    const videoLinks = promotingInboxNote.videoUrl
      ? [
          {
            id: createId('vid'),
            title: promotingInboxNote.videoTitle || '参考视频',
            url: promotingInboxNote.videoUrl,
            timestamp: '',
          },
        ]
      : [];
    return {
      title: titleGuess,
      notes: promotingInboxNote.content,
      tags,
      videoLinks,
    };
  }, [promotingInboxNote]);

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
              {activeInboxCount > 0 && (
                <span className="rounded-full bg-[#C86D2D] px-1.5 py-0.2 font-mono text-[10px] font-bold text-white">
                  {activeInboxCount}
                </span>
              )}
            </button>
          </nav>

          {/* Right Controls: Sync Pill + Data/Quick Capture */}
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
                      syncStatus.state === 'synced'
                        ? 'bg-emerald-500'
                        : syncStatus.state === 'error'
                          ? 'bg-red-500'
                          : 'animate-pulse bg-amber-400'
                    }`}
                  />
                  <Cloud className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">
                    {syncStatus.state === 'synced'
                      ? '云端同步'
                      : syncStatus.state === 'error'
                        ? '规则待发布'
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

      {/* Cloud error alert banner if Firestore rules not yet published */}
      {syncStatus.mode === 'cloud' && syncStatus.state === 'error' && (
        <div
          role="alert"
          className="border-b border-red-200 bg-red-50 px-4 py-2.5 text-center text-xs font-medium text-red-700"
        >
          Firestore 同步异常：{syncStatus.message}（请确认已在 Firebase 控制台创建 Firestore 并手动发布 firestore.rules）
        </div>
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
              setPromotingInboxNote(null);
              setDrillEditorOpen(true);
            }}
            onEditDrill={(drill) => {
              setEditingDrill(drill);
              setPromotingInboxNote(null);
              setDrillEditorOpen(true);
            }}
            onDeleteDrill={handleDeleteDrill}
            onToggleFocus={handleToggleDrillFocus}
            onAddToRoutine={(drill) => setAddingDrillToRoutine(drill)}
            onImportSeed={
              isFirebaseConfigured ? handleImportSeedToCloud : undefined
            }
            importingSeed={importingSeed}
          />
        )}

        {activeTab === 'routines' && (
          <RoutinesView
            routines={routines}
            drills={drills}
            onCreateRoutine={() => {
              setEditingRoutine(null);
              setRoutineEditorOpen(true);
            }}
            onEditRoutine={(r) => {
              setEditingRoutine(r);
              setRoutineEditorOpen(true);
            }}
            onDeleteRoutine={handleDeleteRoutine}
            onUpdateRoutine={(r) => handleSaveRoutine(r)}
            onToggleDrillFocus={handleToggleDrillFocus}
            onEditDrill={(drill) => {
              setEditingDrill(drill);
              setPromotingInboxNote(null);
              setDrillEditorOpen(true);
            }}
          />
        )}

        {activeTab === 'inbox' && (
          <InboxView
            notes={inbox}
            drills={drills}
            missingNotionInboxCount={missingNotionInboxCount}
            importingInbox={importingInbox}
            onImportNotionInbox={
              isFirebaseConfigured ? handleImportNotionInboxOnly : undefined
            }
            onAddNote={handleAddInboxNote}
            onUpdateNote={handleUpdateInboxNote}
            onDeleteNote={handleDeleteInboxNote}
            onPromoteToNewDrill={(note) => {
              setEditingDrill(null);
              setPromotingInboxNote(note);
              setDrillEditorOpen(true);
            }}
            onAppendToDrill={handleAppendInboxToDrill}
          />
        )}
      </main>

      {/* Mobile Bottom Tab Bar (iOS PWA safe-area) */}
      <nav
        aria-label="移动端底部导航"
        className="safe-pb fixed inset-x-0 bottom-0 z-30 border-t border-[#E5E2D9] bg-[#F6F5F1]/95 backdrop-blur-md md:hidden"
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
            className={`relative flex flex-col items-center gap-0.5 rounded-xl py-1.5 text-[11px] font-semibold transition ${
              activeTab === 'inbox' ? 'text-[#C86D2D]' : 'text-[#5E5D59]'
            }`}
          >
            <span className="relative">
              <Inbox className="h-5 w-5" />
              {activeInboxCount > 0 && (
                <span className="absolute -right-2.5 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-[#C86D2D] px-1 font-mono text-[9.5px] font-bold text-white">
                  {activeInboxCount}
                </span>
              )}
            </span>
            <span>随手记</span>
          </button>
        </div>
      </nav>

      {/* Drill Editor Modal */}
      {drillEditorOpen && (
        <DrillEditorModal
          initialDrill={editingDrill}
          prefill={promotePrefill}
          onSave={handleSaveDrill}
          onClose={() => {
            setDrillEditorOpen(false);
            setEditingDrill(null);
            setPromotingInboxNote(null);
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

      {/* Data & Sync Info Sheet */}
      {dataSheetOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-[#141413]/45 backdrop-blur-[2px] sm:items-center sm:p-4"
          onClick={() => setDataSheetOpen(false)}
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
                onClick={() => setDataSheetOpen(false)}
                className="flex h-8 w-8 items-center justify-center rounded-lg text-[#5E5D59] hover:bg-[#EFECE5]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="space-y-4 p-5 text-sm">
              <div className="rounded-xl bg-[#F6F5F1] p-3.5 text-xs leading-relaxed text-[#5E5D59]">
                {isFirebaseConfigured ? (
                  <>
                    <div className="font-bold text-[#141413]">
                      云端模式（免登录 Firestore 实时同步）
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
                {isFirebaseConfigured && (
                  <button
                    type="button"
                    onClick={handleImportSeedToCloud}
                    disabled={importingSeed}
                    className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#C86D2D] px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-[#A9571F] disabled:opacity-50"
                  >
                    <Sparkles className="h-4 w-4" />
                    {importingSeed
                      ? '正在补齐导入…'
                      : '补齐导入 Notion 数据（动作 / 课表 / 67 条随手记）'}
                  </button>
                )}

                <button
                  type="button"
                  onClick={handleExportJson}
                  className="flex w-full items-center justify-center gap-2 rounded-xl border border-[#E5E2D9] bg-white px-4 py-2.5 text-xs font-semibold text-[#141413] hover:bg-[#F6F5F1]"
                >
                  <Download className="h-4 w-4" />
                  导出全部数据为 JSON 备份
                </button>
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
