import { useEffect, useMemo, useState } from 'react';
import { Loader2, Search, Trash2, X } from 'lucide-react';
import { formatCurrencyBRL, type CatalogProduct } from '@orcamento/shared';
import { api } from '../api/client';
import { formatInputPrice, parseLocalizedNumber } from '../utils/number';

interface CatalogModalProps {
  open: boolean;
  onClose: () => void;
}

function normalize(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

function ProductRow({
  product,
  onSavePrice,
  onDelete,
}: {
  product: CatalogProduct;
  onSavePrice: (product: CatalogProduct, price: number) => void;
  onDelete: (product: CatalogProduct) => void;
}) {
  const [price, setPrice] = useState(formatInputPrice(product.unitPrice));

  useEffect(() => setPrice(formatInputPrice(product.unitPrice)), [product.unitPrice]);

  function commit() {
    const next = parseLocalizedNumber(price);
    if (next === null || next <= 0) {
      setPrice(formatInputPrice(product.unitPrice));
    } else if (next !== product.unitPrice) {
      onSavePrice(product, next);
    }
  }

  return (
    <li className="flex items-center gap-2 border-b border-slate-100 py-2.5">
      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium break-words text-slate-900">{product.description}</p>
        <p className="text-xs text-slate-500">
          por {product.unit}
          {product.brand ? `, ${product.brand}` : ''}. Conferido em{' '}
          {new Date(product.updatedAt).toLocaleDateString('pt-BR')}
        </p>
      </div>
      <div className="relative w-28 shrink-0">
        <span className="pointer-events-none absolute top-1/2 left-2 -translate-y-1/2 text-xs text-slate-400">
          R$
        </span>
        <input
          type="text"
          inputMode="decimal"
          aria-label={`Preço de ${product.description}`}
          value={price}
          onChange={(e) => setPrice(e.target.value)}
          onBlur={commit}
          onKeyDown={(e) => {
            if (e.key === 'Enter') e.currentTarget.blur();
          }}
          className="w-full rounded-lg border border-slate-300 py-2 pr-2 pl-8 text-right text-sm font-medium focus:border-blue-500 focus:outline-none"
        />
      </div>
      <button
        type="button"
        onClick={() => onDelete(product)}
        aria-label={`Remover ${product.description} da tabela`}
        className="-mr-1.5 rounded p-2 text-slate-400 hover:bg-red-50 hover:text-red-600"
      >
        <Trash2 className="h-4 w-4" />
      </button>
    </li>
  );
}

export function CatalogModal({ open, onClose }: CatalogModalProps) {
  const [products, setProducts] = useState<CatalogProduct[] | null>(null);
  const [search, setSearch] = useState('');
  const [error, setError] = useState<string | null>(null);

  async function run(action: Promise<CatalogProduct[]>) {
    try {
      setProducts(await action);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao acessar a tabela de preços.');
    }
  }

  useEffect(() => {
    if (!open) return;
    setProducts(null);
    setSearch('');
    void run(api.listCatalog());
  }, [open]);

  const filtered = useMemo(() => {
    const words = normalize(search).split(/\s+/).filter(Boolean);
    return (products ?? []).filter((product) => {
      const text = normalize(`${product.description} ${product.brand ?? ''}`);
      return words.every((word) => text.includes(word));
    });
  }, [products, search]);

  if (!open) return null;

  function handleDelete(product: CatalogProduct) {
    const label = `${product.description} (${formatCurrencyBRL(product.unitPrice)})`;
    if (!window.confirm(`Remover ${label} da tabela de preços?`)) return;
    void run(api.deleteCatalogProduct(product.id));
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-2 backdrop-blur-xs sm:p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="catalog-title"
        className="flex max-h-full w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl"
      >
        <div className="flex items-center justify-between border-b border-slate-200 px-4 py-4 sm:px-6">
          <h2 id="catalog-title" className="text-lg font-semibold text-slate-900">
            Tabela de preços
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="px-4 pt-4 sm:px-6">
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              placeholder="Buscar produto..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full rounded-lg border border-slate-200 bg-slate-50 py-2.5 pr-3 pl-8 text-sm focus:border-blue-500 focus:bg-white focus:outline-none"
            />
          </div>
        </div>

        <div className="min-h-40 overflow-y-auto px-4 py-2 sm:px-6">
          {error && (
            <div className="my-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
              {error}
            </div>
          )}
          {!products ? (
            !error && <Loader2 className="mx-auto my-8 h-6 w-6 animate-spin text-slate-400" />
          ) : filtered.length === 0 ? (
            <p className="py-8 text-center text-sm text-slate-500">
              {products.length === 0
                ? 'A tabela ainda está vazia. Cada preço que você colocar em um orçamento é guardado aqui.'
                : 'Nenhum produto encontrado.'}
            </p>
          ) : (
            <ul>
              {filtered.map((product) => (
                <ProductRow
                  key={product.id}
                  product={product}
                  onSavePrice={(target, price) => void run(api.updateCatalogPrice(target.id, price))}
                  onDelete={handleDelete}
                />
              ))}
            </ul>
          )}
        </div>
        <p className="border-t border-slate-100 px-4 py-3 text-xs text-slate-500 sm:px-6">
          Alterar um preço aqui vale para os próximos preenchimentos. Orçamentos prontos não mudam.
        </p>
      </div>
    </div>
  );
}
