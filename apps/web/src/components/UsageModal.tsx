import { useEffect, useState } from 'react';
import { Loader2, X } from 'lucide-react';
import {
  formatCurrencyBRL,
  type AiUsageGroup,
  type AiUsageReport,
  type AiUsageTotals,
} from '@orcamento/shared';
import { api } from '../api/client';

interface UsageModalProps {
  open: boolean;
  onClose: () => void;
}

function formatMonth(month: string): string {
  const [year, monthNumber] = month.split('-').map(Number);
  const label = new Date(year, monthNumber - 1, 1).toLocaleDateString('pt-BR', {
    month: 'long',
    year: 'numeric',
  });
  return label.charAt(0).toUpperCase() + label.slice(1);
}

function formatUsd(value: number): string {
  // Uma leitura costuma custar menos de 1 centavo, por isso até 4 casas
  return `US$ ${value.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 4 })}`;
}

function formatTokens(value: number): string {
  return value.toLocaleString('pt-BR');
}

export function UsageModal({ open, onClose }: UsageModalProps) {
  const [report, setReport] = useState<AiUsageReport | null>(null);
  const [selectedMonth, setSelectedMonth] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setReport(null);
    setError(null);
    api
      .getUsage()
      .then((data) => {
        if (!cancelled) setReport(data);
      })
      .catch((err: unknown) => {
        if (!cancelled) setError(err instanceof Error ? err.message : 'Erro ao carregar os gastos.');
      });
    return () => {
      cancelled = true;
    };
  }, [open]);

  if (!open) return null;

  const month = report?.months.find((m) => m.month === selectedMonth) ?? report?.months[0];
  const rate = report?.usdBrlRate ?? null;

  function formatCost(totals: AiUsageTotals): string {
    if (totals.unpricedCalls === totals.calls) return 'Sem preço';
    return rate ? formatCurrencyBRL(totals.costUsd * rate) : formatUsd(totals.costUsd);
  }

  function renderTable(title: string, groups: AiUsageGroup[]) {
    return (
      <div>
        <h3 className="mb-1.5 text-xs font-semibold text-slate-700">{title}</h3>
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-slate-200 text-left text-xs text-slate-500">
              <th className="py-1.5 font-medium">Nome</th>
              <th className="py-1.5 text-right font-medium">Leituras</th>
              <th className="py-1.5 text-right font-medium">Tokens</th>
              <th className="py-1.5 text-right font-medium">Custo</th>
            </tr>
          </thead>
          <tbody>
            {groups.map((group) => (
              <tr key={group.label} className="border-b border-slate-100 text-slate-700">
                <td className="py-1.5 pr-2 break-words">{group.label}</td>
                <td className="py-1.5 text-right tabular-nums">{group.calls}</td>
                <td className="py-1.5 text-right tabular-nums">
                  {formatTokens(group.inputTokens + group.outputTokens)}
                </td>
                <td className="py-1.5 text-right font-medium tabular-nums">{formatCost(group)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="usage-title"
        className="flex max-h-full w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl"
      >
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <h2 id="usage-title" className="text-lg font-semibold text-slate-900">
            Gastos com IA
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="space-y-5 overflow-y-auto px-6 py-4">
          {error ? (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
              {error}
            </div>
          ) : !report ? (
            <Loader2 className="mx-auto my-8 h-6 w-6 animate-spin text-slate-400" />
          ) : !month ? (
            <p className="py-8 text-center text-sm text-slate-500">
              Nenhuma leitura com IA registrada ainda. O gasto aparece aqui após o próximo envio de
              PDF ou foto.
            </p>
          ) : (
            <>
              <select
                value={month.month}
                onChange={(e) => setSelectedMonth(e.target.value)}
                aria-label="Mês"
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700 focus:border-blue-500 focus:outline-none"
              >
                {report.months.map((m) => (
                  <option key={m.month} value={m.month}>
                    {formatMonth(m.month)}
                  </option>
                ))}
              </select>

              <div>
                <p className="text-3xl font-bold text-slate-900 tabular-nums">{formatCost(month)}</p>
                <p className="mt-1 text-sm text-slate-500">
                  {rate &&
                    `${formatUsd(month.costUsd)} com dólar a ${formatCurrencyBRL(rate)}. `}
                  {month.calls} {month.calls === 1 ? 'leitura' : 'leituras'},{' '}
                  {formatTokens(month.inputTokens)} tokens de entrada e{' '}
                  {formatTokens(month.outputTokens)} de saída.
                </p>
              </div>

              {month.unpricedCalls > 0 && (
                <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">
                  {month.unpricedCalls} de {month.calls} leituras usaram um modelo sem preço
                  cadastrado e não entraram no total. Defina AI_PRICES para as próximas.
                </div>
              )}

              {renderTable('Por funcionário', month.byAttendant)}
              {renderTable('Por modelo de IA', month.byModel)}

              <p className="text-xs text-slate-500">
                Estimativa pelo preço de tabela, sem impostos. O valor oficial é o da fatura do Google
                ou da Anthropic.
              </p>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
