import { Fragment, useState, type ReactNode } from 'react';
import Icon, { type IconName } from '../components/Icon';
import { setLanguage, type SupportedLanguage } from '../configs/i18n';
import { TranslationKey } from '../configs/TranslationKey';
import { useAppTranslation } from '../configs/useAppTranslation';
import { SidebarSlotContext } from './sidebarSlot';

export type View = 'assistant' | 'studio';

const navigation: { label: TranslationKey; icon: IconName; view?: View }[] = [
  { label: TranslationKey.NavAssistant, icon: 'chat', view: 'assistant' },
  { label: TranslationKey.NavStudio, icon: 'phone', view: 'studio' },
  { label: TranslationKey.NavTestSuites, icon: 'grid' },
  { label: TranslationKey.NavReports, icon: 'file' },
  { label: TranslationKey.NavSettings, icon: 'settings' },
];

export default function WorkspaceLayout({ view, navigate, children }: { view: View; navigate: (next: View) => void; children: ReactNode }) {
  const { t, i18n } = useAppTranslation();
  const [slot, setSlot] = useState<HTMLDivElement | null>(null);
  const currentLabel = navigation.find(item => item.view === view)?.label ?? TranslationKey.NavAssistant;
  return <div className="min-h-screen bg-[#f4f6fb] text-[#17233d] antialiased md:flex lg:h-screen lg:overflow-hidden">
    <aside className="bg-[#121b32] px-[15px] pb-4 pt-5 text-[#a8b2c8] md:flex md:min-h-screen md:w-[224px] md:shrink-0 md:flex-col md:pb-5 md:pt-[26px] lg:min-h-0 lg:overflow-y-auto">
      <div className="flex items-center gap-[11px] px-2 pb-5 text-lg font-bold tracking-tight text-white md:pb-[35px]"><div className="grid h-[35px] w-[35px] place-items-center rounded-[11px] bg-[#7768f8] shadow-[0_6px_20px_#6958ef55]"><Icon name="spark" className="h-[21px] w-[21px]"/></div><div>orbit<span className="mt-0.5 block text-[10px] font-medium tracking-wide text-[#7e8ba6]">{t(TranslationKey.CommonAndroidTesting)}</span></div></div>
      <p className="mb-3 hidden px-2.5 text-[10px] font-bold tracking-[.12em] text-[#69758f] md:block">{t(TranslationKey.CommonWorkspace)}</p>
      <nav aria-label={t(TranslationKey.NavLabel)} className="flex flex-wrap gap-1 md:grid md:gap-[5px]">{navigation.map(item => <Fragment key={item.label}><button type="button" disabled={!item.view} aria-current={item.view === view ? 'page' : undefined} onClick={() => item.view && navigate(item.view)} className={`flex h-[42px] shrink-0 items-center gap-3 rounded-[9px] px-[11px] text-left text-xs font-semibold focus-visible:outline focus-visible:outline-2 focus-visible:outline-violet-400 md:w-full ${item.view === view ? 'bg-[#293351] text-white' : item.view ? 'text-[#aab5cb] hover:bg-[#202b44]' : 'cursor-not-allowed text-[#69758f]'}`}><Icon name={item.icon} className={`h-[18px] w-[18px] shrink-0 ${item.view === view ? 'text-[#a59bff]' : ''}`}/><span>{t(item.label)}</span>{!item.view && <span className="ml-auto text-[9px] font-normal">{t(TranslationKey.CommonComingSoon)}</span>}</button>{item.view === view && <div ref={setSlot} className="order-last w-full min-w-0 md:order-none"/>}</Fragment>)}</nav>
      <div className="mt-auto hidden items-center gap-2.5 border-t border-[#2a344b] px-2 pt-[19px] md:flex"><div className="grid h-[34px] w-[34px] place-items-center rounded-[10px] bg-[#d4cbff] text-xs font-extrabold text-[#5145a7]">O</div><div className="text-xs font-semibold text-[#e5e9f4]">Orbit<span className="mt-1 block text-[10px] font-normal text-[#8290a9]">{t(TranslationKey.CommonWorkspace)}</span></div></div>
    </aside>
    <main className="min-w-0 flex-1 lg:flex lg:min-h-0 lg:flex-col"><header className="flex min-h-[72px] flex-wrap items-center justify-between gap-3 border-b border-[#e8ebf2] bg-white px-4 py-3 sm:px-8"><div className="flex min-w-0 items-center gap-2.5 text-xs text-[#98a1b3]">{t(TranslationKey.CommonWorkspace)} <span aria-hidden="true">›</span> <strong className="font-semibold text-[#27334b]">{t(currentLabel)}</strong></div><div className="flex flex-wrap items-center gap-3"><label htmlFor="language-select" className="text-xs font-semibold text-[#8993a6]">{t(TranslationKey.CommonLanguage)}</label><select id="language-select" value={i18n.resolvedLanguage ?? i18n.language} onChange={event => void setLanguage(event.target.value as SupportedLanguage)} className="rounded-lg border border-[#e4e8f0] bg-white px-2 py-2 text-xs text-[#27334b] focus-visible:outline focus-visible:outline-2 focus-visible:outline-violet-400"><option value="vi" lang="vi">Tiếng Việt</option><option value="en" lang="en">English</option></select><span className="rounded-lg border border-[#e4e8f0] px-3 py-2 text-[10px] font-semibold text-[#8993a6]">{t(TranslationKey.CommonPreview)}</span><span className="grid h-[31px] w-[31px] place-items-center rounded-full bg-[#ebe7ff] text-[10px] font-bold text-[#6458c7]">O</span></div></header>
      <div className="lg:min-h-0 lg:flex-1 lg:overflow-y-auto"><SidebarSlotContext.Provider value={slot}>{children}</SidebarSlotContext.Provider></div>
    </main>
  </div>;
}