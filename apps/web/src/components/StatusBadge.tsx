import type { QuoteStatus } from '@orcamento/shared';

const STATUS_CONFIG: Record<
  QuoteStatus,
  { label: string; className: string }
> = {
  pending: {
    label: 'Aguardando',
    className: 'bg-amber-100 text-amber-800 border-amber-200',
  },
  in_progress: {
    label: 'Precificando',
    className: 'bg-blue-100 text-blue-800 border-blue-200',
  },
  ready: {
    label: 'Pronto',
    className: 'bg-emerald-100 text-emerald-800 border-emerald-200',
  },
  sent: {
    label: 'Enviado',
    className: 'bg-slate-200 text-slate-700 border-slate-300',
  },
};

export function StatusBadge({ status }: { status: QuoteStatus }) {
  const cfg = STATUS_CONFIG[status] ?? STATUS_CONFIG.pending;
  return (
    <span
      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium ${cfg.className}`}
    >
      {cfg.label}
    </span>
  );
}
