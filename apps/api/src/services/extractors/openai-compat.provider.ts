import type { ExtractedItem } from '@orcamento/shared';
import { extractRawTextFromPdf } from './local-pdf.provider.js';
import { EXTRACTION_PROMPT, parseItemsFromJsonText } from './prompt.js';
import type { ExtractionInput, MaterialExtractorProvider } from './types.js';

/**
 * Funciona com OpenAI oficial e QUALQUER API compatível com o padrão OpenAI Chat Completions:
 * - OpenAI (https://api.openai.com/v1)
 * - OpenRouter (https://openrouter.ai/api/v1)
 * - Groq (https://api.groq.com/openai/v1)
 * - Ollama local (http://localhost:11434/v1)
 * - LM Studio, vLLM, DeepSeek, Together, etc.
 */
export class OpenAICompatExtractorProvider implements MaterialExtractorProvider {
  readonly id = 'openai';
  readonly label = 'OpenAI / API Compatível';
  readonly description =
    'Conecta na OpenAI, OpenRouter, Groq, Ollama ou qualquer endpoint compatível com /chat/completions.';
  readonly supportsImages = true;
  readonly supportsPdf = true;

  isConfigured(): boolean {
    const hasKey = Boolean(process.env.OPENAI_API_KEY?.trim());
    const baseUrl = process.env.OPENAI_BASE_URL?.trim();
    // A API oficial da OpenAI sempre exige chave; só outros endpoints podem dispensá-la
    const hasCustomBase = Boolean(baseUrl) && !baseUrl?.includes('api.openai.com');
    // Ollama/LM Studio local pode rodar sem chave real desde que OPENAI_BASE_URL e OPENAI_MODEL estejam definidos
    return hasKey || (hasCustomBase && Boolean(process.env.OPENAI_MODEL?.trim()));
  }

  async extract(input: ExtractionInput): Promise<ExtractedItem[]> {
    const apiKey = process.env.OPENAI_API_KEY?.trim() || 'not-required';
    const baseUrl = (process.env.OPENAI_BASE_URL?.trim() || 'https://api.openai.com/v1').replace(
      /\/+$/,
      '',
    );
    const model = process.env.OPENAI_MODEL?.trim() || 'gpt-4o-mini';
    const base64Data = input.buffer.toString('base64');

    const isImage = input.mimeType.startsWith('image/');
    let userContent: unknown;

    if (isImage) {
      userContent = [
        { type: 'text', text: EXTRACTION_PROMPT },
        {
          type: 'image_url',
          image_url: {
            url: `data:${input.mimeType};base64,${base64Data}`,
          },
        },
      ];
    } else if (input.mimeType === 'application/pdf') {
      // Tenta extrair texto do PDF para máxima compatibilidade com qualquer provedor OpenAI-compatível.
      // Se o PDF tiver texto, envia o texto; se for escaneado (sem texto), tenta enviar como file base64 (suportado pela OpenAI/OpenRouter).
      const pdfText = (await extractRawTextFromPdf(input.buffer)).trim();
      if (pdfText.length >= 15) {
        userContent = `${EXTRACTION_PROMPT}\n\nConteúdo extraído do PDF (${input.fileName}):\n\n${pdfText}`;
      } else {
        userContent = [
          { type: 'text', text: EXTRACTION_PROMPT },
          {
            type: 'file',
            file: {
              filename: input.fileName || 'lista.pdf',
              file_data: `data:application/pdf;base64,${base64Data}`,
            },
          },
        ];
      }
    } else {
      throw new Error(`Formato ${input.mimeType} não suportado pelo provedor OpenAI.`);
    }

    const res = await fetch(`${baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model,
        temperature: 0,
        response_format: { type: 'json_object' },
        messages: [{ role: 'user', content: userContent }],
      }),
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      throw new Error(`Erro na API OpenAI-compatível (${res.status}): ${errText.slice(0, 300)}`);
    }

    const data = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
      usage?: { prompt_tokens?: number; completion_tokens?: number };
    };
    if (data.usage) {
      input.onUsage?.({
        provider: this.id,
        model,
        inputTokens: data.usage.prompt_tokens ?? 0,
        outputTokens: data.usage.completion_tokens ?? 0,
      });
    }
    const content = data.choices?.[0]?.message?.content || '';
    return parseItemsFromJsonText(content);
  }
}
