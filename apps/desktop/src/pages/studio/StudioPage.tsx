import { useState } from 'react';
import DevicePreview from '../../components/studio/DevicePreview';
import RunLog from '../../components/studio/RunLog';
import YamlEditor from '../../components/studio/YamlEditor';
import { TranslationKey } from '../../configs/TranslationKey';
import { useAppTranslation } from '../../configs/useAppTranslation';
import { useStudio } from '../../hooks/useStudio';
import { DEFAULT_FILE_NAME, SAMPLE_SCRIPT } from './sampleScript';

export default function StudioPage() {
  const { t } = useAppTranslation();
  const [script, setScript] = useState(SAMPLE_SCRIPT);
  const studio = useStudio();
  const running = studio.status === 'running';

  return <main className="mx-auto max-w-7xl px-5 py-9 sm:px-8 sm:py-10">
    <div className="mb-3 flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-violet-600"><span className="grid h-6 w-6 place-items-center rounded-lg bg-violet-100">◈</span> {t(TranslationKey.StudioEyebrow)}</div>
    <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">{t(TranslationKey.StudioTitle)}</h1>
    <p className="mt-3 max-w-2xl text-sm leading-6 text-slate-500">{t(TranslationKey.StudioDescription)}</p>
    {!studio.tauri && <p role="alert" className="mt-5 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800">{t(TranslationKey.AssistantDesktopRequired)}</p>}

    <div className="mt-8 grid gap-6 lg:grid-cols-[minmax(0,300px)_minmax(0,1fr)]">
      <DevicePreview devices={studio.devices} serial={studio.serial} onSelect={studio.setSerial} screenshot={studio.screenshot} capturing={studio.capturing} locked={studio.busy} error={studio.deviceError} onRefresh={() => void studio.refreshDevices()} onCapture={() => void studio.capture()} />
      <YamlEditor fileName={DEFAULT_FILE_NAME} value={script} onChange={setScript} status={studio.status} onToggleRun={() => running ? studio.stop() : void studio.run(script)} runDisabled={!running && (studio.busy || !studio.serial)}>
        <RunLog log={studio.log} error={studio.runError} />
      </YamlEditor>
    </div>
  </main>;
}
