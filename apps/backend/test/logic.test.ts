import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';

const require = createRequire(import.meta.url);
const { parseRule, renderRule, findRule, enforceRule } = require('../dist/rules/rule-format');
const { validatePlan } = require('../dist/ai/plan-validation');
const { validateDecision } = require('../dist/ai/decision');
const { parseOutput, failureReason } = require('../dist/claude/claude.service');
const { decodeScreenshot } = require('../dist/ai/ai.service');

const RULE =
  '---\nid: sync\ntitle: Sync\nkeywords: dryer, máy sấy\n---\n## Các bước bắt buộc\n1. [A,B] Open the plugin\n2. [A] Change it\n## PASS khi\n- Both show the value\n## Cấm\n- Do not delete\n';

const task = (id: string, ruleStep: string, devices: string[], extra = {}) => ({
  id, title: id, instruction: id, devices, dependsOn: [] as string[], ruleStep,
  cleanup: false, expectedResult: null, expectedText: null, captureAs: null, ...extra,
});
const plan = (tasks: unknown[]) => ({ title: 'T', summary: 'S', facts: [], tasks });

describe('test rules', () => {
  it('parses and round-trips a rule', () => {
    const rule = parseRule(RULE);
    expect(rule.steps[0].roles).toEqual(['A', 'B']);
    expect(rule.steps[1].id).toBe('2');
    expect(rule.forbidden).toEqual(['Do not delete']);
    expect(renderRule(parseRule(renderRule(rule)))).toBe(renderRule(rule));
    // A misspelled heading must not silently drop its rules.
    expect(() => parseRule(RULE.replace('## Cấm', '## Cam'))).toThrow();
  });

  it('applies a rule only when the prompt names it', () => {
    const rules = [parseRule(RULE), { ...parseRule(RULE), id: 'other' }];
    expect(findRule(rules, 'test the dryer')).toBeNull();
    expect(findRule(rules, 'dryer rule:other').id).toBe('other');
    expect(() => findRule(rules, 'rule:missing')).toThrow('No test rule has the id missing');
  });

  it('enforces step coverage and order', () => {
    const rule = parseRule(RULE);
    const devices = ['a', 'b'];
    expect(() => enforceRule([task('open', '1', ['a']), task('change', '2', ['a'])], rule, devices)).toThrow();
    expect(() => enforceRule([task('open', '1', ['a', 'b']), task('change', '2', ['b'])], rule, devices)).toThrow();
    const tasks = [task('open-a', '1', ['a']), task('open-b', '1', ['b']), task('change', '2', ['a'])];
    enforceRule(tasks, rule, devices);
    expect(tasks[2].dependsOn).toEqual(['open-a', 'open-b']);
  });
});

describe('task plans', () => {
  const devices = ['emulator-5554', 'emulator-5556'];
  const rename = (expectedText: string, capture: string | null) =>
    plan([
      task('open', '1', capture ? ['emulator-5554'] : devices, { captureAs: capture }),
      task('rename', '2', ['emulator-5554'], {
        instruction: 'Rename to {{changed.sceneName}}', dependsOn: ['open'], expectedText,
      }),
    ]);

  it('requires placeholders to be captured first', () => {
    expect(() => validatePlan(rename('{{changed.sceneName}}', null), devices, 'rename')).toThrow();
    expect(() => validatePlan(rename('{{changed.sceneName}}', 'sceneName'), devices, 'rename')).not.toThrow();
    expect(() => validatePlan(rename('The new name is saved', 'sceneName'), devices, 'rename')).toThrow();
  });

  it('rejects dependency cycles', () => {
    const cycle = plan([
      task('first', '1', devices, { dependsOn: ['second'] }),
      task('second', '1', devices, { dependsOn: ['first'] }),
    ]);
    expect(() => validatePlan(cycle, devices, 'cycle')).toThrow('cycle');
  });
});

describe('Claude output', () => {
  const decision = { completed: false, reason: 'Tap', observedFacts: {}, action: { type: 'tap', x: 120, y: 340 } };

  it('reads the structured output and maps failures', () => {
    const output = JSON.stringify({ is_error: false, structured_output: decision });
    expect(validateDecision(parseOutput(output)).action).toEqual(decision.action);
    expect(() => parseOutput('{"is_error":true,"result":"boom"}')).toThrow('boom');
    expect(() => parseOutput('nope')).toThrow('invalid JSON');
    expect(failureReason('Please login')).toContain('sign in again');
  });

  it('never acts on a finished or failed decision', () => {
    expect(() => validateDecision({ ...decision, completed: true })).toThrow();
    const failed = validateDecision({ ...decision, completed: true, failed: true });
    expect([failed.completed, failed.action]).toEqual([false, null]);
  });

  it('accepts only PNG screenshots', () => {
    expect(() => decodeScreenshot('data:image/png;base64,iVBORw0KGgo=')).not.toThrow();
    expect(() => decodeScreenshot('data:image/png;base64,aGVsbG8=')).toThrow();
  });
});
