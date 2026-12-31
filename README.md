# Orçamento de Materiais (Monorepo Interno)

Sistema web interno para receber listas de materiais enviadas por clientes (PDF digital, PDF escaneado ou foto), extrair os itens automaticamente com **qualquer API de IA ou OCR** e permitir que os funcionários da loja preencham os preços, marcas e disponibilidade — gerando o orçamento pronto em **PDF** ou formatado para **WhatsApp**.

## Estrutura do Monorepo

- `packages/shared` — Tipos TypeScript, schemas Zod, cálculos de totais e formatador de resumo para WhatsApp.
- `apps/api` — Backend Express + SQLite nativo (`node:sqlite`, zero setup) + camada **modular de extratores** (`src/services/extractors/`).
- `apps/web` — Interface React + Vite + Tailwind CSS com upload drag-and-drop, seletor de provedor, visualização do PDF original lado a lado, planilha de precificação, cópia para WhatsApp e exportação em PDF (`jsPDF`).

## Extração Modular (Use Qualquer API)

A extração de itens segue a interface `MaterialExtractorProvider` em `apps/api/src/services/extractors/types.ts`. Você pode trocar de API apenas editando o `.env`, sem alterar o código:

| Provedor (`EXTRACTION_PROVIDER`) | Variáveis no `.env` | Observação |
|---|---|---|
| `gemini` | `GEMINI_API_KEY`, `GEMINI_MODEL` | Lê PDFs (digitais e escaneados) e fotos nativamente |
| `openai` | `OPENAI_API_KEY`, `OPENAI_BASE_URL`, `OPENAI_MODEL` | Funciona com **OpenAI, OpenRouter, Groq, Ollama, LM Studio, DeepSeek** ou qualquer API compatível com `/v1/chat/completions` |
| `anthropic` | `ANTHROPIC_API_KEY`, `ANTHROPIC_MODEL` | Lê PDFs e imagens nativamente via Anthropic Messages API |
| `webhook` | `CUSTOM_EXTRACTOR_URL`, `CUSTOM_EXTRACTOR_TOKEN` | Envia `{ fileName, mimeType, dataBase64, extractedText }` via HTTP POST para qualquer API própria (n8n, Python OCR, etc.) que retorne `{ items: [...] }` |
| `local_pdf` | *(nenhuma)* | Extrator local para PDFs digitais com texto selecionável |
| `auto` *(padrão)* | — | Usa automaticamente o primeiro provedor configurado (na ordem acima) |

Se você configurar **mais de um provedor** no `.env`, o modal de upload mostra automaticamente um seletor para escolher qual API usar em cada arquivo.

### Como criar um novo provedor customizado

1. Crie um arquivo em `apps/api/src/services/extractors/meu-provedor.provider.ts` implementando `MaterialExtractorProvider`.
2. Registre-o em `apps/api/src/services/extractors/index.ts` com `registerExtractorProvider(new MeuProvedor())`.

## Como rodar

1. Instale as dependências:
   ```bash
   pnpm install
   ```
2. Copie o arquivo de exemplo e configure a API desejada:
   ```bash
   cp .env.example .env
   ```
3. Inicie backend e frontend juntos:
   ```bash
   pnpm dev
   ```
   - Frontend: `http://localhost:5173`
   - Backend API: `http://localhost:3001`

## Deploy na Railway

Um único serviço roda tudo: a API também serve o site compilado.

1. Crie um projeto a partir deste repositório do GitHub, com o diretório raiz em `/`. Os comandos `pnpm build` e `pnpm start` vêm do `package.json`.
2. Conecte um **volume** ao serviço com o caminho `/data`. Sem ele, orçamentos e arquivos são apagados a cada deploy.
3. Defina as variáveis:

   | Variável | Valor |
   |---|---|
   | `DATA_DIR` | `/data` |
   | `RAILPACK_NODE_VERSION` | `24` |
   | `TZ` | `America/Sao_Paulo` |
   | `STORE_NAME` | Nome da loja |
   | `GEMINI_API_KEY` | Chave da IA (ou a de outro provedor) |

   Não defina `PORT`: a Railway preenche sozinha.
4. Em Settings, use `/api/health` como healthcheck e gere o domínio público.
5. Mantenha **uma única réplica** (o banco é SQLite) e ative os backups do volume.

> **Atenção:** o sistema ainda não tem login. Quem tiver a URL consegue ver, alterar e apagar os orçamentos.
