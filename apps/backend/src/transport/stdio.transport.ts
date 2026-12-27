import { CustomTransportStrategy, Server } from '@nestjs/microservices';
import { createInterface } from 'node:readline';
import { lastValueFrom } from 'rxjs';

type Request = { id: string; method: string; params?: unknown };

/** One JSON message per line: requests arrive on stdin, responses leave on stdout. */
export class StdioTransport extends Server implements CustomTransportStrategy {
  listen(callback: () => void): void {
    const lines = createInterface({ input: process.stdin, crlfDelay: Infinity });
    // Requests run concurrently; responses are matched by id.
    lines.on('line', line => void this.dispatch(line));
    // The app closed the pipe, so nobody is left to answer.
    lines.on('close', () => process.exit(0));
    callback();
  }

  close(): void {}

  on(): void {}

  unwrap<T>(): T {
    return process as T;
  }

  private async dispatch(line: string): Promise<void> {
    let request: Request;
    try {
      request = JSON.parse(line) as Request;
    } catch {
      this.logger.error('Ignored a request that is not valid JSON');
      return;
    }
    try {
      const handler = this.getHandlers().get(request.method);
      if (!handler) throw new Error(`Unknown method ${request.method}`);
      const response = this.transformToObservable(await handler(request.params));
      const result = await lastValueFrom(response);
      this.reply({ id: request.id, ok: true, result: result ?? null });
    } catch (error) {
      this.reply({ id: request.id, ok: false, error: message(error) });
    }
  }

  private reply(response: object): void {
    process.stdout.write(`${JSON.stringify(response)}\n`);
  }
}

/** Nest reports a failed handler as `{ status, message }`. */
function message(error: unknown): string {
  const value = (error as { message?: unknown } | null)?.message ?? error;
  return typeof value === 'string' ? value : 'Backend request failed';
}
