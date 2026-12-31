export function parseLocalizedNumber(raw: string): number | null {
  const trimmed = raw.trim();
  // Teclados de celular às vezes só têm ponto: "12.50" é 12,50, mas "1.500" continua sendo 1500
  const dotIsDecimal = /^\d*\.(\d{1,2}|\d{4,})$/.test(trimmed);
  const cleaned = dotIsDecimal ? trimmed : trimmed.replace(/\./g, '').replace(',', '.');
  if (!cleaned) return null;
  const num = Number(cleaned);
  return Number.isFinite(num) && num >= 0 ? num : null;
}

export function formatInputPrice(value: number | null): string {
  if (value === null || value === undefined) return '';
  return value.toFixed(2).replace('.', ',');
}
