import type { Device } from '../types/android';

export function friendlyDeviceName(device: Device): string {
  const model = device.model?.trim() ?? '';
  const normalized = model.toLocaleLowerCase();
  const isGenericEmulatorModel =
    normalized.startsWith('sdk_')
    || normalized.includes('emulator')
    || normalized.includes('gphone');

  if (model && !isGenericEmulatorModel) return model.replace(/_/g, ' ');
  if (device.serial.startsWith('emulator-') || isGenericEmulatorModel) {
    return 'Android Emulator';
  }
  return 'Android device';
}

export function deviceDisplayLabel(device: Device): string {
  return `${friendlyDeviceName(device)} · ${device.serial}`;
}

export function friendlyDeviceSubtitle(device: Device): string {
  const kind = device.serial.startsWith('emulator-') ? 'Emulator' : 'Physical device';
  return `${kind} · ${device.serial}`;
}
