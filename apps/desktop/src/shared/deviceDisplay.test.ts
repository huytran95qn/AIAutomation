import { describe, expect, it } from 'vitest';
import { deviceDisplayLabel, friendlyDeviceName, friendlyDeviceSubtitle } from './deviceDisplay';

describe('Android device display', () => {
  it('turns SDK emulator models into a recognizable name', () => {
    const device = {
      serial: 'emulator-5554',
      state: 'device',
      model: 'sdk_gphone64_x86_64',
    };
    expect(friendlyDeviceName(device)).toBe('Android Emulator');
    expect(deviceDisplayLabel(device)).toBe('Android Emulator · emulator-5554');
    expect(friendlyDeviceSubtitle(device)).toBe('Emulator · emulator-5554');
  });

  it('formats physical model and serial identifiers', () => {
    const device = {
      serial: 'R3CN30ABC',
      state: 'device',
      model: 'samsung_SM_G991B',
    };
    expect(friendlyDeviceName(device)).toBe('samsung SM G991B');
    expect(deviceDisplayLabel(device)).toBe('samsung SM G991B · R3CN30ABC');
  });

  it('prefers a custom emulator model name over the generic serial', () => {
    const device = {
      serial: 'emulator-5554',
      state: 'device',
      model: 'SmartThings_Test_Device',
    };
    expect(friendlyDeviceName(device)).toBe('SmartThings Test Device');
    expect(deviceDisplayLabel(device)).toBe('SmartThings Test Device · emulator-5554');
  });
});
