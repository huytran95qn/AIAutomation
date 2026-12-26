import type { Device } from '../types/android';

const listeners = new Set<(devices: Device[]) => void>();

export function publishDevices(devices: Device[]) {
  for (const listener of listeners) listener(devices);
}

export function subscribeDevices(listener: (devices: Device[]) => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
