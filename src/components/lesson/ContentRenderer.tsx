import { useId, useState, type ReactNode } from 'react';
import { ChevronRight, Image as ImageIcon, Play, Volume2 } from 'lucide-react';
import { cn } from '@/lib/cn';
import { useAudioPlayer } from '@/services/audio';
import type {
  ActivityMode,
  ContentNode,
  ElementNode,
  QuestionDef,
  ServerGradingItem,
  VisualNode,
} from '@/types';
import { QuestionField } from './QuestionField';

const VARIANT_CLASSES: Record<string, string> = {
  paper:
    'rounded-xl border border-[var(--color-border)] bg-[#fffdf8] p-4 font-serif text-[15px] leading-relaxed text-slate-800 space-y-2 my-2',
  'paper-title': 'font-sans text-sm font-bold text-[var(--color-primary)] mb-1.5',
  'teacher-note':
    'mt-3 rounded-lg border-l-4 border-l-[var(--color-primary)] bg-[var(--color-surface-alt)] px-3.5 py-2.5 text-sm text-slate-700',
  'table-scroll': 'my-3 overflow-x-auto rounded-lg border border-[var(--color-border)]',
  contractions: 'w-full border-collapse text-sm bg-white',
  agenda: 'w-full border-collapse text-sm bg-white',
  'num-grid': 'my-3 grid grid-cols-3 sm:grid-cols-6 gap-2',
  'num-card': 'rounded-lg border border-[var(--color-border)] bg-white p-2 text-center shadow-2xs',
  'num-big': 'block text-lg font-bold text-[var(--color-primary)] tabular-nums',
  'word-grid': 'my-3 grid grid-cols-1 sm:grid-cols-2 gap-2',
  'word-row': 'flex flex-wrap items-center gap-2 py-1',
  'sent-row': 'flex flex-wrap items-center gap-2 py-1.5',
  word: 'font-semibold text-slate-800',
  compass: 'my-3 grid grid-cols-3 gap-2 max-w-xs mx-auto items-center text-center',
  'cp-center': 'text-xs font-bold uppercase tracking-wider text-slate-500',
  'cp-letter': 'text-sm font-bold text-[var(--color-primary)]',
  'club-map': 'my-2 rounded-lg border border-[var(--color-border)] bg-slate-50 p-3 text-sm space-y-1.5',
  msg: 'my-2.5 rounded-xl border border-[var(--color-border)] bg-white p-3.5 shadow-2xs',
  'msg-title': 'mb-2 flex flex-wrap items-center gap-2 text-sm font-bold text-[var(--color-primary)]',
  'topic-box': 'rounded-xl border border-[var(--color-border)] bg-white p-4',
  'topic-body': 'text-sm text-slate-700 space-y-2',
  ex: 'space-y-2',
  'ex-title': 'text-sm font-bold text-[var(--color-primary)]',
  'ex-instr': 'text-sm text-slate-600',
  'ex-list': 'list-decimal pl-5 space-y-2.5 text-sm text-slate-800',
  'mt-4': 'mt-1',
  'mt-8': 'mt-2',
  'mb-14': 'mb-3.5',
};

function mapVariantClasses(variant?: string): string {
  if (!variant) return '';
  return variant
    .split(/\s+/)
    .map((v) => VARIANT_CLASSES[v] ?? '')
    .filter(Boolean)
    .join(' ');
}

function VisualFigure({
  node,
  renderNodes,
}: {
  node: VisualNode;
  renderNodes: (nodes: ContentNode[]) => ReactNode;
}) {
  const [failed, setFailed] = useState(false);

  return (
    <figure className="my-3 overflow-hidden rounded-xl border border-[var(--color-border)] bg-white">
      {!failed ? (
        <img
          src={node.src}
          alt={node.alt}
          loading="lazy"
          onError={() => setFailed(true)}
          className="max-h-64 w-full object-cover bg-slate-50"
        />
      ) : (
        <div className="flex items-center gap-3 bg-[var(--color-surface-alt)] px-4 py-4 text-sm text-slate-600">
          <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-white border border-[var(--color-border)] text-slate-500">
            <ImageIcon className="h-5 w-5" aria-hidden="true" />
          </span>
          <span>{node.alt || 'Ilustração de apoio'}</span>
        </div>
      )}
      {node.caption && node.caption.length > 0 && (
        <figcaption className="border-t border-[var(--color-border)] bg-[var(--color-surface-alt)]/50 px-3.5 py-2 text-xs text-slate-600">
          {renderNodes(node.caption)}
        </figcaption>
      )}
    </figure>
  );
}

function AudioButton({
  id,
  label,
  say,
  audioSrc,
}: {
  id: string;
  label: string;
  say: string;
  audioSrc?: string;
}) {
  const { activeId, play, ttsSupported } = useAudioPlayer();
  const isPlaying = activeId === id;
  const disabled = !ttsSupported && !audioSrc;
  const cleanLabel = label.replace(/^(?:▶|🔊)\uFE0F?\s*/u, '').trim() || 'Ouvir';

  return (
    <button
      type="button"
      disabled={disabled}
      onClick={() => play(id, say, audioSrc)}
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold transition-colors cursor-pointer',
        isPlaying
          ? 'border-[var(--color-accent)] bg-blue-50 text-blue-700 ring-2 ring-blue-100'
          : 'border-[var(--color-border-hover)] bg-white text-[var(--color-primary)] hover:bg-[var(--color-surface-alt)]',
        disabled && 'opacity-50 cursor-not-allowed',
      )}
    >
      {isPlaying ? (
        <>
          <Volume2 className="h-3.5 w-3.5 animate-pulse" aria-hidden="true" />
          <span>Ouvindo…</span>
        </>
      ) : (
        <>
          <Play className="h-3 w-3 fill-current" aria-hidden="true" />
          <span>{cleanLabel}</span>
        </>
      )}
    </button>
  );
}

export interface ContentRendererProps {
  nodes: ContentNode[];
  scopeId?: string;
  questions?: QuestionDef[];
  vals?: string[];
  onValChange?: (index: number, nextVal: string) => void;
  checks?: boolean[];
  onCheckChange?: (index: number, checked: boolean) => void;
  locked?: boolean;
  submitted?: boolean;
  mode?: ActivityMode;
  /** Correção do servidor por questão (índice = `question.index`). */
  results?: ServerGradingItem[];
}

export function ContentRenderer({
  nodes,
  scopeId,
  questions = [],
  vals = [],
  onValChange,
  checks = [],
  onCheckChange,
  locked = false,
  submitted = false,
  mode = 'graded',
  results,
}: ContentRendererProps) {
  const fallbackScope = useId();
  const effectiveScope = scopeId ?? fallbackScope;
  let audioSeq = 0;

  const renderElement = (el: ElementNode, key: string): ReactNode => {
    const children = el.children ? renderList(el.children, key) : null;
    const variantCls = mapVariantClasses(el.variant);

    if (el.tag === 'br') return <br key={key} />;
    if (el.tag === 'p') return <p key={key} lang={el.lang} className={cn('leading-relaxed', variantCls)}>{children}</p>;
    if (el.tag === 'div') return <div key={key} lang={el.lang} className={variantCls || undefined}>{children}</div>;
    if (el.tag === 'span') return <span key={key} lang={el.lang} className={variantCls || undefined}>{children}</span>;
    if (el.tag === 'strong') return <strong key={key} lang={el.lang} className={cn('font-bold', variantCls)}>{children}</strong>;
    if (el.tag === 'em') return <em key={key} lang={el.lang} className={cn('italic', variantCls)}>{children}</em>;
    if (el.tag === 'code') return <code key={key} lang={el.lang} className={cn('rounded bg-slate-100 px-1 py-0.5 text-xs font-mono text-slate-800', variantCls)}>{children}</code>;
    if (el.tag === 'h3') return <h3 key={key} lang={el.lang} className={cn('text-sm font-bold text-[var(--color-primary)] mb-2', variantCls)}>{children}</h3>;
    if (el.tag === 'ol') return <ol key={key} start={el.start} lang={el.lang} className={cn('list-decimal pl-5 space-y-2', variantCls)}>{children}</ol>;
    if (el.tag === 'ul') return <ul key={key} lang={el.lang} className={cn('list-disc pl-5 space-y-1.5', variantCls)}>{children}</ul>;
    if (el.tag === 'li') return <li key={key} lang={el.lang} className={cn('leading-relaxed', variantCls)}>{children}</li>;
    if (el.tag === 'table') return <table key={key} lang={el.lang} className={cn('w-full border-collapse text-sm', variantCls)}>{children}</table>;
    if (el.tag === 'thead') return <thead key={key} className="bg-[var(--color-surface-alt)]">{children}</thead>;
    if (el.tag === 'tbody') return <tbody key={key}>{children}</tbody>;
    if (el.tag === 'tr') return <tr key={key} className="border-b border-[var(--color-border)] last:border-b-0">{children}</tr>;
    if (el.tag === 'th') {
      return (
        <th
          key={key}
          colSpan={el.colSpan}
          rowSpan={el.rowSpan}
          lang={el.lang}
          className="border-r border-[var(--color-border)] last:border-r-0 px-3 py-2 text-left text-xs font-bold uppercase tracking-wider text-slate-600"
        >
          {children}
        </th>
      );
    }
    if (el.tag === 'td') {
      return (
        <td
          key={key}
          colSpan={el.colSpan}
          rowSpan={el.rowSpan}
          lang={el.lang}
          className="border-r border-[var(--color-border)] last:border-r-0 px-3 py-2 text-slate-800 align-top"
        >
          {children}
        </td>
      );
    }
    return <span key={key}>{children}</span>;
  };

  const renderList = (items: ContentNode[], prefix: string): ReactNode => {
    return items.map((node, idx) => {
      const key = `${prefix}-${idx}`;
      if (node.type === 'text') return <span key={key}>{node.text}</span>;
      if (node.type === 'element') return renderElement(node, key);
      if (node.type === 'visual') {
        return (
          <VisualFigure
            key={key}
            node={node}
            renderNodes={(cap) => renderList(cap, `${key}-cap`)}
          />
        );
      }
      if (node.type === 'details') {
        return (
          <details
            key={key}
            className="my-3 rounded-xl border border-[var(--color-border)] bg-[var(--color-surface-alt)]/60 p-3"
          >
            <summary className="flex cursor-pointer items-center gap-1.5 text-sm font-semibold text-[var(--color-primary)] list-none">
              <ChevronRight className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{node.summary}</span>
            </summary>
            <div className="mt-3 space-y-2">{renderList(node.children, `${key}-det`)}</div>
          </details>
        );
      }
      if (node.type === 'audio') {
        const audioId = `${effectiveScope}-a-${audioSeq++}`;
        return (
          <AudioButton
            key={key}
            id={audioId}
            label={node.label}
            say={node.say}
            audioSrc={node.audioSrc}
          />
        );
      }
      if (node.type === 'question') {
        const qDef = questions[node.index];
        if (!qDef) return null;
        return (
          <QuestionField
            key={key}
            question={qDef}
            value={vals[node.index] ?? ''}
            onChange={(nextVal) => onValChange?.(node.index, nextVal)}
            locked={locked}
            submitted={submitted}
            mode={mode}
            result={results?.[node.index]}
          />
        );
      }
      if (node.type === 'checklist') {
        return (
          <div key={key} className="mt-2 flex flex-col gap-2">
            {node.items.map((item) => {
              const checked = !!checks[item.index];
              return (
                <label
                  key={item.index}
                  className={cn(
                    'flex items-start gap-2.5 rounded-lg border px-3 py-2 text-sm transition-colors cursor-pointer',
                    checked
                      ? 'border-emerald-300 bg-emerald-50/70 text-slate-900'
                      : 'border-[var(--color-border)] bg-white text-slate-800 hover:bg-slate-50',
                    locked && 'cursor-not-allowed opacity-85',
                  )}
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    disabled={locked}
                    onChange={(e) => onCheckChange?.(item.index, e.target.checked)}
                    className="mt-0.5 h-4 w-4 accent-[var(--color-accent)]"
                  />
                  <span>{item.label}</span>
                </label>
              );
            })}
          </div>
        );
      }
      if (node.type === 'afterSubmit') {
        if (!submitted) return null;
        return (
          <div
            key={key}
            className="mt-4 rounded-xl border border-blue-200 bg-blue-50/50 p-4 space-y-2"
          >
            {renderList(node.children, `${key}-after`)}
          </div>
        );
      }
      return null;
    });
  };

  return <>{renderList(nodes, effectiveScope)}</>;
}
