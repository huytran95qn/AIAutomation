import { TranslationKey } from '../../configs/TranslationKey';
import { useAppTranslation } from '../../configs/useAppTranslation';
import { useAndroidMonitor } from '../../hooks/useAndroidMonitor';
import { friendlyDeviceName, friendlyDeviceSubtitle } from '../../shared/deviceDisplay';

export default function AndroidMonitor({ compact = false, onOpenMonitor }: { compact?: boolean; onOpenMonitor?: () => void }) {
  const { t } = useAppTranslation();
  const { tauri, devices, selected, captures, refreshing, capturing, loaded, listError, refreshDevices, captureSelected, toggleDevice } = useAndroidMonitor();

  function stateDescription(state: string): string {
    if (state === 'device') return t(TranslationKey.MonitorStatusReady);
    if (state === 'unauthorized') return t(TranslationKey.MonitorStatusUnauthorized);
    if (state === 'offline') return t(TranslationKey.MonitorStatusOffline);
    return t(TranslationKey.MonitorStatusUnknown);
  }

  function translatedError(message: string): string {
    if (message === 'An unexpected error occurred.') return t(TranslationKey.ErrorUnexpected);
    if (message === 'The device returned an invalid PNG data URL.') return t(TranslationKey.ErrorInvalidPng);
    return message;
  }

  if (compact) {
    return (
      <section aria-label={t(TranslationKey.MonitorAndroidDevices)} className="overflow-hidden rounded-[13px] border border-[#e7eaf1] bg-white shadow-[0_4px_20px_#1a2c4c08]">
        <div className="flex items-center justify-between border-b border-[#eff1f5] px-[18px] py-4">
          <div><h2 className="text-[13px] font-bold text-[#202b42]">{t(TranslationKey.MonitorAndroidDevices)}</h2><p className="mt-1 text-[10px] text-[#a3acbb]">{t(TranslationKey.MonitorCompactDescription)}</p></div>
          <svg className="h-[18px] w-[18px] text-[#a4aebe]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true"><rect x="6" y="2" width="12" height="20" rx="2.5"/><path d="M10 5h4M11 19h2"/></svg>
        </div>
        <div className="p-[18px]">
          {!tauri ? <p role="status" className="rounded-lg border border-amber-100 bg-amber-50 p-3 text-xs leading-5 text-amber-800">{t(TranslationKey.MonitorCompactBrowserUnavailable)}</p> : <>
            <div className="flex items-center justify-between gap-2"><p className="text-[10px] leading-4 text-[#8d98aa]">{t(TranslationKey.MonitorSelectReadyDevices)}</p><button type="button" onClick={() => void refreshDevices()} disabled={refreshing} className="shrink-0 rounded-lg border border-slate-200 px-2.5 py-1.5 text-[10px] font-semibold text-slate-600 hover:bg-slate-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-violet-500 disabled:opacity-50">{refreshing ? t(TranslationKey.MonitorRefreshing) : t(TranslationKey.MonitorRefresh)}</button></div>
            <p role="status" className="mt-2 text-[10px] text-slate-400">{refreshing ? (capturing ? t(TranslationKey.MonitorWaitingForCaptures) : t(TranslationKey.MonitorLookingForDevices)) : t(TranslationKey.MonitorCompactDeviceCount, { count: devices.length, selected: selected.size })}</p>
            {listError && <p role="alert" className="mt-3 break-words rounded-lg bg-rose-50 p-3 text-xs text-rose-700">{t(TranslationKey.MonitorListError, { error: translatedError(listError) })}</p>}
            {!refreshing && loaded && !listError && devices.length === 0 && <p className="mt-3 rounded-lg border border-dashed border-slate-200 p-3 text-xs leading-5 text-slate-500">{t(TranslationKey.MonitorNoDevices)}. {t(TranslationKey.MonitorNoDevicesHelp)}</p>}
            <div className="mt-3 space-y-2">{devices.map(device => {
              const ready = device.state === 'device';
              return <label key={device.serial} className={`flex items-center gap-2 rounded-lg border px-3 py-2.5 ${selected.has(device.serial) ? 'border-violet-300 bg-violet-50' : 'border-slate-200 bg-white'} ${ready ? 'cursor-pointer' : 'opacity-70'}`}>
                <input type="checkbox" checked={selected.has(device.serial)} onChange={() => toggleDevice(device.serial)} disabled={!ready || refreshing || capturing} aria-label={t(TranslationKey.MonitorSelectDevice, { device: friendlyDeviceName(device) })} className="h-4 w-4 shrink-0 accent-violet-600" />
                <span className="min-w-0 flex-1"><span className="block truncate text-[11px] font-semibold text-slate-700">{friendlyDeviceName(device)}</span><span className="block truncate text-[10px] text-slate-400">{friendlyDeviceSubtitle(device)}</span></span>
                <span className={`shrink-0 rounded-full px-2 py-1 text-[9px] font-semibold ${ready ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-700'}`}>{stateDescription(device.state)}</span>
              </label>;
            })}</div>
            <button type="button" onClick={captureSelected} disabled={refreshing || capturing || selected.size === 0} className="mt-3 w-full rounded-lg bg-[#7162ed] px-3 py-2.5 text-[11px] font-semibold text-white hover:bg-violet-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-violet-500 disabled:cursor-not-allowed disabled:opacity-50">{capturing ? t(TranslationKey.MonitorCapturing) : selected.size ? t(TranslationKey.MonitorCaptureSelectedCount, { count: selected.size }) : t(TranslationKey.MonitorCaptureSelected)}</button>
          </>}
          <div className="mt-4 flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wide text-[#8174e9]"><span className="h-1.5 w-1.5 rounded-full bg-[#8174e9]"/> {t(TranslationKey.MonitorDeviceScreenshots)}</div>
          <div className="mt-3 grid grid-cols-2 gap-2 rounded-[10px] border border-[#edf0f5] bg-[#f6f7fb] p-3">
            {devices.filter(device => selected.has(device.serial)).length === 0 ? <div className="col-span-2 flex min-h-[190px] flex-col items-center justify-center px-4 text-center"><div className="mb-3 grid h-12 w-9 place-items-center rounded-lg border-2 border-slate-300 text-slate-300" aria-hidden="true">·</div><p className="text-xs font-semibold text-slate-500">{t(TranslationKey.MonitorNoScreenshots)}</p><p className="mt-1 text-[10px] leading-4 text-slate-400">{t(TranslationKey.MonitorNoScreenshotsHelp)}</p></div> : devices.filter(device => selected.has(device.serial)).map(device => {
              const capture = captures[device.serial];
              return <div key={device.serial} className="min-w-0 rounded-lg bg-white p-2 text-center"><div className="flex min-h-[180px] items-center justify-center rounded-md bg-slate-50 p-1">{capture?.status === 'ready' ? <img src={capture.url} alt={t(TranslationKey.MonitorScreenshotAlt, { device: friendlyDeviceName(device) })} className="max-h-64 max-w-full rounded object-contain" /> : <p className={`break-words px-1 text-[10px] leading-4 ${capture?.status === 'error' ? 'text-rose-700' : 'text-slate-400'}`}>{capture?.status === 'loading' ? t(TranslationKey.MonitorCapturing) : capture?.status === 'error' ? t(TranslationKey.MonitorCaptureFailed, { error: translatedError(capture.message) }) : t(TranslationKey.MonitorNotCaptured)}</p>}</div><p className="mt-2 truncate text-[10px] font-semibold text-slate-700" title={device.serial}>{friendlyDeviceName(device)}</p><p className="mt-1 text-[9px] text-slate-400">{capture?.status === 'ready' ? t(TranslationKey.MonitorCapturedAt, { date: new Date(capture.capturedAt) }) : t(TranslationKey.MonitorManualScreenshot)}</p></div>;
            })}
          </div>
          <button type="button" onClick={onOpenMonitor} className="mt-3 w-full rounded-lg border border-[#e5e8f0] py-2.5 text-[11px] font-semibold text-[#7162ed] hover:bg-violet-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-violet-500">{t(TranslationKey.MonitorOpenDeviceManager)}</button>
        </div>
      </section>
    );
  }

  return (
    <main className="mx-auto max-w-7xl px-5 py-9 sm:px-8 sm:py-12">
      <div className="flex flex-wrap items-end justify-between gap-5">
        <div>
          <div className="mb-3 flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-violet-600"><span className="grid h-6 w-6 place-items-center rounded-lg bg-violet-100">◈</span> {t(TranslationKey.MonitorDeviceWorkspace)}</div>
          <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">{t(TranslationKey.MonitorTitle)}</h1>
          <p className="mt-3 max-w-2xl text-sm leading-6 text-slate-500">{t(TranslationKey.MonitorDescription)}</p>
        </div>
        <span className="rounded-full border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-500">{t(TranslationKey.MonitorManualSnapshots)}</span>
      </div>

      {!tauri ? (
        <div role="alert" className="mt-8 rounded-2xl border border-amber-200 bg-amber-50 p-5 text-sm text-amber-900">
          <h2 className="font-semibold">{t(TranslationKey.MonitorTauriRequired)}</h2>
          <p className="mt-1 leading-6 text-amber-800">{t(TranslationKey.MonitorBrowserUnavailable)}</p>
        </div>
      ) : (
        <>
          <section aria-label={t(TranslationKey.MonitorDeviceControls)} className="mt-8 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div><h2 className="text-base font-semibold">{t(TranslationKey.MonitorConnectedDevices)}</h2><p className="mt-1 text-xs leading-5 text-slate-500">{t(TranslationKey.MonitorSelectReadyDevices)}</p></div>
              <div className="flex flex-wrap gap-2">
                <button type="button" onClick={() => void refreshDevices()} disabled={refreshing} className="rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-500 disabled:cursor-wait disabled:opacity-50">{refreshing ? t(TranslationKey.MonitorRefreshing) : t(TranslationKey.MonitorRefreshList)}</button>
                <button type="button" onClick={captureSelected} disabled={refreshing || capturing || selected.size === 0} className="rounded-xl bg-violet-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-violet-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-500 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50">{capturing ? t(TranslationKey.MonitorCapturing) : selected.size ? t(TranslationKey.MonitorCaptureSelectedCount, { count: selected.size }) : t(TranslationKey.MonitorCaptureSelected)}</button>
              </div>
            </div>
            <p className="mt-4 text-xs text-slate-400" role="status">{refreshing ? (capturing ? t(TranslationKey.MonitorWaitingForCaptures) : t(TranslationKey.MonitorLookingForDevices)) : t(TranslationKey.MonitorDeviceCount, { count: devices.length, selected: selected.size })}</p>
          </section>

          {listError && <div role="alert" className="mt-5 break-words rounded-2xl border border-rose-200 bg-rose-50 p-5 text-sm text-rose-800">{t(TranslationKey.MonitorListError, { error: translatedError(listError) })}</div>}
          {!refreshing && loaded && !listError && devices.length === 0 && <div className="mt-5 rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center"><div className="text-2xl text-slate-400" aria-hidden="true">▣</div><h2 className="mt-3 text-sm font-semibold text-slate-800">{t(TranslationKey.MonitorNoDevices)}</h2><p className="mx-auto mt-2 max-w-md text-sm leading-6 text-slate-500">{t(TranslationKey.MonitorNoDevicesHelp)}</p></div>}

          {devices.length > 0 && <section aria-label={t(TranslationKey.MonitorAndroidDevices)} className="mt-5 grid grid-cols-1 items-start gap-5 sm:grid-cols-2 xl:grid-cols-3">
            {devices.map(device => {
              const ready = device.state === 'device';
              const capture = captures[device.serial];
              return <article key={device.serial} className="min-w-0 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
                <div className="flex items-start gap-3 p-4">
                  <input type="checkbox" checked={selected.has(device.serial)} onChange={() => toggleDevice(device.serial)} disabled={!ready || refreshing || capturing} aria-label={t(TranslationKey.MonitorSelectDevice, { device: friendlyDeviceName(device) })} className="mt-1 h-4 w-4 rounded border-slate-300 accent-violet-600 disabled:opacity-50" />
                  <div className="min-w-0 flex-1"><h2 className="truncate text-sm font-semibold text-slate-900" title={friendlyDeviceSubtitle(device)}>{friendlyDeviceName(device)}</h2><p className="mt-1 break-all text-xs text-slate-400">{friendlyDeviceSubtitle(device)}</p></div>
                  <span className={`shrink-0 rounded-full px-2.5 py-1 text-[10px] font-semibold ${ready ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-700'}`}>{stateDescription(device.state)}</span>
                </div>
                <div className="flex min-h-[260px] items-center justify-center bg-slate-100 p-4 sm:min-h-[320px]">
                  {capture?.status === 'ready' ? <img src={capture.url} alt={t(TranslationKey.MonitorScreenshotAlt, { device: friendlyDeviceName(device) })} className="max-h-[600px] w-auto max-w-full rounded-lg object-contain shadow-lg" /> : <div className="max-w-xs text-center text-sm leading-6 text-slate-500">
                    {capture?.status === 'loading' ? t(TranslationKey.MonitorCapturingScreenshot) : capture?.status === 'error' ? <span role="alert" className="break-words text-rose-700">{t(TranslationKey.MonitorCaptureFailed, { error: translatedError(capture.message) })}</span> : device.state === 'unauthorized' ? t(TranslationKey.MonitorAuthorizeHelp) : device.state === 'offline' ? t(TranslationKey.MonitorOfflineHelp) : !ready ? t(TranslationKey.MonitorNotReadyHelp) : t(TranslationKey.MonitorReadyHelp)}
                  </div>}
                </div>
                <div className="px-4 py-3 text-xs text-slate-400">{capture?.status === 'ready' ? t(TranslationKey.MonitorCapturedAtSnapshot, { date: new Date(capture.capturedAt) }) : t(TranslationKey.MonitorNotCaptured)}</div>
              </article>;
            })}
          </section>}
        </>
      )}
    </main>
  );
}
