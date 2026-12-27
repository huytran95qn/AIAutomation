import type { PlannedTask, TaskPlan, TestRule } from '../../types/android';

export function getReadyTasks(
  pending: Iterable<PlannedTask>,
  completed: ReadonlySet<string>,
): PlannedTask[] {
  return [...pending].filter(task =>
    task.dependsOn.every(dependency => completed.has(dependency))
  );
}

/** Cleanup runs after the main steps even when they fail, so it only waits for other cleanup. */
export function splitPhases(tasks: PlannedTask[]): [PlannedTask[], PlannedTask[]] {
  const cleanup = tasks.filter(task => task.cleanup);
  const cleanupIds = new Set(cleanup.map(task => task.id));
  return [
    tasks.filter(task => !task.cleanup),
    cleanup.map(task => ({ ...task, dependsOn: task.dependsOn.filter(id => cleanupIds.has(id)) })),
  ];
}

/** Rule text the device agent must obey while performing a task. */
export function ruleGuidance(rule: TestRule | null, task: Pick<PlannedTask, 'ruleStep'>): string {
  if (!rule) return '';
  const step = [...rule.steps, ...rule.cleanup].find(item => item.id === task.ruleStep);
  const first = rule.steps[0]?.id === task.ruleStep;
  const last = rule.steps[rule.steps.length - 1]?.id === task.ruleStep;
  return [
    step && `Test rule step ${step.id}: ${step.text}`,
    first && rule.preconditions.length > 0 && `Preconditions (fail if visibly not met): ${rule.preconditions.join('; ')}`,
    last && `PASS only if: ${rule.passCriteria.join('; ')}`,
    rule.forbidden.length > 0 && `Forbidden, never do any of these: ${rule.forbidden.join('; ')}`,
  ].filter(Boolean).join('\n');
}

/** `<name>_selected` captures the option the agent picked in place of `captured.<name>`. */
const SELECTED_SUFFIX = '_selected';

/** One verdict line per rule step, or per task when there is no rule. */
export function buildTaskSummary(
  rule: TestRule | null,
  plan: Pick<TaskPlan, 'title' | 'facts' | 'tasks'>,
  completed: ReadonlySet<string>,
  failed: ReadonlySet<string>,
  deviceCount: number,
  failureReason?: string,
): string {
  const verdict = (tasks: PlannedTask[]) => {
    if (tasks.some(task => failed.has(task.id))) return 'FAIL';
    return tasks.length > 0 && tasks.every(task => completed.has(task.id)) ? 'PASS' : 'BLOCKED';
  };
  const status = (stepId: string) => verdict(plan.tasks.filter(task => task.ruleStep === stepId));
  const passed = rule
    ? rule.steps.every(step => status(step.id) === 'PASS')
    : verdict(plan.tasks) === 'PASS';
  const facts = new Map(plan.facts.map(fact => [fact.key, fact.value]));
  const values = [...facts]
    .filter(([key]) => key.startsWith('captured.') && !key.endsWith(SELECTED_SUFFIX))
    .map(([key, value]) => {
      const name = key.slice('captured.'.length);
      const changed = facts.get(`captured.${name}${SELECTED_SUFFIX}`) ?? facts.get(`changed.${name}`);
      return changed ? `${name}: ${value} → ${changed}` : `${name}: ${value}`;
    });
  return [
    `${passed ? 'PASS' : 'FAIL'} — ${plan.title}`,
    rule && `Rule: ${rule.id}`,
    ...(rule
      ? [...rule.steps, ...rule.cleanup].map(step => `${status(step.id)} · ${step.id}) ${step.text}`)
      : plan.tasks.map(task => `${verdict([task])} · ${task.title}`)),
    ...values,
    `${completed.size}/${plan.tasks.length} tasks · ${deviceCount} devices`,
    rule?.cleanup.some(step => status(step.id) !== 'PASS') && 'Cleanup is not finished; check the devices.',
    failureReason,
  ].filter(Boolean).join('\n');
}

/** A value that differs from the current one, for "change it to something else". */
export function deriveChangedValue(current: string): string {
  // ADB text input only accepts unaccented ASCII.
  const typeable = current
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .replace(/[^A-Za-z0-9 ._@-]/g, '')
    .trim();
  const match = typeable.match(/^(.*?)(\d+)$/);
  if (match) return `${match[1]}${Number(match[2]) + 1}`.trim();
  return `${typeable} Test`.trim();
}

/** Returns why a "completed" claim cannot be accepted, or null when it can. */
export function completionProblem(
  task: Pick<PlannedTask, 'captureAs' | 'expectedText'>,
  observed: Record<string, string>,
  facts: ReadonlyMap<string, string>,
): string | null {
  if (task.captureAs && !observed[task.captureAs]?.trim()) {
    return `Report the exact visible value in observedFacts.${task.captureAs}.`;
  }
  if (task.captureAs?.endsWith(SELECTED_SUFFIX)) {
    const original = facts.get(`captured.${task.captureAs.slice(0, -SELECTED_SUFFIX.length)}`);
    const selected = observed[task.captureAs].trim();
    if (original && selected.normalize('NFC').toLowerCase() === original.normalize('NFC').toLowerCase()) {
      return `The value is still "${original}", so the new selection was not applied. Pick a different option and confirm it (for example with a Done or OK button) before leaving the list.`;
    }
  }
  const expected = resolveTaskPlaceholders(task.expectedText, facts);
  if (!expected) return null;
  if (expected.includes('{{')) return `${expected} has not been captured yet.`;
  const visible = observed.visibleText ?? '';
  if (!visible.normalize('NFC').includes(expected.normalize('NFC'))) {
    return `Expected "${expected}" on screen, but observedFacts.visibleText was "${visible || 'missing'}".`;
  }
  return null;
}

export function captureFacts(
  task: Pick<PlannedTask, 'captureAs'>,
  observed: Record<string, string>,
  facts: Map<string, string>,
  planTasks: PlannedTask[],
): void {
  const name = task.captureAs;
  const value = name ? observed[name]?.trim() : '';
  if (!name || !value) return;
  facts.set(`captured.${name}`, value);
  const placeholder = `{{changed.${name}}}`;
  const needsChange = planTasks.some(planned =>
    [planned.title, planned.instruction, planned.expectedResult, planned.expectedText]
      .some(text => text?.includes(placeholder))
  );
  if (needsChange) facts.set(`changed.${name}`, deriveChangedValue(value));
}

export function resolveTaskPlaceholders(
  value: string | null,
  facts: ReadonlyMap<string, string>,
): string | null {
  if (value === null) return null;
  return value.replace(
    /\{\{((?:captured|changed)\.[A-Za-z0-9_]+)\}\}/g,
    (placeholder, key: string) => facts.get(key) ?? placeholder,
  );
}
