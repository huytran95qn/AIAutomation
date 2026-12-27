import { useRef, type ReactNode } from 'react';
import Icon from '../Icon';
import { TranslationKey } from '../../configs/TranslationKey';
import { useAppTranslation } from '../../configs/useAppTranslation';
import type { RunStatus } from '../../hooks/useStudio';

const STATUS_STYLE: Record<RunStatus, { label: TranslationKey; badge: string; dot: string }> = {
  stopped: { label: TranslationKey.StudioStatusStopped, badge: 'bg-slate-800 text-slate-300', dot: 'bg-slate-400' },
  running: { label: TranslationKey.StudioStatusRunning, badge: 'bg-amber-500/10 text-amber-300', dot: 'bg-amber-400' },
  passed: { label: TranslationKey.StudioStatusPassed, badge: 'bg-emerald-500/10 text-emerald-300', dot: 'bg-emerald-400' },
  failed: { label: TranslationKey.StudioStatusFailed, badge: 'bg-rose-500/10 text-rose-300', dot: 'bg-rose-400' },
};

type Props = {
  fileName: string;
  value: string;
  onChange: (value: string) => void;
  status: RunStatus;
  onToggleRun: () => void;
  runDisabled: boolean;
  children?: ReactNode;
};

/** Trình soạn YAML đơn giản: textarea có số dòng, thanh trạng thái và nút chạy. */
export default function YamlEditor({ fileName, value, onChange, status, onToggleRun, runDisabled, children }: Props) {
  const { t } = useAppTranslation();
  const gutterRef = useRef<HTMLDivElement>(null);
  const lineCount = value.split('\n').length;
  const running = status === 'running';
  const style = STATUS_STYLE[status];

  return <section aria-label={t(TranslationKey.StudioScriptLabel)} className="flex min-h-[540px] flex-col overflow-hidden rounded-[13px] border border-[#1d2538] bg-[#0b0f1a] shadow-[0_4px_20px_#1a2c4c14]">
    <header className="flex flex-wrap items-center gap-3 border-b border-[#1d2538] px-4 py-3">
      <span className="grid h-8 w-8 place-items-center rounded-lg bg-[#7768f8] text-white"><Icon name="file" className="h-4 w-4" /></span>
      <span className="min-w-0 truncate font-mono text-sm font-semibold text-[#e5e9f4]">{fileName}</span>
      <span role="status" className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-semibold ${style.badge}`}>
        <span className={`h-1.5 w-1.5 rounded-full ${style.dot}`} aria-hidden="true" />
        {t(style.label)}
      </span>
      <button type="button" onClick={onToggleRun} disabled={runDisabled} aria-label={running ? t(TranslationKey.StudioStop) : t(TranslationKey.StudioRun)} title={running ? t(TranslationKey.StudioStop) : t(TranslationKey.StudioRun)} className="ml-auto grid h-9 w-9 place-items-center rounded-full border border-emerald-500/40 text-emerald-400 hover:bg-emerald-500/10 disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline focus-visible:outline-2 focus-visible:outline-violet-400">
        {running
          ? <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="currentColor" aria-hidden="true"><rect x="5" y="5" width="14" height="14" rx="2" /></svg>
          : <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M10 8.5v7l5.5-3.5z" fill="currentColor" /></svg>}
      </button>
    </header>
    <div className="flex min-h-0 flex-1 font-mono text-sm leading-6">
      <div ref={gutterRef} aria-hidden="true" className="select-none overflow-hidden border-r border-[#1d2538] px-3 py-4 text-right text-[#4b5672]">
        {Array.from({ length: lineCount }, (_, index) => <div key={index}>{index + 1}</div>)}
      </div>
      <textarea
        value={value}
        onChange={event => onChange(event.target.value)}
        onScroll={event => { if (gutterRef.current) gutterRef.current.scrollTop = event.currentTarget.scrollTop; }}
        spellCheck={false}
        aria-label={t(TranslationKey.StudioScriptLabel)}
        className="min-h-0 flex-1 resize-none whitespace-pre bg-transparent px-4 py-4 text-[#e5e9f4] outline-none focus-visible:ring-1 focus-visible:ring-violet-400"
      />
    </div>
    {children}
  </section>;
}
