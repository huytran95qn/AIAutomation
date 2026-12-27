import { Channel, invoke, isTauri } from '@tauri-apps/api/core';
import type { AnalyzeScreenInput, Device, DraftRuleInput, MirrorBounds, PlanGoalInput, ScreenDecision, TaskPlan, TestRule } from '../types/android';

export function isAndroidDevicesAvailable(): boolean {
  return isTauri();
}

export function listDevices(): Promise<Device[]> {
  return invoke<Device[]>('list_devices');
}

export function captureScreen(serial: string): Promise<string> {
  return invoke<string>('capture_screen', { serial });
}

export function tapDevice(serial: string, x: number, y: number): Promise<void> {
  return invoke<void>('tap_device', { serial, x, y });
}

export function swipeDevice(
  serial: string,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  durationMs: number,
): Promise<void> {
  return invoke<void>('swipe_device', { serial, x1, y1, x2, y2, durationMs });
}

export function inputDeviceText(serial: string, text: string): Promise<void> {
  return invoke<void>('input_device_text', { serial, text });
}

export function sendDeviceKey(serial: string, key: string): Promise<void> {
  return invoke<void>('send_device_key', { serial, key });
}

export function launchApp(serial: string, packageName: string): Promise<void> {
  return invoke<void>('launch_app', { serial, package: packageName });
}

export function foregroundPackage(serial: string): Promise<string | null> {
  return invoke<string | null>('foreground_package', { serial });
}

/** `onEvent(null)`: đã hiện lên; một chuỗi là lý do dừng. */
export function startMirror(serial: string, id: number, bounds: MirrorBounds, onEvent: (error: string | null) => void): Promise<void> {
  const events = new Channel<string | null>();
  events.onmessage = onEvent;
  return invoke<void>('start_mirror', { serial, id, bounds, events });
}

export function resizeMirror(id: number, bounds: MirrorBounds): Promise<void> {
  return invoke<void>('resize_mirror', { id, bounds });
}

export function stopMirror(id: number): Promise<void> {
  return invoke<void>('stop_mirror', { id });
}

/** AI and test rules live in apps/backend; Rust only forwards the method and its parameters. */
function backend<T>(method: string, params: object): Promise<T> {
  return invoke<T>('backend_request', { method, params });
}

export function analyzeScreen(input: AnalyzeScreenInput): Promise<ScreenDecision> {
  return backend('ai.analyzeScreen', input);
}

export function planGoal(input: PlanGoalInput): Promise<TaskPlan> {
  return backend('ai.planGoal', input);
}

export function draftTestRule(input: DraftRuleInput): Promise<string> {
  return backend('ai.draftTestRule', input);
}

export function findTestRule(prompt: string): Promise<TestRule | null> {
  return backend('rules.find', { prompt });
}

export function saveTestRule(markdown: string): Promise<TestRule> {
  return backend('rules.save', { markdown });
}
