import { invoke, isTauri } from '@tauri-apps/api/core';
import type { AnalyzeScreenInput, Device, DraftRuleInput, PlanGoalInput, ScreenDecision, TaskPlan, TestRule } from '../types/android';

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

export function analyzeScreen(input: AnalyzeScreenInput): Promise<ScreenDecision> {
  return invoke<ScreenDecision>('analyze_screen', { input });
}

export function planGoal(input: PlanGoalInput): Promise<TaskPlan> {
  return invoke<TaskPlan>('plan_goal', { input });
}

export function findTestRule(prompt: string): Promise<TestRule | null> {
  return invoke<TestRule | null>('find_test_rule', { prompt });
}

export function draftTestRule(input: DraftRuleInput): Promise<string> {
  return invoke<string>('draft_test_rule', { input });
}

export function saveTestRule(markdown: string): Promise<TestRule> {
  return invoke<TestRule>('save_test_rule', { markdown });
}