# AGENTS.md — Manual Técnico e Estado do Projeto (`orcamento-materiais`)

> **Para qualquer IA / agente trabalhando neste repositório:** leia este arquivo primeiro para entender a arquitetura atual, o que já está implementado, as convenções do projeto e o backlog do que ainda falta construir. **Sempre atualize as seções "O que já está feito" e "O que ainda precisa fazer" ao concluir novas entregas.**

---

## 1. Visão Geral

O **Orçamento de Materiais** é um sistema web interno (monorepo `pnpm`) para lojas (construção, elétrica, hidráulica, etc.):

1. Um cliente envia uma **lista de materiais** (geralmente em **PDF** digital/escaneado ou **foto**).
2. O sistema extrai automaticamente os itens da lista usando uma **camada modular de extratores** (qualquer API de IA/OCR ou fallback local).
3. Os funcionários da loja abrem a lista, visualizam o **documento original lado a lado**, preenchem **preço unitário, marca, disponibilidade, desconto e observações**.
4. Ao finalizar, o funcionário **exporta o orçamento pronto em PDF** ou **copia/envia o resumo formatado no WhatsApp**.

---

## 2. Stack e Estrutura do Monorepo

- **Gerenciador de pacotes**: `pnpm` (workspaces configurados em `pnpm-workspace.yaml`)
- **Runtime**: Node.js 22.13+ / 24+ (usa `node:sqlite` nativo — **não** usa `better-sqlite3` nem Prisma)
- **Linguagem**: TypeScript (`strict: true`) em todo o monorepo

```text
orcamento-materiais/
├── AGENTS.md                         # Este manual para IAs
├── README.md                         # Guia rápido de instalação e uso
├── package.json                      # Scripts raiz (dev, build, typecheck)
├── pnpm-workspace.yaml               # Workspaces + allowBuilds (pnpm 11+)
├── tsconfig.base.json                # Config TypeScript base
├── .env.example                      # Variáveis de ambiente de todos os provedores
│
├── packages/
│   └── shared/                       # @orcamento/shared — fonte única de verdade de tipos e cálculos
│       └── src/index.ts              # Schemas Zod, tipos Quote/QuoteItem, calculateQuoteTotals, formatCurrencyBRL, buildWhatsAppSummary
│
└── apps/
    ├── api/                          # @orcamento/api — Express 5 + SQLite + Extratores modulares
    │   ├── data/orcamentos.db        # Banco SQLite criado automaticamente (ignorado no git)
    │   ├── uploads/                  # PDFs e imagens enviados pelos clientes (ignorado no git)
    │   └── src/
    │       ├── index.ts              # Bootstrap Express, /api/health, /api/extractors e build do frontend em produção
    │       ├── config.ts             # Carrega o .env e define DATA_DIR, UPLOADS_DIR e WEB_DIST_DIR
    │       ├── db.ts                 # Schema SQLite (quotes, quote_items) e funções CRUD
    │       ├── catalog.ts            # Tabela interna de preços: reconhece produtos, aprende e preenche
    │       ├── usage.ts              # Tabela ai_usage, preços por modelo e relatório mensal de gastos com IA
    │       ├── types.d.ts            # Declaração de módulo para pdf-parse/lib/pdf-parse.js
    │       ├── routes/
    │       │   └── quotes.ts         # Rotas REST de cotações, upload e itens
    │       └── services/
    │           └── extractors/       # Camada modular de provedores de extração
    │               ├── types.ts                  # Interface MaterialExtractorProvider
    │               ├── prompt.ts                 # Prompt, JSON Schema e normalizador de saída
    │               ├── gemini.provider.ts        # Google Gemini (@google/genai, Interactions API)
    │               ├── openai-compat.provider.ts # OpenAI, OpenRouter, Groq, Ollama, LM Studio, DeepSeek
    │               ├── anthropic.provider.ts     # Anthropic Claude (/v1/messages com PDF/imagem)
    │               ├── webhook.provider.ts       # HTTP POST genérico (n8n, OCR Python, API própria)
    │               ├── local-pdf.provider.ts     # Fallback local via pdf-parse + heurística regex
    │               └── index.ts                  # Registry central, seleção auto/manual e fallback
    │
    └── web/                          # @orcamento/web — React 19 + Vite 6 + Tailwind CSS v4
        ├── vite.config.ts            # Proxy /api -> http://localhost:3001
        └── src/
            ├── App.tsx               # Layout principal: sidebar de cotações + filtros + editor
            ├── api/client.ts         # Cliente HTTP tipado para a API
            ├── utils/pdfExport.ts    # Gerador de PDF do orçamento (jsPDF), com a logo e página em formato de celular
            └── components/
                ├── UploadModal.tsx   # Upload drag-and-drop (PDF/foto), seletor de provedor, ou lista manual
                ├── CatalogModal.tsx  # Consulta e edição da tabela interna de preços
                ├── UsageModal.tsx    # Gastos com IA por mês, funcionário e modelo
                ├── QuoteEditor.tsx   # Planilha inline de precificação + visualizador do PDF original
                └── StatusBadge.tsx   # Badges de status (pending, in_progress, ready, sent)
```

---

## 3. O que JÁ está feito (Estado Atual)

### Backend (`apps/api`)
- [x] **Banco SQLite nativo (`node:sqlite`)** com criação automática de tabelas (`quotes`, `quote_items`), `WAL` mode e `ON DELETE CASCADE`.
- [x] **Upload de arquivos** (`multer`, até 20 MB) aceitando `application/pdf`, `image/png`, `image/jpeg`, `image/webp`.
- [x] **Visualização do arquivo original** via `GET /api/quotes/:id/file` (servido inline para iframe/img no frontend).
- [x] **Extração modular plugável** com 5 provedores prontos (`gemini`, `openai`, `anthropic`, `webhook`, `local_pdf`), modo `EXTRACTION_PROVIDER=auto` e fallback local configurável (`EXTRACTION_FALLBACK_LOCAL=true`).
- [x] **CRUD completo** de cotações e itens, com mudança automática de status de `pending` para `in_progress` quando o primeiro preço é preenchido.
- [x] **Endpoints de diagnóstico**: `GET /api/health` e `GET /api/extractors`.
- [x] **Pronto para a Railway (serviço único)**: `pnpm start` sobe a API, que também serve `apps/web/dist`. Banco e uploads ficam em `DATA_DIR` (volume persistente). Passo a passo no `README.md`. Não criar `railway.json`: a Railway descontinuou o Config as Code.
- [x] **Contador de gastos com IA**: provedores informam os tokens via `input.onUsage`, a rota de upload grava em `ai_usage` com o custo do dia e `GET /api/usage` agrupa por mês. Ao trocar o modelo padrão, atualizar `DEFAULT_PRICES` em `usage.ts`.
- [x] **Tabela interna de preços (`catalog_products`)**: vale sempre o último preço informado por produto + unidade. Aprende nas rotas de itens (`learnFromItem`) e preenche só itens sem preço (`autofill-prices`). Preço automático fica com `autoPriceDate` até ser conferido ou alterado, e todo envio (PDF, WhatsApp, copiar) passa por `requestSend`, que avisa se houver algum sem conferir.
- [x] **Sem CORS**: frontend e API usam a mesma origem (em dev, via proxy do Vite).

### Frontend (`apps/web`)
- [x] **Sidebar de cotações** com busca (cliente, código, atendente), filtro por status e barra de progresso (`precificados/total`).
- [x] **Modal de nova lista** com 2 abas: upload drag-and-drop (PDF/foto) e criação manual.
- [x] **Seletor de provedor no upload** (aparece automaticamente quando há mais de 1 provedor configurado no `.env`).
- [x] **Planilha interativa de precificação (`QuoteEditor`)**:
  - Edição inline com salvamento automático no `onBlur` (ou `Enter` no preço).
  - Checkbox de disponibilidade (itens indisponíveis ficam riscados, saem do total e aparecem em seção separada no PDF e no WhatsApp).
  - Adição rápida de novos itens no rodapé da tabela e exclusão de itens.
  - Desconto percentual, validade em dias, nome da loja e observações gerais editáveis.
- [x] **Visualizador lado a lado ("Ver PDF Original")** para o funcionário conferir o arquivo do cliente enquanto digita os preços.
- [x] **PDF da BH Utilidades** via `jsPDF`: página de 105 mm de largura (o cliente abre no WhatsApp) e altura conforme a lista, até 500 mm, logo embutida (`src/assets/logo-pdf.jpg`), itens em blocos que não se dividem entre páginas. No celular, "Enviar PDF" abre o compartilhamento nativo; a geração precisa continuar síncrona para o navegador permitir isso.
- [x] **Uso no celular (foco principal)**: abaixo de 768px (`md`), lista e orçamento ocupam a tela inteira, os itens viram cartões e há barra fixa com total e envio. Fotos grandes são reduzidas antes do upload (`utils/image.ts`).
- [x] **Aplicativo instalável (PWA)**: `public/manifest.webmanifest`, ícones e botão "Instalar app" (`utils/install.ts`). Sem service worker de propósito: o sistema depende do servidor e não funciona offline.
- [x] **WhatsApp**: botão "Copiar WhatsApp" (texto formatado) e botão "WhatsApp" (abre `wa.me` já com o telefone do cliente e a mensagem).

### Validação já executada
- [x] `pnpm build` passa sem erros nos 3 pacotes (`@orcamento/shared`, `@orcamento/api`, `@orcamento/web`).
- [x] Smoke test ponta a ponta validado nos endpoints `/api/health`, `/api/extractors` e CRUD `/api/quotes`.

---

## 4. Endpoints da API (`http://localhost:3001`)

| Método | Rota | Descrição |
|---|---|---|
| `GET` | `/api/health` | Status da API, provedor ativo, lista de provedores e nome padrão da loja |
| `GET` | `/api/extractors` | Lista todos os provedores registrados e indica quais estão configurados |
| `GET` | `/api/usage` | Gastos com IA por mês, com detalhe por funcionário e por modelo |
| `GET` | `/api/catalog` | Lista a tabela interna de preços |
| `PATCH` | `/api/catalog/:id` | Altera o preço de um produto da tabela |
| `DELETE` | `/api/catalog/:id` | Remove um produto da tabela |
| `POST` | `/api/quotes/:id/autofill-prices` | Preenche os itens sem preço que estão na tabela |
| `POST` | `/api/quotes/:id/confirm-prices` | Marca todos os preços automáticos como conferidos |
| `GET` | `/api/quotes` | Lista todas as cotações com totais calculados |
| `GET` | `/api/quotes/:id` | Detalhes de uma cotação + lista ordenada de `items` |
| `GET` | `/api/quotes/:id/file` | Serve o PDF ou imagem original enviado pelo cliente |
| `POST` | `/api/quotes/upload` | Multipart (`file`, `customerName`, `customerPhone?`, `assignedTo?`, `notes?`, `providerId?`) |
| `POST` | `/api/quotes` | Cria cotação manual vazia (JSON) |
| `PATCH` | `/api/quotes/:id` | Atualiza metadados da cotação (cliente, status, desconto, validade, etc.) |
| `DELETE` | `/api/quotes/:id` | Exclui cotação, itens (cascade) e remove o arquivo físico de `uploads/` |
| `POST` | `/api/quotes/:id/items` | Adiciona um item à cotação |
| `PATCH` | `/api/quotes/:id/items/:itemId` | Atualiza qualquer campo do item (preço, marca, qtd, disponível, obs.) |
| `DELETE` | `/api/quotes/:id/items/:itemId` | Remove um item da cotação |

---

## 5. Como Adicionar um Novo Provedor de Extração

1. Crie um arquivo em `apps/api/src/services/extractors/<nome>.provider.ts` implementando `MaterialExtractorProvider` (de `./types.js`).
2. Reaproveite `EXTRACTION_PROMPT`, `EXTRACTION_JSON_SCHEMA` e `parseItemsFromJsonText` / `normalizeExtractedItems` de `./prompt.js`.
3. Se a API cobrar por token, chame `input.onUsage?.(...)` logo após a resposta para entrar no contador de gastos.
4. Registre o provedor em `apps/api/src/services/extractors/index.ts` usando `registerExtractorProvider(new MeuProvider())`.
5. Documente as novas variáveis de ambiente em `.env.example` e `README.md`.

O frontend descobrirá e exibirá o novo provedor automaticamente via `/api/health`.

---

## 6. Comandos Essenciais

```bash
# Instalar dependências (raiz do monorepo)
pnpm install

# Rodar API (:3001) + Web (:5173) em paralelo
pnpm dev

# Build completo (ordem: shared -> api -> web)
pnpm build

# Rodar em produção após o build (API + site na mesma porta)
pnpm start

# Checagem de tipos em todos os pacotes
pnpm typecheck
```

---

## 7. O que Ainda Precisa Fazer (Roadmap / Backlog)

### Prioridade Alta (Próximos passos mais úteis para a operação da loja)
- [ ] **Botão "Re-extrair itens do PDF"**: permitir rodar novamente a extração em um orçamento já existente (ex: depois de trocar de provedor ou configurar uma chave de IA) com opção de substituir ou mesclar os itens.
- [ ] **Sugestões por semelhança**: a tabela de preços só preenche nomes equivalentes (`productKey`); falta sugerir produtos parecidos e autocompletar ao digitar.
- [ ] **Setas `↑/↓` na planilha**: `Enter` já pula para o próximo preço; faltam as setas.
- [ ] **Exportação para Excel (`.xlsx`) / CSV**: útil para clientes construtoras que pedem a cotação em planilha.
- [ ] **Teste real com PDFs de clientes**: criar pasta `apps/api/tests/fixtures/` com exemplos reais/anonimizados de PDFs (digital, tabela complexa, escaneado) e ajustar o prompt em `extractors/prompt.ts` conforme os casos reais da loja.

### Prioridade Média (Gestão interna e equipe)
- [ ] **Cadastro simples de funcionários / filtro "Minhas cotações"**: evitar digitação livre do nome do atendente toda vez (dropdown de vendedores + salvamento do vendedor ativo no `localStorage`).
- [ ] **Dados da loja no PDF**: a logo já aparece; falta permitir configurar CNPJ, endereço, telefone e dados Pix/pagamento no banco (tela de Configurações) para sair automaticamente no cabeçalho/rodapé do PDF gerado.
- [ ] **Duplicar orçamento / Versões**: clonar uma cotação para criar uma revisão ou orçamento alternativo (ex: "Opção Econômica" vs. "Primeira Linha").
- [ ] **Reordenar itens (drag-and-drop ou botões subir/descer)**: o campo `position` já existe no banco e no `PATCH /items/:itemId`, falta apenas a UI de reordenação.
- [ ] **Importação por texto colado (WhatsApp)**: aba extra no `UploadModal` para o funcionário colar uma lista que o cliente mandou em mensagem de texto no WhatsApp e passar pelo mesmo extrator de IA.

### Prioridade Baixa / Infraestrutura e Qualidade
- [ ] **Testes automatizados** (`vitest` ou `node:test`): testes unitários para `calculateQuoteTotals`, `buildWhatsAppSummary`, `parseItemsFromJsonText`, `LocalPdfExtractorProvider` e testes de integração das rotas HTTP.
- [ ] **Autenticação interna**: login simples (usuário/senha ou PIN). Adiado por decisão do dono do projeto; sem ele, quem tiver a URL pública acessa e altera tudo.
- [ ] **Docker para rede local**: `Dockerfile` + `docker-compose.yml` com volume persistente em `DATA_DIR` (o Express já serve o frontend).
- [ ] **Backup automático do SQLite**: rotina simples para copiar `apps/api/data/orcamentos.db` periodicamente.

---

## 8. Convenções para IAs Editando Este Projeto

1. **Sempre edite `@orcamento/shared` primeiro** quando mudar contratos entre backend e frontend, e rode `pnpm build` para validar todos os workspaces juntos.
2. **Mantenha zero dependências nativas C++** no backend (prefira `node:sqlite` nativo do Node 22/24 em vez de pacotes que exigem `node-gyp` no Windows).
3. **Nunca acople lógica de provedor de IA** dentro das rotas (`apps/api/src/routes/`); toda lógica de extração deve viver em `apps/api/src/services/extractors/`.
4. **Respeite o `pnpm-workspace.yaml`**: este projeto usa pnpm 11+, onde `allowBuilds` fica em `pnpm-workspace.yaml` (não em `package.json`).
5. **Atualize este `AGENTS.md`** sempre que concluir itens do backlog ou alterar a arquitetura.
