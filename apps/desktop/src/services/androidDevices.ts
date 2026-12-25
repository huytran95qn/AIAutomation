import { invoke, isTauri } from '@tauri-apps/api/core';
import type { Device } from '../types/android';

export function isAndroidDevicesAvailable(): boolean {
  return isTauri();
}

export function listDevices(): Promise<Device[]> {
  return invoke<Device[]>('list_devices');
}

export function captureScreen(serial: string): Promise<string> {
  return invoke<string>('capture_screen', { serial });
}