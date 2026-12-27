import type { ConversationStatus, ConversationLog, ConversationMessage, Review, TestRequest } from '../../hooks/useConversation';
import type { TaskPlan } from '../../types/android';

/** One saved test run. Logs are stored separately because they carry screenshots. */
export type RunRecord = {
  id: string;
  conversationId: string;
  createdAt: number;
  model: string;
  status: ConversationStatus;
  error: string;
  currentStep: number;
  messages: ConversationMessage[];
  taskPlan: TaskPlan | null;
  review: Review | null;
  request: TestRequest | null;
};

export type StoredRun = RunRecord & { logs: ConversationLog[] };

export type SavedConversation = { id: string; title: string; runs: RunRecord[] };

/** Newest conversation and run first; a conversation is named after its first prompt. */
export function groupConversations(runs: RunRecord[]): SavedConversation[] {
  const groups = new Map<string, RunRecord[]>();
  for (const run of [...runs].sort((a, b) => b.createdAt - a.createdAt)) {
    groups.set(run.conversationId, [...groups.get(run.conversationId) ?? [], run]);
  }
  return [...groups].map(([id, items]) => ({ id, title: runPrompt(items[items.length - 1]), runs: items }));
}

export function runPrompt(run: RunRecord): string {
  return run.messages.find(message => message.role === 'user')?.text ?? '';
}

/** A run still marked as running was interrupted when the app closed. */
export function reopenRun(run: StoredRun): StoredRun {
  if (run.status !== 'running') return run;
  return {
    ...run,
    status: 'cancelled',
    logs: run.logs.map(log => log.status === 'running' ? { ...log, status: 'cancelled' as const } : log),
  };
}
