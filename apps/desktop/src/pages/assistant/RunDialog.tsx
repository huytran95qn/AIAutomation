import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import { stepStatus } from '../../application/useCases/stepStatus';
import LiveScreen from '../../components/run/LiveScreen';
import { TranslationKey } from '../../configs/TranslationKey';
import { useAppTranslation } from '../../configs/useAppTranslation';
import type { ConversationLog } from '../../hooks/useConversation';
import { friendlyDeviceName } from '../../shared/deviceDisplay';
import type { Device, TaskPlan } from '../../types/android';

type Props = {
  title: string;
  statusText: string;
  running: boolean;
  taskPlan: TaskPlan | null;
  logs: ConversationLog[];
  devices: Device[];
  /** Serials in `@` mention order: the first is A, the second B. */
  mentioned: string[];
  onRefreshDevices: () => void;
  onStop: () => void;
  onClose: () => void;
};

function groupSteps(logs: ConversationLog[], taskPlan: TaskPlan | null) {
  const grouped = new Map<string, ConversationLog[]>();
  for (const log of logs) {
    // Log của cả phiên (ví dụ bấm Dừng) không thuộc thiết bị nào.
    if (!log.deviceSerial) continue;
    const key = `${log.deviceSerial}:${log.taskId}:${log.step}`;
    grouped.set(key, [...(grouped.get(key) ?? []), log]);
  }
  return [...grouped.entries()].map(([key, entries]) => {
    const action = entries.find(log => log.type === 'action');
    const analysis = [...entries].reverse().find(log => log.type === 'analysis');
    const success = entries.find(log => log.type === 'success');
    const error = [...entries].reverse().find(log => log.status === 'error');
    return {
      key,
      taskId: entries[0].taskId,
      deviceSerial: entries[0].deviceSerial,
      taskTitle: taskPlan?.tasks.find(task => task.id === entries[0].taskId)?.title ?? entries[0].title,
      title: success?.detail ?? analysis?.detail ?? action?.detail ?? error?.detail ?? entries[0].title,
      answered: Boolean(analysis ?? action ?? error),
      action: action?.action,
      actionLabel: action?.title,
      detail: analysis?.detail ?? action?.detail ?? error?.detail ?? entries[0].detail,
      screenshot: [...entries].reverse().find(log => log.screenshot)?.screenshot,
      phase: entries.find(log => log.status === 'running')?.phase,
      status: stepStatus(entries),
    };
  });
}

/** Theo dõi một lượt test: màn hình thiết bị bên trái, các bước AI thực hiện bên phải. */
export default function RunDialog({ title, statusText, running, taskPlan, logs, devices, mentioned, onRefreshDevices, onStop, onClose }: Props) {
  const { t } = useAppTranslation();
  const steps = useMemo(() => groupSteps(logs, taskPlan), [logs, taskPlan]);
  const serials = useMemo(() => {
    const used = new Set([...(taskPlan?.tasks.flatMap(task => task.devices) ?? []), ...steps.map(step => step.deviceSerial)]);
    const order = (serial: string) => (mentioned.indexOf(serial) + 1) || mentioned.length + 1;
    return [...used].sort((a, b) => order(a) - order(b));
  }, [taskPlan, steps, mentioned]);
  const several = serials.length > 1;
  const role = (serial: string) => String.fromCharCode(65 + serials.indexOf(serial));
  // An empty filter shows every device.
  const [filter, setFilter] = useState('');
  const numbered = useMemo(() => {
    const counts = new Map<string, number>();
    return steps.map(step => {
      const number = (counts.get(step.deviceSerial) ?? 0) + 1;
      counts.set(step.deviceSerial, number);
      return { ...step, number };
    });
  }, [steps]);
  const shown = filter ? numbered.filter(step => step.deviceSerial === filter) : numbered;
  const [expanded, setExpanded] = useState<string | null>(null);
  const [openedWhileRunning] = useState(running);
  const list = useRef<HTMLDivElement>(null);

  const statusLabel = {
    running: t(TranslationKey.AssistantRunning),
    success: t(TranslationKey.AssistantCompleted),
    error: t(TranslationKey.AssistantFailed),
    cancelled: t(TranslationKey.AssistantCancelled),
  };
  // Until the AI answers there is no reason to show, only what the step is waiting for.
  const summary = (step: (typeof steps)[number]) => {
    if (step.status === 'running' && step.phase) {
      return t(step.phase === 'capturing' ? TranslationKey.AssistantCapturing : TranslationKey.AssistantAnalyzing);
    }
    // A step stopped before the AI answered still carries the capture log's title.
    return step.status === 'cancelled' && !step.answered ? statusLabel.cancelled : step.title;
  };

  useEffect(() => {
    if (!expanded && list.current) list.current.scrollTop = list.current.scrollHeight;
  }, [shown.length, filter]);

  useEffect(() => {
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', closeOnEscape);
    return () => window.removeEventListener('keydown', closeOnEscape);
  }, [onClose]);

  return (
    <div
      role="presentation"
      className="fixed inset-0 z-50 grid place-items-center bg-slate-950/45 p-4"
      onMouseDown={event => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="run-dialog-title"
        style={{ maxWidth: Math.max(896, 420 + serials.length * 290) }}
        className="flex h-[min(780px,92vh)] w-full flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl"
      >
        <header className="flex items-center gap-3 border-b border-slate-100 px-5 py-4">
          <div className="min-w-0 flex-1">
            <h2 id="run-dialog-title" className="truncate text-sm font-bold text-slate-800">{title}</h2>
            <p role="status" className="mt-1 text-[10px] font-semibold text-violet-600">{statusText}</p>
          </div>
          {running && (
            <button type="button" onClick={onStop} className="rounded-lg bg-rose-50 px-3 py-2 text-[10px] font-semibold text-rose-700">
              {t(TranslationKey.AssistantStop)}
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            className="grid h-8 w-8 place-items-center rounded-lg bg-slate-100 text-lg text-slate-500 hover:bg-slate-200"
            aria-label={t(TranslationKey.CommonClose)}
          >
            ×
          </button>
        </header>

        <div className="min-h-0 flex-1 overflow-y-auto md:flex md:overflow-hidden">
          {serials.length > 0 && (
            <div
              style={{ width: serials.length * 290 }}
              className="flex max-w-full gap-3 overflow-x-auto border-slate-100 p-4 md:max-w-[calc(100%-340px)] md:shrink-0 md:overflow-hidden md:border-r"
            >
              {serials.map(serial => {
                const device = devices.find(item => item.serial === serial);
                const name = friendlyDeviceName(device ?? { serial, model: null, state: 'device' });
                return (
                  <LiveScreen
                    key={serial}
                    serial={serial}
                    label={`${several ? `${role(serial)} · ` : ''}${name} · ${serial}`}
                    state={device?.state}
                    autoStart={openedWhileRunning}
                    screenshot={[...numbered].reverse().find(step => step.deviceSerial === serial && step.screenshot)?.screenshot ?? null}
                    onRefreshDevices={onRefreshDevices}
                  />
                );
              })}
            </div>
          )}
          <div ref={list} className="min-w-0 flex-1 space-y-1.5 p-4 md:overflow-y-auto">
            {several && (
              <div className="flex flex-wrap gap-1.5">
                {['', ...serials].map(item => (
                  <button
                    key={item}
                    type="button"
                    aria-pressed={item === filter}
                    onClick={() => {
                      setFilter(item);
                      setExpanded(null);
                    }}
                    className={`rounded-full px-3 py-1.5 text-[10px] font-semibold ${
                      item === filter ? 'bg-violet-100 text-violet-700' : 'text-slate-500 hover:bg-slate-100'
                    }`}
                  >
                    {item ? role(item) : t(TranslationKey.AssistantAllDevices)}
                  </button>
                ))}
              </div>
            )}
            {shown.length === 0 && (
              <p className="rounded-lg bg-slate-50 px-3 py-4 text-[10px] text-slate-500">{t(TranslationKey.AssistantWaitingFirstStep)}</p>
            )}
            {shown.map((step, index) => {
              const open = expanded === step.key;
              return (
                <Fragment key={step.key}>
                {step.taskId !== shown[index - 1]?.taskId && (
                  <h3 className="pt-2 text-[11px] font-bold text-slate-700 first:pt-0">{step.taskTitle}</h3>
                )}
                <div className="rounded-lg border border-slate-200 bg-white">
                  <button
                    type="button"
                    aria-expanded={open}
                    onClick={() => setExpanded(open ? null : step.key)}
                    className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2.5 text-left hover:bg-violet-50/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-500"
                  >
                    <span className={`text-[13px] text-slate-300 transition ${open ? 'rotate-90' : ''}`} aria-hidden="true">›</span>
                    <span role="img" aria-label={statusLabel[step.status]} title={statusLabel[step.status]} className="grid h-3.5 w-3.5 shrink-0 place-items-center text-[12px] font-bold leading-none">
                      {step.status === 'running'
                        ? <span className="h-3 w-3 animate-spin rounded-full border-2 border-amber-400 border-t-transparent" />
                        : step.status === 'success'
                          ? <span className="text-emerald-500">✓</span>
                          : step.status === 'error'
                            ? <span className="text-rose-500">✕</span>
                            : <span className="h-2 w-2 rounded-full bg-slate-400" />}
                    </span>
                    {several && (
                      <span className="shrink-0 rounded bg-violet-100 px-1.5 py-0.5 text-[9px] font-bold text-violet-700">{role(step.deviceSerial)}</span>
                    )}
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[10px] text-slate-700">{summary(step)}</span>
                      {step.actionLabel && <span className="mt-0.5 block truncate text-[9px] text-slate-400">{step.actionLabel}</span>}
                    </span>
                    <span className="shrink-0 text-[9px] text-slate-400">{t(TranslationKey.AssistantStep, { step: step.number })}</span>
                  </button>
                  {open && (
                    <div className="border-t border-slate-100 p-3">
                      <p className="whitespace-pre-wrap break-words rounded-lg bg-slate-50 p-3 text-[11px] leading-5 text-slate-600">{step.answered ? step.detail : summary(step)}</p>
                      {step.action && (
                        <pre className="mt-3 overflow-x-auto rounded-lg bg-slate-900 p-3 text-[10px] leading-5 text-slate-100">
                          {JSON.stringify(step.action, null, 2)}
                        </pre>
                      )}
                      {step.screenshot && (
                        <img
                          src={step.screenshot}
                          alt={t(TranslationKey.MonitorScreenshotAlt, { device: step.deviceSerial })}
                          className="mt-3 max-h-[420px] w-full rounded-xl border border-slate-200 bg-slate-50 object-contain"
                        />
                      )}
                    </div>
                  )}
                </div>
                </Fragment>
              );
            })}
          </div>
        </div>
      </section>
    </div>
  );
}
