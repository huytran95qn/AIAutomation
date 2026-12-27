import { parse } from 'yaml';
import type { AndroidKey } from '../../types/android';

export const DEFAULT_TIMEOUT_MS = 15_000;
export const MAX_TIMEOUT_MS = 60_000;
export const POLL_MS = 500;
const MAX_STEPS = 50;

const KEYS: readonly AndroidKey[] = ['BACK', 'HOME', 'ENTER', 'TAB', 'ESCAPE', 'DEL', 'FORWARD_DEL', 'APP_SWITCH', 'POWER', 'VOLUME_UP', 'VOLUME_DOWN', 'DPAD_UP', 'DPAD_DOWN', 'DPAD_LEFT', 'DPAD_RIGHT', 'DPAD_CENTER'];
const PACKAGE = /^[A-Za-z][A-Za-z0-9_]*(\.[A-Za-z][A-Za-z0-9_]*)+$/;

export type ScriptStep =
  | { type: 'key'; key: AndroidKey }
  | { type: 'launch'; packageName: string }
  | { type: 'waitForForeground'; packageName: string; timeoutMs: number };

export type AutomationScript = { name: string; device: string | null; steps: ScriptStep[] };

export type ScriptErrorCode = 'yaml' | 'root' | 'steps' | 'step';

export class ScriptError extends Error {
  constructor(readonly code: ScriptErrorCode, readonly detail = '') {
    super(`${code}: ${detail}`);
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function parseStep(value: unknown): ScriptStep | null {
  if (!isRecord(value) || Object.keys(value).length !== 1) return null;
  const [type, argument] = Object.entries(value)[0];
  if (type === 'key') {
    const key = KEYS.find(item => item === argument);
    return key ? { type, key } : null;
  }
  if (type === 'launch') {
    return typeof argument === 'string' && PACKAGE.test(argument) ? { type, packageName: argument } : null;
  }
  if (type === 'waitForForeground') {
    const options = typeof argument === 'string' ? { package: argument } : argument;
    if (!isRecord(options) || Object.keys(options).some(name => name !== 'package' && name !== 'timeoutMs')) return null;
    const { package: packageName, timeoutMs = DEFAULT_TIMEOUT_MS } = options;
    if (typeof packageName !== 'string' || !PACKAGE.test(packageName)) return null;
    if (typeof timeoutMs !== 'number' || !Number.isInteger(timeoutMs) || timeoutMs <= 0 || timeoutMs > MAX_TIMEOUT_MS) return null;
    return { type, packageName, timeoutMs };
  }
  return null;
}

/** Đọc và kiểm tra kịch bản YAML; ném ScriptError khi sai cấu trúc. */
export function parseScript(text: string): AutomationScript {
  let root: unknown;
  try {
    root = parse(text);
  } catch (error) {
    throw new ScriptError('yaml', error instanceof Error ? error.message.split('\n')[0] : '');
  }
  if (!isRecord(root)) throw new ScriptError('root');
  const unknownKey = Object.keys(root).find(key => !['name', 'device', 'steps'].includes(key));
  if (unknownKey) throw new ScriptError('root', unknownKey);
  const { name = '', device = null, steps } = root;
  if (typeof name !== 'string' || (device !== null && typeof device !== 'string')) throw new ScriptError('root');
  if (!Array.isArray(steps) || steps.length === 0 || steps.length > MAX_STEPS) throw new ScriptError('steps');
  return {
    name,
    device,
    steps: steps.map((value, index) => {
      const step = parseStep(value);
      if (!step) throw new ScriptError('step', String(index + 1));
      return step;
    }),
  };
}

export function describeStep(step: ScriptStep): string {
  return step.type === 'key' ? `key ${step.key}` : `${step.type} ${step.packageName}`;
}

export type DevicePort = {
  pressKey(serial: string, key: AndroidKey): Promise<void>;
  launchApp(serial: string, packageName: string): Promise<void>;
  foregroundPackage(serial: string): Promise<string | null>;
};

export type StepFailure =
  | { type: 'timeout'; expected: string; actual: string | null }
  | { type: 'message'; text: string };

export type StepEvent =
  | { index: number; status: 'running' | 'passed' | 'stopped' }
  | { index: number; status: 'failed'; failure: StepFailure };

export type RunOutcome = 'passed' | 'failed' | 'stopped';

type RunOptions = {
  signal: AbortSignal;
  onStep: (event: StepEvent) => void;
  sleep?: (ms: number) => Promise<void>;
  now?: () => number;
};

const delay = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms));

/** Chạy lần lượt từng bước, dừng ở bước lỗi đầu tiên. Lệnh ADB đang chạy không hủy được giữa chừng. */
export async function runScript(script: AutomationScript, serial: string, port: DevicePort, options: RunOptions): Promise<RunOutcome> {
  const { signal, onStep, sleep = delay, now = Date.now } = options;

  async function execute(step: ScriptStep): Promise<StepFailure | null> {
    if (step.type === 'key') await port.pressKey(serial, step.key);
    else if (step.type === 'launch') await port.launchApp(serial, step.packageName);
    else {
      const deadline = now() + step.timeoutMs;
      for (;;) {
        const actual = await port.foregroundPackage(serial);
        if (signal.aborted || actual === step.packageName) break;
        if (now() >= deadline) return { type: 'timeout', expected: step.packageName, actual };
        await sleep(POLL_MS);
        if (signal.aborted) break;
      }
    }
    return null;
  }

  for (const [index, step] of script.steps.entries()) {
    if (signal.aborted) return 'stopped';
    onStep({ index, status: 'running' });
    let failure: StepFailure | null;
    try {
      failure = await execute(step);
    } catch (error) {
      failure = { type: 'message', text: error instanceof Error ? error.message : String(error) };
    }
    if (signal.aborted) {
      onStep({ index, status: 'stopped' });
      return 'stopped';
    }
    if (failure) {
      onStep({ index, status: 'failed', failure });
      return 'failed';
    }
    onStep({ index, status: 'passed' });
  }
  return 'passed';
}
