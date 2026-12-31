import crypto from 'node:crypto';
import type { AiUsageMonth, AiUsageReport, AiUsageTotals } from '@orcamento/shared';
import { db } from './db.js';
import type { TokenUsage } from './services/extractors/types.js';

// Sem FOREIGN KEY para quotes de propósito: excluir um orçamento não apaga o gasto que ele gerou.
db.exec(`
  CREATE TABLE IF NOT EXISTS ai_usage (
    id TEXT PRIMARY KEY,
    month TEXT NOT NULL,
    provider TEXT NOT NULL,
    model TEXT NOT NULL,
    assigned_to TEXT,
    input_tokens INTEGER NOT NULL,
    output_tokens INTEGER NOT NULL,
    cost_usd REAL,
    created_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_ai_usage_month ON ai_usage(month);
`);

interface ModelPrice {
  input: number;
  output: number;
}

/**
 * Preço em US$ por 1 milhão de tokens (consultado em 31/12/2026):
 * https://platform.claude.com/docs/en/about-claude/pricing
 * https://ai.google.dev/gemini-api/docs/pricing
 * Outros modelos ou preços novos: variável AI_PRICES, sem mexer no código.
 */
const DEFAULT_PRICES: Record<string, ModelPrice> = {
  'claude-sonnet-5-6': { input: 2, output: 10 },
  'claude-opus-5-6': { input: 4, output: 20 },
  'gemini-helium': { input: 1.5, output: 7.5 },
  'gemini-4-hydrogen': { input: 1.5, output: 7.5 },
  'gemini-4-neon': { input: 3, output: 15 },
  'gemini-4-carbon': { input: 4, output: 20 },
  'gemini-3.8-flash': { input: 1.5, output: 7.5 },
  'gemini-3.5-flash-lite': { input: 0.3, output: 2.5 },
};

/** Lê AI_PRICES no formato "modelo=entrada/saida,modelo2=entrada/saida" (US$ por 1M de tokens). */
function getModelPrice(model: string): ModelPrice | null {
  for (const entry of (process.env.AI_PRICES ?? '').split(',')) {
    const separator = entry.lastIndexOf('=');
    if (separator < 0 || entry.slice(0, separator).trim() !== model) continue;
    const [input, output] = entry.slice(separator + 1).split('/').map(Number.parseFloat);
    if (input >= 0 && output >= 0) return { input, output };
    console.warn(`[usage] AI_PRICES inválido para "${model}": ${entry.trim()}`);
  }
  return DEFAULT_PRICES[model] ?? null;
}

function getUsdBrlRate(): number | null {
  const rate = Number.parseFloat((process.env.USD_BRL_RATE ?? '').trim().replace(',', '.'));
  return rate > 0 ? rate : null;
}

function currentMonth(now: Date): string {
  return now
    .toLocaleDateString('sv-SE', { timeZone: process.env.TZ || 'America/Sao_Paulo' })
    .slice(0, 7);
}

/** Registra uma chamada de IA. O custo é gravado com o preço do dia e não muda depois. */
export function recordAiUsage(usage: TokenUsage, assignedTo: string | null): void {
  try {
    const price = getModelPrice(usage.model);
    const costUsd = price
      ? (usage.inputTokens * price.input + usage.outputTokens * price.output) / 1_000_000
      : null;
    const now = new Date();
    db.prepare(
      `INSERT INTO ai_usage (
        id, month, provider, model, assigned_to, input_tokens, output_tokens, cost_usd, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      crypto.randomUUID(),
      currentMonth(now),
      usage.provider,
      usage.model,
      assignedTo?.trim() || null,
      usage.inputTokens,
      usage.outputTokens,
      costUsd,
      now.toISOString(),
    );
  } catch (err) {
    // Uma falha no contador não pode derrubar a leitura da lista do cliente
    console.error('[usage] Falha ao registrar uso de IA:', err);
  }
}

interface UsageRow {
  month: string;
  model: string;
  assigned_to: string | null;
  input_tokens: number;
  output_tokens: number;
  cost_usd: number | null;
}

function emptyTotals(): AiUsageTotals {
  return { calls: 0, inputTokens: 0, outputTokens: 0, costUsd: 0, unpricedCalls: 0 };
}

function addRow(totals: AiUsageTotals, row: UsageRow): void {
  totals.calls += 1;
  totals.inputTokens += row.input_tokens;
  totals.outputTokens += row.output_tokens;
  totals.costUsd += row.cost_usd ?? 0;
  if (row.cost_usd === null) totals.unpricedCalls += 1;
}

type Group = AiUsageTotals & { label: string };

function addToGroup(groups: Map<string, Group>, label: string, row: UsageRow): void {
  const key = label.toLocaleLowerCase('pt-BR');
  const group = groups.get(key) ?? { label, ...emptyTotals() };
  addRow(group, row);
  groups.set(key, group);
}

function sortedGroups(groups: Map<string, Group>): Group[] {
  return [...groups.values()].sort((a, b) => b.costUsd - a.costUsd || b.calls - a.calls);
}

export function getAiUsageReport(): AiUsageReport {
  const rows = db
    .prepare('SELECT * FROM ai_usage ORDER BY month DESC, created_at ASC')
    .all() as unknown as UsageRow[];

  const byMonth = new Map<string, UsageRow[]>();
  for (const row of rows) {
    const list = byMonth.get(row.month);
    if (list) list.push(row);
    else byMonth.set(row.month, [row]);
  }

  const months: AiUsageMonth[] = [...byMonth].map(([month, monthRows]) => {
    const totals = emptyTotals();
    const models = new Map<string, Group>();
    const attendants = new Map<string, Group>();
    for (const row of monthRows) {
      addRow(totals, row);
      addToGroup(models, row.model, row);
      addToGroup(attendants, row.assigned_to ?? 'Sem funcionário informado', row);
    }
    return {
      month,
      ...totals,
      byModel: sortedGroups(models),
      byAttendant: sortedGroups(attendants),
    };
  });

  return { usdBrlRate: getUsdBrlRate(), months };
}
