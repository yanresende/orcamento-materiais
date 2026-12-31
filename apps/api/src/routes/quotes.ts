import { Router } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import multer from 'multer';
import { UPLOADS_DIR } from '../config.js';
import {
  CreateQuoteItemInputSchema,
  UpdateQuoteInputSchema,
  UpdateQuoteItemInputSchema,
} from '@orcamento/shared';
import {
  addQuoteItem,
  createQuote,
  deleteQuote,
  deleteQuoteItem,
  getQuoteById,
  getQuoteItem,
  listQuotes,
  updateQuote,
  updateQuoteItem,
} from '../db.js';
import { autofillPrices, learnFromItem } from '../catalog.js';
import { recordAiUsage } from '../usage.js';
import { extractMaterialsFromFile } from '../services/extractors/index.js';

const ALLOWED_MIME_TYPES = new Set([
  'application/pdf',
  'image/png',
  'image/jpeg',
  'image/webp',
]);

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, UPLOADS_DIR),
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase() || '.bin';
    cb(null, `${Date.now()}-${crypto.randomUUID().slice(0, 8)}${ext}`);
  },
});

const upload = multer({
  storage,
  limits: { fileSize: 20 * 1024 * 1024 }, // 20 MB
  fileFilter: (_req, file, cb) => {
    if (ALLOWED_MIME_TYPES.has(file.mimetype)) {
      cb(null, true);
    } else {
      cb(new Error('Formato não suportado. Envie um arquivo PDF, PNG, JPG ou WEBP.'));
    }
  },
});

export const quotesRouter = Router();

// GET /api/quotes — Lista todas as cotações com resumo
quotesRouter.get('/', (_req, res) => {
  res.json({ quotes: listQuotes() });
});

// GET /api/quotes/:id — Detalhes completos de uma cotação + itens
quotesRouter.get('/:id', (req, res) => {
  const quote = getQuoteById(req.params.id);
  if (!quote) {
    res.status(404).json({ error: 'Orçamento não encontrado.' });
    return;
  }
  res.json({ quote });
});

// GET /api/quotes/:id/file — Serve o PDF/imagem original enviado pelo cliente
quotesRouter.get('/:id/file', (req, res) => {
  const quote = getQuoteById(req.params.id);
  if (!quote || !quote.sourceFilePath || !fs.existsSync(quote.sourceFilePath)) {
    res.status(404).json({ error: 'Arquivo original não encontrado.' });
    return;
  }

  if (quote.sourceMimeType) {
    res.setHeader('Content-Type', quote.sourceMimeType);
  }
  res.setHeader(
    'Content-Disposition',
    `inline; filename="${encodeURIComponent(quote.sourceFileName || 'documento')}"`,
  );
  res.sendFile(path.resolve(quote.sourceFilePath));
});

// POST /api/quotes/upload — Upload de PDF ou imagem + extração automática de itens
quotesRouter.post('/upload', upload.single('file'), async (req, res) => {
  try {
    const file = req.file;
    if (!file) {
      res.status(400).json({ error: 'Nenhum arquivo foi enviado.' });
      return;
    }

    const customerName =
      typeof req.body.customerName === 'string' && req.body.customerName.trim()
        ? req.body.customerName.trim()
        : 'Cliente sem nome';
    const customerPhone =
      typeof req.body.customerPhone === 'string' ? req.body.customerPhone.trim() : null;
    const assignedTo =
      typeof req.body.assignedTo === 'string' ? req.body.assignedTo.trim() : null;
    const notes = typeof req.body.notes === 'string' ? req.body.notes.trim() : null;
    const providerId =
      typeof req.body.providerId === 'string' ? req.body.providerId.trim() : null;

    const extraction = await extractMaterialsFromFile({
      filePath: file.path,
      fileName: file.originalname,
      mimeType: file.mimetype,
      providerId,
      onUsage: (usage) => recordAiUsage(usage, assignedTo),
    });

    const quote = createQuote({
      customerName,
      customerPhone,
      assignedTo,
      notes,
      sourceFileName: file.originalname,
      sourceFilePath: file.path,
      sourceMimeType: file.mimetype,
      extractionMethod: extraction.method,
      extractionWarning: extraction.warning,
      items: extraction.items,
    });

    res.status(201).json({ quote });
  } catch (err) {
    console.error('[quotes/upload] Erro:', err);
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Erro ao processar o arquivo enviado.',
    });
  }
});

// POST /api/quotes — Criar cotação manual (sem arquivo)
quotesRouter.post('/', (req, res) => {
  const customerName =
    typeof req.body?.customerName === 'string' && req.body.customerName.trim()
      ? req.body.customerName.trim()
      : null;

  if (!customerName) {
    res.status(400).json({ error: 'Informe o nome do cliente.' });
    return;
  }

  const quote = createQuote({
    customerName,
    customerPhone: typeof req.body.customerPhone === 'string' ? req.body.customerPhone : null,
    assignedTo: typeof req.body.assignedTo === 'string' ? req.body.assignedTo : null,
    notes: typeof req.body.notes === 'string' ? req.body.notes : null,
    extractionMethod: 'manual',
    items: [],
  });

  res.status(201).json({ quote });
});

// PATCH /api/quotes/:id — Atualizar metadados (cliente, status, desconto, validade, atendente, obs)
quotesRouter.patch('/:id', (req, res) => {
  const parsed = UpdateQuoteInputSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Dados inválidos.', details: parsed.error.flatten() });
    return;
  }

  const updated = updateQuote(req.params.id, parsed.data);
  if (!updated) {
    res.status(404).json({ error: 'Orçamento não encontrado.' });
    return;
  }

  res.json({ quote: updated });
});

// DELETE /api/quotes/:id — Excluir cotação
quotesRouter.delete('/:id', (req, res) => {
  const deleted = deleteQuote(req.params.id);
  if (!deleted) {
    res.status(404).json({ error: 'Orçamento não encontrado.' });
    return;
  }
  res.status(204).send();
});

// POST /api/quotes/:id/autofill-prices — Preenche os preços já conhecidos da tabela interna
quotesRouter.post('/:id/autofill-prices', (req, res) => {
  const quote = getQuoteById(req.params.id);
  if (!quote) {
    res.status(404).json({ error: 'Orçamento não encontrado.' });
    return;
  }
  const filled = autofillPrices(quote.id, quote.items);
  res.json({ filled, quote: getQuoteById(quote.id) });
});

// POST /api/quotes/:id/confirm-prices — Marca todos os preços automáticos como conferidos
quotesRouter.post('/:id/confirm-prices', (req, res) => {
  const quote = getQuoteById(req.params.id);
  if (!quote) {
    res.status(404).json({ error: 'Orçamento não encontrado.' });
    return;
  }
  for (const item of quote.items) {
    if (!item.autoPriceDate) continue;
    const updated = updateQuoteItem(quote.id, item.id, { confirmPrice: true });
    if (updated) learnFromItem(item, updated, true);
  }
  res.json({ quote: getQuoteById(quote.id) });
});

// POST /api/quotes/:id/items — Adicionar item manualmente
quotesRouter.post('/:id/items', (req, res) => {
  const parsed = CreateQuoteItemInputSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Dados do item inválidos.', details: parsed.error.flatten() });
    return;
  }

  const item = addQuoteItem(req.params.id, parsed.data);
  if (!item) {
    res.status(404).json({ error: 'Orçamento não encontrado.' });
    return;
  }

  learnFromItem(null, item);
  res.status(201).json({ item });
});

// PATCH /api/quotes/:id/items/:itemId — Atualizar item (preço, marca, qtd, disponibilidade, obs)
quotesRouter.patch('/:id/items/:itemId', (req, res) => {
  const parsed = UpdateQuoteItemInputSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Dados do item inválidos.', details: parsed.error.flatten() });
    return;
  }

  const before = getQuoteItem(req.params.id, req.params.itemId);
  const item = updateQuoteItem(req.params.id, req.params.itemId, parsed.data);
  if (!before || !item) {
    res.status(404).json({ error: 'Item não encontrado.' });
    return;
  }

  const replacedPrice = learnFromItem(before, item, parsed.data.confirmPrice);
  res.json({ item, replacedPrice });
});

// DELETE /api/quotes/:id/items/:itemId — Remover item
quotesRouter.delete('/:id/items/:itemId', (req, res) => {
  const deleted = deleteQuoteItem(req.params.id, req.params.itemId);
  if (!deleted) {
    res.status(404).json({ error: 'Item não encontrado.' });
    return;
  }
  res.status(204).send();
});
