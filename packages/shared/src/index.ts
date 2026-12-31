import { z } from 'zod';

export const QuoteStatusSchema = z.enum([
  'pending',      // Aguardando precificação
  'in_progress',  // Em precificação
  'ready',        // Pronto para enviar
  'sent',         // Enviado ao cliente
]);

export type QuoteStatus = z.infer<typeof QuoteStatusSchema>;

export const ExtractionMethodSchema = z.string().min(1);
export type ExtractionMethod = z.infer<typeof ExtractionMethodSchema>;

export interface ExtractorProviderInfo {
  id: string;
  label: string;
  configured: boolean;
  supportsImages: boolean;
  supportsPdf: boolean;
  description: string;
}

export interface CatalogProduct {
  id: string;
  description: string;
  unit: string;
  brand: string | null;
  unitPrice: number;
  updatedAt: string;
}

export const UpdateCatalogProductInputSchema = z.object({
  unitPrice: z.number().positive(),
});

export interface AiUsageTotals {
  calls: number;
  inputTokens: number;
  outputTokens: number;
  /** Soma apenas das chamadas com preço conhecido */
  costUsd: number;
  /** Chamadas de modelos sem preço cadastrado, fora de costUsd */
  unpricedCalls: number;
}

export interface AiUsageGroup extends AiUsageTotals {
  label: string;
}

export interface AiUsageMonth extends AiUsageTotals {
  /** Formato AAAA-MM */
  month: string;
  byModel: AiUsageGroup[];
  byAttendant: AiUsageGroup[];
}

export interface AiUsageReport {
  usdBrlRate: number | null;
  months: AiUsageMonth[];
}

export const QuoteItemSchema = z.object({
  id: z.string(),
  quoteId: z.string(),
  position: z.number().int().min(0),
  description: z.string().min(1),
  quantity: z.number().min(0),
  unit: z.string().default('un'),
  brand: z.string().nullable().default(null),
  unitPrice: z.number().min(0).nullable().default(null),
  available: z.boolean().default(true),
  notes: z.string().nullable().default(null),
  /** Preenchido enquanto o preço automático não for conferido: data do preço na tabela */
  autoPriceDate: z.string().nullable().default(null),
  createdAt: z.string(),
  updatedAt: z.string(),
});

export type QuoteItem = z.infer<typeof QuoteItemSchema>;

export const QuoteSchema = z.object({
  id: z.string(),
  code: z.string(),
  customerName: z.string(),
  customerPhone: z.string().nullable().default(null),
  storeName: z.string().default('Loja de Materiais'),
  assignedTo: z.string().nullable().default(null),
  status: QuoteStatusSchema.default('pending'),
  sourceFileName: z.string().nullable().default(null),
  sourceFilePath: z.string().nullable().default(null),
  sourceMimeType: z.string().nullable().default(null),
  extractionMethod: ExtractionMethodSchema.default('manual'),
  extractionWarning: z.string().nullable().default(null),
  discountPercent: z.number().min(0).max(100).default(0),
  validDays: z.number().int().min(1).default(7),
  notes: z.string().nullable().default(null),
  createdAt: z.string(),
  updatedAt: z.string(),
});

export type Quote = z.infer<typeof QuoteSchema>;

export interface QuoteSummary extends Quote {
  totalItems: number;
  pricedItems: number;
  subtotal: number;
  total: number;
}

export interface QuoteDetail extends QuoteSummary {
  items: QuoteItem[];
}

export const CreateQuoteItemInputSchema = z.object({
  description: z.string().min(1, 'Descrição é obrigatória'),
  quantity: z.number().min(0).default(1),
  unit: z.string().default('un'),
  brand: z.string().nullable().optional(),
  unitPrice: z.number().min(0).nullable().optional(),
  available: z.boolean().optional().default(true),
  notes: z.string().nullable().optional(),
});

export type CreateQuoteItemInput = z.infer<typeof CreateQuoteItemInputSchema>;

export const UpdateQuoteItemInputSchema = CreateQuoteItemInputSchema.partial().extend({
  position: z.number().int().min(0).optional(),
  /** Marca o preço automático como conferido */
  confirmPrice: z.literal(true).optional(),
});

export type UpdateQuoteItemInput = z.infer<typeof UpdateQuoteItemInputSchema>;

export const UpdateQuoteInputSchema = z.object({
  customerName: z.string().min(1).optional(),
  customerPhone: z.string().nullable().optional(),
  storeName: z.string().min(1).optional(),
  assignedTo: z.string().nullable().optional(),
  status: QuoteStatusSchema.optional(),
  discountPercent: z.number().min(0).max(100).optional(),
  validDays: z.number().int().min(1).optional(),
  notes: z.string().nullable().optional(),
});

export type UpdateQuoteInput = z.infer<typeof UpdateQuoteInputSchema>;

export const ExtractedItemSchema = z.object({
  description: z.string(),
  quantity: z.number().default(1),
  unit: z.string().default('un'),
  notes: z.string().nullable().optional(),
});

export type ExtractedItem = z.infer<typeof ExtractedItemSchema>;

export function calculateQuoteTotals(
  items: Array<Pick<QuoteItem, 'quantity' | 'unitPrice' | 'available'>>,
  discountPercent = 0,
) {
  let subtotal = 0;
  let pricedItems = 0;

  for (const item of items) {
    if (!item.available) continue;
    if (item.unitPrice !== null && item.unitPrice !== undefined) {
      pricedItems += 1;
      subtotal += item.quantity * item.unitPrice;
    }
  }

  const clampedDiscount = Math.min(100, Math.max(0, discountPercent));
  const discountValue = subtotal * (clampedDiscount / 100);
  const total = Math.max(0, subtotal - discountValue);

  return {
    totalItems: items.length,
    pricedItems,
    subtotal,
    discountValue,
    total,
  };
}

export function formatCurrencyBRL(value: number): string {
  return new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  }).format(value);
}

export function formatQuantity(qty: number): string {
  if (Number.isInteger(qty)) return String(qty);
  return qty.toLocaleString('pt-BR', { maximumFractionDigits: 3 });
}

export function buildWhatsAppSummary(quote: QuoteDetail): string {
  const totals = calculateQuoteTotals(quote.items, quote.discountPercent);
  const lines: string[] = [];

  lines.push(`*${quote.storeName}*`);
  lines.push(`*Orçamento #${quote.code}*`);
  lines.push(`Cliente: ${quote.customerName}`);
  if (quote.assignedTo) {
    lines.push(`Atendente: ${quote.assignedTo}`);
  }
  lines.push('');
  lines.push('*Itens cotados:*');

  const availableItems = quote.items.filter((i) => i.available);
  const unavailableItems = quote.items.filter((i) => !i.available);

  availableItems.forEach((item, idx) => {
    const qtyLabel = `${formatQuantity(item.quantity)} ${item.unit}`;
    const brandPart = item.brand ? ` (${item.brand})` : '';
    if (item.unitPrice !== null) {
      const lineTotal = item.quantity * item.unitPrice;
      lines.push(
        `${idx + 1}. ${item.description}${brandPart} — ${qtyLabel} × ${formatCurrencyBRL(item.unitPrice)} = *${formatCurrencyBRL(lineTotal)}*`,
      );
    } else {
      lines.push(`${idx + 1}. ${item.description}${brandPart} — ${qtyLabel} — _A consultar_`);
    }
    if (item.notes) {
      lines.push(`   _${item.notes}_`);
    }
  });

  if (unavailableItems.length > 0) {
    lines.push('');
    lines.push('*Itens indisponíveis no momento:*');
    unavailableItems.forEach((item) => {
      lines.push(`• ${item.description} (${formatQuantity(item.quantity)} ${item.unit})`);
    });
  }

  lines.push('');
  lines.push(`Subtotal: ${formatCurrencyBRL(totals.subtotal)}`);
  if (quote.discountPercent > 0) {
    lines.push(
      `Desconto (${quote.discountPercent}%): -${formatCurrencyBRL(totals.discountValue)}`,
    );
  }
  lines.push(`*TOTAL: ${formatCurrencyBRL(totals.total)}*`);
  lines.push('');
  lines.push(`Validade do orçamento: ${quote.validDays} dias.`);
  if (quote.notes) {
    lines.push(`Obs.: ${quote.notes}`);
  }

  return lines.join('\n');
}
