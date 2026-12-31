import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import {
  calculateQuoteTotals,
  formatCurrencyBRL,
  formatQuantity,
  type QuoteDetail,
} from '@orcamento/shared';

export function exportQuoteToPdf(quote: QuoteDetail): void {
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  const totals = calculateQuoteTotals(quote.items, quote.discountPercent);
  const pageWidth = doc.internal.pageSize.getWidth();

  // Cabeçalho
  doc.setFillColor(15, 23, 42); // slate-900
  doc.rect(0, 0, pageWidth, 32, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.text(quote.storeName || 'Loja de Materiais', 14, 14);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.text(`ORÇAMENTO #${quote.code}`, 14, 22);

  const createdDate = new Date(quote.createdAt).toLocaleDateString('pt-BR');
  doc.text(`Data: ${createdDate}`, pageWidth - 14, 14, { align: 'right' });
  doc.text(`Validade: ${quote.validDays} dias`, pageWidth - 14, 22, { align: 'right' });

  // Dados do cliente
  doc.setTextColor(30, 41, 59);
  doc.setFontSize(10);
  let y = 42;

  doc.setFont('helvetica', 'bold');
  doc.text('Cliente:', 14, y);
  doc.setFont('helvetica', 'normal');
  doc.text(quote.customerName, 32, y);

  if (quote.customerPhone) {
    doc.setFont('helvetica', 'bold');
    doc.text('Contato:', 115, y);
    doc.setFont('helvetica', 'normal');
    doc.text(quote.customerPhone, 134, y);
  }

  if (quote.assignedTo) {
    y += 6;
    doc.setFont('helvetica', 'bold');
    doc.text('Atendente:', 14, y);
    doc.setFont('helvetica', 'normal');
    doc.text(quote.assignedTo, 36, y);
  }

  const availableItems = quote.items.filter((i) => i.available);
  const unavailableItems = quote.items.filter((i) => !i.available);

  // Tabela principal de itens
  const tableRows = availableItems.map((item, idx) => {
    const descParts = [item.description];
    if (item.brand) descParts.push(`Marca: ${item.brand}`);
    if (item.notes) descParts.push(`Obs: ${item.notes}`);

    const unitPriceStr =
      item.unitPrice !== null ? formatCurrencyBRL(item.unitPrice) : 'A consultar';
    const subtotalStr =
      item.unitPrice !== null
        ? formatCurrencyBRL(item.quantity * item.unitPrice)
        : '—';

    return [
      String(idx + 1),
      descParts.join('\n'),
      `${formatQuantity(item.quantity)} ${item.unit}`,
      unitPriceStr,
      subtotalStr,
    ];
  });

  autoTable(doc, {
    startY: y + 8,
    head: [['#', 'Material / Descrição', 'Qtd', 'Unitário', 'Subtotal']],
    body: tableRows,
    theme: 'striped',
    headStyles: {
      fillColor: [37, 99, 235], // blue-600
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: 9,
    },
    bodyStyles: {
      fontSize: 9,
      textColor: [30, 41, 59],
    },
    columnStyles: {
      0: { cellWidth: 10, halign: 'center' },
      1: { cellWidth: 'auto' },
      2: { cellWidth: 24, halign: 'center' },
      3: { cellWidth: 28, halign: 'right' },
      4: { cellWidth: 30, halign: 'right', fontStyle: 'bold' },
    },
    margin: { left: 14, right: 14 },
  });

  let finalY = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? y + 30;
  finalY += 8;

  // Bloco de totais
  const boxX = pageWidth - 84;
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(226, 232, 240);
  const boxHeight = quote.discountPercent > 0 ? 28 : 20;
  doc.roundedRect(boxX, finalY, 70, boxHeight, 2, 2, 'FD');

  doc.setFontSize(9.5);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(71, 85, 105);
  doc.text('Subtotal:', boxX + 4, finalY + 7);
  doc.text(formatCurrencyBRL(totals.subtotal), pageWidth - 18, finalY + 7, { align: 'right' });

  let totalLineY = finalY + 15;
  if (quote.discountPercent > 0) {
    doc.text(`Desconto (${quote.discountPercent}%):`, boxX + 4, finalY + 14);
    doc.setTextColor(22, 163, 74);
    doc.text(
      `-${formatCurrencyBRL(totals.discountValue)}`,
      pageWidth - 18,
      finalY + 14,
      { align: 'right' },
    );
    totalLineY = finalY + 23;
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(15, 23, 42);
  doc.text('TOTAL:', boxX + 4, totalLineY);
  doc.text(formatCurrencyBRL(totals.total), pageWidth - 18, totalLineY, { align: 'right' });

  finalY += boxHeight + 10;

  // Itens indisponíveis
  if (unavailableItems.length > 0) {
    if (finalY > 255) {
      doc.addPage();
      finalY = 20;
    }
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(180, 83, 9);
    doc.text('Itens indisponíveis no momento:', 14, finalY);
    finalY += 5;

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(71, 85, 105);
    for (const item of unavailableItems) {
      doc.text(
        `• ${item.description} (${formatQuantity(item.quantity)} ${item.unit})`,
        16,
        finalY,
      );
      finalY += 5;
    }
    finalY += 4;
  }

  // Observações gerais
  if (quote.notes) {
    if (finalY > 260) {
      doc.addPage();
      finalY = 20;
    }
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(30, 41, 59);
    doc.text('Observações:', 14, finalY);
    finalY += 5;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(71, 85, 105);
    const wrapped = doc.splitTextToSize(quote.notes, pageWidth - 28);
    doc.text(wrapped, 14, finalY);
  }

  const safeCustomer = quote.customerName
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9]+/g, '_')
    .slice(0, 30);

  doc.save(`Orcamento_${quote.code}_${safeCustomer}.pdf`);
}
