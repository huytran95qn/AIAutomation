import { RpcException } from '@nestjs/microservices';

const MAX_REASON_LENGTH = 4096;

export type DeviceAction =
  | { type: 'tap'; x: number; y: number }
  | { type: 'swipe'; x1: number; y1: number; x2: number; y2: number; durationMs: number }
  | { type: 'input_text'; text: string }
  | { type: 'key_event'; key: string };

export type ScreenDecision = {
  completed: boolean;
  /** The goal is checkable on this screen and clearly not met. */
  failed: boolean;
  reason: string;
  action: DeviceAction | null;
  observedFacts: Record<string, string>;
};

export function validateDecision(value: unknown): ScreenDecision {
  const invalid = () => new RpcException('Claude CLI returned an invalid screen decision');
  const raw = value as Partial<ScreenDecision> | null;
  if (
    !raw ||
    typeof raw.completed !== 'boolean' ||
    typeof raw.reason !== 'string' ||
    typeof raw.observedFacts !== 'object' ||
    raw.observedFacts === null ||
    Object.values(raw.observedFacts).some(fact => typeof fact !== 'string') ||
    (raw.action != null && !isAction(raw.action))
  ) {
    throw invalid();
  }
  const decision: ScreenDecision = {
    completed: raw.completed,
    failed: raw.failed === true,
    reason: raw.reason.trim().slice(0, MAX_REASON_LENGTH),
    action: raw.action ?? null,
    observedFacts: raw.observedFacts,
  };
  if (!decision.reason) throw new RpcException('AI decision did not include a reason');
  if (decision.failed) {
    decision.completed = false;
    decision.action = null;
  }
  if (decision.completed && decision.action) {
    throw new RpcException('AI completed decision cannot include an action');
  }
  return decision;
}

function isAction(action: DeviceAction): boolean {
  const whole = (...values: unknown[]) => values.every(value => Number.isInteger(value) && (value as number) >= 0);
  switch (action.type) {
    case 'tap':
      return whole(action.x, action.y);
    case 'swipe':
      return whole(action.x1, action.y1, action.x2, action.y2, action.durationMs);
    case 'input_text':
      return typeof action.text === 'string';
    case 'key_event':
      return typeof action.key === 'string';
    default:
      return false;
  }
}
