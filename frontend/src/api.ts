import type {
  AdminUserSummary,
  AuthResponse,
  AuthStatus,
  Category,
  Expense,
  ExpenseClient,
  ExpenseFilters,
  ExpensePayload,
  ExpenseScope,
  ExpenseSummary,
  LoginPayload,
  RegisterPayload,
  User,
  UserRole,
} from './types';

const DEFAULT_API_URL = 'http://localhost:5000/api';

// Hold bearer session tokens strictly in JS memory rather than Web Storage.
let inMemoryToken: string | null = null;

export function getApiBaseUrl(): string {
  const configured = import.meta.env.VITE_API_URL;
  const base = configured && configured.trim() ? configured.trim() : DEFAULT_API_URL;
  return base.replace(/\/+$/, '');
}

async function requestJson<T>(path: string, init?: RequestInit): Promise<T> {
  const url = `${getApiBaseUrl()}${path}`;
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(init?.headers as Record<string, string> | undefined),
  };

  if (inMemoryToken) {
    headers.Authorization = `Bearer ${inMemoryToken}`;
  }

  let response: Response;
  try {
    response = await fetch(url, {
      ...init,
      headers,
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
      data &&
      typeof data === 'object' &&
      'error' in data &&
      typeof (data as { error: unknown }).error === 'string'
        ? (data as { error: string }).error
        : `Request failed with status ${response.status}.`;
    throw new Error(serverError);
  }

  return data as T;
}

export const httpExpenseClient: ExpenseClient = {
  setToken(token: string | null): void {
    inMemoryToken = token;
  },

  getAuthStatus(): Promise<AuthStatus> {
    return requestJson<AuthStatus>('/auth/status');
  },

  bootstrapAdmin(payload: RegisterPayload): Promise<AuthResponse> {
    return requestJson<AuthResponse>('/auth/bootstrap-admin', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  register(payload: RegisterPayload): Promise<AuthResponse> {
    return requestJson<AuthResponse>('/auth/register', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  login(payload: LoginPayload): Promise<AuthResponse> {
    return requestJson<AuthResponse>('/auth/login', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async logout(): Promise<void> {
    try {
      await requestJson<{ message: string }>('/auth/logout', {
        method: 'POST',
      });
    } finally {
      inMemoryToken = null;
    }
  },

  getCategories(): Promise<Category[]> {
    return requestJson<Category[]>('/categories');
  },

  createCategory(name: string): Promise<Category> {
    return requestJson<Category>('/categories', {
      method: 'POST',
      body: JSON.stringify({ name }),
    });
  },

  deleteCategory(id: number): Promise<{ message: string; id: number }> {
    return requestJson<{ message: string; id: number }>(`/categories/${id}`, {
      method: 'DELETE',
    });
  },

  getExpenses(filters?: ExpenseFilters): Promise<Expense[]> {
    const params = new URLSearchParams();
    if (filters?.categoryId) {
      params.set('category_id', filters.categoryId);
    }
    if (filters?.month) {
      params.set('month', filters.month);
    }
    if (filters?.scope) {
      params.set('scope', filters.scope);
    }
    const query = params.toString();
    return requestJson<Expense[]>(`/expenses${query ? `?${query}` : ''}`);
  },

  getSummary(month?: string, scope?: ExpenseScope): Promise<ExpenseSummary> {
    const params = new URLSearchParams();
    if (month) {
      params.set('month', month);
    }
    if (scope) {
      params.set('scope', scope);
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

  getAdminUsers(): Promise<AdminUserSummary[]> {
    return requestJson<AdminUserSummary[]>('/admin/users');
  },

  async updateUserRole(userId: number, role: UserRole): Promise<User> {
    const res = await requestJson<{ user: User }>(`/admin/users/${userId}/role`, {
      method: 'PATCH',
      body: JSON.stringify({ role }),
    });
    return res.user;
  },
};
