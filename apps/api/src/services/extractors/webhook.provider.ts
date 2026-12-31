import type { ExtractedItem } from '@orcamento/shared';
import { extractRawTextFromPdf } from './local-pdf.provider.js';
import { normalizeExtractedItems } from './prompt.js';
import type { ExtractionInput, MaterialExtractorProvider } from './types.js';

/**
 * Provedor genérico via Webhook / HTTP POST.
 * Permite plugar QUALQUER API própria, n8n, Make, OCR customizado ou microserviço Python.
 *
 * Envia JSON POST para CUSTOM_EXTRACTOR_URL:
 *   { fileName, mimeType, dataBase64, extractedText }
 *
 * Espera resposta JSON:
 *   { items: [{ description, quantity, unit, notes? }] }
 *   (ou diretamente um array [{ description, quantity, unit, notes? }])
 */
export class WebhookExtractorProvider implements MaterialExtractorProvider {
  readonly id = 'webhook';
  readonly label = 'API Customizada (Webhook)';
  readonly description = 'Envia o arquivo para qualquer endpoint HTTP configurado em CUSTOM_EXTRACTOR_URL.';
  readonly supportsImages = true;
  readonly supportsPdf = true;

  isConfigured(): boolean {
    return Boolean(process.env.CUSTOM_EXTRACTOR_URL?.trim());
  }

  async extract(input: ExtractionInput): Promise<ExtractedItem[]> {
    const url = process.env.CUSTOM_EXTRACTOR_URL?.trim();
    if (!url) {
      throw new Error('CUSTOM_EXTRACTOR_URL não configurada.');
    }

    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };

    const token = process.env.CUSTOM_EXTRACTOR_TOKEN?.trim();
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }

    let extractedText: string | null = null;
    if (input.mimeType === 'application/pdf') {
      try {
        extractedText = await extractRawTextFromPdf(input.buffer);
      } catch {
        extractedText = null;
      }
    }

    const res = await fetch(url, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        fileName: input.fileName,
        mimeType: input.mimeType,
        dataBase64: input.buffer.toString('base64'),
        extractedText,
      }),
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      throw new Error(`Erro no Webhook extrator (${res.status}): ${errText.slice(0, 300)}`);
    }

    const payload = (await res.json()) as { items?: unknown } | unknown[];
    if (Array.isArray(payload)) {
      return normalizeExtractedItems(payload);
    }
    return normalizeExtractedItems(payload?.items);
  }
}
