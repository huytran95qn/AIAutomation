import { Injectable } from '@nestjs/common';
import { RpcException } from '@nestjs/microservices';
import { spawn } from 'node:child_process';

const REQUEST_TIMEOUT_MS = 180_000;
const MAX_OUTPUT = 1024 * 1024;

export type ClaudeRequest = {
  model: string;
  system: string;
  prompt: string;
  schema: object;
  /** Only the backend chooses tools; the web view never can. */
  tools?: 'Read';
  cwd?: string;
};

@Injectable()
export class ClaudeService {
  /** Runs one non-interactive Claude CLI turn and returns its structured output. */
  run(request: ClaudeRequest): Promise<unknown> {
    const args = [
      '-p',
      '--safe-mode',
      '--no-session-persistence',
      '--model', request.model.trim(),
      '--output-format', 'json',
      '--json-schema', JSON.stringify(request.schema),
      '--system-prompt', request.system,
      ...(request.tools ? ['--tools', request.tools] : []),
      '--permission-prompts', 'none',
      request.prompt,
    ];

    return new Promise((resolve, reject) => {
      const fail = (reason: string) => reject(new RpcException(reason));
      const child = spawn('claude', args, {
        cwd: request.cwd,
        stdio: ['ignore', 'pipe', 'pipe'],
        windowsHide: true,
      });
      const stdout: Buffer[] = [];
      let size = 0;
      let stderr = '';
      let abortReason: string | null = null;
      const abort = (reason: string) => {
        abortReason = reason;
        child.kill();
      };
      const timer = setTimeout(() => abort('Claude CLI analysis timed out'), REQUEST_TIMEOUT_MS);

      child.stdout.on('data', (chunk: Buffer) => {
        size += chunk.length;
        if (size > MAX_OUTPUT) abort('Claude CLI output exceeded the size limit');
        else stdout.push(chunk);
      });
      child.stderr.on('data', (chunk: Buffer) => {
        if (stderr.length < MAX_OUTPUT) stderr += chunk.toString();
      });
      child.on('error', () => {
        clearTimeout(timer);
        fail('Unable to run Claude CLI; ensure it is installed on PATH');
      });
      child.on('close', code => {
        clearTimeout(timer);
        if (abortReason) return fail(abortReason);
        if (code !== 0) return fail(failureReason(stderr));
        try {
          resolve(parseOutput(Buffer.concat(stdout).toString('utf8')));
        } catch (error) {
          reject(error);
        }
      });
    });
  }
}

export function failureReason(stderr: string): string {
  const lower = stderr.toLowerCase();
  if (lower.includes('rate limit') || lower.includes('overloaded')) {
    return 'Claude CLI is rate limited or temporarily overloaded';
  }
  if (lower.includes('credit') || lower.includes('billing')) {
    return 'Claude CLI account has insufficient credit or billing access';
  }
  if (lower.includes('auth') || lower.includes('login')) {
    return 'Claude CLI authentication is unavailable; sign in again';
  }
  if (lower.includes('schema')) return 'Claude CLI rejected the structured output schema';
  return 'Claude CLI analysis failed';
}

export function parseOutput(output: string): unknown {
  let result: { is_error?: boolean; result?: unknown; structured_output?: unknown };
  try {
    result = JSON.parse(output);
  } catch {
    throw new RpcException('Claude CLI returned invalid JSON');
  }
  if (result?.is_error) {
    const reason = typeof result.result === 'string' ? result.result.trim() : '';
    throw new RpcException(reason || 'Claude CLI analysis failed');
  }
  if (result?.structured_output === undefined) {
    throw new RpcException('Claude CLI returned no structured output');
  }
  return result.structured_output;
}
