import { describe, expect, it } from 'vitest';
import { stepStatus, type StepStatus } from './stepStatus';

const logs = (...statuses: StepStatus[]) => statuses.map(status => ({ status }));

describe('step status', () => {
  it('stays running while any part of the step is running', () => {
    expect(stepStatus(logs('running'))).toBe('running');
    expect(stepStatus(logs('success', 'success', 'running'))).toBe('running');
    expect(stepStatus(logs('success', 'success'))).toBe('success');
  });

  it('shows a failure or a stop instead of progress', () => {
    expect(stepStatus(logs('running', 'error'))).toBe('error');
    expect(stepStatus(logs('success', 'cancelled'))).toBe('cancelled');
  });
});
