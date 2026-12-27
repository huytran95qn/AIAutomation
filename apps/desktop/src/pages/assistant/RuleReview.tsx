import { useState } from 'react';
import { TranslationKey } from '../../configs/TranslationKey';
import { useAppTranslation } from '../../configs/useAppTranslation';
import type { Review } from '../../hooks/useConversation';

type Props = {
  review: Review;
  onApproveDraft: (markdown: string) => void;
  onStart: () => void;
  onDraftNew: () => void;
  onDiscard: () => void;
};

const primary = 'rounded-lg bg-violet-600 px-3 py-2 text-[11px] font-semibold text-white hover:bg-violet-700 disabled:opacity-50';
const secondary = 'rounded-lg border border-slate-200 bg-white px-3 py-2 text-[11px] font-semibold text-slate-600 hover:bg-slate-50';

export default function RuleReview({ review, onApproveDraft, onStart, onDraftNew, onDiscard }: Props) {
  const { t } = useAppTranslation();
  const [markdown, setMarkdown] = useState(review.kind === 'draft' ? review.markdown : '');

  if (review.kind === 'draft') {
    return (
      <section className="rounded-xl border border-amber-200 bg-amber-50/50 p-4">
        <h3 className="text-xs font-bold text-slate-800">{t(TranslationKey.AssistantRuleDraftTitle)}</h3>
        <p className="mt-1 text-[11px] leading-5 text-slate-500">{t(TranslationKey.AssistantRuleDraftHint)}</p>
        <textarea
          aria-label={t(TranslationKey.AssistantRuleDraftTitle)}
          value={markdown}
          onChange={event => setMarkdown(event.target.value)}
          rows={18}
          className="mt-3 w-full resize-y rounded-lg border border-slate-200 bg-white p-3 font-mono text-[11px] leading-5 text-slate-700 focus:border-violet-400 focus:outline-none"
        />
        <div className="mt-3 flex flex-wrap gap-2">
          <button type="button" disabled={!markdown.trim()} onClick={() => onApproveDraft(markdown)} className={primary}>
            {t(TranslationKey.AssistantSaveRule)}
          </button>
          <button type="button" onClick={onDiscard} className={secondary}>{t(TranslationKey.AssistantDiscard)}</button>
        </div>
      </section>
    );
  }

  const { rule, plan, devices } = review;
  const lists: [TranslationKey, string[]][] = [
    [TranslationKey.AssistantPassCriteria, rule?.passCriteria ?? []],
    [TranslationKey.AssistantForbidden, rule?.forbidden ?? []],
  ];
  return (
    <section className="rounded-xl border border-violet-200 bg-violet-50/40 p-4">
      <h3 className="text-xs font-bold text-slate-800">{t(rule ? TranslationKey.AssistantPlanReviewTitle : TranslationKey.AssistantFreePlanTitle)}</h3>
      <p className="mt-1 text-[11px] text-slate-500">
        {rule ? `${rule.title} · test-rules/${rule.id}.md` : t(TranslationKey.AssistantFreePlanHint)}
      </p>
      <p className="mt-2 flex flex-wrap gap-2 text-[10px] font-semibold text-violet-700">
        {devices.map((serial, index) => (
          <span key={serial} className="rounded-full bg-violet-100 px-2.5 py-1">
            {String.fromCharCode(65 + index)} · {serial}
          </span>
        ))}
      </p>
      <ol className="mt-3 space-y-2">
        {!rule && plan.tasks.map(task => (
          <li key={task.id} className="rounded-lg border border-slate-200 bg-white px-3 py-2">
            <p className="text-[11px] font-semibold text-slate-700">{task.title}</p>
            <p className="mt-1 text-[10px] leading-4 text-slate-500">{task.instruction}</p>
          </li>
        ))}
        {rule && [...rule.steps, ...rule.cleanup].map(step => (
          <li key={step.id} className="rounded-lg border border-slate-200 bg-white px-3 py-2">
            <p className="text-[11px] font-semibold text-slate-700">
              {step.id}) {step.roles.length > 0 && `[${step.roles.join(', ')}] `}{step.text}
            </p>
            <ul className="mt-1 space-y-0.5">
              {plan.tasks.filter(task => task.ruleStep === step.id).map(task => (
                <li key={task.id} className="text-[10px] leading-4 text-slate-500">{task.title} — {task.instruction}</li>
              ))}
            </ul>
          </li>
        ))}
      </ol>
      {lists.filter(([, items]) => items.length > 0).map(([label, items]) => (
        <div key={label} className="mt-3">
          <p className="text-[10px] font-bold uppercase tracking-wide text-slate-400">{t(label)}</p>
          <ul className="mt-1 list-disc pl-4 text-[11px] leading-5 text-slate-600">
            {items.map(item => <li key={item}>{item}</li>)}
          </ul>
        </div>
      ))}
      <div className="mt-4 flex flex-wrap gap-2">
        <button type="button" onClick={onStart} className={primary}>{t(TranslationKey.AssistantRunTest)}</button>
        <button type="button" onClick={onDraftNew} className={secondary}>{t(TranslationKey.AssistantDraftNewRule)}</button>
        <button type="button" onClick={onDiscard} className={secondary}>{t(TranslationKey.AssistantDiscard)}</button>
      </div>
    </section>
  );
}
