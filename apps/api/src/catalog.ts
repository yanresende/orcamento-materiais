import crypto from 'node:crypto';
import type { CatalogProduct, QuoteItem } from '@orcamento/shared';
import { db } from './db.js';

db.exec(`
  CREATE TABLE IF NOT EXISTS catalog_products (
    id TEXT PRIMARY KEY,
    match_key TEXT NOT NULL UNIQUE,
    description TEXT NOT NULL,
    unit TEXT NOT NULL,
    brand TEXT,
    unit_price REAL NOT NULL,
    updated_at TEXT NOT NULL
  );
`);

interface CatalogRow {
  id: string;
  match_key: string;
  description: string;
  unit: string;
  brand: string | null;
  unit_price: number;
  updated_at: string;
}

const UNIT_GROUPS: string[][] = [
  ['un', 'und', 'unid', 'unidade', 'pc', 'peca'],
  ['m', 'mt', 'metro'],
  ['m2'],
  ['m3'],
  ['kg', 'quilo'],
  ['l', 'lt', 'litro'],
  ['cx', 'caixa'],
  ['pct', 'pacote'],
  ['sc', 'saco'],
  ['rl', 'rolo'],
  ['fl', 'folha'],
  ['jg', 'jogo'],
  ['gl', 'galao'],
];

const IGNORED_WORDS = new Set(['de', 'do', 'da', 'dos', 'das', 'com', 'c', 'para', 'p', 'e', 'em']);

function simplify(text: string): string {
  return text
    .toLowerCase()
    .replace(/²/g, '2')
    .replace(/³/g, '3')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

function normalizeUnit(unit: string): string {
  const simple = simplify(unit).replace(/[^a-z0-9]/g, '');
  const singular = simple.length > 2 ? simple.replace(/s$/, '') : simple;
  return UNIT_GROUPS.find((group) => group.includes(singular))?.[0] ?? singular;
}

/**
 * Chave que reconhece o mesmo produto escrito de formas parecidas: ignora maiúsculas, acentos,
 * plural simples, ordem das palavras e "50 kg" x "50kg". Medidas e números precisam ser iguais,
 * e a unidade também, porque o preço da caixa não serve para a unidade.
 */
export function productKey(description: string, unit: string): string {
  const words = simplify(description)
    .replace(/(\d),(\d)/g, '$1.$2')
    .replace(/\b([cp])\//g, ' ')
    .replace(/(\d)\s+(?=(?:mm|cm|m|m2|m3|kg|g|mg|l|ml|v|w|a|pol)\b)/g, '$1')
    .replace(/[^a-z0-9./]+/g, ' ')
    .split(' ')
    .map((word) => word.replace(/^[./]+|[./]+$/g, ''))
    .filter((word) => word && !IGNORED_WORDS.has(word))
    .map((word) => (/^[a-z]{4,}s$/.test(word) ? word.slice(0, -1) : word))
    .sort();
  return `${words.join(' ')}|${normalizeUnit(unit)}`;
}

function mapRow(row: CatalogRow): CatalogProduct {
  return {
    id: row.id,
    description: row.description,
    unit: row.unit,
    brand: row.brand,
    unitPrice: row.unit_price,
    updatedAt: row.updated_at,
  };
}

function findByKey(key: string): CatalogRow | undefined {
  return db
    .prepare('SELECT * FROM catalog_products WHERE match_key = ?')
    .get(key) as unknown as CatalogRow | undefined;
}

export function listCatalog(): CatalogProduct[] {
  const rows = db.prepare('SELECT * FROM catalog_products').all() as unknown as CatalogRow[];
  return rows
    .map(mapRow)
    .sort((a, b) => a.description.localeCompare(b.description, 'pt-BR', { sensitivity: 'base' }));
}

export function updateCatalogPrice(id: string, unitPrice: number): boolean {
  const result = db
    .prepare('UPDATE catalog_products SET unit_price = ?, updated_at = ? WHERE id = ?')
    .run(unitPrice, new Date().toISOString(), id);
  return result.changes > 0;
}

export function deleteCatalogProduct(id: string): boolean {
  return db.prepare('DELETE FROM catalog_products WHERE id = ?').run(id).changes > 0;
}

function saveProduct(item: QuoteItem, unitPrice: number): void {
  db.prepare(
    `INSERT INTO catalog_products (id, match_key, description, unit, brand, unit_price, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(match_key) DO UPDATE SET
       description = excluded.description,
       unit = excluded.unit,
       brand = COALESCE(excluded.brand, brand),
       unit_price = excluded.unit_price,
       updated_at = excluded.updated_at`,
  ).run(
    crypto.randomUUID(),
    productKey(item.description, item.unit),
    item.description,
    item.unit,
    item.brand,
    unitPrice,
    new Date().toISOString(),
  );
}

/**
 * Atualiza a tabela a partir do que o funcionário fez no item.
 * Mexer só em quantidade ou observação de um orçamento antigo não pode trazer o preço velho
 * de volta, por isso compara com o item de antes.
 * Retorna o preço que estava na tabela, se ele foi trocado por outro.
 */
export function learnFromItem(
  before: QuoteItem | null,
  after: QuoteItem,
  confirmed = false,
): number | null {
  const price = after.unitPrice;
  // Preço zero costuma ser brinde ou erro de digitação, não o valor do produto
  if (price === null || price <= 0) return null;
  const known = findByKey(productKey(after.description, after.unit));

  if (!before || before.unitPrice !== price || confirmed) {
    saveProduct(after, price);
    return known && known.unit_price !== price ? known.unit_price : null;
  }

  // Nome, unidade ou marca corrigidos depois do preço: aproveita, sem trocar um preço diferente
  const renamed =
    before.description !== after.description ||
    before.unit !== after.unit ||
    before.brand !== after.brand;
  // Ainda não conferido: o preço veio do produto antigo e pode não valer para o novo nome
  if (!renamed || after.autoPriceDate) return null;
  if (!known || known.unit_price === price) saveProduct(after, price);
  return null;
}

/** Preenche os itens sem preço que já estão na tabela. Retorna quantos foram preenchidos. */
export function autofillPrices(quoteId: string, items: QuoteItem[]): number {
  const now = new Date().toISOString();
  const update = db.prepare(
    `UPDATE quote_items SET unit_price = ?, brand = ?, auto_price_date = ?, updated_at = ?
     WHERE id = ? AND unit_price IS NULL`,
  );
  let filled = 0;
  for (const item of items) {
    if (!item.available || item.unitPrice !== null) continue;
    const product = findByKey(productKey(item.description, item.unit));
    if (!product) continue;
    // Cliente pediu uma marca específica: o preço guardado é de outra
    if (item.brand && product.brand && simplify(item.brand) !== simplify(product.brand)) continue;
    update.run(product.unit_price, item.brand ?? product.brand, product.updated_at, now, item.id);
    filled += 1;
  }
  if (filled > 0) {
    db.prepare(
      `UPDATE quotes SET status = CASE WHEN status = 'pending' THEN 'in_progress' ELSE status END,
       updated_at = ? WHERE id = ?`,
    ).run(now, quoteId);
  }
  return filled;
}
