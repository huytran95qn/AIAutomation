export type Device = { serial: string; state: string; model: string | null };

export type Capture =
  | { status: 'loading' }
  | { status: 'ready'; url: string; capturedAt: number }
  | { status: 'error'; message: string };