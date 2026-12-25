import type { ReactNode } from 'react';

export type IconName = 'spark' | 'chat' | 'phone' | 'grid' | 'file' | 'settings' | 'plus' | 'send' | 'clip';

export default function Icon({ name, className = 'h-[18px] w-[18px]' }: { name: IconName; className?: string }) {
  const paths: Record<IconName, ReactNode> = {
    spark: <><path d="M12 2l1.9 6.1L20 10l-6.1 1.9L12 18l-1.9-6.1L4 10l6.1-1.9L12 2z"/><path d="M19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z"/></>,
    chat: <><path d="M21 11.5a8.5 8.5 0 0 1-8.5 8.5H5l1.5-3.5A8.5 8.5 0 1 1 21 11.5z"/><path d="M8 11h8M8 14h5"/></>,
    phone: <><rect x="6" y="2" width="12" height="20" rx="2.5"/><path d="M10 5h4M11 19h2"/></>,
    grid: <><rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/></>,
    file: <><path d="M6 3h8l4 4v14H6z"/><path d="M14 3v5h5M9 12h6M9 16h6"/></>,
    settings: <><circle cx="12" cy="12" r="3"/><path d="M19 12a7 7 0 0 0-.1-1l1.5-1.2-1.5-2.6-1.8.6a7 7 0 0 0-1.7-1L15 5h-3l-.5 1.8a7 7 0 0 0-1.7 1L8 7.2 6.5 9.8 8 11a7 7 0 0 0 0 2l-1.5 1.2L8 16.8l1.8-.6a7 7 0 0 0 1.7 1L12 19h3l.4-1.8a7 7 0 0 0 1.7-1l1.8.6 1.5-2.6L18.9 13c.1-.3.1-.7.1-1z"/></>,
    plus: <path d="M12 5v14M5 12h14"/>,
    send: <path d="M4 12l16-8-4 16-4-6-8-2zM12 14l8-10"/>,
    clip: <path d="M8 12l5-5a3 3 0 0 1 4 4l-7 7a5 5 0 0 1-7-7l8-8"/>,
  };
  return <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{paths[name]}</svg>;
}