import { useEffect, useRef, useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  Copy,
  ExternalLink,
  Eye,
  EyeOff,
  FileDown,
  MessageCircle,
  Plus,
  Share2,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import {
  buildWhatsAppSummary,
  calculateQuoteTotals,
  formatCurrencyBRL,
  type QuoteDetail,
  type QuoteItem,
  type QuoteStatus,
} from '@orcamento/shared';
import { api } from '../api/client';
import { formatInputPrice, parseLocalizedNumber } from '../utils/number';
import { downloadQuotePdf, shareQuotePdf } from '../utils/pdfExport';
import { StatusBadge } from './StatusBadge';

interface QuoteEditorProps {
  quote: QuoteDetail;
  onQuoteUpdated: (quote: QuoteDetail) => void;
  onQuoteDeleted: (id: string) => void;
  onBack: () => void;
}

function formatShortDate(iso: string): string {
  return new Date(iso).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });
}

const MOBILE_LABEL = 'mb-0.5 block text-xs font-medium text-slate-500 md:hidden';

interface ItemRowProps {
  item: QuoteItem;
  index: number;
  onSave: (itemId: string, patch: Partial<QuoteItem>) => Promise<void>;
  onConfirmPrice: (itemId: string) => Promise<void>;
  onDelete: (itemId: string) => Promise<void>;
}

function ItemRow({ item, index, onSave, onConfirmPrice, onDelete }: ItemRowProps) {
  const [description, setDescription] = useState(item.description);
  const [quantity, setQuantity] = useState(String(item.quantity).replace('.', ','));
  const [unit, setUnit] = useState(item.unit);
  const [brand, setBrand] = useState(item.brand ?? '');
  const [priceStr, setPriceStr] = useState(formatInputPrice(item.unitPrice));
  const [notes, setNotes] = useState(item.notes ?? '');

  useEffect(() => {
    setDescription(item.description);
    setQuantity(String(item.quantity).replace('.', ','));
    setUnit(item.unit);
    setBrand(item.brand ?? '');
    setPriceStr(formatInputPrice(item.unitPrice));
    setNotes(item.notes ?? '');
    // Compara os valores, e não o objeto: salvar uma linha recarrega todas as outras, e isso
    // não pode apagar o que está sendo digitado na próxima
  }, [item.description, item.quantity, item.unit, item.brand, item.unitPrice, item.notes]);

  const parsedPrice = parseLocalizedNumber(priceStr);
  const parsedQty = parseLocalizedNumber(quantity) ?? item.quantity;
  const lineTotal = item.available && parsedPrice !== null ? parsedQty * parsedPrice : null;

  async function commitChanges() {
    const nextQty = parseLocalizedNumber(quantity) ?? item.quantity;
    const nextPrice = parseLocalizedNumber(priceStr);
    const nextDesc = description.trim() || item.description;
    const nextUnit = unit.trim() || 'un';
    const nextBrand = brand.trim() || null;
    const nextNotes = notes.trim() || null;

    const changed =
      nextDesc !== item.description ||
      nextQty !== item.quantity ||
      nextUnit !== item.unit ||
      nextBrand !== item.brand ||
      nextPrice !== item.unitPrice ||
      nextNotes !== item.notes;

    if (!changed) return;

    await onSave(item.id, {
      description: nextDesc,
      quantity: nextQty,
      unit: nextUnit,
      brand: nextBrand,
      unitPrice: nextPrice,
      notes: nextNotes,
    });
  }

  return (
    <tr
      className={`grid grid-cols-12 gap-x-2 gap-y-2.5 border-b border-slate-200 px-3 py-3 transition md:table-row md:border-slate-100 md:hover:bg-slate-50/80 ${
        !item.available ? 'bg-slate-50/90 opacity-60' : ''
      }`}
    >
      <td className="hidden px-2 py-2 text-center text-xs text-slate-400 md:table-cell">{index + 1}</td>

      <td className="order-1 col-span-1 pt-2.5 text-center md:px-2 md:py-2">
        <input
          type="checkbox"
          aria-label="Item disponível"
          checked={item.available}
          title={item.available ? 'Item disponível' : 'Item indisponível'}
          onChange={(e) => void onSave(item.id, { available: e.target.checked })}
          className="h-5 w-5 rounded border-slate-300 md:h-4 md:w-4 text-blue-600 focus:ring-blue-500 cursor-pointer"
        />
      </td>

      <td className="order-2 col-span-10 md:min-w-40 md:px-2 md:py-1.5">
        <textarea
          rows={1}
          aria-label="Descrição"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          onBlur={() => void commitChanges()}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              e.currentTarget.blur();
            }
          }}
          className={`block w-full resize-none field-sizing-content rounded border border-transparent bg-transparent px-1.5 py-2 text-sm md:py-1 hover:border-slate-200 focus:border-blue-500 focus:bg-white focus:outline-none ${
            !item.available ? 'line-through text-slate-500' : 'text-slate-900 font-medium'
          }`}
        />
      </td>

      <td className="order-4 col-span-3 md:w-20 md:min-w-18 md:px-1.5 md:py-1.5">
        <span className={MOBILE_LABEL}>Qtd</span>
        <input
          type="text"
          inputMode="decimal"
          value={quantity}
          onChange={(e) => setQuantity(e.target.value)}
          onBlur={() => void commitChanges()}
          className="w-full rounded border border-slate-200 bg-white px-2 py-2 text-right md:py-1 text-sm focus:border-blue-500 focus:outline-none"
        />
      </td>

      <td className="order-5 col-span-3 md:w-16 md:min-w-15 md:px-1.5 md:py-1.5">
        <span className={MOBILE_LABEL}>Un</span>
        <input
          type="text"
          value={unit}
          onChange={(e) => setUnit(e.target.value)}
          onBlur={() => void commitChanges()}
          className="w-full rounded border border-slate-200 bg-white px-2 py-2 text-center md:py-1 text-sm focus:border-blue-500 focus:outline-none"
        />
      </td>

      <td className="order-7 col-span-6 md:w-32 md:min-w-24 md:px-1.5 md:py-1.5">
        <input
          type="text"
          placeholder="Marca"
          value={brand}
          onChange={(e) => setBrand(e.target.value)}
          onBlur={() => void commitChanges()}
          className="w-full rounded border border-slate-200 bg-transparent px-2 py-2 text-sm md:border-transparent md:py-1 text-slate-700 hover:border-slate-200 focus:border-blue-500 focus:bg-white focus:outline-none"
        />
      </td>

      <td className="order-6 col-span-6 md:w-32 md:min-w-28 md:px-1.5 md:py-1.5">
        <span className={MOBILE_LABEL}>Preço unitário</span>
        <div className="relative">
          <span className="pointer-events-none absolute left-2 top-1/2 -translate-y-1/2 text-xs text-slate-400">
            R$
          </span>
          <input
            type="text"
            inputMode="decimal"
            placeholder="0,00"
            aria-label="Preço unitário"
            data-price-input
            enterKeyHint="next"
            disabled={!item.available}
            value={priceStr}
            onChange={(e) => setPriceStr(e.target.value)}
            onBlur={() => void commitChanges()}
            onKeyDown={(e) => {
              if (e.key !== 'Enter') return;
              const prices = [
                ...document.querySelectorAll<HTMLInputElement>('[data-price-input]:enabled'),
              ];
              const next = prices[prices.indexOf(e.currentTarget) + 1];
              if (next) next.focus();
              else e.currentTarget.blur();
            }}
            className={`w-full rounded border py-2 pl-8 pr-2 text-right md:py-1 md:pl-7 text-sm font-medium focus:border-blue-500 focus:outline-none ${
              item.autoPriceDate
                ? 'border-blue-500 bg-blue-50 text-slate-900'
                : parsedPrice !== null
                ? 'border-emerald-300 bg-emerald-50/40 text-slate-900'
                : 'border-amber-300 bg-amber-50/40 text-slate-900'
            } disabled:bg-slate-100 disabled:border-slate-200`}
          />
        </div>
        {item.autoPriceDate && (
          <button
            type="button"
            onClick={() => void onConfirmPrice(item.id)}
            className="mt-1 flex w-full items-center justify-center gap-1 rounded bg-blue-600 px-1.5 py-1.5 text-xs font-medium text-white hover:bg-blue-700 md:py-1"
          >
            <Check className="h-3.5 w-3.5 shrink-0" />
            Preço de {formatShortDate(item.autoPriceDate)}: ok
          </button>
        )}
      </td>

      <td className="order-9 col-span-12 flex items-center justify-between text-right text-sm font-semibold whitespace-nowrap text-slate-800 md:table-cell md:w-28 md:px-2 md:py-2">
        <span className="text-xs font-medium text-slate-500 md:hidden">Subtotal</span>
        {lineTotal !== null ? formatCurrencyBRL(lineTotal) : '—'}
      </td>

      <td className="order-8 col-span-6 md:w-36 md:min-w-20 md:px-1.5 md:py-1.5">
        <input
          type="text"
          placeholder="Obs."
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          onBlur={() => void commitChanges()}
          className="w-full rounded border border-slate-200 bg-transparent px-2 py-2 text-xs md:border-transparent md:py-1 text-slate-600 hover:border-slate-200 focus:border-blue-500 focus:bg-white focus:outline-none"
        />
      </td>

      <td className="order-3 col-span-1 flex justify-end md:table-cell md:w-10 md:px-2 md:py-2 md:text-center">
        <button
          type="button"
          onClick={() => void onDelete(item.id)}
          title="Remover item"
          aria-label="Remover item"
          className="-mr-1.5 rounded p-2 text-slate-400 md:mr-0 md:p-1 hover:bg-red-50 hover:text-red-600"
        >
          <Trash2 className="h-4 w-4" />
        </button>
      </td>
    </tr>
  );
}

export function QuoteEditor({
  quote,
  onQuoteUpdated,
  onQuoteDeleted,
  onBack,
}: QuoteEditorProps) {
  const [showSource, setShowSource] = useState(false);
  const [copiedWhatsApp, setCopiedWhatsApp] = useState(false);
  const [priceNotice, setPriceNotice] = useState<string | null>(null);
  const [filling, setFilling] = useState(false);
  // Envio que aguarda a pessoa decidir sobre preços ainda não conferidos
  const [pendingSend, setPendingSend] = useState<((quote: QuoteDetail) => void) | null>(null);
  const latestQuote = useRef(quote);
  latestQuote.current = quote;
  const pendingSave = useRef<Promise<unknown> | null>(null);

  // Novo item rápido
  const [newDesc, setNewDesc] = useState('');
  const [newQty, setNewQty] = useState('1');
  const [newUnit, setNewUnit] = useState('un');
  const [newPrice, setNewPrice] = useState('');

  // Campos de cabeçalho editáveis
  const [customerName, setCustomerName] = useState(quote.customerName);
  const [customerPhone, setCustomerPhone] = useState(quote.customerPhone ?? '');
  const [assignedTo, setAssignedTo] = useState(quote.assignedTo ?? '');
  const [storeName, setStoreName] = useState(quote.storeName);
  const [discountPercent, setDiscountPercent] = useState(String(quote.discountPercent));
  const [validDays, setValidDays] = useState(String(quote.validDays));
  const [notes, setNotes] = useState(quote.notes ?? '');

  useEffect(() => {
    setCustomerName(quote.customerName);
    setCustomerPhone(quote.customerPhone ?? '');
    setAssignedTo(quote.assignedTo ?? '');
    setStoreName(quote.storeName);
    setDiscountPercent(String(quote.discountPercent));
    setValidDays(String(quote.validDays));
    setNotes(quote.notes ?? '');
    setShowSource(false);
    setPriceNotice(null);
    setPendingSend(null);
  }, [quote.id]);

  const totals = calculateQuoteTotals(quote.items, quote.discountPercent);
  const unconfirmedCount = quote.items.filter((i) => i.available && i.autoPriceDate).length;
  const unpricedCount = quote.items.filter((i) => i.available && i.unitPrice === null).length;
  const hasSourceFile = Boolean(quote.sourceFilePath);
  const isSourceImage = quote.sourceMimeType?.startsWith('image/');

  /** Executa uma alteração e guarda a promessa, para um envio logo em seguida esperar por ela. */
  function applyChange(change: () => Promise<QuoteDetail>): Promise<void> {
    const task = change().then((updated) => {
      latestQuote.current = updated;
      onQuoteUpdated(updated);
    });
    const tracked: Promise<unknown> = Promise.allSettled([pendingSave.current, task]).then(() => {
      if (pendingSave.current === tracked) pendingSave.current = null;
    });
    pendingSave.current = tracked;
    return task;
  }

  function saveHeader(patch: Parameters<typeof api.updateQuote>[1]) {
    return applyChange(() => api.updateQuote(quote.id, patch));
  }

  /** Todo envio ao cliente passa por aqui: usa os dados já salvos e avisa sobre preços a conferir. */
  async function requestSend(send: (quote: QuoteDetail) => void) {
    // Sem nada pendente, não pode haver espera: o compartilhamento exige resposta direta ao toque
    if (pendingSave.current) await pendingSave.current;
    const current = latestQuote.current;
    if (current.items.some((i) => i.available && i.autoPriceDate)) {
      setPendingSend(() => send);
    } else {
      send(current);
    }
  }

  async function handleAutofill() {
    setFilling(true);
    try {
      if (pendingSave.current) await pendingSave.current;
      let filled = 0;
      await applyChange(async () => {
        const result = await api.autofillPrices(quote.id);
        filled = result.filled;
        return result.quote;
      });
      const missing = latestQuote.current.items.filter(
        (i) => i.available && i.unitPrice === null,
      ).length;
      const filledText =
        filled === 0
          ? 'Nenhum destes itens está na tabela de preços ainda.'
          : filled === 1
            ? '1 preço preenchido.'
            : `${filled} preços preenchidos.`;
      const missingText =
        missing === 0
          ? ''
          : ` ${missing === 1 ? 'Falta 1 item' : `Faltam ${missing} itens`}: digite o preço uma vez e ele fica guardado.`;
      setPriceNotice(filledText + missingText);
    } catch {
      setPriceNotice('Não foi possível preencher os preços. Tente de novo.');
    } finally {
      setFilling(false);
    }
  }

  function handleConfirmPrice(itemId: string) {
    return applyChange(async () => {
      await api.updateItem(quote.id, itemId, { confirmPrice: true });
      return api.getQuote(quote.id);
    });
  }

  function handleConfirmAll() {
    setPriceNotice(null);
    return applyChange(() => api.confirmPrices(quote.id));
  }

  function handleSaveItem(itemId: string, patch: Partial<QuoteItem>) {
    return applyChange(async () => {
      const { item, replacedPrice } = await api.updateItem(quote.id, itemId, {
        description: patch.description,
        quantity: patch.quantity,
        unit: patch.unit,
        brand: patch.brand,
        unitPrice: patch.unitPrice,
        available: patch.available,
        notes: patch.notes,
      });
      if (replacedPrice !== null && item.unitPrice !== null) {
        setPriceNotice(
          `Tabela de preços atualizada: ${item.description} passou de ${formatCurrencyBRL(replacedPrice)} para ${formatCurrencyBRL(item.unitPrice)}.`,
        );
      }
      return api.getQuote(quote.id);
    });
  }

  function handleDeleteItem(itemId: string) {
    return applyChange(async () => {
      await api.deleteItem(quote.id, itemId);
      return api.getQuote(quote.id);
    });
  }

  async function handleAddItem(e: FormEvent) {
    e.preventDefault();
    if (!newDesc.trim()) return;

    await api.addItem(quote.id, {
      description: newDesc.trim(),
      quantity: parseLocalizedNumber(newQty) ?? 1,
      unit: newUnit.trim() || 'un',
      unitPrice: parseLocalizedNumber(newPrice),
      available: true,
    });

    setNewDesc('');
    setNewQty('1');
    setNewUnit('un');
    setNewPrice('');

    const refreshed = await api.getQuote(quote.id);
    onQuoteUpdated(refreshed);
  }

  function handleToggleSource() {
    // Navegadores de celular não mostram PDF dentro da página
    if (!isSourceImage && window.matchMedia('(pointer: coarse)').matches) {
      window.open(api.getFileUrl(quote.id), '_blank', 'noopener,noreferrer');
      return;
    }
    setShowSource((prev) => !prev);
  }

  async function handleCopyWhatsApp(quote: QuoteDetail) {
    const summary = buildWhatsAppSummary(quote);
    await navigator.clipboard.writeText(summary);
    setCopiedWhatsApp(true);
    setTimeout(() => setCopiedWhatsApp(false), 2500);
  }

  function handleOpenWhatsAppWeb(quote: QuoteDetail) {
    const summary = buildWhatsAppSummary(quote);
    const digits = (quote.customerPhone || '').replace(/\D/g, '');
    const phoneWithCountry =
      digits.length === 10 || digits.length === 11 ? `55${digits}` : digits;
    const url = phoneWithCountry
      ? `https://wa.me/${phoneWithCountry}?text=${encodeURIComponent(summary)}`
      : `https://wa.me/?text=${encodeURIComponent(summary)}`;
    window.open(url, '_blank', 'noopener,noreferrer');
  }

  async function handleDeleteQuote() {
    if (!window.confirm(`Excluir o orçamento #${quote.code} de ${quote.customerName}?`)) {
      return;
    }
    await api.deleteQuote(quote.id);
    onQuoteDeleted(quote.id);
  }

  return (
    <div className="flex h-full flex-col overflow-hidden">
      {/* Topbar do Orçamento */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-white px-3 py-3 md:px-6 md:py-4">
        <div className="flex w-full items-center gap-2 md:w-auto">
          <button
            type="button"
            onClick={onBack}
            aria-label="Voltar para a lista"
            className="rounded-lg p-2 text-slate-600 hover:bg-slate-100 md:hidden"
          >
            <ArrowLeft className="h-5 w-5" />
          </button>
          <div className="min-w-0 flex-1">
            <div className="flex items-center justify-between gap-2.5 md:justify-start">
              <h1 className="truncate text-base font-bold text-slate-900 md:text-lg">#{quote.code}</h1>
              <span className="hidden md:inline-flex">
                <StatusBadge status={quote.status} />
              </span>
              <select
                value={quote.status}
                aria-label="Status do orçamento"
                onChange={(e) => void saveHeader({ status: e.target.value as QuoteStatus })}
                className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-xs font-medium text-slate-700 focus:border-blue-500 focus:outline-none"
              >
                <option value="pending">Aguardando</option>
                <option value="in_progress">Precificando</option>
                <option value="ready">Pronto</option>
                <option value="sent">Enviado</option>
              </select>
            </div>
            <p className="mt-0.5 truncate text-xs text-slate-500">
              {totals.pricedItems} de {totals.totalItems} itens precificados
              {quote.sourceFileName ? ` • Arquivo: ${quote.sourceFileName}` : ' • Lista manual'}
            </p>
          </div>
        </div>

        <div className="flex w-full items-stretch gap-1.5 md:w-auto md:flex-wrap md:items-center md:gap-2">
          {hasSourceFile && (
            <button
              type="button"
              onClick={handleToggleSource}
              className={`flex flex-1 flex-col items-center justify-center gap-1 rounded-lg border px-1 py-2 text-xs font-medium transition md:inline-flex md:flex-none md:flex-row md:gap-1.5 md:px-3 md:py-1.5 md:text-sm ${
                showSource
                  ? 'border-blue-600 bg-blue-50 text-blue-700'
                  : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              {showSource ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              {showSource ? 'Ocultar' : 'Original'}
            </button>
          )}

          <button
            type="button"
            onClick={() => void requestSend((q) => void handleCopyWhatsApp(q))}
            className="flex flex-1 flex-col items-center justify-center gap-1 rounded-lg border border-emerald-600 bg-emerald-50 px-1 py-2 text-xs md:inline-flex md:flex-none md:flex-row md:gap-1.5 md:px-3 md:py-1.5 md:text-sm font-medium text-emerald-700 hover:bg-emerald-100"
          >
            {copiedWhatsApp ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
            {copiedWhatsApp ? 'Copiado!' : 'Copiar'}
          </button>

          <button
            type="button"
            onClick={() => void requestSend(handleOpenWhatsAppWeb)}
            title="Enviar o orçamento em texto pelo WhatsApp"
            className="flex flex-1 flex-col items-center justify-center gap-1 rounded-lg bg-emerald-600 px-1 py-2 text-xs md:inline-flex md:flex-none md:flex-row md:gap-1.5 md:px-3 md:py-1.5 md:text-sm font-medium text-white hover:bg-emerald-700"
          >
            <MessageCircle className="h-4 w-4" />
            WhatsApp
          </button>

          <button
            type="button"
            onClick={() => void requestSend(downloadQuotePdf)}
            className="flex flex-1 flex-col items-center justify-center gap-1 rounded-lg bg-blue-600 px-1 py-2 text-xs md:inline-flex md:flex-none md:flex-row md:gap-1.5 md:px-3 md:py-1.5 md:text-sm font-medium text-white hover:bg-blue-700"
          >
            <FileDown className="h-4 w-4" />
            Baixar PDF
          </button>

          <button
            type="button"
            onClick={() => void handleDeleteQuote()}
            title="Excluir orçamento"
            aria-label="Excluir orçamento"
            className="rounded-lg border border-slate-200 p-2.5 md:p-1.5 text-slate-400 hover:border-red-200 hover:bg-red-50 hover:text-red-600"
          >
            <Trash2 className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Área principal (com painel dividido opcional para o PDF original) */}
      <div className="flex flex-1 overflow-hidden">
        <div className="flex-1 space-y-4 overflow-y-auto p-3 md:space-y-5 md:p-6">
          {quote.extractionWarning && (
            <div className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
              <AlertTriangle className="h-5 w-5 shrink-0 text-amber-600 mt-0.5" />
              <div>{quote.extractionWarning}</div>
            </div>
          )}

          {/* Dados do Cliente e da Loja */}
          <div className="grid grid-cols-2 gap-3 rounded-xl border border-slate-200 bg-white p-3 md:p-4 lg:grid-cols-4">
            <div className="col-span-2 sm:col-span-1">
              <label className="block text-xs font-medium text-slate-500 mb-1">Cliente</label>
              <input
                type="text"
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
                onBlur={() => {
                  if (customerName.trim() && customerName !== quote.customerName) {
                    void saveHeader({ customerName: customerName.trim() });
                  }
                }}
                className="w-full rounded-lg border border-slate-200 px-2.5 py-2 md:py-1.5 text-sm font-medium focus:border-blue-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-500 mb-1">
                WhatsApp / Telefone
              </label>
              <input
                type="tel"
                value={customerPhone}
                onChange={(e) => setCustomerPhone(e.target.value)}
                onBlur={() => {
                  const next = customerPhone.trim() || null;
                  if (next !== quote.customerPhone) void saveHeader({ customerPhone: next });
                }}
                className="w-full rounded-lg border border-slate-200 px-2.5 py-2 md:py-1.5 text-sm focus:border-blue-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-500 mb-1">
                Atendente
              </label>
              <input
                type="text"
                placeholder="Nome do funcionário"
                value={assignedTo}
                onChange={(e) => setAssignedTo(e.target.value)}
                onBlur={() => {
                  const next = assignedTo.trim() || null;
                  if (next !== quote.assignedTo) void saveHeader({ assignedTo: next });
                }}
                className="w-full rounded-lg border border-slate-200 px-2.5 py-2 md:py-1.5 text-sm focus:border-blue-500 focus:outline-none"
              />
            </div>

            <div className="hidden sm:block">
              <label className="block text-xs font-medium text-slate-500 mb-1">
                Nome da Loja (no PDF)
              </label>
              <input
                type="text"
                value={storeName}
                onChange={(e) => setStoreName(e.target.value)}
                onBlur={() => {
                  if (storeName.trim() && storeName !== quote.storeName) {
                    void saveHeader({ storeName: storeName.trim() });
                  }
                }}
                className="w-full rounded-lg border border-slate-200 px-2.5 py-2 md:py-1.5 text-sm focus:border-blue-500 focus:outline-none"
              />
            </div>
          </div>

          {/* Preços automáticos */}
          {(unpricedCount > 0 || unconfirmedCount > 0 || priceNotice) && (
            <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-3 md:p-4">
              {unpricedCount > 0 && (
                <button
                  type="button"
                  onClick={() => void handleAutofill()}
                  disabled={filling}
                  className="flex w-full items-center justify-center gap-2 rounded-xl border border-blue-600 px-4 py-3 text-sm font-semibold text-blue-700 hover:bg-blue-50 disabled:opacity-60 md:w-auto md:py-2"
                >
                  <Sparkles className="h-4 w-4" />
                  {filling ? 'Preenchendo...' : 'Preencher preços conhecidos'}
                </button>
              )}
              {priceNotice && (
                <p role="status" className="text-sm text-slate-700">
                  {priceNotice}
                </p>
              )}
              {unconfirmedCount > 0 && (
                <div className="rounded-lg bg-amber-50 px-3 py-3 text-sm text-amber-900">
                  <p>
                    <strong>
                      {unconfirmedCount === 1
                        ? 'Confira 1 preço automático.'
                        : `Confira ${unconfirmedCount} preços automáticos.`}
                    </strong>{' '}
                    Eles vieram de orçamentos anteriores e podem ter mudado. Se algum mudou, corrija
                    no item e a tabela é atualizada junto.
                  </p>
                  <button
                    type="button"
                    onClick={() => void handleConfirmAll()}
                    className="mt-2 inline-flex items-center gap-1.5 rounded-lg border border-amber-300 bg-white px-3 py-2 text-sm font-medium text-amber-900 hover:bg-amber-100 md:py-1.5"
                  >
                    <Check className="h-4 w-4" />
                    Conferi todos
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Tabela de Itens */}
          <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xs">
            <div className="overflow-x-auto">
              <table className="block w-full border-collapse text-left md:table">
                <thead className="hidden md:table-header-group">
                  <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold uppercase tracking-wider text-slate-500">
                    <th className="px-2 py-3 text-center w-8">#</th>
                    <th className="px-2 py-3 text-center w-10" title="Disponível em estoque">
                      Disp.
                    </th>
                    <th className="px-2 py-3">Material / Descrição</th>
                    <th className="px-2 py-3 text-right">Qtd</th>
                    <th className="px-2 py-3 text-center">Un</th>
                    <th className="px-2 py-3">Marca</th>
                    <th className="px-2 py-3 text-right">Preço Unit.</th>
                    <th className="px-2 py-3 text-right">Subtotal</th>
                    <th className="px-2 py-3">Obs.</th>
                    <th className="px-2 py-3 w-10" />
                  </tr>
                </thead>
                <tbody className="block md:table-row-group">
                  {quote.items.length === 0 ? (
                    <tr className="block md:table-row">
                      <td colSpan={10} className="block px-4 md:table-cell py-10 text-center text-sm text-slate-500">
                        Nenhum item nesta lista ainda. Adicione o primeiro material abaixo.
                      </td>
                    </tr>
                  ) : (
                    quote.items.map((item, idx) => (
                      <ItemRow
                        key={item.id}
                        item={item}
                        index={idx}
                        onSave={handleSaveItem}
                        onConfirmPrice={handleConfirmPrice}
                        onDelete={handleDeleteItem}
                      />
                    ))
                  )}
                </tbody>
              </table>
            </div>

            {/* Adicionar novo item rápido */}
            <form
              onSubmit={(e) => void handleAddItem(e)}
              className="flex flex-wrap items-center gap-2 border-t border-slate-200 bg-slate-50/70 px-3 py-2.5"
            >
              <input
                type="text"
                placeholder="Adicionar novo material..."
                value={newDesc}
                onChange={(e) => setNewDesc(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 md:w-auto md:min-w-[200px] md:flex-1 md:py-1.5 text-sm focus:border-blue-500 focus:outline-none"
              />
              <input
                type="text"
                inputMode="decimal"
                placeholder="Qtd"
                value={newQty}
                onChange={(e) => setNewQty(e.target.value)}
                className="w-16 rounded-lg border border-slate-300 bg-white px-2.5 py-2.5 md:w-20 md:py-1.5 text-right text-sm focus:border-blue-500 focus:outline-none"
              />
              <input
                type="text"
                placeholder="Un"
                value={newUnit}
                onChange={(e) => setNewUnit(e.target.value)}
                className="w-16 rounded-lg border border-slate-300 bg-white px-2.5 py-2.5 md:py-1.5 text-center text-sm focus:border-blue-500 focus:outline-none"
              />
              <input
                type="text"
                inputMode="decimal"
                placeholder="Preço (R$)"
                value={newPrice}
                onChange={(e) => setNewPrice(e.target.value)}
                className="w-28 min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-2.5 py-2.5 md:flex-none md:py-1.5 text-right text-sm focus:border-blue-500 focus:outline-none"
              />
              <button
                type="submit"
                disabled={!newDesc.trim()}
                className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-3 py-2.5 md:py-1.5 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-40"
              >
                <Plus className="h-4 w-4" />
                Adicionar
              </button>
            </form>
          </div>

          {/* Rodapé: Observações + Resumo Financeiro */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
            <div className="lg:col-span-2 rounded-xl border border-slate-200 bg-white p-4 space-y-3">
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                <div>
                  <label className="block text-xs font-medium text-slate-500 mb-1">
                    Desconto (%)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    step={0.5}
                    value={discountPercent}
                    onChange={(e) => setDiscountPercent(e.target.value)}
                    onBlur={() => {
                      const val = Math.min(100, Math.max(0, Number(discountPercent) || 0));
                      if (val !== quote.discountPercent) void saveHeader({ discountPercent: val });
                    }}
                    className="w-full rounded-lg border border-slate-200 px-2.5 py-2 md:py-1.5 text-sm focus:border-blue-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-500 mb-1">
                    Validade (dias)
                  </label>
                  <input
                    type="number"
                    min={1}
                    value={validDays}
                    onChange={(e) => setValidDays(e.target.value)}
                    onBlur={() => {
                      const val = Math.max(1, Math.round(Number(validDays) || 7));
                      if (val !== quote.validDays) void saveHeader({ validDays: val });
                    }}
                    className="w-full rounded-lg border border-slate-200 px-2.5 py-2 md:py-1.5 text-sm focus:border-blue-500 focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1">
                  Observações gerais (aparece no PDF e WhatsApp)
                </label>
                <textarea
                  rows={2}
                  placeholder="Condições de pagamento, frete, prazo de entrega..."
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  onBlur={() => {
                    const next = notes.trim() || null;
                    if (next !== quote.notes) void saveHeader({ notes: next });
                  }}
                  className="w-full rounded-lg border border-slate-200 px-2.5 py-2 md:py-1.5 text-sm focus:border-blue-500 focus:outline-none"
                />
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-slate-900 p-5 text-white flex flex-col justify-between">
              <div className="space-y-2 text-sm">
                <div className="flex justify-between text-slate-300">
                  <span>Subtotal</span>
                  <span>{formatCurrencyBRL(totals.subtotal)}</span>
                </div>
                {quote.discountPercent > 0 && (
                  <div className="flex justify-between text-emerald-400">
                    <span>Desconto ({quote.discountPercent}%)</span>
                    <span>-{formatCurrencyBRL(totals.discountValue)}</span>
                  </div>
                )}
              </div>

              <div className="mt-4 border-t border-slate-700 pt-3 flex items-baseline justify-between">
                <span className="text-sm font-medium text-slate-300">TOTAL</span>
                <span className="text-2xl font-bold tracking-tight">
                  {formatCurrencyBRL(totals.total)}
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Painel lateral com o PDF ou Imagem Original */}
        {showSource && hasSourceFile && (
          <div className="fixed inset-0 z-40 flex flex-col border-l border-slate-200 bg-slate-100 md:static md:w-[42%] md:min-w-[340px]">
            <div className="flex items-center justify-between gap-2 border-b border-slate-200 bg-white px-4 py-2.5">
              <span className="min-w-0 flex-1 truncate text-xs font-semibold text-slate-700">
                Documento Original: {quote.sourceFileName}
              </span>
              <a
                href={api.getFileUrl(quote.id)}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex shrink-0 items-center gap-1 text-xs font-medium text-blue-600 hover:underline"
              >
                Abrir em nova aba
                <ExternalLink className="h-3.5 w-3.5" />
              </a>
              <button
                type="button"
                onClick={() => setShowSource(false)}
                aria-label="Fechar documento original"
                className="ml-1 rounded-lg p-2 text-slate-500 hover:bg-slate-100 md:hidden"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="flex-1 overflow-auto p-2">
              {isSourceImage ? (
                <img
                  src={api.getFileUrl(quote.id)}
                  alt={quote.sourceFileName ?? 'Lista original'}
                  className="mx-auto max-w-full rounded-lg shadow-xs"
                />
              ) : (
                <iframe
                  src={api.getFileUrl(quote.id)}
                  title="PDF Original"
                  className="h-full w-full rounded-lg border border-slate-200 bg-white"
                />
              )}
            </div>
          </div>
        )}
      </div>

      {pendingSend && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 p-3 sm:items-center">
          <div
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="unconfirmed-title"
            className="w-full max-w-sm rounded-2xl bg-white p-5 shadow-2xl"
          >
            <h2 id="unconfirmed-title" className="text-lg font-semibold text-slate-900">
              {unconfirmedCount === 1
                ? '1 preço ainda não foi conferido'
                : `${unconfirmedCount} preços ainda não foram conferidos`}
            </h2>
            <p className="mt-2 text-sm text-slate-600">
              Eles foram preenchidos pela tabela e podem estar desatualizados.
            </p>
            <div className="mt-5 space-y-2">
              <button
                type="button"
                autoFocus
                onClick={() => setPendingSend(null)}
                className="w-full rounded-xl bg-blue-600 px-4 py-3 text-sm font-semibold text-white hover:bg-blue-700"
              >
                Voltar e conferir
              </button>
              <button
                type="button"
                onClick={() => {
                  setPendingSend(null);
                  pendingSend(latestQuote.current);
                }}
                className="w-full rounded-xl border border-slate-300 px-4 py-3 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                Enviar assim mesmo
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Barra fixa do celular: total e envio sempre ao alcance do polegar */}
      <div className="flex items-center justify-between gap-3 border-t border-slate-200 bg-white px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] md:hidden">
        <div className="min-w-0">
          <p className="text-xs text-slate-500">Total</p>
          <p className="truncate text-xl font-bold text-slate-900 tabular-nums">
            {formatCurrencyBRL(totals.total)}
          </p>
        </div>
        <button
          type="button"
          onClick={() => void requestSend((q) => void shareQuotePdf(q))}
          className="inline-flex shrink-0 items-center gap-2 rounded-xl bg-blue-600 px-5 py-3 text-base font-semibold text-white active:bg-blue-700"
        >
          <Share2 className="h-5 w-5" />
          Enviar PDF
        </button>
      </div>
    </div>
  );
}
