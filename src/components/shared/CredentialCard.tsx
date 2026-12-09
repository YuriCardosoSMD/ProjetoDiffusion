import { useState } from 'react';
import { Check, Copy, KeyRound } from 'lucide-react';
import { toast } from 'sonner';
import { Button, Card, CardContent, CardHeader } from '@/components/ui';
import { copyText } from '@/lib/validation';

export interface CredentialCardProps {
  title: string;
  warning: string;
  rows: Array<{ label: string; value: string; mono?: boolean }>;
}

export function CredentialCard({ title, warning, rows }: CredentialCardProps) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    const text = `${title}\n${rows.map((r) => `${r.label}: ${r.value}`).join('\n')}`;
    try {
      await copyText(text);
      setCopied(true);
      toast.success('Credenciais copiadas para a área de transferência.');
      window.setTimeout(() => setCopied(false), 2500);
    } catch {
      toast.error('Não foi possível copiar automaticamente. Selecione e copie manualmente.');
    }
  };

  return (
    <Card className="border-amber-300 bg-amber-50/60">
      <CardHeader className="border-b border-amber-200/80 pb-3">
        <div className="flex items-center gap-2 text-amber-900">
          <KeyRound className="h-5 w-5 shrink-0" aria-hidden="true" />
          <h2 className="text-base font-bold">{title}</h2>
        </div>
        <p className="mt-1 text-xs font-medium text-amber-800">{warning}</p>
      </CardHeader>

      <CardContent className="pt-4">
        <dl className="flex flex-col gap-2.5">
          {rows.map((row) => (
            <div
              key={row.label}
              className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-200 bg-white px-3 py-2"
            >
              <dt className="text-xs font-semibold text-slate-600">{row.label}</dt>
              <dd
                className={
                  row.mono !== false
                    ? 'font-mono text-sm font-bold text-slate-900 select-all break-all'
                    : 'text-sm font-semibold text-slate-900 break-all'
                }
              >
                {row.value}
              </dd>
            </div>
          ))}
        </dl>

        <div className="mt-4 flex justify-end">
          <Button type="button" variant="secondary" size="sm" onClick={() => void handleCopy()}>
            {copied ? (
              <>
                <Check className="h-4 w-4 text-[var(--color-ok)]" aria-hidden="true" />
                Copiado!
              </>
            ) : (
              <>
                <Copy className="h-4 w-4" aria-hidden="true" />
                Copiar credenciais
              </>
            )}
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
