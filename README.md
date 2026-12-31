# Orçamento de Materiais (Monorepo Interno)

Sistema web interno para receber listas de materiais enviadas por clientes (PDF digital, PDF escaneado ou foto), extrair os itens automaticamente com **qualquer API de IA ou OCR** e permitir que os funcionários da loja preencham os preços, marcas e disponibilidade — gerando o orçamento pronto em **PDF** ou formatado para **WhatsApp**.

## Estrutura do Monorepo

- `packages/shared` — Tipos TypeScript, schemas Zod, cálculos de totais e formatador de resumo para WhatsApp.
- `apps/api` — Backend Express + SQLite nativo (`node:sqlite`, zero setup) + camada **modular de extratores** (`src/services/extractors/`).
- `apps/web` — Interface React + Vite + Tailwind CSS com upload drag-and-drop, seletor de provedor, visualização do PDF original lado a lado, planilha de precificação, cópia para WhatsApp e PDF com a logo da loja (`jsPDF`), adaptada ao celular e instalável como aplicativo.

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

## Usar no celular

Abra o endereço do sistema no navegador do celular e instale como aplicativo:

- **Android (Chrome):** toque em **Instalar app**, no rodapé da lista, ou no menu ⋮ → *Adicionar à tela inicial*.
- **iPhone (Safari):** toque em Compartilhar → *Adicionar à Tela de Início*.

A instalação exige HTTPS (a Railway já fornece) e o aplicativo precisa de internet para funcionar.

## Tabela de preços

Cada preço colocado em um orçamento fica guardado. No próximo, **Preencher preços conhecidos** completa os itens que já estão na tabela.

- Os preços automáticos ficam marcados até alguém conferir, e o sistema avisa antes de enviar se faltar algum.
- Corrigir um preço no orçamento atualiza a tabela. Orçamentos já feitos não mudam.
- O produto é reconhecido mesmo com diferença de maiúsculas, acentos ou ordem das palavras. Medida e unidade precisam ser iguais: preço de caixa não preenche unidade.
- O botão **Preços**, no rodapé da lista, abre a tabela para consultar, corrigir ou remover produtos.

## Gastos com IA

O botão **Gastos com IA**, no rodapé da lista de cotações, mostra o custo de cada mês por funcionário e por modelo.

- Cada leitura grava os tokens informados pela API e o custo pelo preço do dia. Excluir um orçamento não apaga o gasto.
- `USD_BRL_RATE` converte para reais; mudar a cotação recalcula também os meses anteriores. Sem ela, os valores saem em dólar.
- Os preços ficam em `apps/api/src/usage.ts`. Para outro modelo ou preço novo, use `AI_PRICES=modelo=entrada/saida` (US$ por 1 milhão de tokens).
- É uma estimativa: não inclui impostos nem desconta a cota gratuita do Gemini. O valor oficial é o da fatura do provedor.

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
   | `GEMINI_API_KEY` e/ou `ANTHROPIC_API_KEY` | Chaves das IAs que quiser usar |
   | `USD_BRL_RATE` | Cotação do dólar para o contador de gastos (ex: `5.50`) |

   Não defina `PORT`: a Railway preenche sozinha.
4. Em Settings, use `/api/health` como healthcheck e gere o domínio público.
5. Mantenha **uma única réplica** (o banco é SQLite) e ative os backups do volume.

> **Atenção:** o sistema ainda não tem login. Quem tiver a URL consegue ver, alterar e apagar os orçamentos.
