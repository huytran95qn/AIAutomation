import { useRef, useState } from 'react';
import { TranslationKey } from '../../configs/TranslationKey';
import { useAppTranslation } from '../../configs/useAppTranslation';
import { useEmbeddedScreen } from '../../hooks/useEmbeddedScreen';
import { deviceDisplayLabel } from '../../shared/deviceDisplay';
import type { Device } from '../../types/android';

type Props = {
  devices: Device[];
  serial: string;
  onSelect: (serial: string) => void;
  screenshot: string | null;
  capturing: boolean;
  locked: boolean;
  error: string;
  onRefresh: () => void;
  onCapture: () => void;
};

const BUTTON = 'rounded-lg border border-slate-200 px-2.5 py-2 text-[11px] font-semibold text-slate-600 hover:bg-slate-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-violet-500 disabled:cursor-not-allowed disabled:opacity-50';

export default function DevicePreview({ devices, serial, onSelect, screenshot, capturing, locked, error, onRefresh, onCapture }: Props) {
  const { t } = useAppTranslation();
  const [live, setLive] = useState(true);
  const area = useRef<HTMLDivElement>(null);
  const mirror = useEmbeddedScreen(serial, live, area);
  const streaming = mirror.status === 'connecting' || mirror.status === 'live';
  const streamError = mirror.status === 'error' ? mirror.message : '';
  const message = error || streamError;

  return <section aria-label={t(TranslationKey.StudioDevicePreview)} className="flex min-w-0 flex-col rounded-[13px] border border-[#e7eaf1] bg-white p-5 shadow-[0_4px_20px_#1a2c4c08]">
    <div className="flex items-center justify-between gap-3">
      <h2 className="text-[13px] font-bold text-[#202b42]">{t(TranslationKey.StudioDevicePreview)}</h2>
      {mirror.status === 'live' && <span className="flex items-center gap-1.5 text-[10px] font-semibold text-rose-600"><span className="h-1.5 w-1.5 rounded-full bg-rose-500" aria-hidden="true" />{t(TranslationKey.StudioLive)}</span>}
    </div>
    <select value={serial} onChange={event => onSelect(event.target.value)} disabled={locked || devices.length === 0} aria-label={t(TranslationKey.AssistantDevice)} className="mt-3 w-full min-w-0 rounded-lg border border-[#e4e8f0] bg-white px-2 py-2 text-xs text-[#27334b] disabled:opacity-60">
      {devices.length === 0 && <option value="">{t(TranslationKey.MonitorNoDevices)}</option>}
      {devices.map(device => <option key={device.serial} value={device.serial}>{deviceDisplayLabel(device)}</option>)}
    </select>
    <div className="mt-2 flex flex-wrap gap-2">
      <button type="button" className={BUTTON} onClick={onRefresh} disabled={locked}>{t(TranslationKey.AssistantRefreshDevices)}</button>
      <button type="button" className={BUTTON} onClick={() => setLive(!live)} disabled={!serial}>{live ? t(TranslationKey.StudioLiveStop) : t(TranslationKey.StudioLiveStart)}</button>
      {!live && <button type="button" className={BUTTON} onClick={onCapture} disabled={locked || capturing || !serial}>{capturing ? t(TranslationKey.MonitorCapturing) : t(TranslationKey.StudioCapture)}</button>}
    </div>
    {message && <p role="alert" className="mt-3 break-words rounded-lg bg-rose-50 p-3 text-xs text-rose-700">{message}</p>}
    <div className="mt-4 flex flex-1 items-center justify-center">
      <div className="relative flex h-[540px] w-[264px] items-center justify-center overflow-hidden rounded-[34px] border-[9px] border-[#1b2233] bg-[#0b1020] shadow-[0_18px_40px_#0b102044]">
        <div ref={area} className="absolute inset-0 flex items-center justify-center">
          {streaming
            ? <p role="status" className="text-xs text-slate-400">{mirror.status === 'connecting' ? t(TranslationKey.StudioLiveConnecting) : ''}</p>
            : screenshot
              ? <img src={screenshot} alt={t(TranslationKey.MonitorScreenshotAlt, { device: serial })} className="h-full w-full object-contain" />
              : <p className="px-6 text-center text-xs leading-5 text-slate-400">{capturing ? t(TranslationKey.MonitorCapturingScreenshot) : t(TranslationKey.MonitorNotCaptured)}</p>}
        </div>
      </div>
    </div>
  </section>;
}
