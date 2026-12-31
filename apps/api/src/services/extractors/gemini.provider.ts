import { GoogleGenAI } from '@google/genai';
import type { ExtractedItem } from '@orcamento/shared';
import {
  EXTRACTION_JSON_SCHEMA,
  EXTRACTION_PROMPT,
  parseItemsFromJsonText,
} from './prompt.js';
import type { ExtractionInput, MaterialExtractorProvider } from './types.js';

export class GeminiExtractorProvider implements MaterialExtractorProvider {
  readonly id = 'gemini';
  readonly label = 'Google Gemini';
  readonly description = 'Lê PDFs (digitais ou escaneados) e fotos via Google Gemini API.';
  readonly supportsImages = true;
  readonly supportsPdf = true;

  isConfigured(): boolean {
    return Boolean(process.env.GEMINI_API_KEY?.trim());
  }

  async extract(input: ExtractionInput): Promise<ExtractedItem[]> {
    const apiKey = process.env.GEMINI_API_KEY?.trim();
    if (!apiKey) {
      throw new Error('GEMINI_API_KEY não configurada.');
    }

    const ai = new GoogleGenAI({ apiKey });
    const model = process.env.GEMINI_MODEL?.trim() || 'gemini-helium';
    const base64Data = input.buffer.toString('base64');

    const isImage = input.mimeType.startsWith('image/');
    const mediaPart = isImage
      ? {
          type: 'image' as const,
          data: base64Data,
          mime_type: input.mimeType,
        }
      : {
          type: 'document' as const,
          data: base64Data,
          mime_type: input.mimeType,
        };

    const interaction = await ai.interactions.create({
      model,
      input: [
        { type: 'text', text: EXTRACTION_PROMPT },
        mediaPart,
      ],
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: EXTRACTION_JSON_SCHEMA,
      },
    });

    const usage = interaction.usage;
    if (usage) {
      const inputTokens = usage.total_input_tokens ?? 0;
      input.onUsage?.({
        provider: this.id,
        model,
        inputTokens,
        // O raciocínio vem separado da resposta, mas é cobrado como saída
        outputTokens: (usage.total_output_tokens ?? 0) + (usage.total_thought_tokens ?? 0),
      });
    }

    return parseItemsFromJsonText(interaction.output_text || '');
  }
}
