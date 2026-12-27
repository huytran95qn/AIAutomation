import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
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
      action: action?.action,
      actionLabel: action?.title,
      detail: analysis?.detail ?? action?.detail ?? error?.detail ?? entries[0].detail,
      screenshot: [...entries].reverse().find(log => log.screenshot)?.screenshot,
      status: error?.status ?? (entries.some(log => log.status === 'running') ? 'running' : 'success'),
    };
  });
}

/** Theo dõi một lượt test: màn hình thiết bị bên trái, các bước AI thực hiện bên phải. */
export default function RunDialog({ title, statusText, running, taskPlan, logs, devices, onStop, onClose }: Props) {
  const { t } = useAppTranslation();
  const steps = useMemo(() => groupSteps(logs, taskPlan), [logs, taskPlan]);
  const serials = useMemo(
    () => [...new Set([...(taskPlan?.tasks.flatMap(task => task.devices) ?? []), ...steps.map(step => step.deviceSerial)])],
    [taskPlan, steps],
  );
  const [picked, setPicked] = useState('');
  const serial = serials.includes(picked) ? picked : serials[0] ?? '';
  const deviceSteps = steps.filter(step => step.deviceSerial === serial);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [openedWhileRunning] = useState(running);
  const list = useRef<HTMLDivElement>(null);
  const device = devices.find(item => item.serial === serial);
  const screenshot = [...deviceSteps].reverse().find(step => step.screenshot)?.screenshot ?? null;

  useEffect(() => {
    if (!expanded && list.current) list.current.scrollTop = list.current.scrollHeight;
  }, [deviceSteps.length, serial]);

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
        className="flex h-[min(780px,92vh)] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl"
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

        {serials.length > 0 && (
          <div className="flex flex-wrap gap-1.5 border-b border-slate-100 px-5 py-2">
            {serials.map(item => (
              <button
                key={item}
                type="button"
                aria-pressed={item === serial}
                onClick={() => {
                  setPicked(item);
                  setExpanded(null);
                }}
                className={`rounded-full px-3 py-1.5 text-[10px] font-semibold ${
                  item === serial ? 'bg-violet-100 text-violet-700' : 'text-slate-500 hover:bg-slate-100'
                }`}
              >
                {item} · {friendlyDeviceName(devices.find(entry => entry.serial === item) ?? { serial: item, model: null, state: 'device' })}
              </button>
            ))}
          </div>
        )}

        <div className="min-h-0 flex-1 overflow-y-auto md:flex md:overflow-hidden">
          <div className="border-slate-100 p-4 md:w-[300px] md:shrink-0 md:border-r">
            <LiveScreen
              key={serial}
              serial={serial}
              ready={device?.state === 'device'}
              autoStart={openedWhileRunning}
              screenshot={screenshot}
            />
          </div>
          <div ref={list} className="min-w-0 flex-1 space-y-1.5 p-4 md:overflow-y-auto">
            {deviceSteps.length === 0 && (
              <p className="rounded-lg bg-slate-50 px-3 py-4 text-[10px] text-slate-500">{t(TranslationKey.AssistantWaitingFirstStep)}</p>
            )}
            {deviceSteps.map((step, index) => {
              const open = expanded === step.key;
              return (
                <Fragment key={step.key}>
                {step.taskId !== deviceSteps[index - 1]?.taskId && (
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
                    <span className={`h-2 w-2 shrink-0 rounded-full ${
                      step.status === 'running' ? 'animate-pulse bg-amber-400' : step.status === 'error' ? 'bg-rose-500' : 'bg-emerald-500'
                    }`} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[10px] text-slate-700">{step.title}</span>
                      {step.actionLabel && <span className="mt-0.5 block truncate text-[9px] text-slate-400">{step.actionLabel}</span>}
                    </span>
                    <span className="shrink-0 text-[9px] text-slate-400">{t(TranslationKey.AssistantStep, { step: index + 1 })}</span>
                  </button>
                  {open && (
                    <div className="border-t border-slate-100 p-3">
                      <p className="whitespace-pre-wrap break-words rounded-lg bg-slate-50 p-3 text-[11px] leading-5 text-slate-600">{step.detail}</p>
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
