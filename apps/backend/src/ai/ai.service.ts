import { Injectable } from '@nestjs/common';
import { RpcException } from '@nestjs/microservices';
import { randomUUID } from 'node:crypto';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ClaudeService } from '../claude/claude.service';
import { enforceRule, parseRule, renderRule } from '../rules/rule-format';
import type { TestRule } from '../rules/rule.types';
import { RulesService } from '../rules/rules.service';
import { validateDecision, type ScreenDecision } from './decision';
import { readPlan, validatePlan } from './plan-validation';
import type { TaskPlan } from './plan.types';
import { FREE_PLANNER_SYSTEM, OPERATOR_SYSTEM, PLANNER_SYSTEM, RULE_DRAFT_SYSTEM } from './prompts';
import { DECISION_SCHEMA, RULE_DRAFT_SCHEMA, TASK_PLAN_SCHEMA } from './schemas';

const MAX_HISTORY_ITEMS = 16;
const MAX_PLAN_ATTEMPTS = 2;
const MAX_SCREENSHOT_SIZE = 32 * 1024 * 1024;
const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

export type AnalyzeScreenInput = { model: string; goal: string; screenshot: string; step: number; history: string[] };
export type DraftRuleInput = { model: string; prompt: string; devices: string[] };
export type PlanGoalInput = DraftRuleInput & { ruleId?: string };

@Injectable()
export class AiService {
  constructor(
    private readonly claude: ClaudeService,
    private readonly rules: RulesService,
  ) {}

  async analyzeScreen(input: AnalyzeScreenInput): Promise<ScreenDecision> {
    if (!input.model.trim()) throw new RpcException('Claude model is required');
    const png = decodeScreenshot(input.screenshot);
    const directory = join(tmpdir(), 'orbit-conversation');
    await mkdir(directory, { recursive: true }).catch(() => {
      throw new RpcException('Unable to create temporary screenshot directory');
    });
    const path = join(directory, `${randomUUID()}.png`);
    await writeFile(path, png).catch(() => {
      throw new RpcException('Unable to write temporary screenshot');
    });
    const history = input.history.slice(-MAX_HISTORY_ITEMS).join('\n');
    try {
      const value = await this.claude.run({
        model: input.model,
        system: OPERATOR_SYSTEM,
        prompt: `Use the Read tool to inspect this screenshot file exactly once: ${path}\nGoal: ${input.goal}\nStep: ${input.step}\nPrevious actions:\n${history || '(none)'}`,
        schema: DECISION_SCHEMA,
        tools: 'Read',
        cwd: directory,
      });
      return validateDecision(value);
    } finally {
      await rm(path, { force: true }).catch(() => {});
    }
  }

  async draftTestRule(input: DraftRuleInput): Promise<string> {
    if (!input.model.trim() || !input.devices.length) {
      throw new RpcException('Drafting a rule requires a model and at least one device');
    }
    const value = await this.claude.run({
      model: input.model,
      system: RULE_DRAFT_SYSTEM,
      prompt: `User request:\n${input.prompt}\n\nDevice roles:\n${deviceAliases(input.devices)}`,
      schema: RULE_DRAFT_SCHEMA,
    });
    let markdown: string;
    try {
      markdown = renderRule(value as TestRule);
    } catch {
      throw new RpcException('Claude returned an invalid rule draft');
    }
    try {
      parseRule(markdown);
    } catch (error) {
      throw new RpcException(`Claude drafted an invalid rule: ${(error as Error).message}`);
    }
    return markdown;
  }

  async planGoal(input: PlanGoalInput): Promise<TaskPlan> {
    if (!input.model.trim() || !input.devices.length) {
      throw new RpcException('Planning requires a model and at least one device');
    }
    if (input.prompt.trim().length < 4) throw new RpcException('Planning requires a meaningful user prompt');
    let rule: TestRule | undefined;
    if (input.ruleId) {
      rule = (await this.rules.load()).find(candidate => candidate.id === input.ruleId);
      if (!rule) throw new RpcException(`Test rule ${input.ruleId} was not found`);
    }

    let basePrompt = `User request:\n${input.prompt}\n\nSelected devices (roles):\n${deviceAliases(input.devices)}`;
    let sources = input.prompt;
    if (rule) {
      const steps = [...rule.steps, ...rule.cleanup]
        .map(step => `${step.id} [${step.roles.join(',')}] ${step.text}`)
        .join('\n');
      const ruleText = renderRule(rule);
      basePrompt += `\n\nMandatory test rule:\n${ruleText}\nRule step ids (an empty role list means every device):\n${steps}`;
      sources += `\n${ruleText}`;
    }

    let prompt = basePrompt;
    for (let attempt = 1; ; attempt++) {
      // CLI failures are not repairable, so only an invalid plan is retried.
      const value = await this.claude.run({
        model: input.model,
        system: rule ? PLANNER_SYSTEM : FREE_PLANNER_SYSTEM,
        prompt,
        schema: TASK_PLAN_SCHEMA,
      });
      try {
        const plan = readPlan(value);
        if (rule) enforceRule(plan.tasks, rule, input.devices);
        else for (const task of plan.tasks) task.ruleStep = '';
        return validatePlan(plan, input.devices, sources);
      } catch (error) {
        const reason = (error as Error).message;
        if (attempt >= MAX_PLAN_ATTEMPTS) {
          throw new RpcException(`Task plan is invalid after repair: ${reason}`);
        }
        prompt = `${basePrompt}\n\nThe previous task plan was invalid: ${reason}\nRepair the plan. Preserve the user's intent and follow every instruction. Return the complete corrected plan.`;
      }
    }
  }
}

function deviceAliases(devices: string[]): string {
  return devices
    .slice(0, 26)
    .map((serial, index) => `${String.fromCharCode('A'.charCodeAt(0) + index)} = ${serial}`)
    .join('\n');
}

export function decodeScreenshot(dataUri: string): Buffer {
  const prefix = 'data:image/png;base64,';
  const png = dataUri.startsWith(prefix) ? Buffer.from(dataUri.slice(prefix.length), 'base64') : Buffer.alloc(0);
  if (png.length > MAX_SCREENSHOT_SIZE || !png.subarray(0, 8).equals(PNG_SIGNATURE)) {
    throw new RpcException('AI analysis requires a valid PNG screenshot');
  }
  return png;
}
