export type Device = { serial: string; state: string; model: string | null };

/** Vị trí cửa sổ nhúng, tính bằng pixel vật lý trong cửa sổ app. */
export type MirrorBounds = {
  x: number;
  y: number;
  width: number;
  height: number;
  clipLeft: number;
  clipTop: number;
  clipRight: number;
  clipBottom: number;
  radius: number;
};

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
  failed?: boolean;
  reason: string;
  action: DeviceAction | null;
  observedFacts: Record<string, string>;
};

export type AnalyzeScreenInput = {
  model: string;
  goal: string;
  screenshot: string;
  step: number;
  history: string[];
};

export type PlanGoalInput = {
  model: string;
  prompt: string;
  devices: string[];
  /** Absent when the prompt names no test rule. */
  ruleId?: string;
};

export type DraftRuleInput = Omit<PlanGoalInput, 'ruleId'>;

export type RuleStep = { id: string; roles: string[]; text: string };

export type TestRule = {
  id: string;
  title: string;
  keywords: string[];
  preconditions: string[];
  steps: RuleStep[];
  passCriteria: string[];
  forbidden: string[];
  cleanup: RuleStep[];
};

export type PlannedTask = {
  id: string;
  title: string;
  instruction: string;
  devices: string[];
  dependsOn: string[];
  /** Id of the test rule step this task carries out. */
  ruleStep: string;
  cleanup: boolean;
  /** Description of the goal state, judged visually by the AI. */
  expectedResult: string | null;
  /** Literal text (or placeholder) that must be visible on screen. */
  expectedText: string | null;
  /** Variable name under which this task records a value read from the screen. */
  captureAs: string | null;
};

export type PlanFact = {
  key: string;
  value: string;
};

export type TaskPlan = {
  title: string;
  summary: string;
  facts: PlanFact[];
  tasks: PlannedTask[];
};