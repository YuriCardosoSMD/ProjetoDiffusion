import { ChevronRight } from 'lucide-react';
import { Card } from '@/components/ui';
import type { Skill } from '@/types';

const SKILLS: Array<{ key: Skill; label: string; barClass: string }> = [
  { key: 'reading', label: 'Reading', barClass: 'bg-[var(--color-reading)]' },
  { key: 'writing', label: 'Writing', barClass: 'bg-[var(--color-writing)]' },
  { key: 'speaking', label: 'Speaking', barClass: 'bg-[var(--color-speaking)]' },
  { key: 'listening', label: 'Listening', barClass: 'bg-[var(--color-listening)]' },
];

export interface SkillPerformanceSectionProps {
  skills: Record<Skill, { sum: number; total: number }>;
}

export function SkillPerformanceSection({ skills }: SkillPerformanceSectionProps) {
  return (
    <Card className="p-5">
      <details className="group">
        <summary className="flex cursor-pointer items-center gap-2 text-base font-bold text-[var(--color-primary)] list-none">
          <ChevronRight
            className="h-4 w-4 shrink-0 transition-transform group-open:rotate-90"
            aria-hidden="true"
          />
          <span>Desempenho por habilidade (atividades avaliadas)</span>
        </summary>

        <div className="mt-4 flex flex-col gap-3">
          {SKILLS.map((sk) => {
            const data = skills[sk.key] ?? { sum: 0, total: 0 };
            const pct = data.total > 0 ? Math.round((data.sum / data.total) * 100) : 0;

            return (
              <div key={sk.key} className="flex flex-col gap-1">
                <div className="flex items-center justify-between text-sm">
                  <span className="font-semibold text-slate-800">{sk.label}</span>
                  <span className="text-xs font-semibold text-slate-600 tabular-nums">
                    {data.total > 0 ? `${pct}% (${data.sum}/${data.total})` : 'sem dados'}
                  </span>
                </div>
                <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-200">
                  <div
                    className={`h-full rounded-full transition-[width] duration-300 ${sk.barClass}`}
                    style={{ width: `${data.total > 0 ? pct : 0}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </details>
    </Card>
  );
}
