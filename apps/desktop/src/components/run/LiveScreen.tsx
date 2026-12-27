import { useRef, useState } from 'react';
import { TranslationKey } from '../../configs/TranslationKey';
import { useAppTranslation } from '../../configs/useAppTranslation';
import { useEmbeddedScreen } from '../../hooks/useEmbeddedScreen';

type Props = {
  serial: string;
  /** Thiết bị đang sẵn sàng nên có thể xem trực tiếp. */
  ready: boolean;
  /** Bật xem trực tiếp ngay khi mở. */
  autoStart: boolean;
  /** Ảnh mới nhất của lượt chạy, hiện khi không xem trực tiếp. */
  screenshot: string | null;
};

export default function LiveScreen({ serial, ready, autoStart, screenshot }: Props) {
  const { t } = useAppTranslation();
  const [live, setLive] = useState(autoStart);
  const area = useRef<HTMLDivElement>(null);
  const mirror = useEmbeddedScreen(serial, live && ready, area);
  const streaming = mirror.status === 'connecting' || mirror.status === 'live';

  return <section aria-label={t(TranslationKey.LiveScreenTitle)} className="flex h-[600px] flex-col items-center md:h-full">
    <div className="flex w-full items-center justify-between gap-2">
      <span className="flex items-center gap-1.5 text-[10px] font-semibold text-rose-600">
        {mirror.status === 'live' && <><span className="h-1.5 w-1.5 rounded-full bg-rose-500" aria-hidden="true" />{t(TranslationKey.LiveScreenLive)}</>}
      </span>
      <button type="button" onClick={() => setLive(!live)} disabled={!ready} className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-[11px] font-semibold text-slate-600 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50">
        {live && ready ? t(TranslationKey.LiveScreenStop) : t(TranslationKey.LiveScreenStart)}
      </button>
    </div>
    {mirror.status === 'error' && <p role="alert" className="mt-2 w-full break-words rounded-lg bg-rose-50 p-3 text-xs text-rose-700">{mirror.message}</p>}
    {/* Khung co theo chiều cao còn lại của popup để không phải cuộn. */}
    <div className="mt-3 flex min-h-0 w-full flex-1 justify-center">
    <div className="relative flex aspect-[264/540] h-full max-h-[540px] items-center justify-center overflow-hidden rounded-[34px] border-[9px] border-[#1b2233] bg-[#0b1020] shadow-[0_18px_40px_#0b102044]">
      <div ref={area} className="absolute inset-0 flex items-center justify-center">
        {streaming
          ? <p role="status" className="text-xs text-slate-400">{mirror.status === 'connecting' ? t(TranslationKey.LiveScreenConnecting) : ''}</p>
          : screenshot
            ? <img src={screenshot} alt={t(TranslationKey.MonitorScreenshotAlt, { device: serial })} className="h-full w-full object-contain" />
            : <p className="px-6 text-center text-xs leading-5 text-slate-400">{t(TranslationKey.MonitorNotCaptured)}</p>}
      </div>
    </div>
    </div>
  </section>;
}
