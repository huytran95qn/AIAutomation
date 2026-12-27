import { Controller } from '@nestjs/common';
import { MessagePattern } from '@nestjs/microservices';
import { count, record, text, textList } from '../common/params';
import { AiService } from './ai.service';

@Controller()
export class AiController {
  constructor(private readonly ai: AiService) {}

  @MessagePattern('ai.analyzeScreen')
  analyzeScreen(params: unknown) {
    const input = record(params);
    return this.ai.analyzeScreen({
      model: text(input, 'model'),
      goal: text(input, 'goal'),
      screenshot: text(input, 'screenshot'),
      step: count(input, 'step'),
      history: textList(input, 'history'),
    });
  }

  @MessagePattern('ai.draftTestRule')
  draftTestRule(params: unknown) {
    const input = record(params);
    return this.ai.draftTestRule({
      model: text(input, 'model'),
      prompt: text(input, 'prompt'),
      devices: textList(input, 'devices'),
    });
  }

  @MessagePattern('ai.planGoal')
  planGoal(params: unknown) {
    const input = record(params);
    return this.ai.planGoal({
      model: text(input, 'model'),
      prompt: text(input, 'prompt'),
      devices: textList(input, 'devices'),
      ruleId: input.ruleId == null ? undefined : text(input, 'ruleId'),
    });
  }
}
