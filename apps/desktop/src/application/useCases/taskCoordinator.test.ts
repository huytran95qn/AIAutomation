import { describe, expect, it } from 'vitest';
import type { PlannedTask, TestRule } from '../../types/android';
import {
  buildTaskSummary,
  captureFacts,
  completionProblem,
  deriveChangedValue,
  getReadyTasks,
  resolveTaskPlaceholders,
  ruleGuidance,
  splitPhases,
} from './taskCoordinator';

const unchecked = { ruleStep: '1', cleanup: false, expectedResult: null, expectedText: null, captureAs: null };
const tasks: PlannedTask[] = [
  { id: 'open-a', title: 'Open app on A', instruction: '', devices: ['A'], dependsOn: [], ...unchecked },
  { id: 'open-b', title: 'Open app on B', instruction: '', devices: ['B'], dependsOn: [], ...unchecked },
  { id: 'rename', title: 'Rename on A', instruction: '', devices: ['A'], dependsOn: ['open-a', 'open-b'], ...unchecked, ruleStep: '2' },
  { id: 'verify', title: 'Verify on B', instruction: '', devices: ['B'], dependsOn: ['rename'], ...unchecked, ruleStep: '3' },
];
const rule: TestRule = {
  id: 'sync',
  title: 'Sync',
  keywords: ['sync'],
  preconditions: [],
  steps: [
    { id: '1', roles: ['A', 'B'], text: 'Open' },
    { id: '2', roles: ['A'], text: 'Change' },
    { id: '3', roles: ['B'], text: 'Verify' },
  ],
  passCriteria: ['B shows the value'],
  forbidden: ['Do not delete'],
  cleanup: [{ id: 'C1', roles: ['A'], text: 'Restore' }],
};
const restore: PlannedTask = {
  id: 'restore', title: 'Restore', instruction: '', devices: ['A'], dependsOn: ['verify'],
  ...unchecked, ruleStep: 'C1', cleanup: true,
};

describe('task coordinator', () => {
  it('runs independent device tasks together and waits at barriers', () => {
    expect(getReadyTasks(tasks, new Set()).map(task => task.id)).toEqual(['open-a', 'open-b']);
    expect(getReadyTasks(tasks.slice(2), new Set(['open-a'])).map(task => task.id)).toEqual([]);
    expect(getReadyTasks(tasks.slice(2), new Set(['open-a', 'open-b'])).map(task => task.id))
      .toEqual(['rename']);
  });

  it('reports a verdict for every rule step', () => {
    const plan = { title: 'Wrinkle prevent sync', facts: [], tasks: [...tasks, restore] };
    expect(buildTaskSummary(rule, plan, new Set(['open-a', 'open-b', 'restore']), new Set(['rename']), 2, 'Toggle not found'))
      .toBe([
        'FAIL — Wrinkle prevent sync',
        'Rule: sync',
        'PASS · 1) Open',
        'FAIL · 2) Change',
        'BLOCKED · 3) Verify',
        'PASS · C1) Restore',
        '3/5 tasks · 2 devices',
        'Toggle not found',
      ].join('\n'));

    // A failed cleanup is reported but does not change the verdict of the test itself.
    const report = buildTaskSummary(
      rule, plan, new Set(tasks.map(task => task.id)), new Set(['restore']), 2,
    );
    expect(report).toContain('PASS — Wrinkle prevent sync');
    expect(report).toContain('Cleanup is not finished');
  });

  it('reports each task when no rule was named', () => {
    const report = buildTaskSummary(null, { title: 'Open', facts: [], tasks }, new Set(tasks.map(task => task.id)), new Set(), 2);
    expect(report).toContain('PASS — ');
    expect(report).toContain('PASS · Rename on A');
    expect(report).not.toContain('Rule:');
    expect(ruleGuidance(null, tasks[0])).toBe('');
  });

  it('runs cleanup separately and passes rule constraints to the agent', () => {
    const [main, cleanup] = splitPhases([...tasks, restore]);
    expect(main).toHaveLength(4);
    expect(cleanup.map(task => task.dependsOn)).toEqual([[]]);

    expect(ruleGuidance(rule, tasks[3])).toContain('PASS only if: B shows the value');
    expect(ruleGuidance(rule, tasks[0])).toContain('Do not delete');
    expect(ruleGuidance(rule, tasks[0])).not.toContain('PASS only if');
  });

  it('derives a changed value and resolves task placeholders', () => {
    expect(deriveChangedValue('Dryer QA 2612')).toBe('Dryer QA 2613');
    expect(deriveChangedValue('Phòng giặt')).toBe('Phong giat Test');
    expect(resolveTaskPlaceholders(
      'Set room to {{changed.roomName}}',
      new Map([['changed.roomName', 'Laundry Test']]),
    )).toBe('Set room to Laundry Test');
  });

  it('only requires literal screen text when the task declares expectedText', () => {
    const observed = { favoriteDeviceName: 'Dryer QA 2612' };
    expect(completionProblem({ captureAs: null, expectedText: null }, observed, new Map())).toBeNull();

    const verify = { captureAs: null, expectedText: '{{changed.name}}' };
    const facts = new Map([['changed.name', 'Dryer QA 2613']]);
    expect(completionProblem(verify, { visibleText: 'Dryer QA 2613' }, facts)).toBeNull();
    expect(completionProblem(verify, { visibleText: 'Dryer QA 2612' }, facts)).toContain('Dryer QA 2613');
    expect(completionProblem(verify, { visibleText: 'x' }, new Map())).toContain('not been captured');
  });

  it('captures a named value and derives a change only when the plan asks for one', () => {
    const capture = { captureAs: 'sceneName', expectedText: null };
    expect(completionProblem(capture, { title: 'Night' }, new Map())).toContain('observedFacts.sceneName');

    const readOnly = new Map<string, string>();
    captureFacts(capture, { sceneName: 'Night' }, readOnly, tasks);
    expect([...readOnly]).toEqual([['captured.sceneName', 'Night']]);

    const changing = new Map<string, string>();
    captureFacts(capture, { sceneName: 'Night' }, changing, [
      { ...tasks[2], instruction: 'Rename to {{changed.sceneName}}' },
    ]);
    expect(changing.get('changed.sceneName')).toBe('Night Test');
  });

  it('records the option picked from a list and rejects an unchanged selection', () => {
    const select = { captureAs: 'cycle_selected', expectedText: null };
    const facts = new Map([['captured.cycle', 'Wool']]);
    expect(completionProblem(select, { cycle_selected: 'wool' }, facts)).toContain('not applied');
    expect(completionProblem(select, { cycle_selected: 'Cotton' }, facts)).toBeNull();

    captureFacts(select, { cycle_selected: 'Cotton' }, facts, tasks);
    expect(resolveTaskPlaceholders('{{captured.cycle_selected}}', facts)).toBe('Cotton');
    expect(facts.has('changed.cycle_selected')).toBe(false);
  });
});
