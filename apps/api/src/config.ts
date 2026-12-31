import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '../../..');

// Carrega o .env da raiz do monorepo. Fica neste módulo (e não no index.ts) para que
// as variáveis já existam quando db.ts e as rotas forem avaliados.
dotenv.config({ path: path.join(REPO_ROOT, '.env') });

// Em produção, DATA_DIR aponta para um disco persistente (ex: volume da Railway em /data).
// A Railway também informa o caminho do volume em RAILWAY_VOLUME_MOUNT_PATH.
const persistentDir =
  process.env.DATA_DIR?.trim() || process.env.RAILWAY_VOLUME_MOUNT_PATH?.trim();

export const DATA_DIR = path.resolve(persistentDir || 'data');
export const UPLOADS_DIR = persistentDir
  ? path.join(DATA_DIR, 'uploads')
  : path.resolve('uploads');
export const WEB_DIST_DIR = path.join(REPO_ROOT, 'apps/web/dist');

fs.mkdirSync(DATA_DIR, { recursive: true });
fs.mkdirSync(UPLOADS_DIR, { recursive: true });

if (process.env.RAILWAY_ENVIRONMENT_NAME && !process.env.RAILWAY_VOLUME_MOUNT_PATH) {
  console.warn(
    '[api] ATENÇÃO: nenhum volume conectado na Railway. Orçamentos e arquivos serão PERDIDOS no próximo deploy.',
  );
}
