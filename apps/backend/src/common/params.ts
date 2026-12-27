import { RpcException } from '@nestjs/microservices';

/** The web view is the caller, but its payloads are still checked before they are used. */
export function record(value: unknown): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new RpcException('Request parameters must be an object');
  }
  return value as Record<string, unknown>;
}

export function text(params: Record<string, unknown>, key: string): string {
  const value = params[key];
  if (typeof value !== 'string') throw new RpcException(`${key} must be a string`);
  return value;
}

export function textList(params: Record<string, unknown>, key: string): string[] {
  const value = params[key];
  if (!Array.isArray(value) || value.some(item => typeof item !== 'string')) {
    throw new RpcException(`${key} must be a list of strings`);
  }
  return value as string[];
}

export function count(params: Record<string, unknown>, key: string): number {
  const value = params[key];
  if (!Number.isInteger(value) || (value as number) < 0) {
    throw new RpcException(`${key} must be a non-negative integer`);
  }
  return value as number;
}
