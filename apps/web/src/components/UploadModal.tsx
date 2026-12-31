import { useRef, useState, type DragEvent, type FormEvent } from 'react';
import { Camera, FileUp, FileText, Loader2, Sparkles, X, ClipboardList } from 'lucide-react';
import type { ExtractorProviderInfo, QuoteDetail } from '@orcamento/shared';
import { api } from '../api/client';
import { shrinkPhoto } from '../utils/image';

interface UploadModalProps {
  open: boolean;
  activeProviderLabel: string;
  providers: ExtractorProviderInfo[];
  onClose: () => void;
  onCreated: (quote: QuoteDetail) => void;
}

export function UploadModal({
  open,
  activeProviderLabel,
  providers,
  onClose,
  onCreated,
}: UploadModalProps) {
  const [mode, setMode] = useState<'file' | 'manual'>('file');
  const [file, setFile] = useState<File | null>(null);
  const [providerId, setProviderId] = useState<string>('auto');
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [assignedTo, setAssignedTo] = useState('');
  const [notes, setNotes] = useState('');
  const [dragging, setDragging] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const cameraRef = useRef<HTMLInputElement>(null);

  if (!open) return null;

  function resetForm() {
    setFile(null);
    setProviderId('auto');
    setCustomerName('');
    setCustomerPhone('');
    setAssignedTo('');
    setNotes('');
    setError(null);
    setMode('file');
  }

  function handleClose() {
    if (submitting) return;
    resetForm();
    onClose();
  }

  function handleDrop(e: DragEvent<HTMLDivElement>) {
    e.preventDefault();
    setDragging(false);
    const dropped = e.dataTransfer.files?.[0];
    if (dropped) {
      setFile(dropped);
      setError(null);
    }
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);

    if (!customerName.trim()) {
      setError('Informe o nome do cliente.');
      return;
    }

    if (mode === 'file' && !file) {
      setError('Selecione o PDF ou imagem da lista de materiais.');
      return;
    }

    setSubmitting(true);
    try {
      let created: QuoteDetail;
      if (mode === 'file' && file) {
        const fd = new FormData();
        fd.append('file', await shrinkPhoto(file));
        fd.append('customerName', customerName.trim());
        if (providerId && providerId !== 'auto') fd.append('providerId', providerId);
        if (customerPhone.trim()) fd.append('customerPhone', customerPhone.trim());
        if (assignedTo.trim()) fd.append('assignedTo', assignedTo.trim());
        if (notes.trim()) fd.append('notes', notes.trim());
        created = await api.uploadQuote(fd);
      } else {
        created = await api.createManualQuote({
          customerName: customerName.trim(),
          customerPhone: customerPhone.trim() || undefined,
          assignedTo: assignedTo.trim() || undefined,
          notes: notes.trim() || undefined,
        });
      }

      resetForm();
      onCreated(created);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao criar orçamento.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-2 sm:p-4 backdrop-blur-xs">
      <div className="max-h-full w-full max-w-lg overflow-y-auto rounded-2xl border border-slate-200 bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-200 px-4 py-4 sm:px-6">
          <h2 className="text-lg font-semibold text-slate-900">Nova Lista de Materiais</h2>
          <button
            type="button"
            onClick={handleClose}
            disabled={submitting}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Seletor de modo */}
        <div className="grid grid-cols-2 gap-2 bg-slate-50 px-4 pt-4 pb-2 sm:px-6">
          <button
            type="button"
            onClick={() => setMode('file')}
            className={`flex items-center justify-center gap-2 rounded-xl border px-3 py-2.5 text-sm font-medium transition ${
              mode === 'file'
                ? 'border-blue-600 bg-blue-50 text-blue-700'
                : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
            }`}
          >
            <FileUp className="h-4 w-4" />
            Enviar PDF / Foto
          </button>
          <button
            type="button"
            onClick={() => setMode('manual')}
            className={`flex items-center justify-center gap-2 rounded-xl border px-3 py-2.5 text-sm font-medium transition ${
              mode === 'manual'
                ? 'border-blue-600 bg-blue-50 text-blue-700'
                : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
            }`}
          >
            <ClipboardList className="h-4 w-4" />
            Criar Manualmente
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 px-4 py-4 sm:px-6">
          {mode === 'file' && (
            <div>
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragging(true);
                }}
                onDragLeave={() => setDragging(false)}
                onDrop={handleDrop}
                onClick={() => inputRef.current?.click()}
                className={`flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed p-6 text-center transition ${
                  dragging
                    ? 'border-blue-500 bg-blue-50'
                    : file
                      ? 'border-emerald-400 bg-emerald-50/50'
                      : 'border-slate-300 bg-slate-50 hover:border-blue-400 hover:bg-slate-100/70'
                }`}
              >
                <input
                  ref={inputRef}
                  type="file"
                  accept="application/pdf,image/png,image/jpeg,image/webp"
                  className="hidden"
                  onChange={(e) => {
                    const selected = e.target.files?.[0] ?? null;
                    setFile(selected);
                    setError(null);
                  }}
                />
                {file ? (
                  <>
                    <FileText className="h-9 w-9 text-emerald-600 mb-2" />
                    <p className="text-sm font-medium text-slate-900">{file.name}</p>
                    <p className="text-xs text-slate-500 mt-1">
                      {(file.size / 1024).toFixed(0)} KB — clique para trocar
                    </p>
                  </>
                ) : (
                  <>
                    <FileUp className="h-9 w-9 text-slate-400 mb-2" />
                    <p className="text-sm font-medium text-slate-700">
                      <span className="md:hidden">Toque para escolher o PDF ou a foto</span>
                      <span className="hidden md:inline">
                        Arraste o PDF ou foto aqui, ou clique para selecionar
                      </span>
                    </p>
                    <p className="text-xs text-slate-500 mt-1">
                      Suporta PDF (digital ou escaneado), PNG, JPG e WEBP até 20 MB
                    </p>
                  </>
                )}
              </div>

              <input
                ref={cameraRef}
                type="file"
                accept="image/*"
                capture="environment"
                className="hidden"
                onChange={(e) => {
                  const photo = e.target.files?.[0];
                  if (photo) {
                    setFile(photo);
                    setError(null);
                  }
                  e.target.value = '';
                }}
              />
              <button
                type="button"
                onClick={() => cameraRef.current?.click()}
                className="mt-2 flex w-full items-center justify-center gap-2 rounded-xl border border-blue-600 px-3 py-3 text-sm font-medium text-blue-700 hover:bg-blue-50 md:hidden"
              >
                <Camera className="h-4 w-4" />
                Tirar foto da lista
              </button>

              <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                <div className="flex items-center gap-1.5">
                  <Sparkles className="h-3.5 w-3.5 text-blue-600 shrink-0" />
                  <span>
                    Extrator padrão: <strong className="text-slate-700">{activeProviderLabel}</strong>
                  </span>
                </div>

                {providers.filter((p) => p.configured).length > 1 && (
                  <select
                    value={providerId}
                    onChange={(e) => setProviderId(e.target.value)}
                    aria-label="Selecionar provedor de extração"
                    className="rounded-md border border-slate-200 bg-white px-2 py-1 text-xs text-slate-700 focus:border-blue-500 focus:outline-none"
                  >
                    <option value="auto">Automático ({activeProviderLabel})</option>
                    {providers
                      .filter((p) => p.configured)
                      .map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.label}
                        </option>
                      ))}
                  </select>
                )}
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Nome do Cliente *
              </label>
              <input
                type="text"
                required
                placeholder="Ex: João Silva / Construtora Alfa"
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                WhatsApp / Telefone
              </label>
              <input
                type="tel"
                placeholder="(31) 99999-9999"
                value={customerPhone}
                onChange={(e) => setCustomerPhone(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Funcionário Responsável
              </label>
              <input
                type="text"
                placeholder="Ex: Marcos"
                value={assignedTo}
                onChange={(e) => setAssignedTo(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Observações da Obra / Pedido
              </label>
              <textarea
                rows={2}
                placeholder="Prazo de entrega, endereço, condições..."
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
              />
            </div>
          </div>

          {error && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
              {error}
            </div>
          )}

          <div className="flex items-center justify-end gap-2 border-t border-slate-100 pt-4">
            <button
              type="button"
              onClick={handleClose}
              disabled={submitting}
              className="rounded-lg border border-slate-300 px-4 py-3 text-sm font-medium sm:py-2 text-slate-700 hover:bg-slate-50"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-3 text-sm font-medium sm:py-2 text-white shadow-xs hover:bg-blue-700 disabled:opacity-60"
            >
              {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
              {submitting
                ? mode === 'file'
                  ? 'Extraindo itens...'
                  : 'Criando...'
                : mode === 'file'
                  ? 'Importar e Extrair Itens'
                  : 'Criar Lista'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
