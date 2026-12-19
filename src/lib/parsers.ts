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
  const m = url.match(/[?&](?:t|start)=(\d+)s?/i);
  if (!m) return '';
  const totalSec = Number.parseInt(m[1], 10);
  if (Number.isNaN(totalSec) || totalSec <= 0) return '';
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function isPdfUrl(url: string): boolean {
  try {
    const pathname = new URL(url).pathname.toLowerCase();
    return pathname.endsWith('.pdf');
  } catch {
    return url.toLowerCase().includes('.pdf');
  }
}

export function getVideoPlatformLabel(url: string): string {
  if (isPdfUrl(url)) return 'PDF 文档';
  try {
    const host = new URL(url).hostname.toLowerCase();
    if (host.includes('bilibili') || host.includes('b23.tv') || host.includes('bili2233')) {
      return 'B站';
    }
    if (host.includes('youtube') || host.includes('youtu.be')) {
      return 'YouTube';
    }
    if (host.includes('xiaohongshu') || host.includes('xhslink')) {
      return '小红书';
    }
    if (host.includes('instagram')) {
      return 'IG Reels';
    }
    if (host.includes('douyin')) {
      return '抖音';
    }
    if (host.includes('notion.so') || host.includes('notion.site')) {
      return 'Notion';
    }
    return host.replace(/^www\./, '');
  } catch {
    return '外链';
  }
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
