import { Module } from '@nestjs/common';
import { AiModule } from './ai/ai.module';
import { RulesModule } from './rules/rules.module';

@Module({ imports: [AiModule, RulesModule] })
export class AppModule {}
