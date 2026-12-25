import { invoke, isTauri } from '@tauri-apps/api/core';
import { useEffect, useRef, useState } from 'react';

type Device = { serial: string; state: string; model: string | null };
type Capture = { status: 'loading' } | { status: 'ready'; url: string; capturedAt: string } | { status: 'error'; message: string };

function errorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (typeof error === 'string') return error;
  return 'An unexpected error occurred.';
}

function stateDescription(state: string): string {
  if (state === 'device') return 'Ready';
  if (state === 'unauthorized') return 'Unauthorized';
  if (state === 'offline') return 'Offline';
  return state || 'Unknown';
}

export default function AndroidMonitor({ compact = false, onOpenMonitor }: { compact?: boolean; onOpenMonitor?: () => void }) {
  const tauri = isTauri();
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
      const result = await invoke<Device[]>('list_devices');
      if (!mounted.current || generation.current !== request) return;
      setDevices(result);
      setSelected(previous => {
        const ready = new Set(result.filter(device => device.state === 'device').map(device => device.serial));
        return new Set([...previous].filter(serial => ready.has(serial)));
      });
      setLoaded(true);
    } catch (error) {
      if (mounted.current && generation.current === request) {
        setDevices([]);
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
        const url = await invoke<string>('capture_screen', { serial: device.serial });
        if (typeof url !== 'string' || !url.startsWith('data:image/png;base64,')) throw new Error('The device returned an invalid PNG data URL.');
        capture = { status: 'ready', url, capturedAt: new Date().toLocaleTimeString() };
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

  if (compact) {
    return (
      <section aria-label="Thiết bị Android" className="overflow-hidden rounded-[13px] border border-[#e7eaf1] bg-white shadow-[0_4px_20px_#1a2c4c08]">
        <div className="flex items-center justify-between border-b border-[#eff1f5] px-[18px] py-4">
          <div><h2 className="text-[13px] font-bold text-[#202b42]">Thiết bị Android</h2><p className="mt-1 text-[10px] text-[#a3acbb]">Ảnh chụp theo yêu cầu, không phải phát trực tiếp</p></div>
          <svg className="h-[18px] w-[18px] text-[#a4aebe]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true"><rect x="6" y="2" width="12" height="20" rx="2.5"/><path d="M10 5h4M11 19h2"/></svg>
        </div>
        <div className="p-[18px]">
          {!tauri ? <p role="status" className="rounded-lg border border-amber-100 bg-amber-50 p-3 text-xs leading-5 text-amber-800">Cần mở ứng dụng Tauri để tìm thiết bị và chụp màn hình. Chế độ trình duyệt không hỗ trợ tính năng này.</p> : <>
            <div className="flex items-center justify-between gap-2"><p className="text-[10px] leading-4 text-[#8d98aa]">Chọn các thiết bị sẵn sàng để chụp đồng thời.</p><button type="button" onClick={() => void refreshDevices()} disabled={refreshing} className="shrink-0 rounded-lg border border-slate-200 px-2.5 py-1.5 text-[10px] font-semibold text-slate-600 hover:bg-slate-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-violet-500 disabled:opacity-50">{refreshing ? 'Đang tìm…' : 'Làm mới'}</button></div>
            <p role="status" className="mt-2 text-[10px] text-slate-400">{refreshing ? (capturing ? 'Đang đợi lượt chụp hoàn tất…' : 'Đang tìm thiết bị…') : `${devices.length} thiết bị · ${selected.size} đã chọn`}</p>
            {listError && <p role="alert" className="mt-3 break-words rounded-lg bg-rose-50 p-3 text-xs text-rose-700">Không thể tìm thiết bị: {listError}</p>}
            {!refreshing && loaded && !listError && devices.length === 0 && <p className="mt-3 rounded-lg border border-dashed border-slate-200 p-3 text-xs leading-5 text-slate-500">Chưa tìm thấy thiết bị. Kết nối Android có bật USB debugging hoặc khởi động trình giả lập, rồi làm mới.</p>}
            <div className="mt-3 space-y-2">{devices.map(device => {
              const ready = device.state === 'device';
              return <label key={device.serial} className={`flex items-center gap-2 rounded-lg border px-3 py-2.5 ${selected.has(device.serial) ? 'border-violet-300 bg-violet-50' : 'border-slate-200 bg-white'} ${ready ? 'cursor-pointer' : 'opacity-70'}`}>
                <input type="checkbox" checked={selected.has(device.serial)} onChange={() => toggleDevice(device.serial)} disabled={!ready || refreshing || capturing} aria-label={`Chọn ${device.model || device.serial}`} className="h-4 w-4 shrink-0 accent-violet-600" />
                <span className="min-w-0 flex-1"><span className="block truncate text-[11px] font-semibold text-slate-700">{device.model || 'Thiết bị Android'}</span><span className="block truncate text-[10px] text-slate-400">{device.serial}</span></span>
                <span className={`shrink-0 rounded-full px-2 py-1 text-[9px] font-semibold ${ready ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-700'}`}>{ready ? 'Sẵn sàng' : stateDescription(device.state)}</span>
              </label>;
            })}</div>
            <button type="button" onClick={captureSelected} disabled={refreshing || capturing || selected.size === 0} className="mt-3 w-full rounded-lg bg-[#7162ed] px-3 py-2.5 text-[11px] font-semibold text-white hover:bg-violet-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-violet-500 disabled:cursor-not-allowed disabled:opacity-50">{capturing ? 'Đang chụp…' : `Chụp màn hình đã chọn${selected.size ? ` (${selected.size})` : ''}`}</button>
          </>}
          <div className="mt-4 flex items-center gap-1.5 text-[10px] font-bold tracking-wide text-[#8174e9]"><span className="h-1.5 w-1.5 rounded-full bg-[#8174e9]"/> ẢNH CHỤP THIẾT BỊ</div>
          <div className="mt-3 grid grid-cols-2 gap-2 rounded-[10px] border border-[#edf0f5] bg-[#f6f7fb] p-3">
            {devices.filter(device => selected.has(device.serial)).length === 0 ? <div className="col-span-2 flex min-h-[190px] flex-col items-center justify-center px-4 text-center"><div className="mb-3 grid h-12 w-9 place-items-center rounded-lg border-2 border-slate-300 text-slate-300" aria-hidden="true">·</div><p className="text-xs font-semibold text-slate-500">Chưa có ảnh chụp</p><p className="mt-1 text-[10px] leading-4 text-slate-400">Chọn thiết bị thực và chụp để xem màn hình tại đây.</p></div> : devices.filter(device => selected.has(device.serial)).map(device => {
              const capture = captures[device.serial];
              return <div key={device.serial} className="min-w-0 rounded-lg bg-white p-2 text-center"><div className="flex min-h-[180px] items-center justify-center rounded-md bg-slate-50 p-1">{capture?.status === 'ready' ? <img src={capture.url} alt={`Ảnh chụp ${device.model || device.serial}`} className="max-h-64 max-w-full rounded object-contain" /> : <p className={`break-words px-1 text-[10px] leading-4 ${capture?.status === 'error' ? 'text-rose-700' : 'text-slate-400'}`}>{capture?.status === 'loading' ? 'Đang chụp…' : capture?.status === 'error' ? `Chụp thất bại: ${capture.message}` : 'Chưa chụp màn hình'}</p>}</div><p className="mt-2 truncate text-[10px] font-semibold text-slate-700" title={device.serial}>{device.model || device.serial}</p><p className="mt-1 text-[9px] text-slate-400">{capture?.status === 'ready' ? `Đã chụp ${capture.capturedAt}` : 'Ảnh chụp thủ công'}</p></div>;
            })}
          </div>
          <button type="button" onClick={onOpenMonitor} className="mt-3 w-full rounded-lg border border-[#e5e8f0] py-2.5 text-[11px] font-semibold text-[#7162ed] hover:bg-violet-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-violet-500">Mở quản lý thiết bị →</button>
        </div>
      </section>
    );
  }

  return (
    <main className="mx-auto max-w-7xl px-5 py-9 sm:px-8 sm:py-12">
      <div className="flex flex-wrap items-end justify-between gap-5">
        <div>
          <div className="mb-3 flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-violet-600"><span className="grid h-6 w-6 place-items-center rounded-lg bg-violet-100">◈</span> Device workspace</div>
          <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">Android monitor</h1>
          <p className="mt-3 max-w-2xl text-sm leading-6 text-slate-500">Capture and compare screenshots from connected Android devices. Screenshots are taken on demand, not streamed.</p>
        </div>
        <span className="rounded-full border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-500">Manual snapshots</span>
      </div>

      {!tauri ? (
        <div role="alert" className="mt-8 rounded-2xl border border-amber-200 bg-amber-50 p-5 text-sm text-amber-900">
          <h2 className="font-semibold">Tauri desktop app required</h2>
          <p className="mt-1 leading-6 text-amber-800">Android device discovery and screenshots are unavailable in a browser. Open this view in the Tauri desktop app.</p>
        </div>
      ) : (
        <>
          <section aria-label="Device controls" className="mt-8 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div><h2 className="text-base font-semibold">Connected devices</h2><p className="mt-1 text-xs leading-5 text-slate-500">Select ready devices, then capture their screens together.</p></div>
              <div className="flex flex-wrap gap-2">
                <button type="button" onClick={() => void refreshDevices()} disabled={refreshing} className="rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-500 disabled:cursor-wait disabled:opacity-50">{refreshing ? 'Refreshing…' : 'Refresh list'}</button>
                <button type="button" onClick={captureSelected} disabled={refreshing || capturing || selected.size === 0} className="rounded-xl bg-violet-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-violet-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-500 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50">{capturing ? 'Capturing…' : `Capture selected${selected.size ? ` (${selected.size})` : ''}`}</button>
              </div>
            </div>
            <p className="mt-4 text-xs text-slate-400" role="status">{refreshing ? (capturing ? 'Waiting for current captures before refreshing…' : 'Looking for devices…') : `${devices.length} device${devices.length === 1 ? '' : 's'} found · ${selected.size} selected`}</p>
          </section>

          {listError && <div role="alert" className="mt-5 break-words rounded-2xl border border-rose-200 bg-rose-50 p-5 text-sm text-rose-800"><strong>Could not list devices.</strong> {listError}</div>}
          {!refreshing && loaded && !listError && devices.length === 0 && <div className="mt-5 rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center"><div className="text-2xl text-slate-400" aria-hidden="true">▣</div><h2 className="mt-3 text-sm font-semibold text-slate-800">No devices found</h2><p className="mx-auto mt-2 max-w-md text-sm leading-6 text-slate-500">Connect an Android device with USB debugging enabled, or start an emulator, then refresh the list.</p></div>}

          {devices.length > 0 && <section aria-label="Android devices" className="mt-5 grid grid-cols-1 items-start gap-5 sm:grid-cols-2 xl:grid-cols-3">
            {devices.map(device => {
              const ready = device.state === 'device';
              const capture = captures[device.serial];
              return <article key={device.serial} className="min-w-0 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
                <div className="flex items-start gap-3 p-4">
                  <input type="checkbox" checked={selected.has(device.serial)} onChange={() => toggleDevice(device.serial)} disabled={!ready || refreshing || capturing} aria-label={`Select ${device.model || device.serial}`} className="mt-1 h-4 w-4 rounded border-slate-300 accent-violet-600 disabled:opacity-50" />
                  <div className="min-w-0 flex-1"><h2 className="truncate text-sm font-semibold text-slate-900" title={device.model || device.serial}>{device.model || 'Android device'}</h2><p className="mt-1 break-all text-xs text-slate-400">{device.serial}</p></div>
                  <span className={`shrink-0 rounded-full px-2.5 py-1 text-[10px] font-semibold ${ready ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-700'}`}>{stateDescription(device.state)}</span>
                </div>
                <div className="flex min-h-[260px] items-center justify-center bg-slate-100 p-4 sm:min-h-[320px]">
                  {capture?.status === 'ready' ? <img src={capture.url} alt={`Screenshot of ${device.model || device.serial}`} className="max-h-[600px] w-auto max-w-full rounded-lg object-contain shadow-lg" /> : <div className="max-w-xs text-center text-sm leading-6 text-slate-500">
                    {capture?.status === 'loading' ? 'Capturing screenshot…' : capture?.status === 'error' ? <span role="alert" className="break-words text-rose-700">Capture failed: {capture.message}</span> : device.state === 'unauthorized' ? 'Authorize USB debugging on the device, then refresh the list.' : device.state === 'offline' ? 'Device is offline. Check its connection, then refresh the list.' : !ready ? 'This device is not ready for capture. Check its connection and refresh.' : 'Select this device and capture a screenshot.'}
                  </div>}
                </div>
                <div className="px-4 py-3 text-xs text-slate-400">{capture?.status === 'ready' ? `Captured at ${capture.capturedAt} · snapshot` : 'No screenshot captured'}</div>
              </article>;
            })}
          </section>}
        </>
      )}
    </main>
  );
}