import {
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  setDoc,
} from 'firebase/firestore';
import { getDb, isFirebaseConfigured } from './firebase';
import { isValidDrillTag, isValidHttpUrl } from './parsers';
import { SEED_DRILLS, SEED_INBOX, SEED_ROUTINES } from '../data/seedData';
import type { Drill, InboxNote, Routine } from '../types';

const LS_KEYS = {
  drills: 'court-lab:v1:drills',
  routines: 'court-lab:v1:routines',
  inbox: 'court-lab:v1:inbox',
  seeded: 'court-lab:v1:local-seeded',
} as const;

/**
 * Normalizes a Drill so it strictly satisfies Firestore security rules:
 * exact key set, bounded strings/arrays, valid tags, valid https?:// URLs, and valid image data URLs.
 */
export function sanitizeDrill(drill: Drill): Drill {
  const now = new Date().toISOString();
  const validTags = Array.from(new Set(drill.tags.filter(isValidDrillTag))).slice(0, 8);
  const recallCards = (drill.recallCards || [])
    .map((c) => ({
      id: String(c.id || '').slice(0, 64),
      question: String(c.question || '').trim().slice(0, 300),
      answer: String(c.answer || '').trim().slice(0, 2000),
    }))
    .filter((c) => c.id && c.question && c.answer)
    .slice(0, 40);

  const videoLinks = (drill.videoLinks || [])
    .map((v) => ({
      id: String(v.id || '').slice(0, 64),
      title: String(v.title || '').trim().slice(0, 200),
      url: String(v.url || '').trim().slice(0, 1000),
      timestamp: String(v.timestamp || '').trim().slice(0, 40),
    }))
    .filter((v) => v.id && isValidHttpUrl(v.url))
    .slice(0, 15);

  const images = (drill.images || [])
    .map((img) => ({
      id: String(img.id || '').slice(0, 64),
      dataUrl: String(img.dataUrl || ''),
      caption: String(img.caption || '').trim().slice(0, 160),
    }))
    .filter(
      (img) =>
        img.id &&
        /^data:image\/(webp|jpeg|png);base64,[A-Za-z0-9+/=]+$/.test(img.dataUrl) &&
        img.dataUrl.length <= 450_000
    )
    .slice(0, 2);

  const notionUrl = isValidHttpUrl(drill.notionUrl || '')
    ? drill.notionUrl.trim().slice(0, 300)
    : '';

  return {
    id: String(drill.id).slice(0, 64),
    title: String(drill.title || '未命名动作').trim().slice(0, 120) || '未命名动作',
    tags: validTags,
    isFocus: Boolean(drill.isFocus),
    notes: String(drill.notes || '').slice(0, 12_000),
    recallCards,
    videoLinks,
    images,
    notionUrl,
    hasNotionMedia: Boolean(drill.hasNotionMedia),
    createdAt: String(drill.createdAt || now).slice(0, 40),
    updatedAt: String(drill.updatedAt || now).slice(0, 40),
  };
}

export function sanitizeRoutine(routine: Routine): Routine {
  const now = new Date().toISOString();
  const items = (routine.items || [])
    .map((item) => ({
      id: String(item.id || '').slice(0, 64),
      section: String(item.section || '').trim().slice(0, 60),
      title: String(item.title || '').trim().slice(0, 140),
      cue: String(item.cue || '').trim().slice(0, 600),
      drillId: String(item.drillId || '').trim().slice(0, 64),
      done: Boolean(item.done),
    }))
    .filter((item) => item.id && item.title)
    .slice(0, 80);

  return {
    id: String(routine.id).slice(0, 64),
    title: String(routine.title || '未命名课表').trim().slice(0, 120) || '未命名课表',
    description: String(routine.description || '').trim().slice(0, 600),
    items,
    lastTrainedAt: String(routine.lastTrainedAt || '').slice(0, 40),
    createdAt: String(routine.createdAt || now).slice(0, 40),
    updatedAt: String(routine.updatedAt || now).slice(0, 40),
  };
}

export function sanitizeInboxNote(note: InboxNote): InboxNote {
  const now = new Date().toISOString();
  const suggestedTag = isValidDrillTag(note.suggestedTag || '') ? note.suggestedTag : '';
  const videoUrl = isValidHttpUrl(note.videoUrl || '')
    ? note.videoUrl.trim().slice(0, 1000)
    : '';
  const videoTitle = videoUrl ? String(note.videoTitle || '').trim().slice(0, 200) : '';

  return {
    id: String(note.id).slice(0, 64),
    content: String(note.content || '').trim().slice(0, 40_000) || '（空白随手记）',
    suggestedTag,
    videoUrl,
    videoTitle,
    archived: Boolean(note.archived),
    createdAt: String(note.createdAt || now).slice(0, 40),
    updatedAt: String(note.updatedAt || now).slice(0, 40),
  };
}

function readLocal<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeLocal<T>(key: string, value: T): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // ignore quota errors in private mode
  }
}

export function loadInitialLocalData(): {
  drills: Drill[];
  routines: Routine[];
  inbox: InboxNote[];
} {
  const alreadySeeded = localStorage.getItem(LS_KEYS.seeded) === '1';
  if (!alreadySeeded) {
    const drills = SEED_DRILLS.map(sanitizeDrill);
    const routines = SEED_ROUTINES.map(sanitizeRoutine);
    const inbox = SEED_INBOX.map(sanitizeInboxNote);
    writeLocal(LS_KEYS.drills, drills);
    writeLocal(LS_KEYS.routines, routines);
    writeLocal(LS_KEYS.inbox, inbox);
    localStorage.setItem(LS_KEYS.seeded, '1');
    return { drills, routines, inbox };
  }
  return {
    drills: readLocal<Drill[]>(LS_KEYS.drills, []),
    routines: readLocal<Routine[]>(LS_KEYS.routines, []),
    inbox: readLocal<InboxNote[]>(LS_KEYS.inbox, []),
  };
}

export function saveLocalSnapshot(data: {
  drills?: Drill[];
  routines?: Routine[];
  inbox?: InboxNote[];
}): void {
  if (data.drills) writeLocal(LS_KEYS.drills, data.drills);
  if (data.routines) writeLocal(LS_KEYS.routines, data.routines);
  if (data.inbox) writeLocal(LS_KEYS.inbox, data.inbox);
}

/**
 * Realtime subscriptions. Each handler also receives `fromCache`:
 * true means the data came only from the local IndexedDB cache (offline / still connecting),
 * so callers must NOT treat an empty list as "the cloud is empty" (never auto-seed on cache data).
 */
export function subscribeCloudData(handlers: {
  onDrills: (drills: Drill[], fromCache: boolean) => void;
  onRoutines: (routines: Routine[], fromCache: boolean) => void;
  onInbox: (inbox: InboxNote[], fromCache: boolean) => void;
  onError: (err: Error) => void;
}): (() => void) | null {
  const db = getDb();
  if (!db) return null;

  const unsubDrills = onSnapshot(
    collection(db, 'drills'),
    { includeMetadataChanges: true },
    (snap) => {
      const list = snap.docs
        .map((d) => sanitizeDrill({ ...(d.data() as Drill), id: d.id }))
        .sort((a, b) => {
          if (a.isFocus !== b.isFocus) return a.isFocus ? -1 : 1;
          return b.updatedAt.localeCompare(a.updatedAt);
        });
      handlers.onDrills(list, snap.metadata.fromCache);
    },
    (err) => handlers.onError(err)
  );

  const unsubRoutines = onSnapshot(
    collection(db, 'routines'),
    { includeMetadataChanges: true },
    (snap) => {
      const list = snap.docs
        .map((d) => sanitizeRoutine({ ...(d.data() as Routine), id: d.id }))
        .sort((a, b) => {
          const rank = (r: Routine) =>
            r.id === 'routine-solo-default' || r.title.includes('自己')
              ? 0
              : r.id === 'routine-xianyu'
                ? 1
                : 2;
          const diff = rank(a) - rank(b);
          if (diff !== 0) return diff;
          return b.updatedAt.localeCompare(a.updatedAt);
        });
      handlers.onRoutines(list, snap.metadata.fromCache);
    },
    (err) => handlers.onError(err)
  );

  const unsubInbox = onSnapshot(
    collection(db, 'inbox'),
    { includeMetadataChanges: true },
    (snap) => {
      const list = snap.docs
        .map((d) => sanitizeInboxNote({ ...(d.data() as InboxNote), id: d.id }))
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      handlers.onInbox(list, snap.metadata.fromCache);
    },
    (err) => handlers.onError(err)
  );

  return () => {
    unsubDrills();
    unsubRoutines();
    unsubInbox();
  };
}

export async function upsertDrill(drill: Drill): Promise<Drill> {
  const clean = sanitizeDrill(drill);
  const db = getDb();
  if (db) {
    await setDoc(doc(db, 'drills', clean.id), clean);
  }
  return clean;
}

export async function removeDrill(id: string): Promise<void> {
  const db = getDb();
  if (db) {
    await deleteDoc(doc(db, 'drills', id));
  }
}

export async function upsertRoutine(routine: Routine): Promise<Routine> {
  const clean = sanitizeRoutine(routine);
  const db = getDb();
  if (db) {
    await setDoc(doc(db, 'routines', clean.id), clean);
  }
  return clean;
}

export async function removeRoutine(id: string): Promise<void> {
  const db = getDb();
  if (db) {
    await deleteDoc(doc(db, 'routines', id));
  }
}

export async function upsertInboxNote(note: InboxNote): Promise<InboxNote> {
  const clean = sanitizeInboxNote(note);
  const db = getDb();
  if (db) {
    await setDoc(doc(db, 'inbox', clean.id), clean);
  }
  return clean;
}

export async function removeInboxNote(id: string): Promise<void> {
  const db = getDb();
  if (db) {
    await deleteDoc(doc(db, 'inbox', id));
  }
}

async function writeChunked<T>(
  items: T[],
  chunkSize: number,
  writer: (item: T) => Promise<void>
): Promise<void> {
  for (let i = 0; i < items.length; i += chunkSize) {
    const slice = items.slice(i, i + chunkSize);
    await Promise.all(slice.map(writer));
  }
}

export const SCRATCHPAD_ID = 'inbox-scratchpad';

export async function syncUnifiedInboxScratchpad(
  existingNotes: InboxNote[]
): Promise<InboxNote> {
  const db = getDb();
  const seedPad = sanitizeInboxNote(SEED_INBOX[0]);
  const existingPad = existingNotes.find((n) => n.id === SCRATCHPAD_ID);

  // Preserve any custom notes the user manually typed (exclude old auto-seeded ids)
  const customNotes = existingNotes.filter(
    (n) =>
      n.id !== SCRATCHPAD_ID &&
      !n.id.startsWith('inbox-notion-') &&
      !n.id.startsWith('inbox-sample-') &&
      !n.archived
  );

  const customPrefix = customNotes
    .map((n) => (n.videoUrl ? `${n.content} ${n.videoUrl}` : n.content))
    .join('\n');

  const baseContent = existingPad ? existingPad.content : seedPad.content;
  const mergedContent = customPrefix
    ? `${customPrefix}\n${baseContent}`
    : baseContent;

  const now = new Date().toISOString();
  const unified = sanitizeInboxNote({
    ...seedPad,
    content: mergedContent,
    createdAt: existingPad?.createdAt ?? seedPad.createdAt,
    updatedAt: now,
  });

  if (db && isFirebaseConfigured) {
    await setDoc(doc(db, 'inbox', unified.id), unified);
    // Clean up legacy split docs so cloud Inbox becomes ONE clean unified block
    const toDelete = existingNotes.filter((n) => n.id !== SCRATCHPAD_ID);
    await writeChunked(toDelete, 6, (n) => deleteDoc(doc(db, 'inbox', n.id)));
  }

  return unified;
}

export async function syncMissingRoutinesToCloud(
  existingRoutineIds: Set<string>
): Promise<number> {
  const db = getDb();
  if (!db || !isFirebaseConfigured) return 0;

  const missing = SEED_ROUTINES.map(sanitizeRoutine).filter(
    (r) => !existingRoutineIds.has(r.id)
  );
  if (missing.length === 0) return 0;

  await writeChunked(missing, 4, (r) =>
    setDoc(doc(db, 'routines', r.id), r)
  );
  return missing.length;
}

export async function importNotionSeedToCloud(
  existingDrillIds: Set<string>,
  existingRoutineIds: Set<string>,
  existingInboxIds: Set<string> = new Set()
): Promise<{
  addedDrills: number;
  addedRoutines: number;
  addedInbox: number;
}> {
  const db = getDb();
  if (!db || !isFirebaseConfigured) {
    return { addedDrills: 0, addedRoutines: 0, addedInbox: 0 };
  }

  const missingDrills = SEED_DRILLS.map(sanitizeDrill).filter(
    (d) => !existingDrillIds.has(d.id)
  );
  const missingRoutines = SEED_ROUTINES.map(sanitizeRoutine).filter(
    (r) => !existingRoutineIds.has(r.id)
  );
  const missingInbox = SEED_INBOX.map(sanitizeInboxNote).filter(
    (n) => !existingInboxIds.has(n.id)
  );

  await writeChunked(missingDrills, 6, (d) =>
    setDoc(doc(db, 'drills', d.id), d)
  );
  await writeChunked(missingRoutines, 4, (r) =>
    setDoc(doc(db, 'routines', r.id), r)
  );
  await writeChunked(missingInbox, 4, (n) =>
    setDoc(doc(db, 'inbox', n.id), n)
  );

  return {
    addedDrills: missingDrills.length,
    addedRoutines: missingRoutines.length,
    addedInbox: missingInbox.length,
  };
}
