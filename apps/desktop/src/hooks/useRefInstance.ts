import { useRef } from 'react';
import type { InjectionToken } from 'tsyringe';
import { container } from '../shared/DI';

export function useRefInstance<T>(token: InjectionToken<T>): T {
  const instance = useRef<{ value: T } | null>(null);
  if (instance.current === null) {
    instance.current = { value: container.resolve(token) };
  }
  return instance.current.value;
}