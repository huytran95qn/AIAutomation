import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { deleteRun, listRuns, loadRun, saveRun } from '../../services/runStore';
import { groupConversations, reopenRun, type RunRecord } from './runHistory';

function record(id: string, conversationId: string, createdAt: number, prompt: string): RunRecord {
  return {
    id, conversationId, createdAt, model: 'sonnet', status: 'running', error: '', currentStep: 1,
    messages: [{ id: 1, role: 'user', text: prompt }], taskPlan: null, review: null, request: null,
  };
}

const log = {
  id: 2, deviceSerial: 'a', taskId: 't', step: 1, type: 'action' as const,
  title: 'Tap', detail: '', timestamp: 0, status: 'running' as const,
};

describe('saved test runs', () => {
  it('groups runs by conversation, newest first, named after the first prompt', () => {
    const groups = groupConversations([
      record('1', 'x', 1, 'first'), record('2', 'y', 2, 'other'), record('3', 'x', 3, 'again'),
    ]);
    expect(groups.map(group => [group.title, group.runs.map(run => run.id)]))
      .toEqual([['first', ['3', '1']], ['other', ['2']]]);
  });

  it('stores, updates, reopens and deletes a run with its logs', async () => {
    await saveRun(record('1', 'x', 1, 'first'), [log]);
    await saveRun(record('10', 'x', 2, 'second'), [log]);
    await saveRun(record('1', 'x', 1, 'first'), [{ ...log, detail: 'updated' }]);

    const stored = await loadRun('1');
    expect(stored?.logs).toEqual([{ ...log, detail: 'updated' }]);
    expect(reopenRun(stored!)).toMatchObject({ status: 'cancelled', logs: [{ status: 'cancelled' }] });

    await deleteRun('1');
    expect(await loadRun('1')).toBeNull();
    expect((await listRuns()).map(run => run.id)).toEqual(['10']);
    expect((await loadRun('10'))?.logs).toHaveLength(1);
  });
});
