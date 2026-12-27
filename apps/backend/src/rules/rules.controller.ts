import { Controller } from '@nestjs/common';
import { MessagePattern } from '@nestjs/microservices';
import { record, text } from '../common/params';
import { RulesService } from './rules.service';

@Controller()
export class RulesController {
  constructor(private readonly rules: RulesService) {}

  @MessagePattern('rules.find')
  find(params: unknown) {
    return this.rules.find(text(record(params), 'prompt'));
  }

  @MessagePattern('rules.save')
  save(params: unknown) {
    return this.rules.save(text(record(params), 'markdown'));
  }
}
