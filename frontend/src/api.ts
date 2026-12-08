import type {
  Category,
  Expense,
  ExpenseClient,
  ExpenseFilters,
  ExpensePayload,
  ExpenseSummary,
} from './types';

const DEFAULT_API_URL = 'http://localhost:5000/api';

export function getApiBaseUrl(): string {
  const configured = import.meta.env.VITE_API_URL;
  const base = configured && configured.trim() ? configured.trim() : DEFAULT_API_URL;
  return base.replace(/\/+$/, '');
}

async function requestJson<T>(path: string, init?: RequestInit): Promise<T> {
  const url = `${getApiBaseUrl()}${path}`;

  let response: Response;
  try {
    response = await fetch(url, {
      ...init,
      headers: {
        'Content-Type': 'application/json',
        ...(init?.headers ?? {}),
      },
    });
  } catch {
    throw new Error(
      `Cannot connect to the API server at ${getApiBaseUrl()}. Make sure the Flask backend is running.`
    );
  }

  let data: unknown = null;
  try {
    data = await response.json();
  } catch {
    // Response had no JSON body
  }

  if (!response.ok) {
    const serverError =
      data && typeof data === 'object' && 'error' in data && typeof (data as { error: unknown }).error === 'string'
        ? (data as { error: string }).error
        : `Request failed with status ${response.status}.`;
    throw new Error(serverError);
  }

  return data as T;
}

export const httpExpenseClient: ExpenseClient = {
  getCategories(): Promise<Category[]> {
    return requestJson<Category[]>('/categories');
  },

  getExpenses(filters?: ExpenseFilters): Promise<Expense[]> {
    const params = new URLSearchParams();
    if (filters?.categoryId) {
      params.set('category_id', filters.categoryId);
    }
    if (filters?.month) {
      params.set('month', filters.month);
    }
    const query = params.toString();
    return requestJson<Expense[]>(`/expenses${query ? `?${query}` : ''}`);
  },

  getSummary(month?: string): Promise<ExpenseSummary> {
    const params = new URLSearchParams();
    if (month) {
      params.set('month', month);
    }
    const query = params.toString();
    return requestJson<ExpenseSummary>(`/expenses/summary${query ? `?${query}` : ''}`);
  },

  createExpense(payload: ExpensePayload): Promise<Expense> {
    return requestJson<Expense>('/expenses', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  updateExpense(id: number, payload: Partial<ExpensePayload>): Promise<Expense> {
    return requestJson<Expense>(`/expenses/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
  },

  deleteExpense(id: number): Promise<{ message: string; id: number }> {
    return requestJson<{ message: string; id: number }>(`/expenses/${id}`, {
      method: 'DELETE',
    });
  },
};
