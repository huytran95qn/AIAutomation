import { useEffect, useMemo, useRef, useState } from 'react';
import { groupConversations, type RunRecord } from '../application/useCases/runHistory';
import { deleteRun, listRuns, loadRun, saveRun } from '../services/runStore';
import type { ConversationLog } from './useConversation';

/** Saves the current run whenever it changes and keeps the list of saved runs. */
export function useRunHistory(
  current: RunRecord | null,
  logs: ConversationLog[],
  onError: (error: unknown) => void,
) {
  const [runs, setRuns] = useState<RunRecord[]>([]);
  // Only new or updated logs are written, so screenshots are not rewritten on every step.
  const savedLogs = useRef(new Map<string, ConversationLog>());

  useEffect(() => {
    listRuns()
      .then(stored => setRuns(previous => [
        ...previous,
        ...stored.filter(run => !previous.some(item => item.id === run.id)),
      ]))
      .catch(onError);
  }, []);

  useEffect(() => {
    if (!current) return;
    const changed = logs.filter(log => savedLogs.current.get(`${current.id}:${log.id}`) !== log);
    for (const log of changed) savedLogs.current.set(`${current.id}:${log.id}`, log);
    setRuns(previous => [current, ...previous.filter(run => run.id !== current.id)]);
    saveRun(current, changed).catch(error => {
      for (const log of changed) savedLogs.current.delete(`${current.id}:${log.id}`);
      onError(error);
    });
  }, [
    current?.id, current?.status, current?.error, current?.currentStep,
    current?.messages, current?.taskPlan, current?.review, logs,
  ]);

  async function open(id: string) {
    const run = await loadRun(id);
    for (const log of run?.logs ?? []) savedLogs.current.set(`${id}:${log.id}`, log);
    return run;
  }

  async function remove(id: string) {
    await deleteRun(id);
    setRuns(previous => previous.filter(run => run.id !== id));
  }

  return { conversations: useMemo(() => groupConversations(runs), [runs]), open, remove };
}
