import type { RunRecord, StoredRun } from '../application/useCases/runHistory';
import type { ConversationLog } from '../hooks/useConversation';

const DATABASE = 'orbit-run-history';
const RUNS = 'runs';
const LOGS = 'logs';

let database: Promise<IDBDatabase> | null = null;

function open(): Promise<IDBDatabase> {
  database ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(DATABASE, 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore(RUNS, { keyPath: 'id' });
      request.result.createObjectStore(LOGS, { keyPath: ['runId', 'id'] });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  }).catch(error => {
    database = null;
    throw error;
  });
  return database;
}

function done(transaction: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onabort = () => reject(transaction.error);
  });
}

function logsOf(runId: string): IDBKeyRange {
  return IDBKeyRange.bound([runId, 0], [runId, Number.MAX_SAFE_INTEGER]);
}

export async function saveRun(run: RunRecord, changedLogs: ConversationLog[]): Promise<void> {
  const transaction = (await open()).transaction([RUNS, LOGS], 'readwrite');
  transaction.objectStore(RUNS).put(run);
  for (const log of changedLogs) transaction.objectStore(LOGS).put({ ...log, runId: run.id });
  await done(transaction);
}

export async function listRuns(): Promise<RunRecord[]> {
  const transaction = (await open()).transaction(RUNS);
  const request = transaction.objectStore(RUNS).getAll();
  await done(transaction);
  return request.result;
}

export async function loadRun(id: string): Promise<StoredRun | null> {
  const transaction = (await open()).transaction([RUNS, LOGS]);
  const run = transaction.objectStore(RUNS).get(id);
  const logs = transaction.objectStore(LOGS).getAll(logsOf(id));
  await done(transaction);
  if (!run.result) return null;
  return {
    ...run.result,
    logs: logs.result.map(({ runId: _runId, ...log }) => log as ConversationLog),
  };
}

export async function deleteRun(id: string): Promise<void> {
  const transaction = (await open()).transaction([RUNS, LOGS], 'readwrite');
  transaction.objectStore(RUNS).delete(id);
  transaction.objectStore(LOGS).delete(logsOf(id));
  await done(transaction);
}
