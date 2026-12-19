export const DRILL_TAGS = [
  'shooting',
  '篮下',
  '运球',
  '球性',
  '接球',
  '防守',
  '配合',
  'recovery',
] as const;

export type DrillTag = (typeof DRILL_TAGS)[number];

export const TAG_LABELS: Record<DrillTag, string> = {
  shooting: 'Shooting',
  篮下: '篮下',
  运球: '运球',
  球性: '球性',
  接球: '接球',
  防守: '防守',
  配合: '配合',
  recovery: 'Recovery',
};

export interface RecallCard {
  id: string;
  question: string;
  answer: string;
}

export interface VideoLink {
  id: string;
  title: string;
  url: string;
  timestamp: string;
}

export interface DrillImage {
  id: string;
  dataUrl: string;
  caption: string;
}

export interface Drill {
  id: string;
  title: string;
  tags: DrillTag[];
  isFocus: boolean;
  notes: string;
  recallCards: RecallCard[];
  videoLinks: VideoLink[];
  images: DrillImage[];
  notionUrl: string;
  hasNotionMedia: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface RoutineItem {
  id: string;
  section: string;
  title: string;
  cue: string;
  drillId: string;
  done: boolean;
}

export interface Routine {
  id: string;
  title: string;
  description: string;
  items: RoutineItem[];
  lastTrainedAt: string;
  createdAt: string;
  updatedAt: string;
}

export interface InboxNote {
  id: string;
  content: string;
  suggestedTag: string;
  videoUrl: string;
  videoTitle: string;
  archived: boolean;
  createdAt: string;
  updatedAt: string;
}

export type ActiveTab = 'drills' | 'routines' | 'inbox';

export type SyncStatus =
  | { mode: 'cloud'; state: 'connecting' | 'synced' | 'offline' | 'error'; message?: string }
  | { mode: 'local'; state: 'ready'; message?: string };
