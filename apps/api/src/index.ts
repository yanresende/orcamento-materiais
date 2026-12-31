import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import { UpdateCatalogProductInputSchema } from '@orcamento/shared';
import { deleteCatalogProduct, listCatalog, updateCatalogPrice } from './catalog.js';
import { DATA_DIR, WEB_DIST_DIR } from './config.js';
import { quotesRouter } from './routes/quotes.js';
import { getAiUsageReport } from './usage.js';
import {
  listExtractorProviders,
  resolveDefaultProvider,
} from './services/extractors/index.js';

const app = express();
const PORT = Number(process.env.PORT) || 3001;

app.use(express.json({ limit: '5mb' }));

app.get('/api/health', (_req, res) => {
  const active = resolveDefaultProvider();
  const providers = listExtractorProviders();
  res.json({
    ok: true,
    activeProvider: {
      id: active.id,
      label: active.label,
    },
    providers,
    storeName: process.env.STORE_NAME?.trim() || 'BH Utilidades',
  });
});

app.get('/api/extractors', (_req, res) => {
  const active = resolveDefaultProvider();
  res.json({
    activeProviderId: active.id,
    providers: listExtractorProviders(),
  });
});

app.get('/api/usage', (_req, res) => {
  res.json(getAiUsageReport());
});

app.get('/api/catalog', (_req, res) => {
  res.json({ products: listCatalog() });
});

app.patch('/api/catalog/:id', (req, res) => {
  const parsed = UpdateCatalogProductInputSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Informe um preço maior que zero.' });
    return;
  }
  if (!updateCatalogPrice(req.params.id, parsed.data.unitPrice)) {
    res.status(404).json({ error: 'Produto não encontrado.' });
    return;
  }
  res.json({ products: listCatalog() });
});

app.delete('/api/catalog/:id', (req, res) => {
  if (!deleteCatalogProduct(req.params.id)) {
    res.status(404).json({ error: 'Produto não encontrado.' });
    return;
  }
  res.json({ products: listCatalog() });
});

app.use('/api/quotes', quotesRouter);

app.use('/api', (_req, res) => {
  res.status(404).json({ error: 'Rota não encontrada.' });
});

// Em produção a própria API serve o build do frontend (em dev, quem serve é o Vite)
if (fs.existsSync(path.join(WEB_DIST_DIR, 'index.html'))) {
  app.use(express.static(WEB_DIST_DIR));
  app.get('/{*path}', (_req, res) => {
    res.sendFile(path.join(WEB_DIST_DIR, 'index.html'));
  });
}

app.use(
  (
    err: Error,
    _req: express.Request,
    res: express.Response,
    _next: express.NextFunction,
  ) => {
    console.error('[api] Erro não tratado:', err);
    res.status(400).json({ error: err.message || 'Erro interno no servidor.' });
  },
);

app.listen(PORT, () => {
  const active = resolveDefaultProvider();
  console.log(`[api] Servidor rodando na porta ${PORT}`);
  console.log(`[api] Dados gravados em: ${DATA_DIR}`);
  console.log(`[api] Provedor de extração ativo: ${active.label} (${active.id})`);
});
