import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { DATA_DIR } from './config.js';
import {
  calculateQuoteTotals,
  type CreateQuoteItemInput,
  type ExtractionMethod,
  type Quote,
  type QuoteDetail,
  type QuoteItem,
  type QuoteStatus,
  type QuoteSummary,
  type UpdateQuoteInput,
  type UpdateQuoteItemInput,
} from '@orcamento/shared';

const DB_PATH = path.join(DATA_DIR, 'orcamentos.db');
export const db = new DatabaseSync(DB_PATH);

db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA foreign_keys = ON;

  CREATE TABLE IF NOT EXISTS quotes (
    id TEXT PRIMARY KEY,
    code TEXT NOT NULL UNIQUE,
    customer_name TEXT NOT NULL,
    customer_phone TEXT,
    store_name TEXT NOT NULL DEFAULT 'Loja de Materiais',
    assigned_to TEXT,
    status TEXT NOT NULL DEFAULT 'pending',
    source_file_name TEXT,
    source_file_path TEXT,
    source_mime_type TEXT,
    extraction_method TEXT NOT NULL DEFAULT 'manual',
    extraction_warning TEXT,
    discount_percent REAL NOT NULL DEFAULT 0,
    valid_days INTEGER NOT NULL DEFAULT 7,
    notes TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS quote_items (
    id TEXT PRIMARY KEY,
    quote_id TEXT NOT NULL,
    position INTEGER NOT NULL DEFAULT 0,
    description TEXT NOT NULL,
    quantity REAL NOT NULL DEFAULT 1,
    unit TEXT NOT NULL DEFAULT 'un',
    brand TEXT,
    unit_price REAL,
    available INTEGER NOT NULL DEFAULT 1,
    notes TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    FOREIGN KEY (quote_id) REFERENCES quotes(id) ON DELETE CASCADE
  );

  CREATE INDEX IF NOT EXISTS idx_quote_items_quote_id ON quote_items(quote_id, position);
`);

// Bancos criados antes da tabela de preços não têm esta coluna
const itemColumns = db.prepare('PRAGMA table_info(quote_items)').all() as unknown as Array<{
  name: string;
}>;
if (!itemColumns.some((column) => column.name === 'auto_price_date')) {
  db.exec('ALTER TABLE quote_items ADD COLUMN auto_price_date TEXT');
}

interface QuoteRow {
  id: string;
  code: string;
  customer_name: string;
  customer_phone: string | null;
  store_name: string;
  assigned_to: string | null;
  status: string;
  source_file_name: string | null;
  source_file_path: string | null;
  source_mime_type: string | null;
  extraction_method: string;
  extraction_warning: string | null;
  discount_percent: number;
  valid_days: number;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

interface QuoteItemRow {
  id: string;
  quote_id: string;
  position: number;
  description: string;
  quantity: number;
  unit: string;
  brand: string | null;
  unit_price: number | null;
  available: number;
  notes: string | null;
  auto_price_date: string | null;
  created_at: string;
  updated_at: string;
}

function mapQuoteRow(row: QuoteRow): Quote {
  return {
    id: row.id,
    code: row.code,
    customerName: row.customer_name,
    customerPhone: row.customer_phone,
    storeName: row.store_name,
    assignedTo: row.assigned_to,
    status: row.status as QuoteStatus,
    sourceFileName: row.source_file_name,
    sourceFilePath: row.source_file_path,
    sourceMimeType: row.source_mime_type,
    extractionMethod: row.extraction_method as ExtractionMethod,
    extractionWarning: row.extraction_warning,
    discountPercent: row.discount_percent,
    validDays: row.valid_days,
    notes: row.notes,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapItemRow(row: QuoteItemRow): QuoteItem {
  return {
    id: row.id,
    quoteId: row.quote_id,
    position: row.position,
    description: row.description,
    quantity: row.quantity,
    unit: row.unit,
    brand: row.brand,
    unitPrice: row.unit_price,
    available: row.available === 1,
    notes: row.notes,
    autoPriceDate: row.auto_price_date,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function generateQuoteCode(): string {
  const now = new Date();
  const y = now.getFullYear().toString().slice(-2);
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  const rand = Math.floor(1000 + Math.random() * 9000);
  return `ORC-${y}${m}${d}-${rand}`;
}

export function getItemsByQuoteId(quoteId: string): QuoteItem[] {
  const stmt = db.prepare(
    'SELECT * FROM quote_items WHERE quote_id = ? ORDER BY position ASC, created_at ASC',
  );
  const rows = stmt.all(quoteId) as unknown as QuoteItemRow[];
  return rows.map(mapItemRow);
}

export function listQuotes(): QuoteSummary[] {
  const rows = db
    .prepare('SELECT * FROM quotes ORDER BY created_at DESC')
    .all() as unknown as QuoteRow[];

  return rows.map((row) => {
    const quote = mapQuoteRow(row);
    const items = getItemsByQuoteId(quote.id);
    const totals = calculateQuoteTotals(items, quote.discountPercent);
    return {
      ...quote,
      totalItems: totals.totalItems,
      pricedItems: totals.pricedItems,
      subtotal: totals.subtotal,
      total: totals.total,
    };
  });
}

export function getQuoteById(id: string): QuoteDetail | null {
  const row = db
    .prepare('SELECT * FROM quotes WHERE id = ?')
    .get(id) as unknown as QuoteRow | undefined;

  if (!row) return null;

  const quote = mapQuoteRow(row);
  const items = getItemsByQuoteId(quote.id);
  const totals = calculateQuoteTotals(items, quote.discountPercent);

  return {
    ...quote,
    totalItems: totals.totalItems,
    pricedItems: totals.pricedItems,
    subtotal: totals.subtotal,
    total: totals.total,
    items,
  };
}

export interface CreateQuoteParams {
  customerName: string;
  customerPhone?: string | null;
  storeName?: string;
  assignedTo?: string | null;
  sourceFileName?: string | null;
  sourceFilePath?: string | null;
  sourceMimeType?: string | null;
  extractionMethod: ExtractionMethod;
  extractionWarning?: string | null;
  notes?: string | null;
  items: Array<{
    description: string;
    quantity: number;
    unit: string;
    brand?: string | null;
    unitPrice?: number | null;
    available?: boolean;
    notes?: string | null;
  }>;
}

export function createQuote(params: CreateQuoteParams): QuoteDetail {
  const id = crypto.randomUUID();
  const code = generateQuoteCode();
  const now = new Date().toISOString();
  const storeName =
    params.storeName?.trim() || process.env.STORE_NAME?.trim() || 'BH Utilidades';

  db.prepare(
    `INSERT INTO quotes (
      id, code, customer_name, customer_phone, store_name, assigned_to, status,
      source_file_name, source_file_path, source_mime_type,
      extraction_method, extraction_warning, discount_percent, valid_days, notes,
      created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 7, ?, ?, ?)`,
  ).run(
    id,
    code,
    params.customerName.trim(),
    params.customerPhone?.trim() || null,
    storeName,
    params.assignedTo?.trim() || null,
    'pending',
    params.sourceFileName ?? null,
    params.sourceFilePath ?? null,
    params.sourceMimeType ?? null,
    params.extractionMethod,
    params.extractionWarning ?? null,
    params.notes?.trim() || null,
    now,
    now,
  );

  const insertItem = db.prepare(
    `INSERT INTO quote_items (
      id, quote_id, position, description, quantity, unit, brand, unit_price, available, notes, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  );

  params.items.forEach((item, index) => {
    insertItem.run(
      crypto.randomUUID(),
      id,
      index,
      item.description.trim(),
      Number.isFinite(item.quantity) && item.quantity >= 0 ? item.quantity : 1,
      item.unit?.trim() || 'un',
      item.brand?.trim() || null,
      item.unitPrice ?? null,
      item.available === false ? 0 : 1,
      item.notes?.trim() || null,
      now,
      now,
    );
  });

  return getQuoteById(id)!;
}

export function updateQuote(id: string, input: UpdateQuoteInput): QuoteDetail | null {
  const existing = getQuoteById(id);
  if (!existing) return null;

  const now = new Date().toISOString();
  db.prepare(
    `UPDATE quotes SET
      customer_name = ?,
      customer_phone = ?,
      store_name = ?,
      assigned_to = ?,
      status = ?,
      discount_percent = ?,
      valid_days = ?,
      notes = ?,
      updated_at = ?
     WHERE id = ?`,
  ).run(
    input.customerName ?? existing.customerName,
    input.customerPhone !== undefined ? input.customerPhone : existing.customerPhone,
    input.storeName ?? existing.storeName,
    input.assignedTo !== undefined ? input.assignedTo : existing.assignedTo,
    input.status ?? existing.status,
    input.discountPercent ?? existing.discountPercent,
    input.validDays ?? existing.validDays,
    input.notes !== undefined ? input.notes : existing.notes,
    now,
    id,
  );

  return getQuoteById(id);
}

export function deleteQuote(id: string): boolean {
  const existing = getQuoteById(id);
  if (!existing) return false;

  if (existing.sourceFilePath && fs.existsSync(existing.sourceFilePath)) {
    try {
      fs.unlinkSync(existing.sourceFilePath);
    } catch {
      // ignora falha ao remover arquivo físico
    }
  }

  db.prepare('DELETE FROM quotes WHERE id = ?').run(id);
  return true;
}

export function addQuoteItem(quoteId: string, input: CreateQuoteItemInput): QuoteItem | null {
  const quote = getQuoteById(quoteId);
  if (!quote) return null;

  const now = new Date().toISOString();
  const id = crypto.randomUUID();
  const nextPosition = quote.items.length;

  db.prepare(
    `INSERT INTO quote_items (
      id, quote_id, position, description, quantity, unit, brand, unit_price, available, notes, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    id,
    quoteId,
    nextPosition,
    input.description.trim(),
    input.quantity,
    input.unit?.trim() || 'un',
    input.brand?.trim() || null,
    input.unitPrice ?? null,
    input.available === false ? 0 : 1,
    input.notes?.trim() || null,
    now,
    now,
  );

  db.prepare('UPDATE quotes SET updated_at = ? WHERE id = ?').run(now, quoteId);

  const row = db
    .prepare('SELECT * FROM quote_items WHERE id = ?')
    .get(id) as unknown as QuoteItemRow;
  return mapItemRow(row);
}

export function getQuoteItem(quoteId: string, itemId: string): QuoteItem | null {
  const row = db
    .prepare('SELECT * FROM quote_items WHERE id = ? AND quote_id = ?')
    .get(itemId, quoteId) as unknown as QuoteItemRow | undefined;
  return row ? mapItemRow(row) : null;
}

export function updateQuoteItem(
  quoteId: string,
  itemId: string,
  input: UpdateQuoteItemInput,
): QuoteItem | null {
  const row = db
    .prepare('SELECT * FROM quote_items WHERE id = ? AND quote_id = ?')
    .get(itemId, quoteId) as unknown as QuoteItemRow | undefined;

  if (!row) return null;

  const existing = mapItemRow(row);
  const now = new Date().toISOString();
  const priceChanged = input.unitPrice !== undefined && input.unitPrice !== existing.unitPrice;

  db.prepare(
    `UPDATE quote_items SET
      position = ?,
      description = ?,
      quantity = ?,
      unit = ?,
      brand = ?,
      unit_price = ?,
      available = ?,
      notes = ?,
      auto_price_date = ?,
      updated_at = ?
     WHERE id = ? AND quote_id = ?`,
  ).run(
    input.position ?? existing.position,
    input.description !== undefined ? input.description.trim() : existing.description,
    input.quantity ?? existing.quantity,
    input.unit !== undefined ? input.unit.trim() || 'un' : existing.unit,
    input.brand !== undefined ? input.brand : existing.brand,
    input.unitPrice !== undefined ? input.unitPrice : existing.unitPrice,
    input.available !== undefined ? (input.available ? 1 : 0) : existing.available ? 1 : 0,
    input.notes !== undefined ? input.notes : existing.notes,
    priceChanged || input.confirmPrice ? null : existing.autoPriceDate,
    now,
    itemId,
    quoteId,
  );

  // Se o orçamento ainda estiver 'pending' e alguém colocou um preço, muda para 'in_progress'
  if (input.unitPrice !== undefined && input.unitPrice !== null) {
    db.prepare(
      `UPDATE quotes SET status = CASE WHEN status = 'pending' THEN 'in_progress' ELSE status END, updated_at = ? WHERE id = ?`,
    ).run(now, quoteId);
  } else {
    db.prepare('UPDATE quotes SET updated_at = ? WHERE id = ?').run(now, quoteId);
  }

  const updated = db
    .prepare('SELECT * FROM quote_items WHERE id = ?')
    .get(itemId) as unknown as QuoteItemRow;
  return mapItemRow(updated);
}

export function deleteQuoteItem(quoteId: string, itemId: string): boolean {
  const result = db
    .prepare('DELETE FROM quote_items WHERE id = ? AND quote_id = ?')
    .run(itemId, quoteId);

  if (result.changes > 0) {
    db.prepare('UPDATE quotes SET updated_at = ? WHERE id = ?').run(
      new Date().toISOString(),
      quoteId,
    );
    return true;
  }
  return false;
}
