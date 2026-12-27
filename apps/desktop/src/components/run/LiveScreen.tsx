import { useEffect, useRef, useState } from 'react';
import { TranslationKey } from '../../configs/TranslationKey';
import { useAppTranslation } from '../../configs/useAppTranslation';
import { useEmbeddedScreen } from '../../hooks/useEmbeddedScreen';

/** Both sides of the phone bezel, in px. */
const BEZEL = 18;
const MAX_FRAME_HEIGHT = 620;

type Props = {
  serial: string;
  label: string;
  /** ADB state, `undefined` once the device is gone. */
  state: string | undefined;
  autoStart: boolean;
  /** Latest capture of the run, shown while live is off. */
  screenshot: string | null;
  onRefreshDevices: () => void;
};

export default function LiveScreen({ serial, label, state, autoStart, screenshot, onRefreshDevices }: Props) {
  const { t } = useAppTranslation();
  const [live, setLive] = useState(autoStart);
  const [attempt, setAttempt] = useState(0);
  const [ratio, setRatio] = useState(9 / 19.5);
  const [space, setSpace] = useState({ width: 0, height: 0 });
  const slot = useRef<HTMLDivElement>(null);
  const area = useRef<HTMLDivElement>(null);
  const ready = state === 'device';
  const mirror = useEmbeddedScreen(serial, live && ready, area, attempt);
  const streaming = mirror.status === 'connecting' || mirror.status === 'live';

  // Screen shapes differ per device, so take it from that device's capture.
  useEffect(() => {
    if (!screenshot) return;
    const image = new Image();
    image.onload = () => {
      if (image.naturalHeight > 0) setRatio(image.naturalWidth / image.naturalHeight);
    };
    image.src = screenshot;
  }, [screenshot]);

  useEffect(() => {
    const element = slot.current;
    if (!element) return;
    const observer = new ResizeObserver(([entry]) => setSpace(entry.contentRect));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  // The largest frame of that shape which fits, so nothing scrolls.
  const screenHeight = Math.max(0, Math.min(space.height, MAX_FRAME_HEIGHT) - BEZEL);
  const width = Math.min(screenHeight * ratio, Math.max(0, space.width - BEZEL));
  const frame = { width: width + BEZEL, height: width / ratio + BEZEL };

  return <section aria-label={`${t(TranslationKey.LiveScreenTitle)} ${label}`} className="flex h-[600px] min-w-[150px] flex-1 flex-col items-center md:h-full md:min-w-0">
    <p className="w-full truncate text-center text-[10px] font-bold text-slate-700" title={label}>{label}</p>
    <div className="mt-1.5 flex min-h-[28px] w-full flex-wrap items-center justify-center gap-2">
      {mirror.status === 'live' && <span className="flex items-center gap-1.5 text-[10px] font-semibold text-rose-600"><span className="h-1.5 w-1.5 rounded-full bg-rose-500" aria-hidden="true" />{t(TranslationKey.LiveScreenLive)}</span>}
      {mirror.status === 'error' || !ready
        ? <button type="button" onClick={() => { onRefreshDevices(); setLive(true); setAttempt(attempt + 1); }} className="rounded-lg border border-slate-200 px-2.5 py-1 text-[10px] font-semibold text-slate-600 hover:bg-slate-50">{t(TranslationKey.LiveScreenReconnect)}</button>
        : <button type="button" onClick={() => setLive(!live)} className="rounded-lg border border-slate-200 px-2.5 py-1 text-[10px] font-semibold text-slate-600 hover:bg-slate-50">{live ? t(TranslationKey.LiveScreenStop) : t(TranslationKey.LiveScreenStart)}</button>}
    </div>
    {(!ready || mirror.status === 'error') && <p role="alert" className="mt-2 w-full break-words rounded-lg bg-rose-50 p-2 text-[10px] text-rose-700">
      {state === 'unauthorized'
        ? t(TranslationKey.LiveScreenUnauthorized)
        : mirror.status === 'error' ? mirror.message : t(TranslationKey.LiveScreenNotConnected)}
    </p>}
    <div ref={slot} className="mt-2 flex min-h-0 w-full flex-1 items-start justify-center overflow-hidden">
      <div style={frame} className="relative shrink-0 overflow-hidden rounded-[28px] border-[9px] border-[#1b2233] bg-[#0b1020] shadow-[0_10px_24px_#0b102033]">
        <div ref={area} className="absolute inset-0 flex items-center justify-center">
          {streaming
            ? <p role="status" className="text-xs text-slate-400">{mirror.status === 'connecting' ? t(TranslationKey.LiveScreenConnecting) : ''}</p>
            : screenshot
              ? <img src={screenshot} alt={t(TranslationKey.MonitorScreenshotAlt, { device: serial })} className="h-full w-full object-contain" />
              : <p className="px-3 text-center text-[10px] leading-4 text-slate-400">{t(TranslationKey.MonitorNotCaptured)}</p>}
        </div>
      </div>
    </div>
  </section>;
}
