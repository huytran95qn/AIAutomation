import type { LoggerService } from '@nestjs/common';

/** stdout carries the protocol, so every log line goes to stderr. Info messages are dropped. */
export class StderrLogger implements LoggerService {
  log(): void {}

  warn(message: unknown): void {
    process.stderr.write(`[backend] ${String(message)}\n`);
  }

  error(message: unknown, trace?: string): void {
    process.stderr.write(`[backend] ${String(message)}${trace ? `\n${trace}` : ''}\n`);
  }
}
