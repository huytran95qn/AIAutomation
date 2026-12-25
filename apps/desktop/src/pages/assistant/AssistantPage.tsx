import { TranslationKey } from '../../configs/TranslationKey';
import { useAppTranslation } from '../../configs/useAppTranslation';
import Icon from '../../components/Icon';
import AndroidMonitor from '../devices/AndroidMonitor';

export default function AssistantPage({ openMonitor, monitorView }: { openMonitor: () => void; monitorView: boolean }) {
  const { t } = useAppTranslation();
  return (
    <div className={monitorView ? '' : 'mx-auto max-w-[1800px] px-4 py-6 sm:px-8 sm:py-[27px]'}>
      <div hidden={monitorView}>
        <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="mb-[7px] text-[10px] font-extrabold tracking-[.135em] text-[#8778ef]">
              {t(TranslationKey.AssistantEyebrow)}
            </p>
            <h1 className="text-[25px] font-bold leading-tight tracking-[-.04em] text-[#1b263c]">
              {t(TranslationKey.AssistantTitle)}
            </h1>
            <p className="mt-2 text-xs text-[#8993a6]">
              {t(TranslationKey.AssistantDescription)}
            </p>
          </div>
          <div className="flex gap-2">
            <button
              disabled
              type="button"
              className="hidden h-9 items-center gap-2 rounded-lg border border-[#e4e8f0] bg-white px-3 text-[11px] font-semibold text-slate-400 sm:flex"
            >
              <Icon name="file" className="h-[15px] w-[15px]" />{' '}
              {t(TranslationKey.AssistantViewReportsComingSoon)}
            </button>
            <button
              disabled
              type="button"
              className="flex h-9 items-center gap-2 rounded-lg bg-[#7162ed] px-3 text-[11px] font-semibold text-white opacity-50"
            >
              <Icon name="plus" className="h-[15px] w-[15px]" />{' '}
              {t(TranslationKey.AssistantNewSessionComingSoon)}
            </button>
          </div>
        </div>
      </div>
      <div className={monitorView ? '' : 'grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_350px] xl:grid-cols-[minmax(0,1fr)_400px]'}>
        <section
          hidden={monitorView}
          aria-label={t(TranslationKey.AssistantConversation)}
          className="overflow-hidden rounded-[13px] border border-[#e7eaf1] bg-white shadow-[0_4px_20px_#1a2c4c08]"
        >
          <div className="flex h-[66px] items-center justify-between gap-2 border-b border-[#edf0f5] px-5">
            <div className="flex items-center gap-[11px]">
              <div className="grid h-[34px] w-[34px] place-items-center rounded-[10px] bg-[#f0edff] text-[#7969ed]">
                <Icon name="spark" className="h-[17px] w-[17px]" />
              </div>
              <div>
                <h2 className="text-[13px] font-bold text-[#202b42]">
                  {t(TranslationKey.AssistantConversation)}
                </h2>
                <p className="mt-1 text-[10px] text-[#a0a9b9]">
                  {t(TranslationKey.AssistantConversationSubtitle)}
                </p>
              </div>
            </div>
            <span className="rounded-full border border-[#e9e7fb] bg-[#faf9ff] px-2.5 py-1.5 text-[10px] font-semibold text-[#786be0]">
              {t(TranslationKey.AssistantNotImplemented)}
            </span>
          </div>
          <div className="min-h-[407px] p-5">
            <div className="mb-6 flex items-center gap-2.5 text-[10px] font-medium text-[#aab2c0] before:h-px before:flex-1 before:bg-[#eff1f6] after:h-px after:flex-1 after:bg-[#eff1f6]">
              {t(TranslationKey.AssistantExampleDisclaimer)}
            </div>
            <div className="mb-5 flex gap-2.5">
              <div className="grid h-[29px] w-[29px] shrink-0 place-items-center rounded-[9px] bg-[#7769ee] text-white">
                <Icon name="spark" className="h-4 w-4" />
              </div>
              <div className="max-w-[86%]">
                <p className="mb-2 text-[11px] font-bold text-[#39465c]">
                  Orbit{' '}
                  <span className="ml-1 font-normal text-[#a9b1bf]">
                    · {t(TranslationKey.CommonExample)}
                  </span>
                </p>
                <div className="rounded-[3px_11px_11px_11px] bg-[#f5f6fa] px-3.5 py-3 text-[11px] leading-[1.65] text-[#566176]">
                  {t(TranslationKey.AssistantGreeting)}
                </div>
              </div>
            </div>
            <div className="mb-5 flex justify-end gap-2.5">
              <div className="max-w-[86%]">
                <p className="mb-2 text-right text-[11px] font-bold text-[#39465c]">
                  {t(TranslationKey.CommonYou)}{' '}
                  <span className="ml-1 font-normal text-[#a9b1bf]">
                    · {t(TranslationKey.CommonExample)}
                  </span>
                </p>
                <div className="rounded-[11px_3px_11px_11px] bg-[#7667ee] px-3.5 py-3 text-[11px] leading-[1.65] text-white">
                  {t(TranslationKey.AssistantExampleRequest)}
                </div>
              </div>
              <div
                className="grid h-[29px] w-[29px] shrink-0 place-items-center rounded-[9px] bg-[#e8e3ff] text-[10px] font-bold text-[#6b5cce]"
                aria-hidden="true"
              >
                {t(TranslationKey.CommonYou).charAt(0)}
              </div>
            </div>
            <div className="flex gap-2.5">
              <div className="grid h-[29px] w-[29px] shrink-0 place-items-center rounded-[9px] bg-[#7769ee] text-white">
                <Icon name="spark" className="h-4 w-4" />
              </div>
              <div className="max-w-[86%] min-w-0">
                <p className="mb-2 text-[11px] font-bold text-[#39465c]">
                  Orbit{' '}
                  <span className="ml-1 font-normal text-[#a9b1bf]">
                    · {t(TranslationKey.CommonExample)}
                  </span>
                </p>
                <div className="rounded-[3px_11px_11px_11px] bg-[#f5f6fa] px-3.5 py-3 text-[11px] leading-[1.65] text-[#566176]">
                  {t(TranslationKey.AssistantExampleResponse)}
                </div>
                <div className="mt-2.5 overflow-hidden rounded-[10px] border border-[#e9eaf3]">
                  <div className="flex justify-between gap-3 bg-[#fafafe] px-3 py-2.5 text-[10px] font-bold text-[#515e75]">
                    <span>
                      {t(TranslationKey.AssistantProgress)}
                    </span>
                    <span className="text-[#9186ed]">
                      {t(TranslationKey.AssistantProgressExample)}
                    </span>
                  </div>
                  {([TranslationKey.AssistantPrepareDevices, TranslationKey.AssistantRunTests, TranslationKey.AssistantSummarizeResults] as const).map(step => (
                    <div
                      key={step}
                      className="flex items-center gap-2 border-t border-[#f2f3f7] px-3 py-2 text-[10px] text-[#8b95a6]"
                    >
                      <span className="h-4 w-4 rounded-full border border-slate-200" />{' '}
                      {t(step)}{' '}
                      <span className="ml-auto text-[9px] text-slate-400">
                        {t(TranslationKey.AssistantNotRun)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
          <div className="mx-5 mb-5 rounded-[10px] border border-[#e5e8f0] p-3 shadow-[0_3px_12px_#25365a08]">
            <label htmlFor="assistant-input" className="sr-only">
              {t(TranslationKey.AssistantInputLabel)}
            </label>
            <textarea
              id="assistant-input"
              disabled
              placeholder={t(TranslationKey.AssistantInputPlaceholder)}
              rows={2}
              className="w-full resize-none bg-transparent text-[11px] text-slate-400 placeholder:text-[#aab2c1] focus:outline-none"
            />
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3 text-[10px] text-[#a1aabc]">
                <Icon name="clip" className="h-[15px] w-[15px]" />
                <span>
                  {t(TranslationKey.AssistantChatUnavailable)}
                </span>
              </div>
              <button
                disabled
                type="button"
                aria-label={t(TranslationKey.AssistantSendUnavailable)}
                className="grid h-[29px] w-[29px] place-items-center rounded-lg bg-[#7566ed] text-white opacity-50"
              >
                <Icon name="send" className="h-[15px] w-[15px]" />
              </button>
            </div>
          </div>
          <p className="-mt-2 mb-4 text-center text-[9px] text-[#afb7c4]">
            {t(TranslationKey.AssistantExampleFooter)}
          </p>
        </section>
        <aside className={monitorView ? '' : 'space-y-4'}>
          <AndroidMonitor compact={!monitorView} onOpenMonitor={openMonitor} />
          <section
            hidden={monitorView}
            className="rounded-[13px] border border-[#e7eaf1] bg-white p-[18px] shadow-[0_4px_20px_#1a2c4c08]"
          >
            <h2 className="text-xs font-bold text-[#202b42]">
              {t(TranslationKey.AssistantDeviceResults)}
            </h2>
            <p className="mt-3 text-[11px] leading-5 text-[#8d98aa]">
              {t(TranslationKey.AssistantNoDeviceResults)}
            </p>
          </section>
        </aside>
      </div>
    </div>
  );
}