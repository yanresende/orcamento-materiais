import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import express from 'express';
import cors from 'cors';
import { quotesRouter } from './routes/quotes.js';
import {
  listExtractorProviders,
  resolveDefaultProvider,
} from './services/extractors/index.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
// Carrega o .env da raiz do monorepo
dotenv.config({ path: path.resolve(__dirname, '../../../.env') });

const app = express();
const PORT = Number(process.env.PORT) || 3001;

app.use(cors());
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
    storeName: process.env.STORE_NAME?.trim() || 'Loja de Materiais',
  });
});

app.get('/api/extractors', (_req, res) => {
  const active = resolveDefaultProvider();
  res.json({
    activeProviderId: active.id,
    providers: listExtractorProviders(),
  });
});

app.use('/api/quotes', quotesRouter);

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
  console.log(`[api] Servidor rodando em http://localhost:${PORT}`);
  console.log(`[api] Provedor de extração ativo: ${active.label} (${active.id})`);
});
