import { useEffect, useRef, useState } from 'react';
import { AndroidDevicesUseCase } from '../application/useCases/AndroidDevicesUseCase';
import { describeStep, parseScript, runScript, ScriptError, type AutomationScript, type DevicePort, type StepEvent, type StepFailure } from '../application/useCases/automationScript';
import type { Device } from '../types/android';
import { useRefInstance } from './useRefInstance';

export type RunStatus = 'stopped' | 'running' | 'passed' | 'failed';

export type LogEntry = { label: string; status: 'pending' | StepEvent['status']; failure?: StepFailure };

export type RunError =
  | { type: 'script'; error: ScriptError }
  | { type: 'deviceMismatch'; expected: string; selected: string }
  | { type: 'message'; text: string };

const messageOf = (error: unknown) => error instanceof Error ? error.message : String(error);

/** Trạng thái thiết bị, ảnh chụp và lượt chạy kịch bản của trang Thiết kế test. */
export function useStudio() {
  const useCase = useRefInstance(AndroidDevicesUseCase);
  const tauri = useCase.isAvailable();
  const [devices, setDevices] = useState<Device[]>([]);
  const [serial, setSerial] = useState('');
  const [screenshot, setScreenshot] = useState<{ serial: string; url: string } | null>(null);
  const [capturing, setCapturing] = useState(false);
  const [deviceError, setDeviceError] = useState('');
  const [status, setStatus] = useState<RunStatus>('stopped');
  const [busy, setBusy] = useState(false);
  const [log, setLog] = useState<LogEntry[]>([]);
  const [runError, setRunError] = useState<RunError | null>(null);
  const controller = useRef<AbortController | null>(null);
  const runLock = useRef(false);

  async function refreshDevices() {
    if (!tauri) return;
    setDeviceError('');
    try {
      const ready = (await useCase.listDevices()).filter(device => device.state === 'device');
      setDevices(ready);
      setSerial(current => ready.some(device => device.serial === current) ? current : ready[0]?.serial ?? '');
    } catch (error) {
      setDeviceError(messageOf(error));
    }
  }

  async function capture(target = serial) {
    if (!tauri || !target) return;
    setCapturing(true);
    setDeviceError('');
    try {
      setScreenshot({ serial: target, url: await useCase.captureScreen(target) });
    } catch (error) {
      setDeviceError(messageOf(error));
    } finally {
      setCapturing(false);
    }
  }

  async function run(text: string) {
    // Một lệnh ADB đã gửi không hủy được, nên chỉ cho chạy lại khi lượt cũ đã kết thúc hẳn.
    if (!tauri || !serial || runLock.current) return;
    setRunError(null);
    setLog([]);
    let script: AutomationScript;
    try {
      script = parseScript(text);
    } catch (error) {
      setStatus('failed');
      setRunError(error instanceof ScriptError ? { type: 'script', error } : { type: 'message', text: messageOf(error) });
      return;
    }
    if (script.device && script.device !== serial) {
      setStatus('failed');
      setRunError({ type: 'deviceMismatch', expected: script.device, selected: serial });
      return;
    }

    const abort = new AbortController();
    controller.current = abort;
    runLock.current = true;
    setBusy(true);
    setStatus('running');
    setLog(script.steps.map(step => ({ label: describeStep(step), status: 'pending' })));
    const port: DevicePort = {
      pressKey: (target, key) => useCase.performAction(target, { type: 'key_event', key }),
      launchApp: (target, packageName) => useCase.launchApp(target, packageName),
      foregroundPackage: target => useCase.foregroundPackage(target),
    };
    try {
      const outcome = await runScript(script, serial, port, {
        signal: abort.signal,
        onStep: event => setLog(entries => entries.map((entry, index) => index === event.index
          ? { ...entry, status: event.status, failure: event.status === 'failed' ? event.failure : undefined }
          : entry)),
      });
      if (!abort.signal.aborted) {
        setStatus(outcome);
        await capture(serial);
      }
    } finally {
      runLock.current = false;
      setBusy(false);
    }
  }

  function stop() {
    controller.current?.abort();
    setStatus('stopped');
  }

  useEffect(() => {
    void refreshDevices();
    return () => controller.current?.abort();
  }, []);

  useEffect(() => {
    if (serial) void capture(serial);
  }, [serial]);

  return {
    tauri, devices, serial, setSerial, refreshDevices, capture, capturing, deviceError,
    screenshot: screenshot?.serial === serial ? screenshot.url : null,
    status, busy, log, runError, run, stop,
  };
}
