import { useEffect, useRef, useState } from 'react';
import { AndroidDevicesUseCase } from '../application/useCases/AndroidDevicesUseCase';
import type { Capture, Device } from '../types/android';
import { publishDevices } from '../services/deviceUpdates';
import { useRefInstance } from './useRefInstance';

function errorMessage(error: unknown): string {
  if (error instanceof Error && error.message.trim()) return error.message;
  if (typeof error === 'string' && error.trim()) return error;
  return 'An unexpected error occurred.';
}

export function useAndroidMonitor() {
  const useCase = useRefInstance(AndroidDevicesUseCase);
  const tauri = useCase.isAvailable();
  const [devices, setDevices] = useState<Device[]>([]);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [captures, setCaptures] = useState<Record<string, Capture>>({});
  const [refreshing, setRefreshing] = useState(false);
  const [capturing, setCapturing] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [listError, setListError] = useState('');
  const mounted = useRef(false);
  const generation = useRef(0);
  const refreshLock = useRef(false);
  const captureLock = useRef<Promise<void> | null>(null);

  async function refreshDevices() {
    if (!tauri || refreshLock.current) return;
    refreshLock.current = true;
    const request = ++generation.current;
    setRefreshing(true);
    setListError('');
    setCaptures({});

    try {
      // Tauri commands cannot be cancelled; let the old batch settle before listing.
      if (captureLock.current) await captureLock.current;
      if (!mounted.current || generation.current !== request) return;
      setCapturing(false);
      const result = await useCase.listDevices();
      if (!mounted.current || generation.current !== request) return;
      setDevices(result);
      publishDevices(result);
      setSelected(previous => {
        const ready = new Set(result.filter(device => device.state === 'device').map(device => device.serial));
        return new Set([...previous].filter(serial => ready.has(serial)));
      });
      setLoaded(true);
    } catch (error) {
      if (mounted.current && generation.current === request) {
        setDevices([]);
        publishDevices([]);
        setSelected(new Set());
        setLoaded(true);
        setListError(errorMessage(error));
      }
    } finally {
      refreshLock.current = false;
      if (mounted.current && generation.current === request) setRefreshing(false);
    }
  }

  useEffect(() => {
    mounted.current = true;
    // Deferring the initial request also avoids duplicate calls in React Strict Mode.
    let active = true;
    queueMicrotask(() => { if (active && tauri) void refreshDevices(); });
    return () => { active = false; mounted.current = false; generation.current += 1; };
  }, []);

  function captureSelected() {
    if (!tauri || refreshLock.current || captureLock.current) return;
    const targets = devices.filter(device => device.state === 'device' && selected.has(device.serial));
    if (!targets.length) return;
    const request = generation.current;
    setCapturing(true);
    setCaptures(previous => {
      const next = { ...previous };
      targets.forEach(device => { next[device.serial] = { status: 'loading' }; });
      return next;
    });

    const batch = Promise.all(targets.map(async device => {
      let capture: Capture;
      try {
        const url = await useCase.captureScreen(device.serial);
        capture = { status: 'ready', url, capturedAt: Date.now() };
      } catch (error) {
        capture = { status: 'error', message: errorMessage(error) };
      }
      if (mounted.current && generation.current === request) {
        setCaptures(previous => ({ ...previous, [device.serial]: capture }));
      }
    })).then(() => {});
    captureLock.current = batch;
    void batch.finally(() => {
      if (captureLock.current === batch) captureLock.current = null;
      if (mounted.current && generation.current === request) setCapturing(false);
    });
  }

  function toggleDevice(serial: string) {
    setSelected(previous => {
      const next = new Set(previous);
      if (next.has(serial)) next.delete(serial); else next.add(serial);
      return next;
    });
  }

  return { tauri, devices, selected, captures, refreshing, capturing, loaded, listError, refreshDevices, captureSelected, toggleDevice };
}