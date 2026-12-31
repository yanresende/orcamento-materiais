import { jsPDF } from 'jspdf';
import {
  calculateQuoteTotals,
  formatCurrencyBRL,
  formatQuantity,
  type QuoteDetail,
} from '@orcamento/shared';
// Embutida no bundle para o PDF ser gerado na hora: o compartilhamento do celular
// só abre se vier logo após o toque, sem esperar a rede.
import logoUrl from '../assets/logo-pdf.jpg?inline';

type Rgb = [number, number, number];

// Página na proporção de uma tela de celular: em A4 o texto fica minúsculo no WhatsApp.
const PAGE_WIDTH = 105;
const PAGE_HEIGHT = 187;
const MARGIN = 8;
const RIGHT = PAGE_WIDTH - MARGIN;
const CONTENT_WIDTH = PAGE_WIDTH - MARGIN * 2;
const CONTENT_BOTTOM = PAGE_HEIGHT - 13;

const BLUE: Rgb = [12, 42, 140]; // mesma cor de fundo de logo-pdf.jpg
const GOLD: Rgb = [250, 190, 20];
const WHITE: Rgb = [255, 255, 255];
const INK: Rgb = [20, 28, 50];
const MUTED: Rgb = [88, 98, 120];
const LINE: Rgb = [222, 227, 238];
const AMBER: Rgb = [160, 75, 5];

/** A fonte padrão do PDF só tem caracteres latinos; os demais (emojis etc.) sairiam como lixo. */
function clean(text: string): string {
  return text
    .normalize('NFC')
    .replace(/[\u2033\u201c\u201d]/g, '"')
    .replace(/[\u2032\u2018\u2019]/g, "'")
    .replace(/[\u2010-\u2015\u2212]/g, '-')
    .replace(/[\u00a0\u202f]/g, ' ')
    .replace(/[^\n\x20-\x7e\u00a1-\u00ff\u2022]/g, '')
    .trim();
}

function money(value: number): string {
  return clean(formatCurrencyBRL(value));
}

export function buildQuotePdf(quote: QuoteDetail): File {
  const doc = new jsPDF({ unit: 'mm', format: [PAGE_WIDTH, PAGE_HEIGHT], compress: true });
  const totals = calculateQuoteTotals(quote.items, quote.discountPercent);
  const availableItems = quote.items.filter((i) => i.available);
  const unavailableItems = quote.items.filter((i) => !i.available);
  let y = 0;

  function style(size: number, color: Rgb, bold = false): void {
    doc.setFont('helvetica', bold ? 'bold' : 'normal');
    doc.setFontSize(size);
    doc.setTextColor(...color);
  }

  function lineHeight(size: number): number {
    return size * 0.3528 * 1.25;
  }

  function wrap(text: string, width: number, size: number, bold = false): string[] {
    style(size, INK, bold);
    return doc.splitTextToSize(clean(text), width) as string[];
  }

  function newPage(): void {
    doc.addPage([PAGE_WIDTH, PAGE_HEIGHT]);
    doc.setFillColor(...BLUE);
    doc.rect(0, 0, PAGE_WIDTH, 10, 'F');
    doc.setFillColor(...GOLD);
    doc.rect(0, 10, PAGE_WIDTH, 0.8, 'F');
    style(9, WHITE, true);
    doc.text(`Orçamento ${quote.code}`, MARGIN, 6.4);
    y = 17;
  }

  function ensureSpace(height: number): void {
    if (y + height > CONTENT_BOTTOM) newPage();
  }

  /** Escreve linha a linha para textos longos poderem continuar na página seguinte. */
  function writeLines(lines: string[], size: number, color: Rgb, bold = false): void {
    for (const line of lines) {
      ensureSpace(lineHeight(size));
      style(size, color, bold);
      doc.text(line, MARGIN, y);
      y += lineHeight(size);
    }
  }

  function sectionTitle(text: string, color: Rgb, spaceAfter: number): void {
    ensureSpace(spaceAfter + 5);
    style(11, color, true);
    doc.text(text, MARGIN, y);
    y += 5.5;
  }

  // Cabeçalho com a logo
  doc.setFillColor(...BLUE);
  doc.rect(0, 0, PAGE_WIDTH, 44, 'F');
  doc.setFillColor(...GOLD);
  doc.rect(0, 44, PAGE_WIDTH, 1.2, 'F');
  doc.addImage(logoUrl, 'JPEG', MARGIN, 5, 36.3, 34);
  style(17, WHITE, true);
  doc.text('Orçamento', RIGHT, 16, { align: 'right' });
  style(10, GOLD, true);
  doc.text(quote.code, RIGHT, 22.5, { align: 'right' });
  style(9, WHITE);
  doc.text(new Date(quote.createdAt).toLocaleDateString('pt-BR'), RIGHT, 31, { align: 'right' });
  doc.text(
    `Válido por ${quote.validDays} ${quote.validDays === 1 ? 'dia' : 'dias'}`,
    RIGHT,
    36,
    { align: 'right' },
  );

  // Cliente
  y = 54;
  writeLines(wrap(quote.customerName, CONTENT_WIDTH, 14, true), 14, INK, true);
  const contact = [
    quote.customerPhone,
    quote.assignedTo ? `Atendente: ${quote.assignedTo}` : null,
  ].filter((part): part is string => Boolean(part));
  for (const part of contact) writeLines(wrap(part, CONTENT_WIDTH, 9.5), 9.5, MUTED);
  y += 5;

  // Itens
  sectionTitle(
    availableItems.length === 1 ? '1 item' : `${availableItems.length} itens`,
    BLUE,
    18,
  );
  y -= 2;

  for (const item of availableItems) {
    const description = wrap(item.description, CONTENT_WIDTH, 10.5, true);
    const details = [item.brand ? `Marca: ${item.brand}` : null, item.notes]
      .filter((part): part is string => Boolean(part))
      .flatMap((part) => wrap(part, CONTENT_WIDTH, 9));
    const height =
      5 + description.length * lineHeight(10.5) + details.length * lineHeight(9) + 6;
    // Um item nunca é dividido entre páginas, a não ser que não caiba em uma inteira
    if (height < CONTENT_BOTTOM - 17) ensureSpace(height);

    doc.setDrawColor(...LINE);
    doc.setLineWidth(0.25);
    doc.line(MARGIN, y, RIGHT, y);
    y += 5.2;
    writeLines(description, 10.5, INK, true);
    writeLines(details, 9, MUTED);

    y += 0.6;
    const quantity = clean(`${formatQuantity(item.quantity)} ${item.unit}`);
    const priced = item.unitPrice !== null;
    style(10, MUTED);
    doc.text(priced ? `${quantity} x ${money(item.unitPrice ?? 0)}` : quantity, MARGIN, y);
    style(11, priced ? BLUE : AMBER, true);
    doc.text(
      priced ? money(item.quantity * (item.unitPrice ?? 0)) : 'A consultar',
      RIGHT,
      y,
      { align: 'right' },
    );
    y += 4;
  }

  // Total
  const hasDiscount = quote.discountPercent > 0;
  const hasUnpriced = totals.pricedItems < availableItems.length;
  const boxHeight = 17 + (hasDiscount ? 13 : 0);
  y += 2;
  ensureSpace(boxHeight + (hasUnpriced ? 7 : 0));
  doc.setFillColor(...BLUE);
  doc.roundedRect(MARGIN, y, CONTENT_WIDTH, boxHeight, 2.5, 2.5, 'F');
  let boxY = y;
  if (hasDiscount) {
    style(10, WHITE);
    doc.text('Subtotal', MARGIN + 5, boxY + 7.5);
    doc.text(money(totals.subtotal), RIGHT - 5, boxY + 7.5, { align: 'right' });
    doc.text(`Desconto (${formatQuantity(quote.discountPercent)}%)`, MARGIN + 5, boxY + 13.5);
    doc.text(`- ${money(totals.discountValue)}`, RIGHT - 5, boxY + 13.5, { align: 'right' });
    boxY += 13;
  }
  style(12, WHITE, true);
  doc.text('Total', MARGIN + 5, boxY + 10.7);
  style(19, GOLD, true);
  doc.text(money(totals.total), RIGHT - 5, boxY + 11.2, { align: 'right' });
  y += boxHeight + 5;
  if (hasUnpriced) {
    writeLines(['O total não inclui os itens a consultar.'], 9, AMBER);
  }
  y += 4;

  if (unavailableItems.length > 0) {
    sectionTitle('Sem estoque no momento', AMBER, 6);
    for (const item of unavailableItems) {
      const label = `${item.description} (${formatQuantity(item.quantity)} ${item.unit})`;
      writeLines(wrap(label, CONTENT_WIDTH, 10), 10, MUTED);
      y += 0.8;
    }
    y += 4;
  }

  if (quote.notes) {
    sectionTitle('Observações', BLUE, 6);
    writeLines(wrap(quote.notes, CONTENT_WIDTH, 10), 10, INK);
  }

  // Rodapé
  const pageCount = doc.getNumberOfPages();
  for (let page = 1; page <= pageCount; page += 1) {
    doc.setPage(page);
    style(8.5, MUTED);
    doc.text(clean(quote.storeName), MARGIN, PAGE_HEIGHT - 6);
    if (pageCount > 1) {
      doc.text(`${page} de ${pageCount}`, RIGHT, PAGE_HEIGHT - 6, { align: 'right' });
    }
  }
  doc.setProperties({ title: `Orçamento ${quote.code}`, author: quote.storeName });

  const safeCustomer = quote.customerName
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9]+/g, '_')
    .slice(0, 30);
  return new File([doc.output('blob')], `Orcamento_${quote.code}_${safeCustomer}.pdf`, {
    type: 'application/pdf',
  });
}

export function downloadQuotePdf(quote: QuoteDetail): void {
  const file = buildQuotePdf(quote);
  const url = URL.createObjectURL(file);
  const link = document.createElement('a');
  link.href = url;
  link.download = file.name;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

/** Abre a tela de compartilhar do celular (WhatsApp etc.). Onde não houver, baixa o arquivo. */
export async function shareQuotePdf(quote: QuoteDetail): Promise<void> {
  const file = buildQuotePdf(quote);
  if (!navigator.canShare?.({ files: [file] })) {
    downloadQuotePdf(quote);
    return;
  }
  try {
    await navigator.share({ files: [file] });
  } catch (err) {
    // AbortError: a pessoa fechou a tela de compartilhar sem escolher ninguém
    if (err instanceof DOMException && err.name === 'AbortError') return;
    downloadQuotePdf(quote);
  }
}
