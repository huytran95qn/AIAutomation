import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';

type Selection = 'sun' | 'moon' | 'star';
type Source = 'device-a' | 'device-b';
type Update = { selection: Selection; source: Source; revision: number };
type ReceivedUpdate = Update & { receivedAt: string };
type Connection = 'connecting' | 'connected' | 'reconnecting';

const API_URL = 'http://127.0.0.1:4174/api/selection';
const WS_URL = 'ws://127.0.0.1:4174/ws';
const RECONNECT_DELAY = 2000;
const SUBMIT_TIMEOUT = 10000;

const choices: Record<Selection, { label: string; symbol: string; description: string }> = {
  sun: { label: 'Sun', symbol: '☀', description: 'A little bit of sunshine' },
  moon: { label: 'Moon', symbol: '☾', description: 'A moment of calm' },
  star: { label: 'Star', symbol: '✦', description: 'A spark of possibility' },
};

function parseUpdate(data: unknown): Update | null {
  if (typeof data !== 'string') return null;
  try {
    const value: unknown = JSON.parse(data);
    if (!value || typeof value !== 'object') return null;
    const update = value as Record<string, unknown>;
    if ((update.selection !== 'sun' && update.selection !== 'moon' && update.selection !== 'star') ||
        (update.source !== 'device-a' && update.source !== 'device-b') ||
        typeof update.revision !== 'number' || !Number.isSafeInteger(update.revision) || update.revision < 0) return null;
    return { selection: update.selection, source: update.source, revision: update.revision };
  } catch {
    return null;
  }
}

function Icon({ children, className = 'h-5 w-5' }: { children: ReactNode; className?: string }) {
  return <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{children}</svg>;
}

function Phone({ source, name, initialDraft }: { source: Source; name: string; initialDraft: Selection }) {
  const [draft, setDraft] = useState<Selection>(initialDraft);
  const [connection, setConnection] = useState<Connection>('connecting');
  const [current, setCurrent] = useState<ReceivedUpdate | null>(null);
  const [previous, setPrevious] = useState<ReceivedUpdate | null>(null);
  const [message, setMessage] = useState('');
  const [pending, setPending] = useState(false);
  const currentRef = useRef<ReceivedUpdate | null>(null);
  const submissionRef = useRef<AbortController | null>(null);
  const mountedRef = useRef(false);

  useEffect(() => {
    let disposed = false;
    let socket: WebSocket | null = null;
    let retry: ReturnType<typeof setTimeout> | undefined;
    mountedRef.current = true;

    const connect = () => {
      if (disposed) return;
      try {
        const ws = new WebSocket(WS_URL);
        socket = ws;
        ws.onopen = () => {
          if (!disposed && socket === ws) {
            // A restarted in-memory server may restart its revision counter.
            currentRef.current = null;
            setPrevious(null);
            setConnection('connected');
          }
        };
        ws.onmessage = event => {
          if (disposed || socket !== ws) return;
          const update = parseUpdate(event.data);
          if (!update) {
            setMessage('Ignored an invalid server message.');
            return;
          }
          const old = currentRef.current;
          if (old && update.revision <= old.revision) return;
          const received = { ...update, receivedAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }) };
          setPrevious(old);
          currentRef.current = received;
          setCurrent(received);
        };
        ws.onerror = () => {
          if (!disposed && socket === ws) ws.close();
        };
        ws.onclose = () => {
          if (disposed || socket !== ws) return;
          socket = null;
          setConnection('reconnecting');
          retry = setTimeout(connect, RECONNECT_DELAY);
        };
      } catch {
        setConnection('reconnecting');
        retry = setTimeout(connect, RECONNECT_DELAY);
      }
    };

    connect();
    return () => {
      disposed = true;
      mountedRef.current = false;
      if (retry) clearTimeout(retry);
      submissionRef.current?.abort();
      submissionRef.current = null;
      if (socket) {
        socket.onopen = null;
        socket.onmessage = null;
        socket.onerror = null;
        socket.onclose = null;
        socket.close();
      }
    };
  }, []);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (submissionRef.current) return;
    const controller = new AbortController();
    submissionRef.current = controller;
    setPending(true);
    setMessage('');
    let timedOut = false;
    const timeout = setTimeout(() => { timedOut = true; controller.abort(); }, SUBMIT_TIMEOUT);
    try {
      const response = await fetch(API_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ selection: draft, source }),
        signal: controller.signal,
      });
      if (!response.ok) throw new Error(`Server returned ${response.status}`);
      if (mountedRef.current && submissionRef.current === controller) setMessage('Sent. The shared value updates over WebSocket.');
    } catch (error) {
      if (mountedRef.current && submissionRef.current === controller) {
        setMessage(timedOut ? 'Request timed out. The server may still have received it.' : `Could not send: ${error instanceof Error ? error.message : 'network error'}.`);
      }
    } finally {
      clearTimeout(timeout);
      if (submissionRef.current === controller) {
        submissionRef.current = null;
        if (mountedRef.current) setPending(false);
      }
    }
  };

  const statusText = connection === 'connected' ? 'Connected' : connection === 'connecting' ? 'Connecting' : 'Reconnecting';
  const active = current ? choices[current.selection] : null;

  return (
    <article className="w-[300px] shrink-0 sm:w-[320px]" aria-label={`${name} simulated device`}>
      <div className="mb-4 flex items-center justify-between px-1">
        <div className="flex items-center gap-2.5"><span className={`h-2 w-2 rounded-full ${source === 'device-a' ? 'bg-violet-500' : 'bg-sky-500'}`} /><span className="text-sm font-semibold text-slate-800">{name}</span><span className="text-xs text-slate-400">/ {source}</span></div>
        <span className="rounded-md bg-white px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400 ring-1 ring-slate-200">Client</span>
      </div>
      <div className="rounded-[2.6rem] bg-slate-900 p-[9px] shadow-[0_20px_50px_-15px_rgba(15,23,42,0.35)] ring-1 ring-slate-700">
        <div className="relative min-h-[570px] overflow-hidden rounded-[2.1rem] bg-[#f8f9fd]">
          <div className="absolute left-1/2 top-2.5 h-5 w-24 -translate-x-1/2 rounded-full bg-slate-900" aria-hidden="true" />
          <div className="flex items-center justify-between px-7 pb-5 pt-4 text-[10px] font-bold text-slate-700"><span>9:41</span><span className="tracking-widest">● ▰</span></div>
          <div className="px-5 pb-8">
            <div className="mb-7 flex items-center justify-between">
              <div className="flex items-center gap-2"><span className="grid h-8 w-8 place-items-center rounded-xl bg-violet-600 text-lg text-white">✳</span><span className="text-sm font-bold tracking-tight text-slate-900">little things</span></div>
              <span className={`flex items-center gap-1.5 rounded-full px-2 py-1 text-[10px] font-semibold ${connection === 'connected' ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-700'}`} role="status"><span className={`h-1.5 w-1.5 rounded-full ${connection === 'connected' ? 'bg-emerald-500' : 'bg-amber-500'}`} />{statusText}</span>
            </div>
            <p className="mb-1 text-[10px] font-bold uppercase tracking-[0.18em] text-violet-500">A tiny shared moment</p>
            <h2 className="text-[25px] font-semibold leading-tight tracking-tight text-slate-900">Pick your bright<br />spot for today.</h2>
            <p className="mt-2 text-xs leading-5 text-slate-500">Choose something below and share it with the other client.</p>

            <form onSubmit={submit} className="mt-6">
              <label htmlFor={`selection-${source}`} className="mb-2 block text-xs font-semibold text-slate-700">Your selection <span className="font-normal text-slate-400">· local draft</span></label>
              <select id={`selection-${source}`} value={draft} onChange={event => setDraft(event.target.value as Selection)} className="w-full cursor-pointer rounded-xl border border-slate-200 bg-white px-3.5 py-3 text-sm font-medium text-slate-700 outline-none transition focus:border-violet-400 focus:ring-4 focus:ring-violet-100">
                <option value="sun">☀  Sun</option><option value="moon">☾  Moon</option><option value="star">✦  Star</option>
              </select>
              <button type="submit" disabled={pending} className="mt-3 flex w-full items-center justify-center gap-2 rounded-xl bg-violet-600 px-4 py-3 text-sm font-semibold text-white shadow-sm shadow-violet-200 transition hover:bg-violet-700 focus:outline-none focus:ring-4 focus:ring-violet-200 disabled:cursor-wait disabled:opacity-60">{pending ? 'Sending…' : 'Share selection'} <span aria-hidden="true">↗</span></button>
            </form>
            <p className="mt-2 min-h-[2rem] text-[10px] leading-4 text-slate-500" aria-live="polite">{message || 'Your draft stays here until you share it.'}</p>

            <div className="mt-3 rounded-2xl border border-violet-100 bg-white p-4 shadow-sm shadow-slate-100" aria-live="polite">
              <div className="flex items-center justify-between"><span className="text-[10px] font-bold uppercase tracking-[0.14em] text-slate-400">Shared selection{connection !== 'connected' && current ? ' · last known' : ''}</span><span className="text-[10px] font-medium text-slate-400">{current ? `REV ${current.revision}` : 'NO UPDATE'}</span></div>
              <div className="mt-3 flex items-center gap-3"><span className="grid h-11 w-11 place-items-center rounded-xl bg-violet-50 text-2xl text-violet-500">{active?.symbol ?? '✧'}</span><div><p className="text-sm font-semibold text-slate-800">{active?.label ?? 'Waiting for a selection'}</p><p className="mt-0.5 text-[11px] text-slate-400">{active?.description ?? 'Share a choice to get started'}</p></div></div>
              <div className="mt-4 border-t border-slate-100 pt-3 text-[10px] leading-4 text-slate-400">{current ? <>Latest: {current.source} · {current.receivedAt}<br />{previous ? `Previous: ${choices[previous.selection].label} · ${previous.source} · rev ${previous.revision} · ${previous.receivedAt}` : 'Previous: none observed'}</> : 'Updates from the server appear here.'}</div>
            </div>
          </div>
          <div className="absolute bottom-2 left-1/2 h-1 w-24 -translate-x-1/2 rounded-full bg-slate-900/80" aria-hidden="true" />
        </div>
      </div>
    </article>
  );
}

export default function SyncLab() {
  return (
    <div className="min-h-screen bg-[#f6f7fb] text-slate-900 antialiased">
      <header className="border-b border-slate-200/80 bg-white"><div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-5 sm:px-8"><div className="flex items-center gap-3"><div className="grid h-9 w-9 place-items-center rounded-xl bg-slate-900 text-lg text-white">◈</div><div><p className="text-sm font-bold tracking-tight">Orbit <span className="font-normal text-slate-400">/</span> Sync lab</p><p className="text-[10px] text-slate-400">A little experiment in real-time state</p></div></div><span className="rounded-full border border-slate-200 bg-slate-50 px-3 py-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-500">Web simulation</span></div></header>
      <main className="mx-auto max-w-7xl px-5 py-9 sm:px-8 sm:py-12">
        <div className="mb-8 flex flex-wrap items-end justify-between gap-5"><div><div className="mb-3 flex items-center gap-2 text-xs font-semibold text-violet-600"><span className="grid h-6 w-6 place-items-center rounded-lg bg-violet-100">✳</span> INTERACTIVE DEMO</div><h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">One selection, two screens.</h1><p className="mt-3 max-w-xl text-sm leading-6 text-slate-500">Two independent clients, one shared state. Pick an option on either screen and watch the server update both.</p></div><div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-500"><span className="h-2 w-2 rounded-full bg-violet-400" />Local server <span className="text-slate-300">/</span> 127.0.0.1:4174</div></div>
        <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_270px]">
          <section aria-label="Simulated devices" className="min-w-0 overflow-hidden rounded-3xl border border-slate-200/80 bg-[#eef0f7] p-5 sm:p-8"><div className="mb-8 flex items-center justify-between"><div><h2 className="text-sm font-semibold">Device workspace</h2><p className="mt-1 text-xs text-slate-500">Each screen has its own connection and draft.</p></div><span className="rounded-lg border border-slate-200 bg-white/70 px-2.5 py-1 text-[10px] font-semibold text-slate-500">2 CLIENTS</span></div><div className="overflow-x-auto pb-5"><div className="flex w-max min-w-full justify-center gap-5 sm:gap-8"><Phone source="device-a" name="Device A" initialDraft="sun" /><Phone source="device-b" name="Device B" initialDraft="moon" /></div></div><p className="mt-4 text-center text-xs text-slate-400">Simulated screens · real network requests</p></section>
          <aside className="space-y-4"><div className="rounded-2xl border border-slate-200 bg-white p-5"><div className="mb-5 grid h-10 w-10 place-items-center rounded-xl bg-violet-50 text-violet-600"><Icon><path d="M12 3v18M3 12h18"/><circle cx="12" cy="12" r="8"/></Icon></div><h2 className="text-sm font-semibold">How it works</h2><p className="mt-2 text-xs leading-5 text-slate-500">A small loop with no shared client-side selection state.</p><ol className="mt-5 space-y-4">{[['01', 'Choose locally', 'Each screen keeps its own draft.'], ['02', 'Send to server', 'Submit a selection with HTTP.'], ['03', 'See it everywhere', 'Each WebSocket receives the update.']].map(([number, title, detail]) => <li key={number} className="flex gap-3"><span className="pt-0.5 text-[10px] font-bold text-violet-400">{number}</span><div><p className="text-xs font-semibold text-slate-700">{title}</p><p className="mt-1 text-[11px] leading-4 text-slate-400">{detail}</p></div></li>)}</ol></div><div className="rounded-2xl border border-slate-200 bg-white p-5"><div className="flex items-center gap-2 text-slate-700"><Icon className="h-4 w-4"><circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/></Icon><h2 className="text-xs font-semibold">About this demo</h2></div><p className="mt-2 text-xs leading-5 text-slate-500">These are web UI simulations, not Android devices or emulators. Start the local selection server separately; clients reconnect automatically if it goes offline.</p></div></aside>
        </div>
        <footer className="mt-7 flex flex-wrap justify-between gap-2 text-[11px] text-slate-400"><span>Built for exploring real-time synchronization.</span><span>HTTP POST + independent WebSockets</span></footer>
      </main>
    </div>
  );
}
