import { Module } from '@nestjs/common';
import { ClaudeModule } from '../claude/claude.module';
import { RulesModule } from '../rules/rules.module';
import { AiController } from './ai.controller';
import { AiService } from './ai.service';

@Module({ imports: [ClaudeModule, RulesModule], controllers: [AiController], providers: [AiService] })
export class AiModule {}
