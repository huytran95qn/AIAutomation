import { useState } from 'react';
import { runPrompt, type SavedConversation } from '../../application/useCases/runHistory';
import { TranslationKey } from '../../configs/TranslationKey';
import { useAppTranslation } from '../../configs/useAppTranslation';

const statusDot: Record<string, string> = {
  success: 'bg-emerald-500',
  error: 'bg-rose-500',
  running: 'animate-pulse bg-amber-400',
  review: 'bg-violet-500',
  cancelled: 'bg-slate-400',
};

type Props = {
  conversations: SavedConversation[];
  activeRunId: string | null;
  disabled: boolean;
  onOpen: (id: string) => void;
  onDelete: (id: string) => void;
};

export default function RunHistory({ conversations, activeRunId, disabled, onOpen, onDelete }: Props) {
  const { t, i18n } = useAppTranslation();
  const [confirming, setConfirming] = useState<string | null>(null);
  const time = new Intl.DateTimeFormat(i18n.language, { dateStyle: 'short', timeStyle: 'medium' });

  return (
    <section aria-label={t(TranslationKey.AssistantHistory)} className="ml-[19px] border-l border-[#2a344b] pl-2">
      {conversations.length === 0 ? (
        <p className="px-2 py-1.5 text-[10px] text-[#69758f]">{t(TranslationKey.AssistantHistoryEmpty)}</p>
      ) : (
        <div className="max-h-[45vh] space-y-1 overflow-y-auto">
          {conversations.map(conversation => (
            <details key={conversation.id} open={conversation.runs.some(run => run.id === activeRunId) || undefined}>
              <summary className="cursor-pointer truncate rounded-md px-2 py-1.5 text-[11px] font-semibold text-[#aab5cb] hover:bg-[#202b44]">
                {conversation.title} ({conversation.runs.length})
              </summary>
              <ul className="space-y-0.5 pl-2">
                {conversation.runs.map(run => (
                  <li key={run.id} className={`flex items-center gap-1 rounded-md ${run.id === activeRunId ? 'bg-[#293351]' : 'hover:bg-[#202b44]'}`}>
                    <button
                      type="button"
                      disabled={disabled}
                      onClick={() => onOpen(run.id)}
                      title={runPrompt(run)}
                      aria-current={run.id === activeRunId || undefined}
                      className="flex min-w-0 flex-1 items-center gap-2 px-2 py-1.5 text-left disabled:opacity-50"
                    >
                      <span className={`h-2 w-2 shrink-0 rounded-full ${statusDot[run.status] ?? 'bg-slate-300'}`} />
                      <span className="min-w-0">
                        <span className="block text-[9px] text-[#7e8ba6]">{time.format(run.createdAt)}</span>
                        <span className="block truncate text-[10px] text-[#e5e9f4]">{run.taskPlan?.title ?? runPrompt(run)}</span>
                      </span>
                    </button>
                    <button
                      type="button"
                      disabled={disabled}
                      onBlur={() => setConfirming(null)}
                      onClick={() => {
                        if (confirming !== run.id) return setConfirming(run.id);
                        setConfirming(null);
                        onDelete(run.id);
                      }}
                      aria-label={t(TranslationKey.AssistantDeleteRun)}
                      className="shrink-0 px-2 py-1 text-[10px] text-[#7e8ba6] hover:text-rose-400 disabled:opacity-50"
                    >
                      {confirming === run.id ? t(TranslationKey.AssistantConfirmDelete) : '×'}
                    </button>
                  </li>
                ))}
              </ul>
            </details>
          ))}
        </div>
      )}
    </section>
  );
}
