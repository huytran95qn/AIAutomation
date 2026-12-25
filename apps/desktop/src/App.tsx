import { useState, type ReactNode } from 'react';
import AndroidMonitor from './AndroidMonitor';
import SyncLab from './SyncLab';

type View = 'assistant' | 'android' | 'sync';
type IconName = 'spark' | 'chat' | 'phone' | 'grid' | 'file' | 'settings' | 'plus' | 'send' | 'clip';

function Icon({ name, className = 'h-[18px] w-[18px]' }: { name: IconName; className?: string }) {
  const paths: Record<IconName, ReactNode> = {
    spark: <><path d="M12 2l1.9 6.1L20 10l-6.1 1.9L12 18l-1.9-6.1L4 10l6.1-1.9L12 2z"/><path d="M19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z"/></>,
    chat: <><path d="M21 11.5a8.5 8.5 0 0 1-8.5 8.5H5l1.5-3.5A8.5 8.5 0 1 1 21 11.5z"/><path d="M8 11h8M8 14h5"/></>,
    phone: <><rect x="6" y="2" width="12" height="20" rx="2.5"/><path d="M10 5h4M11 19h2"/></>,
    grid: <><rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/></>,
    file: <><path d="M6 3h8l4 4v14H6z"/><path d="M14 3v5h5M9 12h6M9 16h6"/></>,
    settings: <><circle cx="12" cy="12" r="3"/><path d="M19 12a7 7 0 0 0-.1-1l1.5-1.2-1.5-2.6-1.8.6a7 7 0 0 0-1.7-1L15 5h-3l-.5 1.8a7 7 0 0 0-1.7 1L8 7.2 6.5 9.8 8 11a7 7 0 0 0 0 2l-1.5 1.2L8 16.8l1.8-.6a7 7 0 0 0 1.7 1L12 19h3l.4-1.8a7 7 0 0 0 1.7-1l1.8.6 1.5-2.6L18.9 13c.1-.3.1-.7.1-1z"/></>,
    plus: <path d="M12 5v14M5 12h14"/>,
    send: <path d="M4 12l16-8-4 16-4-6-8-2zM12 14l8-10"/>,
    clip: <path d="M8 12l5-5a3 3 0 0 1 4 4l-7 7a5 5 0 0 1-7-7l8-8"/>,
  };
  return <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{paths[name]}</svg>;
}

const navigation: { label: string; icon: IconName; view?: View }[] = [
  { label: 'Trợ lý kiểm thử', icon: 'chat', view: 'assistant' },
  { label: 'Thiết bị', icon: 'phone', view: 'android' },
  { label: 'Sync Lab', icon: 'grid', view: 'sync' },
  { label: 'Bộ kiểm thử', icon: 'grid' },
  { label: 'Báo cáo', icon: 'file' },
  { label: 'Cài đặt', icon: 'settings' },
];

function Assistant({ openMonitor, monitorView }: { openMonitor: () => void; monitorView: boolean }) {
  return <div className={monitorView ? '' : 'mx-auto max-w-[1800px] px-4 py-6 sm:px-8 sm:py-[27px]'}>
    <div hidden={monitorView}><div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div><p className="mb-[7px] text-[10px] font-extrabold tracking-[.135em] text-[#8778ef]">AI-POWERED TESTING</p><h1 className="text-[25px] font-bold leading-tight tracking-[-.04em] text-[#1b263c]">Trợ lý kiểm thử</h1><p className="mt-2 text-xs text-[#8993a6]">Không gian chuẩn bị cho trải nghiệm kiểm thử với Orbit.</p></div>
      <div className="flex gap-2"><button disabled type="button" className="hidden h-9 items-center gap-2 rounded-lg border border-[#e4e8f0] bg-white px-3 text-[11px] font-semibold text-slate-400 sm:flex"><Icon name="file" className="h-[15px] w-[15px]"/> Xem báo cáo · Sắp có</button><button disabled type="button" className="flex h-9 items-center gap-2 rounded-lg bg-[#7162ed] px-3 text-[11px] font-semibold text-white opacity-50"><Icon name="plus" className="h-[15px] w-[15px]"/> Phiên kiểm thử mới · Sắp có</button></div>
    </div></div>
    <div className={monitorView ? '' : 'grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_350px] xl:grid-cols-[minmax(0,1fr)_400px]'}>
      <section hidden={monitorView} aria-label="Cuộc trò chuyện" className="overflow-hidden rounded-[13px] border border-[#e7eaf1] bg-white shadow-[0_4px_20px_#1a2c4c08]">
        <div className="flex h-[66px] items-center justify-between gap-2 border-b border-[#edf0f5] px-5"><div className="flex items-center gap-[11px]"><div className="grid h-[34px] w-[34px] place-items-center rounded-[10px] bg-[#f0edff] text-[#7969ed]"><Icon name="spark" className="h-[17px] w-[17px]"/></div><div><h2 className="text-[13px] font-bold text-[#202b42]">Cuộc trò chuyện</h2><p className="mt-1 text-[10px] text-[#a0a9b9]">Trợ lý kiểm thử AI của bạn</p></div></div><span className="rounded-full border border-[#e9e7fb] bg-[#faf9ff] px-2.5 py-1.5 text-[10px] font-semibold text-[#786be0]">Chưa triển khai</span></div>
        <div className="min-h-[407px] p-5"><div className="mb-6 flex items-center gap-2.5 text-[10px] font-medium text-[#aab2c0] before:h-px before:flex-1 before:bg-[#eff1f6] after:h-px after:flex-1 after:bg-[#eff1f6]">HỘI THOẠI MINH HỌA · KHÔNG PHẢI KẾT QUẢ THỰC</div>
          <div className="mb-5 flex gap-2.5"><div className="grid h-[29px] w-[29px] shrink-0 place-items-center rounded-[9px] bg-[#7769ee] text-white"><Icon name="spark" className="h-4 w-4"/></div><div className="max-w-[86%]"><p className="mb-2 text-[11px] font-bold text-[#39465c]">Orbit <span className="ml-1 font-normal text-[#a9b1bf]">· ví dụ</span></p><div className="rounded-[3px_11px_11px_11px] bg-[#f5f6fa] px-3.5 py-3 text-[11px] leading-[1.65] text-[#566176]">Xin chào! Đây là bản xem trước giao diện trợ lý kiểm thử Android. Tính năng trò chuyện và kiểm thử tự động chưa khả dụng.</div></div></div>
          <div className="mb-5 flex justify-end gap-2.5"><div className="max-w-[86%]"><p className="mb-2 text-right text-[11px] font-bold text-[#39465c]">Bạn <span className="ml-1 font-normal text-[#a9b1bf]">· ví dụ</span></p><div className="rounded-[11px_3px_11px_11px] bg-[#7667ee] px-3.5 py-3 text-[11px] leading-[1.65] text-white">Hãy kiểm tra luồng đăng nhập trên các thiết bị và xác nhận người dùng được chuyển đến trang chủ.</div></div><div className="grid h-[29px] w-[29px] shrink-0 place-items-center rounded-[9px] bg-[#e8e3ff] text-[10px] font-bold text-[#6b5cce]">B</div></div>
          <div className="flex gap-2.5"><div className="grid h-[29px] w-[29px] shrink-0 place-items-center rounded-[9px] bg-[#7769ee] text-white"><Icon name="spark" className="h-4 w-4"/></div><div className="max-w-[86%] min-w-0"><p className="mb-2 text-[11px] font-bold text-[#39465c]">Orbit <span className="ml-1 font-normal text-[#a9b1bf]">· ví dụ</span></p><div className="rounded-[3px_11px_11px_11px] bg-[#f5f6fa] px-3.5 py-3 text-[11px] leading-[1.65] text-[#566176]">Khi trợ lý được triển khai, tiến trình kiểm thử có thể xuất hiện tại đây. Hiện chưa có phiên nào được thực hiện.</div><div className="mt-2.5 overflow-hidden rounded-[10px] border border-[#e9eaf3]"><div className="flex justify-between gap-3 bg-[#fafafe] px-3 py-2.5 text-[10px] font-bold text-[#515e75]"><span>TIẾN TRÌNH KIỂM THỬ</span><span className="text-[#9186ed]">Minh họa</span></div>{['Chuẩn bị thiết bị', 'Thực hiện kiểm thử', 'Tổng hợp kết quả'].map(step => <div key={step} className="flex items-center gap-2 border-t border-[#f2f3f7] px-3 py-2 text-[10px] text-[#8b95a6]"><span className="h-4 w-4 rounded-full border border-slate-200"/> {step} <span className="ml-auto text-[9px] text-slate-400">Chưa thực hiện</span></div>)}</div></div></div>
        </div>
        <div className="mx-5 mb-5 rounded-[10px] border border-[#e5e8f0] p-3 shadow-[0_3px_12px_#25365a08]"><label htmlFor="assistant-input" className="sr-only">Yêu cầu kiểm thử (chưa khả dụng)</label><textarea id="assistant-input" disabled placeholder="Mô tả yêu cầu kiểm thử của bạn..." rows={2} className="w-full resize-none bg-transparent text-[11px] text-slate-400 placeholder:text-[#aab2c1] focus:outline-none"/><div className="flex items-center justify-between"><div className="flex items-center gap-3 text-[10px] text-[#a1aabc]"><Icon name="clip" className="h-[15px] w-[15px]"/><span>Trò chuyện chưa khả dụng</span></div><button disabled type="button" aria-label="Gửi (chưa khả dụng)" className="grid h-[29px] w-[29px] place-items-center rounded-lg bg-[#7566ed] text-white opacity-50"><Icon name="send" className="h-[15px] w-[15px]"/></button></div></div><p className="-mt-2 mb-4 text-center text-[9px] text-[#afb7c4]">Nội dung trên chỉ là ví dụ, không có kiểm thử nào được chạy.</p>
      </section>
      <aside className={monitorView ? '' : 'space-y-4'}><AndroidMonitor compact={!monitorView} onOpenMonitor={openMonitor}/><section hidden={monitorView} className="rounded-[13px] border border-[#e7eaf1] bg-white p-[18px] shadow-[0_4px_20px_#1a2c4c08]"><h2 className="text-xs font-bold text-[#202b42]">Kết quả theo thiết bị</h2><p className="mt-3 text-[11px] leading-5 text-[#8d98aa]">Chưa có kết quả kiểm thử. Ảnh chụp màn hình không phải là kết quả kiểm thử.</p></section></aside>
    </div>
  </div>;
}

export default function App() {
  const [view, setView] = useState<View>('assistant');
  const [syncOpened, setSyncOpened] = useState(false);
  function navigate(next: View) {
    setView(next);
    if (next === 'sync') setSyncOpened(true);
  }
  const currentLabel = navigation.find(item => item.view === view)?.label;
  return <div className="min-h-screen bg-[#f4f6fb] text-[#17233d] antialiased md:flex">
    <aside className="bg-[#121b32] px-[15px] pb-4 pt-5 text-[#a8b2c8] md:flex md:min-h-screen md:w-[224px] md:shrink-0 md:flex-col md:pb-5 md:pt-[26px]">
      <div className="flex items-center gap-[11px] px-2 pb-5 text-lg font-bold tracking-tight text-white md:pb-[35px]"><div className="grid h-[35px] w-[35px] place-items-center rounded-[11px] bg-[#7768f8] shadow-[0_6px_20px_#6958ef55]"><Icon name="spark" className="h-[21px] w-[21px]"/></div><div>orbit<span className="mt-0.5 block text-[10px] font-medium tracking-wide text-[#7e8ba6]">ANDROID TESTING</span></div></div>
      <p className="mb-3 hidden px-2.5 text-[10px] font-bold tracking-[.12em] text-[#69758f] md:block">WORKSPACE</p>
      <nav aria-label="Điều hướng workspace" className="flex gap-1 overflow-x-auto md:grid md:gap-[5px]">{navigation.map(item => <button key={item.label} type="button" disabled={!item.view} aria-current={item.view === view ? 'page' : undefined} onClick={() => item.view && navigate(item.view)} className={`flex h-[42px] shrink-0 items-center gap-3 rounded-[9px] px-[11px] text-left text-xs font-semibold focus-visible:outline focus-visible:outline-2 focus-visible:outline-violet-400 md:w-full ${item.view === view ? 'bg-[#293351] text-white' : item.view ? 'text-[#aab5cb] hover:bg-[#202b44]' : 'cursor-not-allowed text-[#69758f]'}`}><Icon name={item.icon} className={`h-[18px] w-[18px] shrink-0 ${item.view === view ? 'text-[#a59bff]' : ''}`}/><span>{item.label}</span>{!item.view && <span className="ml-auto text-[9px] font-normal">Sắp có</span>}</button>)}</nav>
      <div className="mt-auto hidden items-center gap-2.5 border-t border-[#2a344b] px-2 pt-[19px] md:flex"><div className="grid h-[34px] w-[34px] place-items-center rounded-[10px] bg-[#d4cbff] text-xs font-extrabold text-[#5145a7]">O</div><div className="text-xs font-semibold text-[#e5e9f4]">Orbit<span className="mt-1 block text-[10px] font-normal text-[#8290a9]">Không gian làm việc</span></div></div>
    </aside>
    <main className="min-w-0 flex-1"><header className="flex h-[72px] items-center justify-between gap-3 border-b border-[#e8ebf2] bg-white px-4 sm:px-8"><div className="flex items-center gap-2.5 text-xs text-[#98a1b3]">Workspace <span>›</span> <strong className="font-semibold text-[#27334b]">{currentLabel}</strong></div><div className="flex items-center gap-3"><span className="rounded-lg border border-[#e4e8f0] px-3 py-2 text-[10px] font-semibold text-[#8993a6]">Bản xem trước</span><span className="grid h-[31px] w-[31px] place-items-center rounded-full bg-[#ebe7ff] text-[10px] font-bold text-[#6458c7]">O</span></div></header>
      <div hidden={view === 'sync'}><Assistant monitorView={view === 'android'} openMonitor={() => navigate('android')}/></div>
      {syncOpened && <div hidden={view !== 'sync'}><SyncLab /></div>}
    </main>
  </div>;
}