export type Device = { serial: string; state: string; model: string | null };

export type Capture =
  | { status: 'loading' }
  | { status: 'ready'; url: string; capturedAt: number }
  | { status: 'error'; message: string };

export type DeviceAction =
  | { type: 'tap'; x: number; y: number }
  | { type: 'swipe'; x1: number; y1: number; x2: number; y2: number; durationMs: number }
  | { type: 'input_text'; text: string }
  | { type: 'key_event'; key: AndroidKey };

export type AndroidKey =
  | 'BACK'
  | 'HOME'
  | 'ENTER'
  | 'TAB'
  | 'ESCAPE'
  | 'DEL'
  | 'FORWARD_DEL'
  | 'APP_SWITCH'
  | 'POWER'
  | 'VOLUME_UP'
  | 'VOLUME_DOWN'
  | 'DPAD_UP'
  | 'DPAD_DOWN'
  | 'DPAD_LEFT'
  | 'DPAD_RIGHT'
  | 'DPAD_CENTER';

export type ScreenDecision = {
  completed: boolean;
  reason: string;
  action: DeviceAction | null;
};

export type AnalyzeScreenInput = {
  model: string;
  goal: string;
  screenshot: string;
  step: number;
  history: string[];
};