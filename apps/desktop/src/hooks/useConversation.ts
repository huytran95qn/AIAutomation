import { useEffect, useRef, useState } from 'react';
import { AndroidDevicesUseCase } from '../application/useCases/AndroidDevicesUseCase';
import type { Device, DeviceAction, PlannedTask, TaskPlan, TestRule } from '../types/android';
import { publishDevices, subscribeDevices } from '../services/deviceUpdates';
import {
  buildTaskSummary,
  captureFacts,
  completionProblem,
  getReadyTasks,
  resolveTaskPlaceholders,
  ruleGuidance,
  splitPhases,
} from '../application/useCases/taskCoordinator';
import { useRefInstance } from './useRefInstance';
import { useRunHistory } from './useRunHistory';
import { reopenRun } from '../application/useCases/runHistory';

const MAX_STEPS = 15;
const ACTION_SETTLE_DELAY_MS = 900;
const MAX_CONSECUTIVE_IDENTICAL_ACTIONS = 3;
const MAX_CONSECUTIVE_NO_ACTIONS = 3;
export const CLAUDE_MODELS = ['sonnet', 'opus', 'fable', 'haiku'] as const;
export type ClaudeModel = typeof CLAUDE_MODELS[number];

export type ConversationStatus = 'idle' | 'running' | 'review' | 'success' | 'error' | 'cancelled';
/** What the user must approve before any device is touched. */
export type Review =
  | { kind: 'draft'; markdown: string }
  | { kind: 'plan'; rule: TestRule | null; plan: TaskPlan; devices: string[] };
export type TestRequest = { model: string; prompt: string; devices: string[] };
export type ConversationMessage = {
  id: number;
  role: 'assistant' | 'user';
  text: string;
};
export type ConversationLog = {
  id: number;
  deviceSerial: string;
  taskId: string;
  step: number;
  type: 'capture' | 'analysis' | 'action' | 'success' | 'error';
  title: string;
  detail: string;
  timestamp: number;
  status: 'running' | 'success' | 'error' | 'cancelled';
  /** What a still running step is waiting for. */
  phase?: 'capturing' | 'analyzing';
  screenshot?: string;
  action?: DeviceAction;
};

function errorMessage(error: unknown): string {
  if (error instanceof Error && error.message.trim()) return error.message;
  if (typeof error === 'string' && error.trim()) return error;
  return 'An unexpected error occurred.';
}

function wait(milliseconds: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, milliseconds));
}

function taskFactsToPrompt(plan: TaskPlan | null): string {
  if (!plan || plan.facts.length === 0) return '(no shared facts yet)';
  return plan.facts.map(fact => `${fact.key}=${fact.value}`).join('\n');
}

function factMap(plan: TaskPlan | null): Map<string, string> {
  return new Map(plan?.facts.map(fact => [fact.key, fact.value]) ?? []);
}

export function describeAction(action: DeviceAction): string {
  switch (action.type) {
    case 'tap':
      return `Tap (${action.x}, ${action.y})`;
    case 'swipe':
      return `Swipe (${action.x1}, ${action.y1}) → (${action.x2}, ${action.y2})`;
    case 'input_text':
      return `Input text: ${action.text}`;
    case 'key_event':
      return `Press ${action.key}`;
  }
}

export function isRepeatedActionLimitReached(
  _action: DeviceAction,
  repetitionCount: number,
  limit: number,
): boolean {
  return repetitionCount >= limit;
}

export function mentionedDeviceSerials(prompt: string): string[] {
  return [...new Set(
    [...prompt.matchAll(/@([A-Za-z0-9][A-Za-z0-9._:-]*)/g)].map(match => match[1]),
  )];
}

export function useConversation() {
  const useCase = useRefInstance(AndroidDevicesUseCase);
  const available = useCase.isAvailable();
  const [devices, setDevices] = useState<Device[]>([]);
  const [refreshingDevices, setRefreshingDevices] = useState(false);
  const [model, setModel] = useState<ClaudeModel>('sonnet');
  const [messages, setMessages] = useState<ConversationMessage[]>([]);
  const [logs, setLogs] = useState<ConversationLog[]>([]);
  const [status, setStatus] = useState<ConversationStatus>('idle');
  const [error, setError] = useState('');
  const [currentStep, setCurrentStep] = useState(0);
  const [latestScreenshot, setLatestScreenshot] = useState('');
  const [taskPlan, setTaskPlan] = useState<TaskPlan | null>(null);
  const [review, setReview] = useState<Review | null>(null);
  const requestRef = useRef<TestRequest | null>(null);
  const taskPlanRef = useRef<TaskPlan | null>(null);
  const id = useRef(0);
  const runToken = useRef(0);
  const running = useRef(false);
  const mounted = useRef(false);
  const deviceRefreshLock = useRef(false);
  const [runInfo, setRunInfo] = useState<{ id: string; conversationId: string; createdAt: number } | null>(null);
  const conversationIdRef = useRef<string | null>(null);
  // Problems that are not part of a test run, so they are never saved with one.
  const [notice, setNotice] = useState('');
  const history = useRunHistory(
    runInfo && {
      ...runInfo,
      model,
      status,
      error,
      currentStep,
      messages,
      taskPlan,
      review,
      request: requestRef.current,
    },
    logs,
    caught => setNotice(errorMessage(caught)),
  );

  function nextId() {
    id.current += 1;
    return id.current;
  }

  function addMessage(role: ConversationMessage['role'], text: string) {
    setMessages(previous => [...previous, { id: nextId(), role, text }]);
  }

  function addLog(log: Omit<ConversationLog, 'id' | 'timestamp'>): number {
    const logId = nextId();
    setLogs(previous => [...previous, { ...log, id: logId, timestamp: Date.now() }]);
    return logId;
  }

  function updateLog(logId: number, patch: Partial<ConversationLog>) {
    setLogs(previous => previous.map(log => log.id === logId ? { ...log, ...patch } : log));
  }

  async function refreshDevices() {
    if (!available || deviceRefreshLock.current) return;
    deviceRefreshLock.current = true;
    setRefreshingDevices(true);
    try {
      const next = await useCase.listDevices();
      if (!mounted.current) return;
      setDevices(next);
      publishDevices(next);
    } catch (caught) {
      if (mounted.current) setNotice(errorMessage(caught));
    } finally {
      deviceRefreshLock.current = false;
      if (mounted.current) setRefreshingDevices(false);
    }
  }

  useEffect(() => {
    mounted.current = true;
    const unsubscribe = subscribeDevices(next => {
      if (!mounted.current) return;
      setDevices(next);
    });
    queueMicrotask(() => {
      if (mounted.current && available) void refreshDevices();
    });
    return () => {
      unsubscribe();
      deviceRefreshLock.current = false;
      mounted.current = false;
      runToken.current += 1;
      running.current = false;
    };
  }, []);

  async function executeDeviceTask(
    task: PlannedTask,
    rule: TestRule | null,
    serial: string,
    tokenToCheck: number,
  ): Promise<string> {
        const sharedFacts = factMap(taskPlanRef.current);
        const resolvedInstruction = resolveTaskPlaceholders(task.instruction, sharedFacts) ?? task.instruction;
        const resolvedExpectedResult = resolveTaskPlaceholders(task.expectedResult, sharedFacts);
        const resolvedExpectedText = resolveTaskPlaceholders(task.expectedText, sharedFacts);
        const reportingRules = [
          task.captureAs && `When completed, report the exact value shown on screen in observedFacts.${task.captureAs}.`,
          resolvedExpectedText && `When completed, "${resolvedExpectedText}" must be visible; copy the text you actually see into observedFacts.visibleText.`,
        ].filter(Boolean).join('\n');
        const history: string[] = [];
        let rejectedCompletions = 0;
        let previousActionSignature = '';
        let consecutiveIdenticalActions = 0;
        let consecutiveNoActions = 0;

        try {
          for (let step = 1; step <= MAX_STEPS; step += 1) {
            if (!running.current || tokenToCheck !== runToken.current) return 'cancelled';
            setCurrentStep(previous => Math.max(previous, step));
            // Stays running until the AI has answered, so the step is not shown as done early.
            const stepLog = addLog({
              deviceSerial: serial,
              taskId: task.id,
              step,
              type: 'capture',
              title: 'Screen capture',
              detail: `Screenshot sent for step ${step}.`,
              phase: 'capturing',
              status: 'running',
            });
            const screenshot = await useCase.captureScreen(serial);
            if (!running.current || tokenToCheck !== runToken.current) return 'cancelled';
            setLatestScreenshot(screenshot);
            updateLog(stepLog, { screenshot, phase: 'analyzing' });

            const decision = await useCase.analyzeScreen({
              model: model.trim(),
              goal: `${resolveTaskPlaceholders(task.title, sharedFacts)}: ${resolvedInstruction}. Complete only this task.\nYou control only device ${serial}. Other devices are handled by separate agents: never wait for them or ask for their screens. If this device's part of the task is already visibly done, mark it completed.\nShared test facts:\n${taskFactsToPrompt(taskPlanRef.current)}\nExpected result: ${resolvedExpectedResult ?? 'Visually confirm the stated task goal'}\n${reportingRules}\n${ruleGuidance(rule, task)}`,
              screenshot,
              step,
              history,
            });
            if (!running.current || tokenToCheck !== runToken.current) return 'cancelled';
            const observed = decision.observedFacts ?? {};
            const facts = factMap(taskPlanRef.current);
            const problem = decision.completed ? completionProblem(task, observed, facts) : null;
            for (const [key, value] of Object.entries(observed)) {
              // Agents sometimes echo the shared fact keys, which already carry the serial.
              const name = key.startsWith(`${serial}.`) ? key.slice(serial.length + 1) : key;
              if (value.trim()) facts.set(`${serial}.${name}`, value.trim());
            }
            if (decision.completed && !problem) {
              captureFacts(task, observed, facts, taskPlanRef.current?.tasks ?? []);
            }
            if (taskPlanRef.current) {
              taskPlanRef.current = {
                ...taskPlanRef.current,
                facts: [...facts.entries()].map(([key, value]) => ({ key, value })),
              };
              setTaskPlan(taskPlanRef.current);
            }
            addLog({
              deviceSerial: serial,
              taskId: task.id,
              step,
              type: 'analysis',
              title: decision.failed
                ? 'Criterion not met'
                : problem
                  ? 'Confirmation rejected'
                  : decision.completed
                    ? 'Goal confirmed'
                    : decision.action
                      ? 'Next action selected'
                      : 'Waiting for an updated screen',
              detail: problem ?? decision.reason,
              status: decision.failed ? 'error' : 'success',
            });
            updateLog(stepLog, { status: 'success' });

            if (decision.failed) throw new Error(`Rule not met: ${decision.reason}`);
            if (problem) {
              rejectedCompletions += 1;
              if (rejectedCompletions >= MAX_CONSECUTIVE_NO_ACTIONS) throw new Error(problem);
              history.push(`Step ${step}: Completion rejected. ${problem}`);
              await wait(ACTION_SETTLE_DELAY_MS);
              continue;
            }

            if (decision.completed) {
              addLog({
                deviceSerial: serial,
                taskId: task.id,
                step,
                type: 'success',
                title: 'Task completed',
                detail: decision.reason,
                screenshot,
                status: 'success',
              });
              return 'success';
            }
            if (!decision.action) {
              history.push(`Step ${step}: No action. ${decision.reason}`);
              consecutiveNoActions += 1;
              consecutiveIdenticalActions = 0;
              previousActionSignature = '';
              if (consecutiveNoActions >= MAX_CONSECUTIVE_NO_ACTIONS) {
                throw new Error(
                  `Stopped because AI requested ${consecutiveNoActions} consecutive screen rechecks without navigating. Review the goal or current screen.`,
                );
              }
              await wait(ACTION_SETTLE_DELAY_MS);
              continue;
            }

            consecutiveNoActions = 0;
            const actionSignature = JSON.stringify(decision.action);
            if (actionSignature === previousActionSignature) consecutiveIdenticalActions += 1;
            else {
              previousActionSignature = actionSignature;
              consecutiveIdenticalActions = 1;
            }
            if (isRepeatedActionLimitReached(
              decision.action,
              consecutiveIdenticalActions,
              MAX_CONSECUTIVE_IDENTICAL_ACTIONS,
            )) {
              throw new Error(
                `Stopped because AI repeated ${describeAction(decision.action)} ${consecutiveIdenticalActions} times. The navigation may be stuck or moving in the wrong direction.`,
              );
            }

            const actionLog = addLog({
              deviceSerial: serial,
              taskId: task.id,
              step,
              type: 'action',
              title: describeAction(decision.action),
              detail: decision.reason,
              action: decision.action,
              status: 'running',
            });
            await useCase.performAction(serial, decision.action);
            if (!running.current || tokenToCheck !== runToken.current) return 'cancelled';
            updateLog(actionLog, { status: 'success' });
            history.push(`Step ${step}: ${describeAction(decision.action)}. ${decision.reason}`);
            await wait(ACTION_SETTLE_DELAY_MS);
          }
          throw new Error(`The goal was not confirmed after ${MAX_STEPS} steps.`);
        } catch (caught) {
          if (!running.current || tokenToCheck !== runToken.current) return 'cancelled';
          const message = errorMessage(caught);
          setLogs(previous => previous.map(log =>
            log.deviceSerial === serial && log.taskId === task.id && log.status === 'running'
              ? { ...log, status: 'error' }
              : log
          ));
          addLog({
            deviceSerial: serial,
            taskId: task.id,
            step: Math.max(1, history.length + 1),
            type: 'error',
            title: 'Conversation stopped',
            detail: message,
            status: 'error',
          });
          return `error:${message}`;
        }
    }

  async function runPhase(
    tasks: PlannedTask[],
    rule: TestRule | null,
    token: number,
    completed: Set<string>,
    failed: Set<string>,
    failures: string[],
  ) {
    const pending = new Map(tasks.map(task => [task.id, task]));
    while (pending.size > 0 && running.current && token === runToken.current) {
      const ready = getReadyTasks(pending.values(), completed);
      // Whatever remains depends on a failed task and is reported as blocked.
      if (ready.length === 0) break;
      await Promise.all(ready.map(async task => {
        pending.delete(task.id);
        // Cleanup cannot restore a value that was never captured.
        if (task.cleanup && resolveTaskPlaceholders(task.instruction, factMap(taskPlanRef.current))?.includes('{{')) {
          return;
        }
        const results = await Promise.all(task.devices.map(serial =>
          executeDeviceTask(task, rule, serial, token)
        ));
        const errors = results.filter(result => result.startsWith('error:'));
        if (errors.length > 0) {
          failed.add(task.id);
          failures.push(...errors.map(result => `${task.title}: ${result.slice(6)}`));
        } else if (results.every(result => result === 'success')) {
          completed.add(task.id);
        }
      }));
    }
  }

  /** Runs one planning or execution phase; a newer phase or a cancel makes it stale. */
  async function guarded(phase: (token: number) => Promise<void>) {
    const token = ++runToken.current;
    running.current = true;
    setStatus('running');
    setError('');
    try {
      await phase(token);
    } catch (caught) {
      if (token !== runToken.current || !mounted.current) return;
      const message = errorMessage(caught);
      setError(message);
      setStatus('error');
      addMessage('assistant', `The run stopped: ${message}`);
    } finally {
      if (token === runToken.current) running.current = false;
    }
  }

  function awaitReview(next: Review) {
    setReview(next);
    setStatus('review');
  }

  async function planTest(rule: TestRule | null, request: TestRequest, token: number) {
    const plan = await useCase.planGoal({ ...request, ruleId: rule?.id });
    if (token !== runToken.current) return;
    taskPlanRef.current = plan;
    setTaskPlan(plan);
    awaitReview({ kind: 'plan', rule, plan, devices: request.devices });
  }

  async function draftRule(request: TestRequest, token: number) {
    const markdown = await useCase.draftTestRule(request);
    if (token !== runToken.current) return;
    awaitReview({ kind: 'draft', markdown });
  }

  async function run(goal: string) {
    const request = goal.trim();
    if (running.current || !request) return;
    if (!available) {
      setNotice('Conversation requires the Tauri desktop app.');
      return;
    }
    // Mention order decides the device roles: the first is A, the second B.
    const serials = mentionedDeviceSerials(request);
    if (serials.length === 0) {
      setNotice('Mention at least one ready device in the prompt, for example @emulator-5554.');
      return;
    }
    const missingSerials = serials.filter(serial =>
      !devices.some(device => device.serial === serial && device.state === 'device')
    );
    if (missingSerials.length > 0) {
      setNotice(`Devices not ready or not found: ${missingSerials.join(', ')}.`);
      return;
    }
    if (!model.trim()) {
      setNotice('Enter a Claude model alias.');
      return;
    }

    const next = { model: model.trim(), prompt: request, devices: serials };
    requestRef.current = next;
    setNotice('');
    setError('');
    conversationIdRef.current ??= crypto.randomUUID();
    setRunInfo({ id: crypto.randomUUID(), conversationId: conversationIdRef.current, createdAt: Date.now() });
    setCurrentStep(0);
    setLatestScreenshot('');
    setTaskPlan(null);
    taskPlanRef.current = null;
    setReview(null);
    setMessages([]);
    setLogs([]);
    addMessage('user', request);

    await guarded(async token => {
      const rule = await useCase.findTestRule(request);
      if (token !== runToken.current) return;
      await planTest(rule, next, token);
    });
  }

  async function approveDraft(markdown: string) {
    const request = requestRef.current;
    if (running.current || !request) return;
    let saved = false;
    await guarded(async token => {
      const rule = await useCase.saveTestRule(markdown);
      saved = true;
      if (token !== runToken.current) return;
      setReview(null);
      await planTest(rule, request, token);
    });
    // Keep the edited draft on screen when it could not be saved.
    if (!saved) awaitReview({ kind: 'draft', markdown });
  }

  async function draftNewRule() {
    const request = requestRef.current;
    if (running.current || !request) return;
    setReview(null);
    setTaskPlan(null);
    taskPlanRef.current = null;
    await guarded(token => draftRule(request, token));
  }

  async function startTest() {
    if (running.current || review?.kind !== 'plan') return;
    const { rule, plan, devices: serials } = review;
    setReview(null);
    await guarded(async token => {
      const completed = new Set<string>();
      const failed = new Set<string>();
      const failures: string[] = [];
      for (const phase of splitPhases(plan.tasks)) {
        await runPhase(phase, rule, token, completed, failed, failures);
      }
      if (token !== runToken.current) return;

      const passed = completed.size === plan.tasks.length;
      const reason = passed ? undefined : failures[0] ?? 'One or more coordinated tasks were blocked.';
      setStatus(passed ? 'success' : 'error');
      if (!passed) setError(`${completed.size}/${plan.tasks.length} coordinated tasks completed.`);
      addMessage('assistant', buildTaskSummary(
        rule,
        taskPlanRef.current ?? plan,
        completed,
        failed,
        serials.length,
        reason,
      ));
    });
  }

  function discard() {
    if (running.current || !review) return;
    setReview(null);
    setStatus('cancelled');
    setError('');
    addMessage('assistant', 'The test was discarded before touching any device.');
  }

  function cancel() {
    if (!running.current) return;
    runToken.current += 1;
    running.current = false;
    setStatus('cancelled');
    setError('');
    setLogs(previous => previous.map(log => log.status === 'running' ? { ...log, status: 'cancelled' } : log));
    addLog({
      deviceSerial: '',
      taskId: 'session',
      step: currentStep,
      type: 'error',
      title: 'Conversation cancelled',
      detail: 'The current request will be ignored after the in-flight operation finishes.',
      status: 'error',
    });
    addMessage('assistant', 'The run was cancelled.');
  }

  async function openRun(runId: string) {
    if (running.current) return;
    const token = ++runToken.current;
    try {
      const stored = await history.open(runId);
      if (!stored || token !== runToken.current || !mounted.current) return;
      const run = reopenRun(stored);
      id.current = Math.max(0, ...run.messages.map(item => item.id), ...run.logs.map(item => item.id));
      conversationIdRef.current = run.conversationId;
      requestRef.current = run.request;
      taskPlanRef.current = run.taskPlan;
      setRunInfo({ id: run.id, conversationId: run.conversationId, createdAt: run.createdAt });
      setModel(run.model as ClaudeModel);
      setMessages(run.messages);
      setLogs(run.logs);
      setStatus(run.status);
      setError(run.error);
      setNotice('');
      setCurrentStep(run.currentStep);
      setLatestScreenshot([...run.logs].reverse().find(log => log.screenshot)?.screenshot ?? '');
      setTaskPlan(run.taskPlan);
      setReview(run.review);
    } catch (caught) {
      setNotice(errorMessage(caught));
    }
  }

  async function deleteSavedRun(runId: string) {
    if (running.current) return;
    try {
      // Clear the view first so the deleted run is not saved again.
      if (runInfo?.id === runId) reset();
      await history.remove(runId);
    } catch (caught) {
      setNotice(errorMessage(caught));
    }
  }

  function reset() {
    if (running.current) return;
    runToken.current += 1;
    setRunInfo(null);
    setNotice('');
    conversationIdRef.current = null;
    setMessages([]);
    setLogs([]);
    setStatus('idle');
    setError('');
    setCurrentStep(0);
    setLatestScreenshot('');
    setTaskPlan(null);
    taskPlanRef.current = null;
    setReview(null);
    requestRef.current = null;
  }

  return {
    available,
    devices,
    refreshingDevices,
    model,
    messages,
    logs,
    status,
    error: notice || error,
    conversations: history.conversations,
    activeRunId: runInfo?.id ?? null,
    openRun,
    deleteSavedRun,
    currentStep,
    maxSteps: MAX_STEPS,
    latestScreenshot,
    taskPlan,
    review,
    approveDraft,
    draftNewRule,
    startTest,
    discard,
    setModel,
    refreshDevices,
    run,
    cancel,
    reset,
  };
}
