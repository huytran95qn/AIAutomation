import { describe, expect, it, vi } from 'vitest';
import { parseScript, runScript, type DevicePort, type StepEvent } from './automationScript';
import { SAMPLE_SCRIPT } from '../../pages/studio/sampleScript';

const SMARTTHINGS = 'com.samsung.android.oneconnect';

function fakePort(foreground: (string | null)[]): DevicePort {
  return {
    pressKey: vi.fn(async () => {}),
    launchApp: vi.fn(async () => {}),
    foregroundPackage: vi.fn(async () => foreground.length > 1 ? foreground.shift()! : foreground[0]),
  };
}

function options(events: StepEvent[], signal = new AbortController().signal) {
  let time = 0;
  return { signal, onStep: (event: StepEvent) => events.push(event), now: () => time, sleep: async (ms: number) => { time += ms; } };
}

describe('parseScript', () => {
  it('reads the SmartThings sample', () => {
    expect(parseScript(SAMPLE_SCRIPT).steps).toEqual([
      { type: 'key', key: 'HOME' },
      { type: 'launch', packageName: SMARTTHINGS },
      { type: 'waitForForeground', packageName: SMARTTHINGS, timeoutMs: 15000 },
    ]);
  });

  it.each([
    ['steps: [', 'yaml'],
    ['just text', 'root'],
    ['stepz: []', 'root'],
    ['steps: []', 'steps'],
    ['steps:\n  - tap: x', 'step'],
    ['steps:\n  - launch: "com.app; reboot"', 'step'],
    ['steps:\n  - waitForForeground: { package: com.a.b, timeoutMs: 999999 }', 'step'],
  ])('rejects %j', (text, code) => {
    expect(() => parseScript(text)).toThrow(expect.objectContaining({ code }));
  });
});

describe('runScript', () => {
  it('passes once the app reaches the foreground', async () => {
    const events: StepEvent[] = [];
    const port = fakePort(['com.android.launcher', null, SMARTTHINGS]);
    await expect(runScript(parseScript(SAMPLE_SCRIPT), 'emulator-5554', port, options(events))).resolves.toBe('passed');
    expect(port.launchApp).toHaveBeenCalledWith('emulator-5554', SMARTTHINGS);
    expect(events.filter(event => event.status === 'passed')).toHaveLength(3);
  });

  it('fails with the actual foreground app on timeout', async () => {
    const events: StepEvent[] = [];
    await expect(runScript(parseScript(SAMPLE_SCRIPT), 's', fakePort(['com.other.app']), options(events))).resolves.toBe('failed');
    expect(events[events.length - 1]).toEqual({ index: 2, status: 'failed', failure: { type: 'timeout', expected: SMARTTHINGS, actual: 'com.other.app' } });
  });

  it('stops before the next step when aborted', async () => {
    const controller = new AbortController();
    const port = fakePort([SMARTTHINGS]);
    port.pressKey = vi.fn(async () => controller.abort());
    await expect(runScript(parseScript(SAMPLE_SCRIPT), 's', port, options([], controller.signal))).resolves.toBe('stopped');
    expect(port.launchApp).not.toHaveBeenCalled();
  });

  it('reports a device error as a failed step', async () => {
    const events: StepEvent[] = [];
    const port = fakePort([SMARTTHINGS]);
    port.launchApp = vi.fn(async () => { throw 'ADB device is offline'; });
    await expect(runScript(parseScript(SAMPLE_SCRIPT), 's', port, options(events))).resolves.toBe('failed');
    expect(events[events.length - 1]).toMatchObject({ index: 1, failure: { type: 'message', text: 'ADB device is offline' } });
  });
});
