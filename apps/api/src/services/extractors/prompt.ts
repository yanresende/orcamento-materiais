import type { ExtractedItem } from '@orcamento/shared';

export const EXTRACTION_PROMPT = `Você é um assistente especializado em ler listas de materiais enviadas por clientes de lojas (construção, elétrica, hidráulica, papelaria, informática, manutenção, etc.).

Analise o documento/imagem/texto enviado e extraia TODOS os itens/materiais solicitados pelo cliente.

Regras:
1. Retorne SOMENTE um JSON válido no formato {"items": [...]}.
2. Para cada item, informe:
   - description: descrição clara e completa do material (incluindo medidas, bitola, cor, modelo ou marca se mencionados pelo cliente).
   - quantity: quantidade numérica (se não estiver informada, use 1).
   - unit: unidade de medida abreviada em português (ex: "un", "m", "m²", "kg", "cx", "pct", "sc", "l", "rl", "pç", "barra"). Se não informada, use "un".
   - notes: observação adicional relevante do cliente para aquele item, ou null.
3. Ignore cabeçalhos, dados de contato, endereços, saudações, assinaturas ou totais vazios.
4. Preserve a ordem em que os itens aparecem na lista.
5. Se não encontrar nenhum material, retorne {"items": []}.`;

export const EXTRACTION_JSON_SCHEMA = {
  type: 'object',
  properties: {
    items: {
      type: 'array',
      description: 'Lista de materiais extraídos do documento',
      items: {
        type: 'object',
        properties: {
          description: {
            type: 'string',
            description: 'Descrição completa do material',
          },
          quantity: {
            type: 'number',
            description: 'Quantidade solicitada',
          },
          unit: {
            type: 'string',
            description: 'Unidade de medida (ex: un, m, kg, cx, sc, l, pç)',
          },
          notes: {
            type: ['string', 'null'],
            description: 'Observação específica do item, se houver',
          },
        },
        required: ['description', 'quantity', 'unit'],
      },
    },
  },
  required: ['items'],
};

/**
 * Normaliza e valida qualquer array de itens retornado por uma API externa ou IA.
 */
export function normalizeExtractedItems(rawItems: unknown): ExtractedItem[] {
  if (!Array.isArray(rawItems)) return [];

  return rawItems
    .filter(
      (item): item is Record<string, unknown> =>
        Boolean(item) &&
        typeof item === 'object' &&
        typeof (item as Record<string, unknown>).description === 'string' &&
        ((item as Record<string, unknown>).description as string).trim().length > 0,
    )
    .map((item) => {
      const rawQty = item.quantity;
      const numericQty =
        typeof rawQty === 'number'
          ? rawQty
          : typeof rawQty === 'string'
            ? Number.parseFloat(rawQty.replace(',', '.'))
            : 1;

      const unit =
        typeof item.unit === 'string' && item.unit.trim() ? item.unit.trim() : 'un';
      const notes =
        typeof item.notes === 'string' && item.notes.trim() ? item.notes.trim() : null;

      return {
        description: (item.description as string).trim(),
        quantity: Number.isFinite(numericQty) && numericQty > 0 ? numericQty : 1,
        unit,
        notes,
      };
    });
}

/**
 * Extrai JSON de respostas de LLMs mesmo quando vierem envoltas em blocos ```json ... ```.
 */
export function parseItemsFromJsonText(rawText: string): ExtractedItem[] {
  const trimmed = rawText.trim();
  if (!trimmed) return [];

  const fencedMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fencedMatch ? fencedMatch[1].trim() : trimmed;

  const parsed = JSON.parse(candidate) as { items?: unknown } | unknown[];
  if (Array.isArray(parsed)) {
    return normalizeExtractedItems(parsed);
  }
  return normalizeExtractedItems(parsed?.items);
}
