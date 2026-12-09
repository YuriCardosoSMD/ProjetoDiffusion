import type { KeyboardEvent } from 'react';
import { Textarea } from '@/components/ui';
import { OPT_LISTS } from '@/data/optLists';
import { cn } from '@/lib/cn';
import { OPEN_ANSWER_MAX_LEN, SHORT_ANSWER_MAX_LEN } from '@/lib/validation';
import type { ActivityMode, QuestionDef, ServerGradingItem } from '@/types';

const WIDTH_CLASS_MAP: Record<string, string> = {
  'w-70': 'w-20 max-w-full',
  'w-80': 'w-24 max-w-full',
  'w-90': 'w-24 max-w-full',
  'w-100': 'w-28 max-w-full',
  'w-110': 'w-32 max-w-full',
  'w-130': 'w-36 max-w-full',
  'w-160': 'w-44 max-w-full',
  'w-200': 'w-52 max-w-full',
  'w-330': 'w-full sm:w-80',
  'w-430': 'w-full sm:w-[26rem]',
};

export interface QuestionFieldProps {
  question: QuestionDef;
  value: string;
  onChange: (nextVal: string) => void;
  locked: boolean;
  submitted: boolean;
  mode: ActivityMode;
  /** Resultado desta questão calculado pelo servidor (só existe após o envio). */
  result?: ServerGradingItem;
}

export function QuestionField({
  question: q,
  value,
  onChange,
  locked,
  submitted,
  mode,
  result,
}: QuestionFieldProps) {
  const showGrading = submitted && mode === 'graded' && !!result;
  const isOk = !!result?.ok;

  const feedbackClass = showGrading
    ? isOk
      ? 'border-[var(--color-ok)] ring-2 ring-emerald-200 bg-emerald-50/70'
      : 'border-[var(--color-bad)] ring-2 ring-red-200 bg-red-50/70'
    : '';

  const handleTextKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    const card = e.currentTarget.closest('[data-activity-card]');
    if (!card) return;
    const fields = Array.from(card.querySelectorAll<HTMLElement>('.q-focusable'));
    const idx = fields.indexOf(e.currentTarget);
    if (idx > -1 && idx + 1 < fields.length) {
      fields[idx + 1].focus();
    }
  };

  let control: React.ReactNode = null;

  if (q.type === 'text') {
    const wCls = (q.widthClass && WIDTH_CLASS_MAP[q.widthClass]) || 'w-48 max-w-full';
    control = (
      <input
        type="text"
        value={value}
        disabled={locked}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={handleTextKeyDown}
        placeholder={q.placeholder}
        maxLength={q.maxLength ?? SHORT_ANSWER_MAX_LEN}
        lang={q.lang}
        aria-label={q.label}
        autoComplete="off"
        spellCheck={false}
        className={cn(
          'q-focusable inline-block h-9 rounded-lg border border-slate-300 bg-white px-2.5 text-sm text-slate-900',
          'focus:border-[var(--color-accent)] focus:outline-none focus:ring-2 focus:ring-blue-100',
          'disabled:bg-[var(--color-surface-alt)] disabled:text-slate-600',
          wCls,
          feedbackClass,
        )}
      />
    );
  } else if (q.type === 'select') {
    const options = q.optsKey ? OPT_LISTS[q.optsKey] ?? [] : q.options ?? [];
    control = (
      <select
        value={value}
        disabled={locked}
        onChange={(e) => onChange(e.target.value)}
        aria-label={q.label}
        lang={q.lang}
        className={cn(
          'q-focusable inline-block h-9 max-w-full rounded-lg border border-slate-300 bg-white px-2.5 text-sm text-slate-900',
          'focus:border-[var(--color-accent)] focus:outline-none focus:ring-2 focus:ring-blue-100',
          'disabled:bg-[var(--color-surface-alt)] disabled:text-slate-600',
          feedbackClass,
        )}
      >
        <option value="">—</option>
        {options.map((opt) => {
          const optLang = 'lang' in opt && typeof opt.lang === 'string' ? opt.lang : 'en';
          return (
            <option key={opt.value} value={opt.value} lang={optLang}>
              {opt.label}
            </option>
          );
        })}
      </select>
    );
  } else if (q.type === 'radio') {
    const opts = q.options ?? [];
    control = (
      <span
        role="group"
        aria-label={q.label}
        lang={q.lang}
        className={cn(
          'inline-flex flex-wrap items-center gap-2 rounded-lg px-1.5 py-1',
          showGrading && (isOk ? 'bg-emerald-50 ring-1 ring-emerald-300' : 'bg-red-50 ring-1 ring-red-300'),
        )}
      >
        {opts.map((opt) => {
          const checked = value === opt.value;
          return (
            <label
              key={opt.value}
              lang={opt.lang}
              className={cn(
                'inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-sm cursor-pointer transition-colors',
                checked
                  ? 'border-[var(--color-accent)] bg-blue-50 font-semibold text-[var(--color-primary)]'
                  : 'border-[var(--color-border)] bg-white text-slate-800 hover:bg-slate-50',
                locked && 'cursor-not-allowed opacity-85',
              )}
            >
              <input
                type="radio"
                name={`q-${q.label}-${q.index}`}
                value={opt.value}
                checked={checked}
                disabled={locked}
                onChange={() => onChange(opt.value)}
                className="h-3.5 w-3.5 accent-[var(--color-accent)]"
              />
              <span>{opt.label}</span>
            </label>
          );
        })}
      </span>
    );
  } else if (q.type === 'stress' || q.type === 'multi') {
    const chips = q.chips ?? [];
    const selectedSet =
      q.type === 'multi'
        ? new Set(value ? value.split(',').filter(Boolean) : [])
        : new Set(value ? [value] : []);

    const handleChipClick = (idx: string) => {
      if (locked) return;
      if (q.type === 'stress') {
        onChange(idx);
      } else {
        const next = new Set(selectedSet);
        if (next.has(idx)) next.delete(idx);
        else next.add(idx);
        const sorted = Array.from(next).sort((a, b) => Number(a) - Number(b));
        onChange(sorted.join(','));
      }
    };

    control = (
      <span
        role="group"
        aria-label={q.label}
        className={cn(
          'inline-flex flex-wrap items-center gap-1 rounded-lg px-1 py-0.5',
          showGrading && (isOk ? 'bg-emerald-50 ring-1 ring-emerald-300' : 'bg-red-50 ring-1 ring-red-300'),
        )}
      >
        {chips.map((chip) => {
          const isSel = selectedSet.has(chip.idx);
          return (
            <button
              key={chip.idx}
              type="button"
              disabled={locked}
              aria-pressed={isSel}
              lang="en"
              onClick={() => handleChipClick(chip.idx)}
              className={cn(
                'rounded-full border px-3 py-1 text-sm font-medium transition-colors cursor-pointer',
                isSel
                  ? 'border-[var(--color-accent)] bg-[var(--color-accent)] text-white font-semibold'
                  : 'border-slate-300 bg-white text-slate-800 hover:bg-slate-100',
                locked && 'cursor-not-allowed opacity-85',
              )}
            >
              {chip.label}
            </button>
          );
        })}
      </span>
    );
  } else if (q.type === 'textarea') {
    control = (
      <div className="mt-2 w-full">
        <Textarea
          value={value}
          disabled={locked}
          onChange={(e) => onChange(e.target.value)}
          placeholder={q.placeholder}
          maxLength={q.maxLength ?? OPEN_ANSWER_MAX_LEN}
          rows={q.rows ?? 5}
          aria-label={q.label}
          showCount
          className={feedbackClass}
        />
      </div>
    );
  }

  const expectedLabel = result?.esperado ?? '';
  const hint = result?.dica;

  return (
    <span className={cn(q.type === 'textarea' ? 'block w-full' : 'inline-flex flex-wrap items-center gap-1.5')}>
      {control}
      {showGrading && (
        <span
          className={cn(
            'inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-bold',
            isOk
              ? 'border border-emerald-300 bg-emerald-50 text-[var(--color-ok)]'
              : 'border border-red-300 bg-red-50 text-[var(--color-bad)]',
          )}
        >
          {isOk ? (
            '✔'
          ) : (
            <>
              <span>✘ {expectedLabel}</span>
              {hint && (
                <span lang="pt-BR" className="font-normal">
                  — {hint}
                </span>
              )}
            </>
          )}
        </span>
      )}
    </span>
  );
}
