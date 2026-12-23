import { ExternalLink, FileText, Play } from 'lucide-react';
import type { VideoLink } from '../types';
import {
  buildTimestampedVideoUrl,
  getVideoPlatformInfo,
  isPdfUrl,
  type VideoPlatformId,
} from '../lib/parsers';

export function VideoSourceIcon({
  platform,
  className = 'h-4 w-4',
}: {
  platform: VideoPlatformId;
  className?: string;
}) {
  switch (platform) {
    case 'pdf':
      return <FileText className={className} />;
    case 'bilibili':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
          <path d="M8 4l3 3M16 4l-3 3" />
          <rect x="3" y="7" width="18" height="13" rx="3" />
          <path d="M9 12.5v2M15 12.5v2" />
        </svg>
      );
    case 'youtube':
      return (
        <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
          <path d="M21.6 7.2a2.7 2.7 0 0 0-1.9-1.9C18 4.8 12 4.8 12 4.8s-6 0-7.7.5a2.7 2.7 0 0 0-1.9 1.9C2 8.9 2 12 2 12s0 3.1.4 4.8a2.7 2.7 0 0 0 1.9 1.9c1.7.5 7.7.5 7.7.5s6 0 7.7-.5a2.7 2.7 0 0 0 1.9-1.9c.4-1.7.4-4.8.4-4.8s0-3.1-.4-4.8ZM10 15.2V8.8l5.3 3.2-5.3 3.2Z" />
        </svg>
      );
    case 'xiaohongshu':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
          <path d="M5 4h11a3 3 0 0 1 3 3v13H7a2 2 0 0 1-2-2V4Z" />
          <path d="M9 9h6M9 13h4" />
        </svg>
      );
    case 'dropbox':
      return (
        <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
          <path d="M7.5 3.5L2 7l5.5 3.5L12 7 7.5 3.5Zm9 0L12 7l4.5 3.5L22 7l-5.5-3.5ZM2 14l5.5 3.5L12 14l-4.5-3.5L2 14Zm14.5-3.5L12 14l4.5 3.5L22 14l-5.5-3.5ZM12 15.3l-4.5 3.5L12 21.5l4.5-2.7-4.5-3.5Z" />
        </svg>
      );
    case 'douyin':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
          <path d="M14 4v11.5a3.5 3.5 0 1 1-2.5-3.35" />
          <path d="M14 4c.8 2.4 2.5 4 5 4.3" />
        </svg>
      );
    case 'instagram':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
          <rect x="3" y="3" width="18" height="18" rx="5" />
          <circle cx="12" cy="12" r="4" />
          <circle cx="17.5" cy="6.5" r="1" fill="currentColor" stroke="none" />
        </svg>
      );
    case 'notion':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
          <rect x="4" y="4" width="16" height="16" rx="2.5" />
          <path d="M9 16V8l6 8V8" />
        </svg>
      );
    default:
      return <Play className={`${className} fill-current`} />;
  }
}

export function VideoLinkCard({
  vid,
  large = false,
}: {
  vid: VideoLink;
  large?: boolean;
}) {
  const info = getVideoPlatformInfo(vid.url);
  const pdf = isPdfUrl(vid.url);
  const href = buildTimestampedVideoUrl(vid.url, vid.timestamp);
  const hasJump = Boolean(vid.timestamp) && href !== vid.url;

  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className={`group flex items-center justify-between gap-3 rounded-xl border border-[#E5E2D9] bg-white transition hover:border-[#C86D2D]/45 hover:bg-[#FCFBF8] ${
        large ? 'px-4 py-3.5' : 'px-4 py-3'
      }`}
    >
      <div className="flex min-w-0 items-center gap-3">
        <span
          className={`flex shrink-0 items-center justify-center rounded-lg transition ${
            large ? 'h-10 w-10' : 'h-9 w-9'
          } ${info.iconBgClass}`}
        >
          <VideoSourceIcon platform={info.id} className={large ? 'h-4.5 w-4.5' : 'h-4 w-4'} />
        </span>
        <div className="min-w-0">
          <div
            className={`truncate font-semibold text-[#141413] ${
              large ? 'text-[15px]' : 'text-[14px]'
            }`}
          >
            {vid.title || vid.url}
          </div>
          <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-[#8C8A83]">
            <span
              className={`inline-flex items-center rounded px-1.5 py-0.5 text-[10.5px] font-semibold ${info.badgeClass}`}
            >
              {info.label}
            </span>
            {pdf && (
              <span className="rounded bg-[#F7EAE0] px-1.5 py-0.5 text-[10.5px] font-semibold text-[#A9571F]">
                直接阅读
              </span>
            )}
            {vid.timestamp && (
              <span
                title={hasJump ? '点击直跳至该时间点' : undefined}
                className="rounded bg-[#EFECE5] px-1.5 py-0.5 font-mono text-[11px] font-medium text-[#141413]"
              >
                {hasJump ? `▶ ${vid.timestamp}` : `@${vid.timestamp}`}
              </span>
            )}
          </div>
        </div>
      </div>
      <ExternalLink className="h-4 w-4 shrink-0 text-[#8C8A83] transition group-hover:text-[#C86D2D]" />
    </a>
  );
}
