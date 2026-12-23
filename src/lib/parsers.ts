import type { DrillTag } from '../types';
import { DRILL_TAGS } from '../types';

export interface ParsedShareInput {
  url: string;
  title: string;
  timestamp: string;
  remainingText: string;
}

const HTTP_URL_RE = /^https?:\/\/\S+$/i;

export function isValidHttpUrl(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > 1000) return false;
  if (!HTTP_URL_RE.test(trimmed)) return false;
  try {
    const u = new URL(trimmed);
    return u.protocol === 'https:' || u.protocol === 'http:';
  } catch {
    return false;
  }
}

export function extractTimestampFromUrl(url: string): string {
  const m = url.match(/[?&#](?:t|start)=(\d+)s?/i);
  if (!m) return '';
  const totalSec = Number.parseInt(m[1], 10);
  if (Number.isNaN(totalSec) || totalSec <= 0) return '';
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

/**
 * Parses timestamps like "01:39", "1:02:05", "99s", "1m39s", or "99" into seconds.
 */
export function parseTimestampToSeconds(raw: string): number | null {
  const cleaned = raw.trim().replace(/^@+/, '').toLowerCase();
  if (!cleaned) return null;

  // HH:MM:SS or MM:SS
  const colonMatch = cleaned.match(/^(\d{1,2}):(\d{1,2})(?::(\d{1,2}))?$/);
  if (colonMatch) {
    const p1 = Number.parseInt(colonMatch[1], 10);
    const p2 = Number.parseInt(colonMatch[2], 10);
    const p3 = colonMatch[3] !== undefined ? Number.parseInt(colonMatch[3], 10) : null;
    const total = p3 !== null ? p1 * 3600 + p2 * 60 + p3 : p1 * 60 + p2;
    return total > 0 ? total : null;
  }

  // e.g. 1h2m3s, 2m30s, 99s
  const hmsMatch = cleaned.match(/^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s?)?$/);
  if (hmsMatch && (hmsMatch[1] || hmsMatch[2] || hmsMatch[3])) {
    const h = hmsMatch[1] ? Number.parseInt(hmsMatch[1], 10) : 0;
    const m = hmsMatch[2] ? Number.parseInt(hmsMatch[2], 10) : 0;
    const s = hmsMatch[3] ? Number.parseInt(hmsMatch[3], 10) : 0;
    const total = h * 3600 + m * 60 + s;
    return total > 0 ? total : null;
  }

  return null;
}

/**
 * Returns a video URL with the jump timestamp attached for platforms that support it
 * (Bilibili `?t=`, YouTube `?t=...s`, Vimeo `#t=...s`).
 */
export function buildTimestampedVideoUrl(rawUrl: string, timestamp?: string): string {
  const url = rawUrl.trim();
  if (!url || !timestamp) return url;
  const sec = parseTimestampToSeconds(timestamp);
  if (!sec) return url;

  try {
    const u = new URL(url);
    const host = u.hostname.toLowerCase();
    if (host.includes('bilibili.com')) {
      u.searchParams.set('t', String(sec));
      return u.toString();
    }
    if (host.includes('youtube.com') || host.includes('youtu.be')) {
      u.searchParams.set('t', `${sec}s`);
      return u.toString();
    }
    if (host.includes('vimeo.com')) {
      u.hash = `t=${sec}s`;
      return u.toString();
    }
    return url;
  } catch {
    return url;
  }
}

export function isPdfUrl(url: string): boolean {
  try {
    const pathname = new URL(url).pathname.toLowerCase();
    return pathname.endsWith('.pdf');
  } catch {
    return url.toLowerCase().includes('.pdf');
  }
}

export type VideoPlatformId =
  | 'pdf'
  | 'bilibili'
  | 'youtube'
  | 'xiaohongshu'
  | 'instagram'
  | 'douyin'
  | 'dropbox'
  | 'notion'
  | 'web';

export interface VideoPlatformInfo {
  id: VideoPlatformId;
  label: string;
  iconBgClass: string;
  badgeClass: string;
}

export function getVideoPlatformInfo(url: string): VideoPlatformInfo {
  if (isPdfUrl(url)) {
    return {
      id: 'pdf',
      label: 'PDF 文档',
      iconBgClass:
        'bg-[#141413] text-[#F6F5F1] group-hover:bg-[#C86D2D] group-hover:text-white',
      badgeClass: 'bg-[#EFECE5] text-[#141413]',
    };
  }
  try {
    const host = new URL(url).hostname.toLowerCase();
    if (host.includes('bilibili') || host.includes('b23.tv') || host.includes('bili2233')) {
      return {
        id: 'bilibili',
        label: 'B站',
        iconBgClass:
          'bg-[#FCE8EF] text-[#E14A76] group-hover:bg-[#FB7299] group-hover:text-white',
        badgeClass: 'bg-[#FCE8EF] text-[#C93B66]',
      };
    }
    if (host.includes('youtube') || host.includes('youtu.be')) {
      return {
        id: 'youtube',
        label: 'YouTube',
        iconBgClass:
          'bg-[#FDECEC] text-[#D92020] group-hover:bg-[#FF0000] group-hover:text-white',
        badgeClass: 'bg-[#FDECEC] text-[#C41C1C]',
      };
    }
    if (host.includes('xiaohongshu') || host.includes('xhslink')) {
      return {
        id: 'xiaohongshu',
        label: '小红书',
        iconBgClass:
          'bg-[#FFE9EC] text-[#E01E37] group-hover:bg-[#FF2442] group-hover:text-white',
        badgeClass: 'bg-[#FFE9EC] text-[#D41933]',
      };
    }
    if (host.includes('instagram')) {
      return {
        id: 'instagram',
        label: 'IG Reels',
        iconBgClass:
          'bg-[#FBEAF2] text-[#C1225B] group-hover:bg-[#E1306C] group-hover:text-white',
        badgeClass: 'bg-[#FBEAF2] text-[#B31D53]',
      };
    }
    if (host.includes('douyin')) {
      return {
        id: 'douyin',
        label: '抖音',
        iconBgClass:
          'bg-[#ECEBE6] text-[#141413] group-hover:bg-[#141413] group-hover:text-white',
        badgeClass: 'bg-[#ECEBE6] text-[#141413]',
      };
    }
    if (host.includes('dropbox')) {
      return {
        id: 'dropbox',
        label: 'Dropbox',
        iconBgClass:
          'bg-[#E7F0FF] text-[#0052D9] group-hover:bg-[#0061FF] group-hover:text-white',
        badgeClass: 'bg-[#E7F0FF] text-[#004CC9]',
      };
    }
    if (host.includes('notion.so') || host.includes('notion.site')) {
      return {
        id: 'notion',
        label: 'Notion',
        iconBgClass:
          'bg-[#EFECE5] text-[#141413] group-hover:bg-[#141413] group-hover:text-white',
        badgeClass: 'bg-[#EFECE5] text-[#141413]',
      };
    }
    return {
      id: 'web',
      label: host.replace(/^www\./, ''),
      iconBgClass:
        'bg-[#F7EAE0] text-[#C86D2D] group-hover:bg-[#C86D2D] group-hover:text-white',
      badgeClass: 'bg-[#F7EAE0] text-[#A9571F]',
    };
  } catch {
    return {
      id: 'web',
      label: '外链',
      iconBgClass:
        'bg-[#F7EAE0] text-[#C86D2D] group-hover:bg-[#C86D2D] group-hover:text-white',
      badgeClass: 'bg-[#F7EAE0] text-[#A9571F]',
    };
  }
}

export function getVideoPlatformLabel(url: string): string {
  return getVideoPlatformInfo(url).label;
}

const HEADING_TAG_PATTERNS: Array<{ tag: DrillTag; re: RegExp }> = [
  { tag: 'shooting', re: /(shooting|投篮|射篮|三分|中投|跳投|罚球)/i },
  { tag: '篮下', re: /(篮下|篮底|终结|卡位|勾手|上篮|篮板|背身|低位)/i },
  { tag: '运球', re: /(运球|突破|控球|变向|脚步|节奏|后撤步)/i },
  { tag: '球性', re: /(球性|球感|手眼|协调)/i },
  { tag: '接球', re: /(接球|三威胁|要球)/i },
  { tag: '防守', re: /(防守|防挡拆|抢断|护框|滑步|保护)/i },
  { tag: '配合', re: /(配合|挡拆|跑位|传球|空切|无球|掩护)/i },
  { tag: 'recovery', re: /(recovery|恢复|康复|拉伸|热身|护具|伤病)/i },
];

/**
 * Infers a DrillTag from an Inbox `## 标题` heading so triage modals default to matching drills.
 */
export function inferTagFromHeading(headingText: string): DrillTag | null {
  const clean = headingText.trim();
  if (!clean) return null;
  for (const { tag, re } of HEADING_TAG_PATTERNS) {
    if (re.test(clean)) return tag;
  }
  return null;
}

/**
 * Parses pasted share strings from Bilibili, Xiaohongshu, YouTube, etc.
 * Example: "【百炼2%：持球状态下假投、刺步与假传-哔哩哔哩】 https://b23.tv/r7HSG9t"
 */
export function parseShareText(raw: string): ParsedShareInput {
  const text = raw.trim();
  if (!text) {
    return { url: '', title: '', timestamp: '', remainingText: '' };
  }

  let title = '';
  let url = '';
  let remaining = text;

  const biliMatch = text.match(/【([^】]{1,180})】\s*(https?:\/\/[^\s\]）)]+)/);
  if (biliMatch) {
    title = biliMatch[1].trim();
    url = biliMatch[2].trim().replace(/[.,;!?]+$/, '');
    remaining = text.replace(biliMatch[0], '').trim();
  } else {
    const urlMatch = text.match(/(https?:\/\/[^\s\]）)]+)/);
    if (urlMatch) {
      url = urlMatch[1].trim().replace(/[.,;!?]+$/, '');
      remaining = text.replace(urlMatch[0], '').trim();
    }
  }

  if (url && !isValidHttpUrl(url)) {
    url = '';
  }

  const timestamp = url ? extractTimestampFromUrl(url) : '';
  return {
    url,
    title: title.slice(0, 200),
    timestamp,
    remainingText: remaining,
  };
}

export function isValidDrillTag(tag: string): tag is DrillTag {
  return (DRILL_TAGS as readonly string[]).includes(tag);
}

export function createId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}-${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;
  }
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

export function formatShortDate(iso: string): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const month = d.getMonth() + 1;
  const day = d.getDate();
  return `${month}/${day}`;
}
