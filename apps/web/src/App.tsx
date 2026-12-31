import { useEffect, useMemo, useState } from 'react';
import { Coins, Download, Tags, FileSpreadsheet, Plus, Search, Sparkles } from 'lucide-react';
import {
  formatCurrencyBRL,
  type QuoteDetail,
  type QuoteStatus,
  type QuoteSummary,
} from '@orcamento/shared';
import { api, type HealthInfo } from './api/client';
import { CatalogModal } from './components/CatalogModal';
import { QuoteEditor } from './components/QuoteEditor';
import { StatusBadge } from './components/StatusBadge';
import { UploadModal } from './components/UploadModal';
import { UsageModal } from './components/UsageModal';
import { useInstallApp } from './utils/install';

export function App() {
  const [health, setHealth] = useState<HealthInfo | null>(null);
  const [quotes, setQuotes] = useState<QuoteSummary[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [activeQuote, setActiveQuote] = useState<QuoteDetail | null>(null);
  const [loadingList, setLoadingList] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<QuoteStatus | 'all'>('all');
  const [uploadOpen, setUploadOpen] = useState(false);
  const [usageOpen, setUsageOpen] = useState(false);
  const [catalogOpen, setCatalogOpen] = useState(false);
  // No celular, lista e orçamento ocupam a tela inteira, um de cada vez
  const [editorOpen, setEditorOpen] = useState(false);
  const installApp = useInstallApp();

  async function refreshList(keepSelection = true) {
    try {
      const list = await api.listQuotes();
      setQuotes(list);
      if (!keepSelection && list.length > 0) {
        setSelectedId(list[0].id);
      }
    } finally {
      setLoadingList(false);
    }
  }

  useEffect(() => {
    void api.getHealth().then(setHealth).catch(() => null);
    void refreshList(false);
  }, []);

  useEffect(() => {
    // Faz o botão "voltar" do Android retornar à lista em vez de fechar o aplicativo
    const onPopState = () => setEditorOpen(false);
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  function openQuote(id: string) {
    setSelectedId(id);
    if (!editorOpen && window.matchMedia('(max-width: 767px)').matches) {
      window.history.pushState({ editor: true }, '');
      setEditorOpen(true);
    }
  }

  function closeEditor() {
    if (editorOpen) window.history.back();
  }

  useEffect(() => {
    if (!selectedId) {
      setActiveQuote(null);
      return;
    }
    let cancelled = false;
    void api
      .getQuote(selectedId)
      .then((q) => {
        if (!cancelled) setActiveQuote(q);
      })
      .catch(() => {
        if (!cancelled) setActiveQuote(null);
      });
    return () => {
      cancelled = true;
    };
  }, [selectedId]);

  const filteredQuotes = useMemo(() => {
    const q = search.trim().toLowerCase();
    return quotes.filter((item) => {
      if (statusFilter !== 'all' && item.status !== statusFilter) return false;
      if (!q) return true;
      return (
        item.customerName.toLowerCase().includes(q) ||
        item.code.toLowerCase().includes(q) ||
        (item.assignedTo ?? '').toLowerCase().includes(q)
      );
    });
  }, [quotes, search, statusFilter]);

  function handleCreated(created: QuoteDetail) {
    setUploadOpen(false);
    setActiveQuote(created);
    openQuote(created.id);
    void refreshList(true);
  }

  function handleQuoteUpdated(updated: QuoteDetail) {
    setActiveQuote(updated);
    setQuotes((prev) =>
      prev.map((q) =>
        q.id === updated.id
          ? {
              ...updated,
            }
          : q,
      ),
    );
  }

  function handleQuoteDeleted(id: string) {
    setQuotes((prev) => {
      const remaining = prev.filter((q) => q.id !== id);
      setSelectedId(remaining[0]?.id ?? null);
      return remaining;
    });
    setActiveQuote(null);
    closeEditor();
  }

  return (
    <div className="flex h-dvh w-full overflow-hidden bg-slate-50">
      {/* Sidebar esquerda */}
      <aside
        className={`w-full shrink-0 flex-col border-r border-slate-200 bg-white md:flex md:w-80 ${
          editorOpen ? 'hidden' : 'flex'
        }`}
      >
        <div className="border-b border-slate-200 p-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <img src="/logo.webp" alt="BH Utilidades" className="h-12 w-auto" />
              <div>
                <h1 className="text-sm font-bold text-slate-900 leading-tight">
                  Orçamentos
                </h1>
                <p className="text-[11px] text-slate-500 flex items-center gap-1">
                  <Sparkles className="h-3 w-3 text-blue-500" />
                  {health?.activeProvider.label ?? 'Carregando...'}
                </p>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setUploadOpen(true)}
            className="mt-3 flex w-full items-center justify-center gap-2 rounded-xl bg-blue-600 px-3 py-3 text-sm font-medium text-white shadow-xs md:py-2 hover:bg-blue-700 transition"
          >
            <Plus className="h-4 w-4" />
            Nova Lista (PDF / Foto)
          </button>

          <div className="mt-3 relative">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              placeholder="Buscar cliente, código..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full rounded-lg border border-slate-200 bg-slate-50 pl-8 pr-3 py-2.5 md:py-1.5 text-sm focus:border-blue-500 focus:bg-white focus:outline-none"
            />
          </div>

          <div className="mt-2 flex gap-1 overflow-x-auto pb-0.5">
            {(
              [
                ['all', 'Todos'],
                ['pending', 'Aguard.'],
                ['in_progress', 'Precif.'],
                ['ready', 'Prontos'],
                ['sent', 'Enviados'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setStatusFilter(key)}
                className={`rounded-md px-3 py-2 text-xs md:px-2 md:py-1 font-medium transition whitespace-nowrap ${
                  statusFilter === key
                    ? 'bg-slate-900 text-white'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex-1 overflow-y-auto divide-y divide-slate-100">
          {loadingList ? (
            <div className="p-6 text-center text-sm text-slate-400">Carregando listas...</div>
          ) : filteredQuotes.length === 0 ? (
            <div className="p-6 text-center text-sm text-slate-400">
              Nenhuma lista encontrada.
            </div>
          ) : (
            filteredQuotes.map((q) => {
              const isActive = q.id === selectedId;
              const progress =
                q.totalItems > 0 ? Math.round((q.pricedItems / q.totalItems) * 100) : 0;

              return (
                <button
                  key={q.id}
                  type="button"
                  onClick={() => openQuote(q.id)}
                  className={`w-full px-4 py-3 text-left transition ${
                    isActive
                      ? 'bg-blue-50/80 border-l-4 border-l-blue-600'
                      : 'hover:bg-slate-50 border-l-4 border-l-transparent'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <p className="truncate text-sm font-semibold text-slate-900">
                      {q.customerName}
                    </p>
                    <StatusBadge status={q.status} />
                  </div>

                  <div className="mt-1 flex items-center justify-between text-xs text-slate-500">
                    <span>#{q.code}</span>
                    <span className="font-semibold text-slate-700">
                      {formatCurrencyBRL(q.total)}
                    </span>
                  </div>

                  <div className="mt-2">
                    <div className="flex items-center justify-between text-[11px] text-slate-500 mb-1">
                      <span>
                        {q.pricedItems}/{q.totalItems} precificados
                      </span>
                      <span>{progress}%</span>
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-200">
                      <div
                        className={`h-full rounded-full transition-all ${
                          progress === 100 && q.totalItems > 0 ? 'bg-emerald-500' : 'bg-blue-500'
                        }`}
                        style={{ width: `${progress}%` }}
                      />
                    </div>
                  </div>
                </button>
              );
            })
          )}
        </div>

        <div className="flex border-t border-slate-200 pb-[env(safe-area-inset-bottom)]">
          <button
            type="button"
            onClick={() => setCatalogOpen(true)}
            className="flex flex-1 items-center justify-center gap-1.5 border-r border-slate-200 px-2 py-3.5 text-xs font-medium text-slate-600 transition hover:bg-slate-50 md:py-3"
          >
            <Tags className="h-4 w-4 shrink-0" />
            Preços
          </button>
          <button
            type="button"
            onClick={() => setUsageOpen(true)}
            className="flex flex-1 items-center justify-center gap-1.5 px-2 py-3.5 text-xs font-medium text-slate-600 transition hover:bg-slate-50 md:py-3"
          >
            <Coins className="h-4 w-4" />
            Gastos com IA
          </button>
          {installApp && (
            <button
              type="button"
              onClick={installApp}
              className="flex flex-1 items-center justify-center gap-1.5 border-l border-slate-200 px-2 py-3.5 text-xs font-medium text-blue-600 transition hover:bg-slate-50 md:py-3"
            >
              <Download className="h-4 w-4" />
              Instalar app
            </button>
          )}
        </div>
      </aside>

      {/* Conteúdo principal */}
      <main className={`min-w-0 flex-1 overflow-hidden md:block ${editorOpen ? '' : 'hidden'}`}>
        {activeQuote ? (
          <QuoteEditor
            quote={activeQuote}
            onQuoteUpdated={handleQuoteUpdated}
            onQuoteDeleted={handleQuoteDeleted}
            onBack={closeEditor}
          />
        ) : (
          <div className="flex h-full flex-col items-center justify-center p-8 text-center">
            <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-blue-100 text-blue-600 mb-4">
              <FileSpreadsheet className="h-8 w-8" />
            </div>
            <h2 className="text-xl font-bold text-slate-900">
              Painel de Orçamentos de Materiais
            </h2>
            <p className="mt-2 max-w-md text-sm text-slate-500">
              Envie o PDF ou foto da lista de materiais do cliente para extrair os itens
              automaticamente e permitir que a equipe preencha os preços rapidamente.
            </p>
            <button
              type="button"
              onClick={() => setUploadOpen(true)}
              className="mt-5 inline-flex items-center gap-2 rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-medium text-white shadow-sm hover:bg-blue-700"
            >
              <Plus className="h-4 w-4" />
              Importar Primeira Lista
            </button>
          </div>
        )}
      </main>

      <UploadModal
        open={uploadOpen}
        activeProviderLabel={health?.activeProvider.label ?? 'Extrator Local'}
        providers={health?.providers ?? []}
        onClose={() => setUploadOpen(false)}
        onCreated={handleCreated}
      />

      <CatalogModal open={catalogOpen} onClose={() => setCatalogOpen(false)} />
      <UsageModal open={usageOpen} onClose={() => setUsageOpen(false)} />
    </div>
  );
}
