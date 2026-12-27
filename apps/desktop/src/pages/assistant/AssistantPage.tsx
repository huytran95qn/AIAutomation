import { type ChangeEvent, type FormEvent, type KeyboardEvent, useContext, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { SidebarSlotContext } from '../../layouts/sidebarSlot';
import { TranslationKey } from '../../configs/TranslationKey';
import { useAppTranslation } from '../../configs/useAppTranslation';
import Icon from '../../components/Icon';
import {
  CLAUDE_MODELS,
  useConversation,
  type ClaudeModel,
} from '../../hooks/useConversation';
import AndroidMonitor from '../devices/AndroidMonitor';
import RuleReview from './RuleReview';
import RunHistory from './RunHistory';
import { friendlyDeviceName } from '../../shared/deviceDisplay';
import { mentionedDeviceSerials } from '../../hooks/useConversation';

function resultParagraphs(text: string): string[] {
  return text
    .split(/\n+/)
    .map(paragraph => paragraph.trim())
    .filter(Boolean);
}

export default function AssistantPage() {
  const { t } = useAppTranslation();
  const [prompt, setPrompt] = useState("");
  const [selectedStep, setSelectedStep] = useState<string | null>(null);
  const [mentionOpen, setMentionOpen] = useState(false);
  const [activeMentionIndex, setActiveMentionIndex] = useState(0);
  const conversation = useConversation();
  const sidebarSlot = useContext(SidebarSlotContext);
  const processSteps = useMemo(() => {
    const grouped = new Map<string, typeof conversation.logs>();
    for (const log of conversation.logs) {
      const key = `${log.deviceSerial}:${log.taskId}:${log.step}`;
      const logs = grouped.get(key) ?? [];
      logs.push(log);
      grouped.set(key, logs);
    }
    return [...grouped.entries()].map(([key, logs]) => {
      const step = logs[0].step;
      const action = logs.find(log => log.type === 'action');
      const analysis = [...logs].reverse().find(log => log.type === 'analysis');
      const success = logs.find(log => log.type === 'success');
      const error = [...logs].reverse().find(log => log.status === 'error');
      const screenshot = [...logs].reverse().find(log => log.screenshot)?.screenshot;
      return {
        step,
        key,
        deviceSerial: logs[0].deviceSerial,
        taskId: logs[0].taskId,
        taskTitle: conversation.taskPlan?.tasks.find(task => task.id === logs[0].taskId)?.title
          ?? logs[0].title,
        title: success?.detail ?? analysis?.detail ?? action?.detail ?? error?.detail ?? logs[0].title,
        action: action?.action,
        actionLabel: action?.title,
        detail: analysis?.detail ?? action?.detail ?? error?.detail ?? logs[0].detail,
        screenshot,
        status: error?.status ?? (logs.some(log => log.status === 'running') ? 'running' : 'success'),
        timestamp: logs[logs.length - 1].timestamp,
      };
    });
  }, [conversation.logs, conversation.taskPlan]);
  const selectedProcessStep = selectedStep === null
    ? null
    : processSteps.find(step => step.key === selectedStep) ?? null;
  const deviceProcesses = useMemo(() => {
    const grouped = new Map<string, typeof processSteps>();
    for (const step of processSteps) {
      const steps = grouped.get(step.deviceSerial) ?? [];
      steps.push(step);
      grouped.set(step.deviceSerial, steps);
    }
    return [...grouped.entries()];
  }, [processSteps]);
  const isRunning = conversation.status === 'running';
  const sessionGoal = conversation.messages.find(message => message.role === 'user')?.text ?? '';
  const readyDevices = conversation.devices.filter(device => device.state === 'device');
  const mentionedSerials = mentionedDeviceSerials(prompt);
  const statusText = isRunning
    ? t(TranslationKey.AssistantRunning)
    : conversation.status === 'review'
      ? t(TranslationKey.AssistantAwaitingApproval)
      : conversation.status === 'success'
        ? t(TranslationKey.AssistantCompleted)
        : conversation.status === 'error'
          ? t(TranslationKey.AssistantFailed)
          : conversation.status === 'cancelled'
            ? t(TranslationKey.AssistantCancelled)
            : t(TranslationKey.AssistantReady);
  const attention = conversation.status === 'error' || conversation.status === 'cancelled' || Boolean(conversation.error);

  function submit(event: FormEvent) {
    event.preventDefault();
    const request = prompt;
    const textarea = event.currentTarget.querySelector<HTMLTextAreaElement>('#assistant-input');
    void conversation.run(request);
    if (!conversation.available || mentionedSerials.length === 0 || !conversation.model.trim()) return;
    setPrompt('');
    if (textarea) textarea.style.height = '120px';
  }

  function updatePrompt(event: ChangeEvent<HTMLTextAreaElement>) {
    const textarea = event.currentTarget;
    textarea.style.height = 'auto';
    textarea.style.height = `${Math.min(Math.max(textarea.scrollHeight, 120), 320)}px`;
    setPrompt(event.target.value);
    setMentionOpen(/(?:^|\s)@[^@\s]*$/.test(event.target.value));
  }

  function toggleMentionedDevice(serial: string) {
    setPrompt(previous => previous.replace(/(?:^|\s)@[^@\s]*$/, match => `${match.startsWith(' ') ? ' ' : ''}@${serial} `));
    setMentionOpen(false);
  }

  function handlePromptKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (!mentionOpen || readyDevices.length === 0) return;
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setActiveMentionIndex(previous => (previous + 1) % readyDevices.length);
      return;
    }
    if (event.key === 'ArrowUp') {
      event.preventDefault();
      setActiveMentionIndex(previous => (previous - 1 + readyDevices.length) % readyDevices.length);
      return;
    }
    if (event.key === 'Enter') {
      event.preventDefault();
      toggleMentionedDevice(readyDevices[activeMentionIndex].serial);
      return;
    }
    if (event.key === 'Escape') {
      event.preventDefault();
      setMentionOpen(false);
    }
  }

  return (
    <div className="mx-auto w-full px-4 py-6 sm:px-8 sm:py-[27px]">
      <div>
        <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="mb-[7px] text-[10px] font-extrabold tracking-[.135em] text-[#8778ef]">
              {t(TranslationKey.AssistantEyebrow)}
            </p>
            <h1 className="text-[25px] font-bold leading-tight tracking-[-.04em] text-[#1b263c]">
              {t(TranslationKey.AssistantTitle)}
            </h1>
            <p className="mt-2 text-xs text-[#8993a6]">
              {t(TranslationKey.AssistantDescription)}
            </p>
          </div>
          <button
            type="button"
            disabled={isRunning}
            onClick={() => {
              conversation.reset();
              setPrompt("");
            }}
            className="flex h-9 items-center gap-2 rounded-lg bg-[#7162ed] px-3 text-[11px] font-semibold text-white disabled:opacity-50"
          >
            <Icon name="plus" className="h-[15px] w-[15px]" />
            {t(TranslationKey.AssistantNewSession)}
          </button>
        </div>
      </div>

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_380px] xl:grid-cols-[minmax(0,1fr)_420px]">
        <section
          aria-label={t(TranslationKey.AssistantConversation)}
          className="w-full overflow-hidden lg:flex lg:h-[calc(100vh-220px)] lg:min-h-[560px] lg:flex-col rounded-[13px] border border-[#e7eaf1] bg-white shadow-[0_4px_20px_#1a2c4c08]"
        >
          <div className="flex min-h-[66px] items-center justify-between gap-2 border-b border-[#edf0f5] px-5 py-3 lg:shrink-0">
            <div className="flex items-center gap-[11px]">
              <div className="grid h-[34px] w-[34px] place-items-center rounded-[10px] bg-[#f0edff] text-[#7969ed]">
                <Icon name="spark" className="h-[17px] w-[17px]" />
              </div>
              <div>
                <h2 className="text-[13px] font-bold text-[#202b42]">{t(TranslationKey.AssistantConversation)}</h2>
                <p className="mt-1 text-[10px] text-[#a0a9b9]">{t(TranslationKey.AssistantConversationSubtitle)}</p>
              </div>
            </div>
            <span className={`rounded-full px-2.5 py-1.5 text-[10px] font-semibold ${
              conversation.status === 'success'
                ? 'bg-emerald-50 text-emerald-700'
                : conversation.status === 'error'
                  ? 'bg-rose-50 text-rose-700'
                  : isRunning
                    ? 'bg-amber-50 text-amber-700'
                    : 'bg-violet-50 text-violet-700'
            }`}>
              {isRunning ? `${statusText} ${conversation.currentStep}/${conversation.maxSteps}` : statusText}
            </span>
          </div>

          <div className="border-b border-[#edf0f5] bg-[#fcfcff] p-4 lg:shrink-0">
            <div className="grid gap-3 sm:grid-cols-1">
              <label className="text-[10px] font-semibold text-slate-500">
                {t(TranslationKey.AssistantModel)}
                <select
                  value={conversation.model}
                  onChange={event => conversation.setModel(event.target.value as ClaudeModel)}
                  disabled={isRunning}
                  className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-[11px] font-normal text-slate-700 outline-none focus:border-violet-400"
                >
                  {CLAUDE_MODELS.map(model => (
                    <option key={model} value={model}>{model}</option>
                  ))}
                </select>
              </label>
            </div>
            <div className="mt-2 flex items-center justify-between gap-3 text-[9px] text-slate-400">
              <span>{t(TranslationKey.AssistantClaudeCli)}</span>
              <button type="button" disabled={isRunning || conversation.refreshingDevices} onClick={() => void conversation.refreshDevices()} className="font-semibold text-violet-600 disabled:opacity-50">
                {conversation.refreshingDevices ? t(TranslationKey.MonitorRefreshing) : t(TranslationKey.AssistantRefreshDevices)}
              </button>
            </div>
          </div>

          <div className="min-h-[380px] max-h-[620px] transform-gpu overflow-y-auto overscroll-contain p-5 lg:max-h-none lg:min-h-0 lg:flex-1">
            {!conversation.available && (
              <p role="alert" className="mb-4 rounded-lg bg-amber-50 px-3 py-2 text-[11px] text-amber-800">
                {t(TranslationKey.AssistantDesktopRequired)}
              </p>
            )}
            {conversation.error && (
              <p role="alert" className="mb-4 rounded-lg bg-rose-50 px-3 py-2 text-[11px] text-rose-700">
                {conversation.error}
              </p>
            )}
            {conversation.messages.length === 0 ? (
              <div className="flex gap-2.5">
                <div className="grid h-[29px] w-[29px] shrink-0 place-items-center rounded-[9px] bg-[#7769ee] text-white">
                  <Icon name="spark" className="h-4 w-4" />
                </div>
                <div className="max-w-[86%] rounded-[3px_11px_11px_11px] bg-[#f5f6fa] px-3.5 py-3 text-[11px] leading-[1.65] text-[#566176]">
                  {t(TranslationKey.AssistantGreeting)}
                </div>
              </div>
            ) : (
              <div className="space-y-4">
                {conversation.messages.filter(message => message.role === 'user').map(message => (
                  <div key={message.id} className="flex justify-end gap-2.5">
                    <div className="max-w-[86%] whitespace-pre-wrap break-words rounded-[11px_3px_11px_11px] bg-[#7667ee] px-3.5 py-3 text-[11px] leading-[1.65] text-white">
                      {message.text}
                    </div>
                  </div>
                ))}
                {(conversation.taskPlan || isRunning) && (
                <div className="flex gap-2.5">
                  <div className="grid h-[29px] w-[29px] shrink-0 place-items-center rounded-[9px] bg-violet-50 text-violet-600">
                    <span className="font-mono text-[12px] font-bold" aria-hidden="true">{'{}'}</span>
                  </div>
                  <details className="group max-w-[86%] flex-1 rounded-[3px_11px_11px_11px] border border-violet-100 bg-violet-50/40">
                    <summary className="flex cursor-pointer list-none items-center gap-2.5 px-3.5 py-3 [&::-webkit-details-marker]:hidden">
                      <span className="text-sm text-violet-500 transition group-open:rotate-90" aria-hidden="true">›</span>
                      <div className="min-w-0 flex-1">
                        <p className="text-[11px] font-bold text-slate-700">
                          {t(TranslationKey.AssistantExecutionPlan)}
                        </p>
                        <p className="mt-1 text-[9px] text-slate-400">
                          {conversation.taskPlan
                            ? t(TranslationKey.AssistantPlanTaskCount, { count: conversation.taskPlan.tasks.length })
                            : t(TranslationKey.AssistantPlanning)}
                        </p>
                      </div>
                    </summary>
                    <div className="border-t border-violet-100 bg-white/80 p-2">
                      <div className="mb-2 flex justify-end">
                        <button
                          type="button"
                          disabled={!conversation.taskPlan}
                          onClick={() => {
                            if (conversation.taskPlan) void navigator.clipboard.writeText(JSON.stringify(conversation.taskPlan, null, 2));
                          }}
                          className="rounded-md border border-slate-200 bg-white px-2 py-1 text-[9px] font-semibold text-slate-500 hover:bg-slate-50 disabled:opacity-40"
                        >
                          {t(TranslationKey.AssistantCopyPlan)}
                        </button>
                      </div>
                      {conversation.taskPlan ? (
                        <pre className="max-h-72 overflow-auto rounded-lg bg-slate-950 p-3 text-[9px] leading-5 text-slate-100">
                          {JSON.stringify(conversation.taskPlan, null, 2)}
                        </pre>
                      ) : (
                        <div className="flex items-center gap-2 rounded-lg bg-slate-50 px-3 py-4 text-[10px] text-slate-500">
                          <span className="h-2 w-2 animate-pulse rounded-full bg-amber-400" />
                          {t(TranslationKey.AssistantPlanning)}
                        </div>
                      )}
                    </div>
                  </details>
                </div>
                )}
                {conversation.logs.length > 0 && (
                <div className="flex gap-2.5">
                  <div className="grid h-[29px] w-[29px] shrink-0 place-items-center rounded-[9px] bg-[#7769ee] text-white">
                    <Icon name="spark" className="h-4 w-4" />
                  </div>
                  <details open className="group max-w-[86%] flex-1 rounded-[3px_11px_11px_11px] border border-[#e5e3fb] bg-[#faf9ff]">
                    <summary className="flex cursor-pointer list-none items-center gap-2.5 px-3.5 py-3 [&::-webkit-details-marker]:hidden">
                      <span className="text-sm text-[#786be0] transition group-open:rotate-90" aria-hidden="true">›</span>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <p className="truncate text-[11px] font-bold text-[#4f5670]">
                            {conversation.taskPlan?.title ?? sessionGoal}
                          </p>
                          <span className={`shrink-0 rounded-full px-2 py-0.5 text-[8px] font-bold ${
                            isRunning ? 'animate-pulse bg-amber-50 text-amber-700' : conversation.status === 'error' ? 'bg-rose-50 text-rose-700' : 'bg-emerald-50 text-emerald-700'
                          }`}>
                            {statusText}
                          </span>
                        </div>
                        <p className="mt-1 text-[9px] text-[#9ba1b4]">
                          {conversation.model} · {processSteps.length} {t(TranslationKey.AssistantLogs)}
                        </p>
                      </div>
                    </summary>
                    <div className="space-y-1.5 border-t border-[#ece9fb] bg-white/70 p-2">
                      {deviceProcesses.map(([serial, steps]) => (
                        <details key={serial} open className="group/device rounded-lg border border-slate-200 bg-slate-50/70">
                          <summary className="flex cursor-pointer list-none items-center gap-2 px-3 py-2.5 [&::-webkit-details-marker]:hidden">
                            <span className="text-[13px] text-slate-400 transition group-open/device:rotate-90" aria-hidden="true">›</span>
                            <span className="min-w-0 flex-1 truncate text-[10px] font-bold text-slate-700">
                              {serial}
                            </span>
                            <span className="max-w-32 truncate text-[9px] text-slate-400">
                              {friendlyDeviceName(readyDevices.find(device => device.serial === serial) ?? {
                                serial,
                                model: null,
                                state: 'device',
                              })}
                            </span>
                            <span className="text-[8px] text-slate-400">{steps.length} {t(TranslationKey.AssistantLogs)}</span>
                          </summary>
                          <div className="space-y-1.5 border-t border-slate-200 p-1.5">
                            {steps.map(step => (
                              <button
                                key={step.key}
                                type="button"
                                onClick={() => setSelectedStep(step.key)}
                                className="flex w-full items-center gap-2.5 rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-left transition hover:border-violet-200 hover:bg-violet-50/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-500"
                              >
                                <span className="text-[13px] text-slate-300" aria-hidden="true">›</span>
                                <span className={`h-2 w-2 shrink-0 rounded-full ${
                                  step.status === 'running' ? 'animate-pulse bg-amber-400' : step.status === 'error' ? 'bg-rose-500' : 'bg-emerald-500'
                                }`} />
                                <span className="min-w-0 flex-1">
                                  <span className="block truncate text-[10px] font-semibold text-slate-700">{step.taskTitle}</span>
                                  <span className="mt-0.5 block truncate text-[9px] text-slate-500">{step.title}</span>
                                  {step.actionLabel && (
                                    <span className="mt-0.5 block truncate text-[9px] text-slate-400">{step.actionLabel}</span>
                                  )}
                                </span>
                                <span className="shrink-0 text-[9px] text-slate-400">
                                  {t(TranslationKey.AssistantStep, { step: step.step })}
                                </span>
                              </button>
                            ))}
                          </div>
                        </details>
                      ))}
                    </div>
                  </details>
                </div>
                )}
                {conversation.review && !isRunning && (
                  <RuleReview
                    review={conversation.review}
                    onApproveDraft={markdown => void conversation.approveDraft(markdown)}
                    onStart={() => void conversation.startTest()}
                    onDraftNew={() => void conversation.draftNewRule()}
                    onDiscard={conversation.discard}
                  />
                )}
                {conversation.messages.filter(message => message.role === 'assistant').map(message => (
                  <div key={message.id} className="flex gap-2.5">
                    <div className="grid h-8 w-8 shrink-0 place-items-center rounded-[10px] bg-[#7769ee] text-white">
                      <Icon name="spark" className="h-[17px] w-[17px]" />
                    </div>
                    <div className={`max-w-[92%] overflow-hidden rounded-[3px_14px_14px_14px] border bg-white shadow-[0_4px_16px_#1d2b4d0a] ${
                      attention ? 'border-rose-100' : 'border-[#e7e9f2]'
                    }`}>
                      <div className={`flex items-center gap-2.5 border-b px-4 py-3 ${
                        attention
                          ? 'border-rose-100 bg-rose-50/70'
                          : 'border-slate-100 bg-slate-50/80'
                      }`}>
                        <span className={`grid h-6 w-6 place-items-center rounded-full text-xs font-bold ${
                          attention
                            ? 'bg-rose-100 text-rose-600'
                            : 'bg-emerald-100 text-emerald-700'
                        }`}>
                          {attention ? '!' : '✓'}
                        </span>
                        <div>
                          <p className="text-[11px] font-bold text-slate-700">
                            {attention
                              ? t(TranslationKey.AssistantResultAttention)
                              : t(TranslationKey.AssistantResultCompleted)}
                          </p>
                          <p className="mt-0.5 text-[9px] text-slate-400">
                            {conversation.currentStep} {t(TranslationKey.AssistantStepsChecked)}
                          </p>
                        </div>
                      </div>
                      <div className="space-y-2.5 px-4 py-3.5">
                        {resultParagraphs(message.text).map((paragraph, index) => (
                          <p key={`${message.id}-${index}`} className="text-xs leading-6 text-slate-600">
                            {paragraph}
                          </p>
                        ))}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}

          </div>

          <form onSubmit={submit} className="relative mx-5 mb-5 rounded-xl lg:shrink-0 border border-[#dedfea] bg-white p-4 shadow-[0_6px_22px_#25365a0c] focus-within:border-violet-300 focus-within:ring-2 focus-within:ring-violet-100">
            {mentionOpen && (
              <div className="absolute bottom-full left-0 z-20 mb-2 w-full overflow-hidden rounded-xl border border-slate-200 bg-white p-2 shadow-xl">
                <p className="px-2 py-1 text-[9px] font-bold uppercase tracking-wide text-slate-400">
                  {t(TranslationKey.AssistantSelectDevices)}
                </p>
                {readyDevices.map((device, index) => (
                  <button
                    key={device.serial}
                    type="button"
                    onClick={() => toggleMentionedDevice(device.serial)}
                    onMouseEnter={() => setActiveMentionIndex(index)}
                    className={`flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left ${
                      index === activeMentionIndex ? 'bg-violet-50 ring-1 ring-violet-100' : 'hover:bg-violet-50'
                    }`}
                  >
                    <span className={`h-2.5 w-2.5 rounded-full border ${mentionedSerials.includes(device.serial) ? 'border-violet-600 bg-violet-600' : 'border-slate-300'}`} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[10px] font-bold text-slate-700">{device.serial}</span>
                      <span className="block truncate text-[9px] text-slate-400">{friendlyDeviceName(device)}</span>
                    </span>
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => setMentionOpen(false)}
                  className="mt-1 w-full rounded-lg bg-violet-600 px-3 py-2 text-[10px] font-semibold text-white"
                >
                  {t(TranslationKey.CommonClose)}
                </button>
              </div>
            )}
            <label htmlFor="assistant-input" className="sr-only">{t(TranslationKey.AssistantInputLabel)}</label>
            <textarea
              id="assistant-input"
              value={prompt}
              onChange={updatePrompt}
              onKeyDown={handlePromptKeyDown}
              disabled={isRunning}
              placeholder={t(TranslationKey.AssistantInputPlaceholder)}
              rows={5}
              className="min-h-[120px] max-h-80 w-full resize-y bg-transparent text-sm leading-6 text-slate-700 placeholder:text-[#aab2c1] focus:outline-none disabled:text-slate-400"
            />
            <div className="mt-2 flex items-end justify-between gap-3 border-t border-slate-100 pt-3">
              <span className="max-w-[75%] text-[10px] leading-4 text-[#9aa4b5]">{t(TranslationKey.AssistantLoopHint, { steps: conversation.maxSteps })}</span>
              {isRunning ? (
                <button type="button" onClick={conversation.cancel} className="rounded-lg bg-rose-50 px-3 py-2 text-[10px] font-semibold text-rose-700">
                  {t(TranslationKey.AssistantStop)}
                </button>
              ) : (
                <button
                  type="submit"
                  disabled={!prompt.trim() || !conversation.available}
                  aria-label={t(TranslationKey.AssistantStart)}
                  className="grid h-[29px] w-[29px] place-items-center rounded-lg bg-[#7566ed] text-white disabled:opacity-50"
                >
                  <Icon name="send" className="h-[15px] w-[15px]" />
                </button>
              )}
            </div>
          </form>
        </section>
        <aside className="space-y-4">
          <AndroidMonitor compact />
        </aside>
      </div>
      {sidebarSlot && createPortal(
        <RunHistory
          conversations={conversation.conversations}
          activeRunId={conversation.activeRunId}
          disabled={isRunning}
          onOpen={id => {
            setSelectedStep(null);
            void conversation.openRun(id);
          }}
          onDelete={id => void conversation.deleteSavedRun(id)}
        />,
        sidebarSlot,
      )}
      {selectedProcessStep && (
        <div
          role="presentation"
          className="fixed inset-0 z-50 grid place-items-center bg-slate-950/45 p-4"
          onMouseDown={event => {
            if (event.target === event.currentTarget) setSelectedStep(null);
          }}
        >
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="conversation-step-title"
            className="max-h-[88vh] w-full max-w-3xl overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl"
          >
            <header className="flex items-start justify-between gap-4 border-b border-slate-100 px-5 py-4">
              <div className="min-w-0">
                <p className="text-[9px] font-bold tracking-[.12em] text-violet-600">
                  {t(TranslationKey.AssistantStep, { step: selectedProcessStep.step })}
                </p>
                <h2 id="conversation-step-title" className="mt-1 truncate text-sm font-bold text-slate-800">
                  {selectedProcessStep.title}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setSelectedStep(null)}
                className="grid h-8 w-8 place-items-center rounded-lg bg-slate-100 text-lg text-slate-500 hover:bg-slate-200"
                aria-label={t(TranslationKey.CommonClose)}
              >
                ×
              </button>
            </header>
            <div className="max-h-[calc(88vh-76px)] overflow-y-auto p-5">
              <p className="whitespace-pre-wrap break-words rounded-lg bg-slate-50 p-3 text-[11px] leading-5 text-slate-600">
                {selectedProcessStep.detail}
              </p>
              {selectedProcessStep.actionLabel && (
                <p className="mt-3 text-[10px] font-semibold text-slate-500">
                  {selectedProcessStep.actionLabel}
                </p>
              )}
              {selectedProcessStep.action && (
                <pre className="mt-3 overflow-x-auto rounded-lg bg-slate-900 p-3 text-[10px] leading-5 text-slate-100">
                  {JSON.stringify(selectedProcessStep.action, null, 2)}
                </pre>
              )}
              {selectedProcessStep.screenshot && (
                <img
                  src={selectedProcessStep.screenshot}
                  alt={t(TranslationKey.MonitorScreenshotAlt, { device: selectedProcessStep.deviceSerial })}
                  className="mt-4 max-h-[65vh] w-full rounded-xl border border-slate-200 bg-slate-50 object-contain"
                />
              )}
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
