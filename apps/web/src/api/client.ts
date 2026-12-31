import type {
  AiUsageReport,
  CreateQuoteItemInput,
  ExtractorProviderInfo,
  QuoteDetail,
  QuoteItem,
  QuoteSummary,
  UpdateQuoteInput,
  UpdateQuoteItemInput,
} from '@orcamento/shared';

export interface HealthInfo {
  ok: boolean;
  activeProvider: {
    id: string;
    label: string;
  };
  providers: ExtractorProviderInfo[];
  storeName: string;
}

async function handleResponse<T>(res: Response): Promise<T> {
  if (!res.ok) {
    let message = `Erro HTTP ${res.status}`;
    try {
      const data = (await res.json()) as { error?: string };
      if (data.error) message = data.error;
    } catch {
      // mantém mensagem padrão
    }
    throw new Error(message);
  }
  if (res.status === 204) {
    return undefined as T;
  }
  return res.json() as Promise<T>;
}

export const api = {
  async getHealth(): Promise<HealthInfo> {
    const res = await fetch('/api/health');
    return handleResponse<HealthInfo>(res);
  },

  async getUsage(): Promise<AiUsageReport> {
    const res = await fetch('/api/usage');
    return handleResponse<AiUsageReport>(res);
  },

  async listQuotes(): Promise<QuoteSummary[]> {
    const res = await fetch('/api/quotes');
    const data = await handleResponse<{ quotes: QuoteSummary[] }>(res);
    return data.quotes;
  },

  async getQuote(id: string): Promise<QuoteDetail> {
    const res = await fetch(`/api/quotes/${id}`);
    const data = await handleResponse<{ quote: QuoteDetail }>(res);
    return data.quote;
  },

  async uploadQuote(formData: FormData): Promise<QuoteDetail> {
    const res = await fetch('/api/quotes/upload', {
      method: 'POST',
      body: formData,
    });
    const data = await handleResponse<{ quote: QuoteDetail }>(res);
    return data.quote;
  },

  async createManualQuote(payload: {
    customerName: string;
    customerPhone?: string;
    assignedTo?: string;
    notes?: string;
  }): Promise<QuoteDetail> {
    const res = await fetch('/api/quotes', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = await handleResponse<{ quote: QuoteDetail }>(res);
    return data.quote;
  },

  async updateQuote(id: string, input: UpdateQuoteInput): Promise<QuoteDetail> {
    const res = await fetch(`/api/quotes/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    });
    const data = await handleResponse<{ quote: QuoteDetail }>(res);
    return data.quote;
  },

  async deleteQuote(id: string): Promise<void> {
    const res = await fetch(`/api/quotes/${id}`, {
      method: 'DELETE',
    });
    await handleResponse<void>(res);
  },

  async addItem(quoteId: string, input: CreateQuoteItemInput): Promise<QuoteItem> {
    const res = await fetch(`/api/quotes/${quoteId}/items`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    });
    const data = await handleResponse<{ item: QuoteItem }>(res);
    return data.item;
  },

  async updateItem(
    quoteId: string,
    itemId: string,
    input: UpdateQuoteItemInput,
  ): Promise<QuoteItem> {
    const res = await fetch(`/api/quotes/${quoteId}/items/${itemId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    });
    const data = await handleResponse<{ item: QuoteItem }>(res);
    return data.item;
  },

  async deleteItem(quoteId: string, itemId: string): Promise<void> {
    const res = await fetch(`/api/quotes/${quoteId}/items/${itemId}`, {
      method: 'DELETE',
    });
    await handleResponse<void>(res);
  },

  getFileUrl(quoteId: string): string {
    return `/api/quotes/${quoteId}/file`;
  },
};
