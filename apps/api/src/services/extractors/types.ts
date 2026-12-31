import type { ExtractedItem, ExtractorProviderInfo } from '@orcamento/shared';

/** Tokens cobrados em uma chamada de IA (saída inclui o raciocínio do modelo) */
export interface TokenUsage {
  provider: string;
  model: string;
  inputTokens: number;
  outputTokens: number;
}

export interface ExtractionInput {
  buffer: Buffer;
  filePath: string;
  fileName: string;
  mimeType: string;
  /** Chamar assim que a API responder, antes de interpretar a resposta: ela é cobrada mesmo se vier inválida */
  onUsage?: (usage: TokenUsage) => void;
}

export interface MaterialExtractorProvider {
  /** Identificador único usado no .env (EXTRACTION_PROVIDER) e na API */
  readonly id: string;
  /** Nome amigável exibido na interface */
  readonly label: string;
  /** Descrição curta exibida na interface */
  readonly description: string;
  /** Indica se suporta imagens (PNG/JPG/WEBP) */
  readonly supportsImages: boolean;
  /** Indica se suporta PDFs */
  readonly supportsPdf: boolean;
  /** Retorna true se as credenciais/configurações necessárias estiverem presentes no ambiente */
  isConfigured(): boolean;
  /** Executa a extração e retorna os itens normalizados */
  extract(input: ExtractionInput): Promise<ExtractedItem[]>;
}

export interface ExtractionResult {
  items: ExtractedItem[];
  method: string;
  providerLabel: string;
  warning: string | null;
}

export function toProviderInfo(provider: MaterialExtractorProvider): ExtractorProviderInfo {
  return {
    id: provider.id,
    label: provider.label,
    description: provider.description,
    configured: provider.isConfigured(),
    supportsImages: provider.supportsImages,
    supportsPdf: provider.supportsPdf,
  };
}
