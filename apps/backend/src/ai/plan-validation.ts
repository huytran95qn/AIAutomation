import { RpcException } from '@nestjs/microservices';
import type { PlannedTask, TaskPlan } from './plan.types';

/** Checks the shape of the planner's output before the rule is applied to it. */
export function readPlan(value: unknown): TaskPlan {
  const plan = value as TaskPlan | null;
  const strings = (list: unknown) => Array.isArray(list) && list.every(item => typeof item === 'string');
  const optional = (item: unknown) => item == null || typeof item === 'string';
  const valid =
    !!plan &&
    typeof plan.title === 'string' &&
    typeof plan.summary === 'string' &&
    Array.isArray(plan.facts) &&
    plan.facts.every(fact => typeof fact?.key === 'string' && typeof fact.value === 'string') &&
    Array.isArray(plan.tasks) &&
    plan.tasks.every(
      task =>
        [task?.id, task?.title, task?.instruction, task?.ruleStep].every(item => typeof item === 'string') &&
        strings(task.devices) &&
        strings(task.dependsOn) &&
        [task.expectedResult, task.expectedText, task.captureAs].every(optional),
    );
  if (!valid) throw new RpcException('Claude returned an invalid task plan');
  return {
    ...plan,
    tasks: plan.tasks.map(task => ({
      ...task,
      cleanup: false,
      expectedResult: task.expectedResult ?? null,
      expectedText: task.expectedText ?? null,
      captureAs: task.captureAs ?? null,
    })),
  };
}

export function validatePlan(plan: TaskPlan, devices: string[], prompt: string): TaskPlan {
  plan.title = plan.title.trim();
  plan.summary = plan.summary.trim();
  plan.facts = plan.facts.filter(fact => fact.key.trim());
  const ids = new Set<string>();
  for (const task of plan.tasks) {
    task.id = task.id.trim();
    task.title = task.title.trim();
    task.instruction = task.instruction.trim();
    if (!task.id || !task.title || !task.instruction) {
      throw new RpcException('Task plan contains an empty field');
    }
    if (ids.has(task.id)) throw new RpcException('Task plan contains duplicate task ids');
    ids.add(task.id);
    if (task.devices.some(serial => !devices.includes(serial))) {
      throw new RpcException('Task plan referenced an unknown device');
    }
    task.dependsOn = task.dependsOn.filter(id => id !== task.id);
  }
  if (plan.tasks.some(task => task.dependsOn.some(id => !ids.has(id)))) {
    throw new RpcException('Task plan contains an unknown dependency');
  }
  const byId = new Map(plan.tasks.map(task => [task.id, task]));
  const state = new Map<string, 'visiting' | 'done'>();
  const acyclic = (id: string): boolean => {
    if (state.has(id)) return state.get(id) === 'done';
    state.set(id, 'visiting');
    if (!byId.get(id)!.dependsOn.every(acyclic)) return false;
    state.set(id, 'done');
    return true;
  };
  if (!plan.tasks.every(task => acyclic(task.id))) {
    throw new RpcException('Task plan contains a dependency cycle');
  }
  validateCaptures(plan.tasks, prompt);
  return plan;
}

/** Every `{{...}}` body found in the text. */
function placeholders(content: string): string[] {
  return content
    .split('{{')
    .slice(1)
    .filter(rest => rest.includes('}}'))
    .map(rest => rest.slice(0, rest.indexOf('}}')));
}

function placeholderName(body: string): string | undefined {
  const dot = body.indexOf('.');
  return dot < 0 ? undefined : body.slice(dot + 1);
}

/** Whether the task itself or one of its ancestors captures `name`. */
function hasCapture(task: PlannedTask, name: string, tasks: PlannedTask[]): boolean {
  const visited = new Set<string>();
  const queue = [task];
  while (queue.length) {
    const current = queue.pop()!;
    if (current.captureAs === name) return true;
    for (const id of current.dependsOn) {
      if (visited.has(id)) continue;
      visited.add(id);
      const next = tasks.find(candidate => candidate.id === id);
      if (next) queue.push(next);
    }
  }
  return false;
}

function validateCaptures(tasks: PlannedTask[], prompt: string): void {
  const captured = new Set<string>();
  for (const task of tasks) {
    const name = task.captureAs;
    if (name !== null) {
      if (!/^[A-Za-z0-9_]+$/.test(name) || captured.has(name)) {
        throw new RpcException(`Task ${task.id} has an invalid or duplicate captureAs`);
      }
      captured.add(name);
      if (task.devices.length !== 1) {
        throw new RpcException(`Task ${task.id} must capture from exactly one device`);
      }
    }
    let usesChange = false;
    const texts = [task.title, task.instruction, task.expectedResult ?? '', task.expectedText ?? ''];
    for (const body of texts.flatMap(placeholders)) {
      const used = placeholderName(body);
      const kind = body.slice(0, body.indexOf('.'));
      if (used === undefined || (kind !== 'captured' && kind !== 'changed')) {
        throw new RpcException(`Task ${task.id} has an unknown placeholder ${body}`);
      }
      usesChange ||= kind === 'changed';
      if (!hasCapture(task, used, tasks)) {
        throw new RpcException(`Task ${task.id} uses ${body} but does not depend on a task with captureAs=${used}`);
      }
    }
    const expected = task.expectedText;
    if (expected !== null) {
      const bodies = placeholders(expected);
      const ownValue = name !== null && bodies.some(body => placeholderName(body) === name);
      if (ownValue || (!bodies.length && !prompt.includes(expected))) {
        throw new RpcException(
          `Task ${task.id} expectedText must be a previously captured placeholder or copied from the user request`,
        );
      }
    }
    const isFinal = !task.cleanup && !tasks.some(other => !other.cleanup && other.dependsOn.includes(task.id));
    if (isFinal && usesChange && expected === null) {
      throw new RpcException(`Final task ${task.id} checks a changed value and must set expectedText`);
    }
  }
}
