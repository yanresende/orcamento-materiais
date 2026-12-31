import type { ExtractedItem } from '@orcamento/shared';
import type { ExtractionInput, MaterialExtractorProvider } from './types.js';

export async function extractRawTextFromPdf(buffer: Buffer): Promise<string> {
  const pdfParseModule = await import('pdf-parse/lib/pdf-parse.js');
  const pdfParse = (pdfParseModule.default ?? pdfParseModule) as (
    dataBuffer: Uint8Array,
  ) => Promise<{ text: string }>;

  // O pdf.js antigo do pdf-parse falha ("bad XRef entry") ao receber um Buffer no Node 24
  const result = await pdfParse(new Uint8Array(buffer));
  return result.text || '';
}

function parseLinesHeuristically(rawText: string): ExtractedItem[] {
  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.replace(/\s+/g, ' ').trim())
    .filter((l) => l.length >= 3);

  const ignorePatterns = [
    /^(lista de materiais|orçamento|orcamento|cotação|cotacao|cliente|telefone|data|endereço|endereco|obra|item\s+descri|qtd|quant|unid|total|página|pagina)/i,
    /^\d{2}\/\d{2}\/\d{2,4}$/,
    /^[-_=*•.]+$/,
  ];

  const unitRegex =
    '(un|und|unid|unidade|unidades|m|mt|mts|metro|metros|m2|m²|m3|m³|kg|quilo|quilos|g|l|lt|lts|litro|litros|cx|caixa|caixas|pct|pacote|pacotes|sc|saco|sacos|rl|rolo|rolos|pç|pc|pçs|pcs|peça|peças|barra|barras|galão|galao|lata|latas|par|pares|jg|jogo|kit|tubo|tubos|chapa|chapas)';

  const items: ExtractedItem[] = [];

  for (const line of lines) {
    if (ignorePatterns.some((re) => re.test(line))) continue;

    const cleaned = line.replace(/^(?:\d{1,3}[.)\-]\s*|[•\-*]\s*)/, '').trim();
    if (cleaned.length < 2) continue;

    const leadingMatch = cleaned.match(
      new RegExp(`^(\\d+(?:[.,]\\d+)?)\\s*(?:x\\s*|${unitRegex}\\b\\s*(?:de\\s+)?)?(.+)$`, 'i'),
    );

    if (leadingMatch && leadingMatch[3] && leadingMatch[3].trim().length >= 2) {
      const qty = Number.parseFloat(leadingMatch[1].replace(',', '.'));
      if (Number.isFinite(qty) && qty > 0) {
        items.push({
          description: leadingMatch[3].trim(),
          quantity: qty,
          unit: leadingMatch[2] ? leadingMatch[2].toLowerCase() : 'un',
          notes: null,
        });
        continue;
      }
    }

    const trailingMatch = cleaned.match(
      new RegExp(`^(.+?)\\s*[-–:|\\t\\s]{2,}\\s*(\\d+(?:[.,]\\d+)?)\\s*${unitRegex}?$`, 'i'),
    );

    if (trailingMatch && trailingMatch[1].trim().length >= 2) {
      const qty = Number.parseFloat(trailingMatch[2].replace(',', '.'));
      if (Number.isFinite(qty) && qty > 0) {
        items.push({
          description: trailingMatch[1].trim(),
          quantity: qty,
          unit: trailingMatch[3] ? trailingMatch[3].toLowerCase() : 'un',
          notes: null,
        });
        continue;
      }
    }

    items.push({
      description: cleaned,
      quantity: 1,
      unit: 'un',
      notes: null,
    });
  }

  return items;
}

export class LocalPdfExtractorProvider implements MaterialExtractorProvider {
  readonly id = 'local_pdf';
  readonly label = 'Extrator Local (PDF digital)';
  readonly description =
    'Lê texto de PDFs digitais localmente sem precisar de API externa (não lê fotos/escaneados).';
  readonly supportsImages = false;
  readonly supportsPdf = true;

  isConfigured(): boolean {
    return true;
  }

  async extract(input: ExtractionInput): Promise<ExtractedItem[]> {
    if (input.mimeType !== 'application/pdf') {
      return [];
    }
    const text = await extractRawTextFromPdf(input.buffer);
    return parseLinesHeuristically(text);
  }
}
