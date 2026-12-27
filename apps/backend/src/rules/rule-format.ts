import { RpcException } from '@nestjs/microservices';
import type { PlannedTask } from '../ai/plan.types';
import type { RuleStep, TestRule } from './rule.types';

const MAX_RULE_SIZE = 32 * 1024;

const SECTIONS: Record<string, number> = {
  'điều kiện trước': 0,
  preconditions: 0,
  'các bước bắt buộc': 1,
  steps: 1,
  'pass khi': 2,
  'pass when': 2,
  'cấm': 3,
  forbidden: 3,
  'dọn dẹp': 4,
  cleanup: 4,
};

export function parseRule(markdown: string): TestRule {
  if (Buffer.byteLength(markdown) > MAX_RULE_SIZE) throw new RpcException('Rule file is too large');
  const lines = markdown.replace(/^\uFEFF+/, '').split(/\r?\n/);
  if (lines.shift()?.trim() !== '---') throw new RpcException('Rule must start with a --- header');

  let id = '';
  let title = '';
  let keywords: string[] = [];
  while (lines.length > 0) {
    const line = lines.shift() as string;
    if (line.trim() === '---') break;
    const colon = line.indexOf(':');
    const key = colon < 0 ? '' : line.slice(0, colon).trim();
    const value = line.slice(colon + 1).trim();
    if (key === 'id') id = value;
    else if (key === 'title') title = value;
    else if (key === 'keywords') keywords = value.split(',').map(word => word.trim()).filter(Boolean);
    else throw new RpcException(`Unknown header line: ${line}`);
  }

  const sections: string[][] = [[], [], [], [], []];
  let current: number | undefined;
  for (const line of lines) {
    const content = line.trim();
    if (!content || content.startsWith('<!--') || content.startsWith('# ')) continue;
    if (content.startsWith('## ')) {
      const heading = content.slice(3);
      current = SECTIONS[heading.trim().toLowerCase()];
      if (current === undefined) throw new RpcException(`Unknown section: ${heading}`);
      continue;
    }
    if (current === undefined) throw new RpcException(`Text outside a section: ${content}`);
    const items = sections[current];
    const item = /^(?:- |\d+[.)] )(.*)$/.exec(content)?.[1];
    if (item !== undefined) items.push(item.trim());
    else if (items.length > 0) items[items.length - 1] += ` ${content}`;
    else throw new RpcException(`Expected a list item: ${content}`);
  }

  const [preconditions, steps, passCriteria, forbidden, cleanup] = sections;
  const rule: TestRule = {
    id,
    title,
    keywords,
    preconditions,
    steps: parseSteps(steps, ''),
    passCriteria,
    forbidden,
    cleanup: parseSteps(cleanup, 'C'),
  };
  if (!/^[a-z0-9-]{1,60}$/.test(rule.id)) {
    throw new RpcException('id must use lowercase letters, digits and dashes');
  }
  if (!rule.title || !rule.keywords.length || !rule.steps.length || !rule.passCriteria.length) {
    throw new RpcException('title, keywords, steps and PASS criteria are required');
  }
  return rule;
}

function parseSteps(items: string[], prefix: string): RuleStep[] {
  return items.map((item, index) => {
    const match = /^\[([^\]]*)\](.*)$/.exec(item);
    const roles = match ? match[1].split(',').map(role => role.trim()) : [];
    const content = match ? match[2].trim() : item;
    if (roles.some(role => !/^[A-Z]$/.test(role))) {
      throw new RpcException(`Device roles must be letters such as [A,B]: ${content}`);
    }
    return { id: `${prefix}${index + 1}`, roles, text: content };
  });
}

export function renderRule(rule: TestRule): string {
  const steps = (items: Pick<RuleStep, 'roles' | 'text'>[]) =>
    items.map(step => (step.roles.length ? `[${step.roles.join(',')}] ${step.text}` : step.text));
  let markdown = `---\nid: ${rule.id}\ntitle: ${rule.title}\nkeywords: ${rule.keywords.join(', ')}\n---\n`;
  const sections: [string, string[]][] = [
    ['Điều kiện trước', rule.preconditions],
    ['Các bước bắt buộc', steps(rule.steps)],
    ['PASS khi', rule.passCriteria],
    ['Cấm', rule.forbidden],
    ['Dọn dẹp', steps(rule.cleanup)],
  ];
  for (const [heading, items] of sections) {
    if (!items.length) continue;
    markdown += `\n## ${heading}\n`;
    for (const item of items) markdown += `- ${item.replace(/\n/g, ' ')}\n`;
  }
  return markdown;
}

/** A rule applies only when the prompt names it with `rule:<id>`; without that nothing is checked. */
export function findRule(rules: TestRule[], prompt: string): TestRule | null {
  const lower = prompt.toLowerCase();
  const marker = lower.indexOf('rule:');
  if (marker < 0) return null;
  const id = /^[a-z0-9-]*/.exec(lower.slice(marker + 5).trimStart())![0];
  const rule = rules.find(candidate => candidate.id === id);
  if (!rule) throw new RpcException(`No test rule has the id ${id}`);
  return rule;
}

/** Rejects plans that skip, invent or reassign rule steps, then makes every step wait for the previous one. */
export function enforceRule(tasks: PlannedTask[], rule: TestRule, devices: string[]): void {
  const steps = [
    ...rule.steps.map(step => ({ step, cleanup: false })),
    ...rule.cleanup.map(step => ({ step, cleanup: true })),
  ];
  const stray = tasks.find(task => !steps.some(({ step }) => step.id === task.ruleStep));
  if (stray) throw new RpcException(`Task ${stray.id} is not part of the test rule`);

  let previous: string[] = [];
  for (const { step, cleanup } of steps) {
    const required = step.roles.length
      ? step.roles.map(role => {
          const serial = devices[role.charCodeAt(0) - 'A'.charCodeAt(0)];
          if (serial === undefined) {
            throw new RpcException(`The test rule needs device ${role}; mention more devices`);
          }
          return serial;
        })
      : devices;
    const current: string[] = [];
    const covered: string[] = [];
    for (const task of tasks.filter(candidate => candidate.ruleStep === step.id)) {
      if (task.devices.some(serial => !required.includes(serial))) {
        throw new RpcException(`Task ${task.id} uses a device that rule step ${step.id} does not allow`);
      }
      covered.push(...task.devices);
      task.cleanup = cleanup;
      for (const id of previous) {
        if (!task.dependsOn.includes(id)) task.dependsOn.push(id);
      }
      current.push(task.id);
    }
    if (required.some(serial => !covered.includes(serial))) {
      throw new RpcException(`Rule step ${step.id} is not planned for every required device`);
    }
    previous = current;
  }
}
