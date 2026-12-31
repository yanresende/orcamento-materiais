import fs from 'node:fs/promises';
import type { ExtractorProviderInfo } from '@orcamento/shared';
import { AnthropicExtractorProvider } from './anthropic.provider.js';
import { GeminiExtractorProvider } from './gemini.provider.js';
import { LocalPdfExtractorProvider } from './local-pdf.provider.js';
import { OpenAICompatExtractorProvider } from './openai-compat.provider.js';
import {
  toProviderInfo,
  type ExtractionResult,
  type MaterialExtractorProvider,
  type TokenUsage,
} from './types.js';
import { WebhookExtractorProvider } from './webhook.provider.js';

/**
 * Registro central de provedores de extração.
 * Para adicionar uma nova API no futuro, basta criar uma classe implementando
 * MaterialExtractorProvider e registrá-la aqui com registerExtractorProvider().
 */
const providers = new Map<string, MaterialExtractorProvider>();

export function registerExtractorProvider(provider: MaterialExtractorProvider): void {
  providers.set(provider.id, provider);
}

// Registra os provedores padrão (ordem define a prioridade do modo "auto")
registerExtractorProvider(new GeminiExtractorProvider());
registerExtractorProvider(new OpenAICompatExtractorProvider());
registerExtractorProvider(new AnthropicExtractorProvider());
registerExtractorProvider(new WebhookExtractorProvider());
registerExtractorProvider(new LocalPdfExtractorProvider());

export function listExtractorProviders(): ExtractorProviderInfo[] {
  return Array.from(providers.values()).map(toProviderInfo);
}

export function resolveDefaultProvider(): MaterialExtractorProvider {
  const requested = process.env.EXTRACTION_PROVIDER?.trim().toLowerCase();

  if (requested && requested !== 'auto') {
    const exact = providers.get(requested);
    if (exact && exact.isConfigured()) {
      return exact;
    }
  }

  for (const provider of providers.values()) {
    if (provider.isConfigured()) {
      return provider;
    }
  }

  return providers.get('local_pdf')!;
}

export async function extractMaterialsFromFile(params: {
  filePath: string;
  fileName: string;
  mimeType: string;
  providerId?: string | null;
  onUsage?: (usage: TokenUsage) => void;
}): Promise<ExtractionResult> {
  const buffer = await fs.readFile(params.filePath);
  const input = {
    buffer,
    filePath: params.filePath,
    fileName: params.fileName,
    mimeType: params.mimeType,
    onUsage: params.onUsage,
  };

  let primary: MaterialExtractorProvider | undefined;

  if (params.providerId && params.providerId !== 'auto') {
    const chosen = providers.get(params.providerId);
    if (chosen && chosen.isConfigured()) {
      primary = chosen;
    }
  }

  if (!primary) {
    primary = resolveDefaultProvider();
  }

  const isImage = params.mimeType.startsWith('image/');
  if (isImage && !primary.supportsImages) {
    return {
      items: [],
      method: 'manual',
      providerLabel: primary.label,
      warning: `O provedor ativo (${primary.label}) não suporta imagens/fotos. Configure uma API de IA (Gemini, OpenAI, Anthropic ou Webhook) no .env ou adicione os itens manualmente olhando o arquivo original ao lado.`,
    };
  }

  try {
    const items = await primary.extract(input);
    let warning: string | null = null;

    if (items.length === 0) {
      warning =
        primary.id === 'local_pdf'
          ? 'Nenhum texto selecionável foi encontrado neste PDF (pode ser escaneado/imagem). Configure uma API de IA no .env ou adicione os itens manualmente.'
          : `O provedor ${primary.label} não encontrou itens automaticamente neste arquivo. Você pode adicioná-los manualmente.`;
    } else if (primary.id === 'local_pdf') {
      warning =
        'Itens extraídos pelo modo local (sem API de IA configurada). Revise os itens ou configure Gemini, OpenAI, Anthropic ou Webhook no .env para maior precisão.';
    }

    return {
      items,
      method: primary.id,
      providerLabel: primary.label,
      warning,
    };
  } catch (err) {
    console.error(`[extractors] Falha no provedor "${primary.id}":`, err);

    const allowLocalFallback = process.env.EXTRACTION_FALLBACK_LOCAL !== 'false';
    const localProvider = providers.get('local_pdf');

    if (
      allowLocalFallback &&
      primary.id !== 'local_pdf' &&
      localProvider &&
      params.mimeType === 'application/pdf'
    ) {
      try {
        const fallbackItems = await localProvider.extract(input);
        return {
          items: fallbackItems,
          method: localProvider.id,
          providerLabel: localProvider.label,
          warning: `Falha ao chamar ${primary.label}; usamos o extrator local de PDF como fallback. Revise os itens extraídos.`,
        };
      } catch (fallbackErr) {
        console.error('[extractors] Fallback local também falhou:', fallbackErr);
      }
    }

    return {
      items: [],
      method: 'manual',
      providerLabel: primary.label,
      warning: `Falha ao extrair via ${primary.label} (${err instanceof Error ? err.message : 'erro desconhecido'}). Você pode abrir o arquivo original ao lado e lançar os itens manualmente.`,
    };
  }
}
