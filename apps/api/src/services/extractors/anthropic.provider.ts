import type { ExtractedItem } from '@orcamento/shared';
import { EXTRACTION_PROMPT, parseItemsFromJsonText } from './prompt.js';
import type { ExtractionInput, MaterialExtractorProvider } from './types.js';

export class AnthropicExtractorProvider implements MaterialExtractorProvider {
  readonly id = 'anthropic';
  readonly label = 'Anthropic Claude';
  readonly description = 'Lê PDFs (nativo) e imagens via Anthropic Messages API.';
  readonly supportsImages = true;
  readonly supportsPdf = true;

  isConfigured(): boolean {
    return Boolean(process.env.ANTHROPIC_API_KEY?.trim());
  }

  async extract(input: ExtractionInput): Promise<ExtractedItem[]> {
    const apiKey = process.env.ANTHROPIC_API_KEY?.trim();
    if (!apiKey) {
      throw new Error('ANTHROPIC_API_KEY não configurada.');
    }

    const model = process.env.ANTHROPIC_MODEL?.trim() || 'claude-sonnet-5-6';
    const base64Data = input.buffer.toString('base64');
    const isImage = input.mimeType.startsWith('image/');

    const mediaBlock = isImage
      ? {
          type: 'image',
          source: {
            type: 'base64',
            media_type: input.mimeType,
            data: base64Data,
          },
        }
      : {
          type: 'document',
          source: {
            type: 'base64',
            media_type: input.mimeType,
            data: base64Data,
          },
        };

    const res = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': apiKey,
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify({
        model,
        // Inclui os tokens de raciocínio do modelo, por isso a folga para listas longas
        max_tokens: 16000,
        messages: [
          {
            role: 'user',
            content: [mediaBlock, { type: 'text', text: EXTRACTION_PROMPT }],
          },
        ],
      }),
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      throw new Error(`Erro na API Anthropic (${res.status}): ${errText.slice(0, 300)}`);
    }

    const data = (await res.json()) as {
      content?: Array<{ type: string; text?: string }>;
      stop_reason?: string;
      usage?: { input_tokens?: number; output_tokens?: number };
    };
    if (data.usage) {
      input.onUsage?.({
        provider: this.id,
        model,
        inputTokens: data.usage.input_tokens ?? 0,
        outputTokens: data.usage.output_tokens ?? 0,
      });
    }
    if (data.stop_reason === 'max_tokens') {
      throw new Error('A lista é longa demais e a resposta da Anthropic foi cortada.');
    }
    const text = (data.content || [])
      .filter((c) => c.type === 'text' && typeof c.text === 'string')
      .map((c) => c.text)
      .join('\n');

    return parseItemsFromJsonText(text);
  }
}
