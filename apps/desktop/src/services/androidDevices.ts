import { invoke, isTauri } from '@tauri-apps/api/core';
import type { AnalyzeScreenInput, Device, ScreenDecision } from '../types/android';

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