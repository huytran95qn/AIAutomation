import { useEffect, useRef, useState } from 'react';
import { AndroidDevicesUseCase } from '../application/useCases/AndroidDevicesUseCase';
import type { Device, DeviceAction } from '../types/android';
import { publishDevices, subscribeDevices } from '../services/deviceUpdates';
import { useRefInstance } from './useRefInstance';

const MAX_STEPS = 15;
const ACTION_SETTLE_DELAY_MS = 900;
const MAX_CONSECUTIVE_IDENTICAL_ACTIONS = 3;
const MAX_CONSECUTIVE_NO_ACTIONS = 3;
export const CLAUDE_MODELS = ['sonnet', 'opus', 'fable'] as const;
export type ClaudeModel = typeof CLAUDE_MODELS[number];

export type ConversationStatus = 'idle' | 'running' | 'success' | 'error' | 'cancelled';
export type ConversationMessage = {
  id: number;
  role: 'assistant' | 'user';
  text: string;
};
export type ConversationLog = {
  id: number;
  deviceSerial: string;
  step: number;
  type: 'capture' | 'analysis' | 'action' | 'success' | 'error';
  title: string;
  detail: string;
  timestamp: number;
  status: 'running' | 'success' | 'error';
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

export function useConversation() {
  const useCase = useRefInstance(AndroidDevicesUseCase);
  const available = useCase.isAvailable();
  const [devices, setDevices] = useState<Device[]>([]);
  const [refreshingDevices, setRefreshingDevices] = useState(false);
  const [selectedDevices, setSelectedDevices] = useState<Set<string>>(new Set());
  const [model, setModel] = useState<ClaudeModel>('sonnet');
  const [messages, setMessages] = useState<ConversationMessage[]>([]);
  const [logs, setLogs] = useState<ConversationLog[]>([]);
  const [status, setStatus] = useState<ConversationStatus>('idle');
  const [error, setError] = useState('');
  const [currentStep, setCurrentStep] = useState(0);
  const [latestScreenshot, setLatestScreenshot] = useState('');
  const id = useRef(0);
  const runToken = useRef(0);
  const running = useRef(false);
  const mounted = useRef(false);
  const deviceRefreshLock = useRef(false);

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
      setSelectedDevices(previous => {
        const ready = new Set(next.filter(device => device.state === 'device').map(device => device.serial));
        return new Set([...previous].filter(serial => ready.has(serial)));
      });
    } catch (caught) {
      if (mounted.current) setError(errorMessage(caught));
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
      setSelectedDevices(previous => {
        const ready = new Set(next.filter(device => device.state === 'device').map(device => device.serial));
        return new Set([...previous].filter(serial => ready.has(serial)));
      });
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

  async function run(goal: string) {
    const request = goal.trim();
    if (running.current || !request) return;
    if (!available) {
      setError('Conversation requires the Tauri desktop app.');
      setStatus('error');
      return;
    }
    const targetDevices = devices.filter(device =>
      device.state === 'device' && selectedDevices.has(device.serial)
    );
    if (targetDevices.length === 0) {
      setError('Select at least one ready Android device.');
      setStatus('error');
      return;
    }
    if (!model.trim()) {
      setError('Enter a Claude model alias.');
      setStatus('error');
      return;
    }

    const token = ++runToken.current;
    running.current = true;
    setStatus('running');
    setError('');
    setCurrentStep(0);
    setLatestScreenshot('');
    setMessages([]);
    setLogs([]);
    addMessage('user', request);

    try {
      const results = await Promise.all(targetDevices.map(async device => {
        const serial = device.serial;
        const history: string[] = [];
        let previousActionSignature = '';
        let consecutiveIdenticalActions = 0;
        let consecutiveNoActions = 0;

        try {
          for (let step = 1; step <= MAX_STEPS; step += 1) {
            if (!running.current || token !== runToken.current) return 'cancelled';
            setCurrentStep(previous => Math.max(previous, step));
            const screenshot = await useCase.captureScreen(serial);
            if (!running.current || token !== runToken.current) return 'cancelled';
            setLatestScreenshot(screenshot);
            addLog({
              deviceSerial: serial,
              step,
              type: 'capture',
              title: 'Screen captured',
              detail: `Screenshot sent for step ${step}.`,
              screenshot,
              status: 'success',
            });

            const decision = await useCase.analyzeScreen({
              model: model.trim(),
              goal: request,
              screenshot,
              step,
              history,
            });
            if (!running.current || token !== runToken.current) return 'cancelled';
            addLog({
              deviceSerial: serial,
              step,
              type: 'analysis',
              title: decision.completed
                ? 'Goal confirmed'
                : decision.action
                  ? 'Next action selected'
                  : 'Waiting for an updated screen',
              detail: decision.reason,
              status: 'success',
            });

            if (decision.completed) {
              addLog({
                deviceSerial: serial,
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
              step,
              type: 'action',
              title: describeAction(decision.action),
              detail: decision.reason,
              action: decision.action,
              status: 'running',
            });
            await useCase.performAction(serial, decision.action);
            if (!running.current || token !== runToken.current) return 'cancelled';
            updateLog(actionLog, { status: 'success' });
            history.push(`Step ${step}: ${describeAction(decision.action)}. ${decision.reason}`);
            await wait(ACTION_SETTLE_DELAY_MS);
          }
          throw new Error(`The goal was not confirmed after ${MAX_STEPS} steps.`);
        } catch (caught) {
          if (!running.current || token !== runToken.current) return 'cancelled';
          const message = errorMessage(caught);
          addLog({
            deviceSerial: serial,
            step: Math.max(1, history.length + 1),
            type: 'error',
            title: 'Conversation stopped',
            detail: message,
            status: 'error',
          });
          return `error:${message}`;
        }
      }));
      if (token !== runToken.current || !mounted.current) return;
      const failures = results.filter(result => result.startsWith('error:'));
      const successes = results.filter(result => result === 'success').length;
      if (failures.length > 0) {
        setStatus('error');
        setError(`${successes}/${targetDevices.length} devices completed; ${failures.length} stopped with errors.`);
        addMessage('assistant', failures[0].slice('error:'.length));
      } else {
        setStatus('success');
        addMessage('assistant', `Completed on ${successes} ${successes === 1 ? 'device' : 'devices'}.`);
      }
    } catch (caught) {
      if (token !== runToken.current || !mounted.current) return;
      const message = errorMessage(caught);
      setError(message);
      setStatus('error');
      addLog({ deviceSerial: '', step: currentStep, type: 'error', title: 'Conversation stopped', detail: message, status: 'error' });
      addMessage('assistant', `The run stopped: ${message}`);
    } finally {
      if (token === runToken.current && mounted.current) running.current = false;
    }
  }

  function cancel() {
    if (!running.current) return;
    runToken.current += 1;
    running.current = false;
    setStatus('cancelled');
    setError('');
    addLog({
      deviceSerial: '',
      step: currentStep,
      type: 'error',
      title: 'Conversation cancelled',
      detail: 'The current request will be ignored after the in-flight operation finishes.',
      status: 'error',
    });
    addMessage('assistant', 'The run was cancelled.');
  }

  function reset() {
    if (running.current) return;
    runToken.current += 1;
    setMessages([]);
    setLogs([]);
    setStatus('idle');
    setError('');
    setCurrentStep(0);
    setLatestScreenshot('');
  }

  return {
    available,
    devices,
    refreshingDevices,
    selectedDevices,
    model,
    messages,
    logs,
    status,
    error,
    currentStep,
    maxSteps: MAX_STEPS,
    latestScreenshot,
    setSelectedDevices,
    setModel,
    refreshDevices,
    run,
    cancel,
    reset,
  };
}
