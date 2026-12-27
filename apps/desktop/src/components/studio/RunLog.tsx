import { TranslationKey } from '../../configs/TranslationKey';
import { useAppTranslation } from '../../configs/useAppTranslation';
import type { LogEntry, RunError } from '../../hooks/useStudio';

const MARK: Record<LogEntry['status'], { symbol: string; color: string }> = {
  pending: { symbol: '○', color: 'text-[#4b5672]' },
  running: { symbol: '●', color: 'text-amber-300' },
  passed: { symbol: '✓', color: 'text-emerald-400' },
  failed: { symbol: '✕', color: 'text-rose-400' },
  stopped: { symbol: '■', color: 'text-slate-400' },
};

export default function RunLog({ log, error }: { log: LogEntry[]; error: RunError | null }) {
  const { t } = useAppTranslation();

  function errorText(value: RunError): string {
    if (value.type === 'message') return value.text;
    if (value.type === 'deviceMismatch') return t(TranslationKey.StudioErrorDevice, { device: value.expected, selected: value.selected });
    const { code, detail } = value.error;
    if (code === 'yaml') return t(TranslationKey.StudioErrorYaml, { detail });
    if (code === 'root') return t(TranslationKey.StudioErrorRoot);
    if (code === 'steps') return t(TranslationKey.StudioErrorSteps);
    return t(TranslationKey.StudioErrorStep, { step: Number(detail) });
  }

  if (!error && log.length === 0) return null;
  return <div aria-live="polite" className="max-h-44 overflow-y-auto border-t border-[#1d2538] px-4 py-3 font-mono text-xs leading-6">
    {error && <p role="alert" className="break-words text-rose-300">{errorText(error)}</p>}
    <ol>{log.map((entry, index) => <li key={index} className="text-[#c6cde0]">
      <span className={`mr-2 ${MARK[entry.status].color}`} aria-hidden="true">{MARK[entry.status].symbol}</span>
      <span className="break-all">{entry.label}</span>
      {entry.failure && <p className="ml-5 break-words text-rose-300">{entry.failure.type === 'timeout'
        ? t(TranslationKey.StudioErrorTimeout, { expected: entry.failure.expected, actual: entry.failure.actual ?? '—' })
        : entry.failure.text}</p>}
    </li>)}</ol>
  </div>;
}
