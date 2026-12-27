import type { ConversationLog } from '../../hooks/useConversation';

export type StepStatus = ConversationLog['status'];

/** A step is done only when nothing in it is still running; a problem outranks everything else. */
export function stepStatus(logs: Pick<ConversationLog, 'status'>[]): StepStatus {
  const order: StepStatus[] = ['error', 'cancelled', 'running'];
  return order.find(status => logs.some(log => log.status === status)) ?? 'success';
}
