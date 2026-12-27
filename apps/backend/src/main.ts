import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { StderrLogger } from './common/stderr.logger';
import { StdioTransport } from './transport/stdio.transport';

async function bootstrap(): Promise<void> {
  const app = await NestFactory.createMicroservice(AppModule, {
    strategy: new StdioTransport(),
    logger: new StderrLogger(),
  });
  await app.listen();
}

void bootstrap();
