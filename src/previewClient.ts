import type {
  Category,
  Expense,
  ExpenseClient,
  ExpenseFilters,
  ExpensePayload,
  ExpenseSummary,
} from '../frontend/src/types';

const STORAGE_KEY = 'expense_tracker_preview_v1';

const DEFAULT_CATEGORIES: Category[] = [
  { id: 1, name: 'Bills' },
  { id: 2, name: 'Entertainment' },
  { id: 3, name: 'Food' },
  { id: 4, name: 'Shopping' },
  { id: 5, name: 'Transport' },
];

function formatDateOffset(daysAgo: number): string {
  const now = new Date();
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
  const target = new Date(now.getFullYear(), now.getMonth(), now.getDate() - daysAgo);
  const clamped = target < monthStart ? monthStart : target;
  const year = clamped.getFullYear();
  const month = String(clamped.getMonth() + 1).padStart(2, '0');
  const day = String(clamped.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function buildSeedExpenses(): Expense[] {
  const nowIso = new Date().toISOString();
  return [
    {
      id: 1,
      title: 'Weekly Groceries',
      amount: 84.5,
      date: formatDateOffset(2),
      note: 'Produce, dairy, and pantry staples',
      category_id: 3,
      category: 'Food',
      created_at: nowIso,
    },
    {
      id: 2,
      title: 'Metro Transit Pass',
      amount: 38.0,
      date: formatDateOffset(1),
      note: 'Commuter card reload',
      category_id: 5,
      category: 'Transport',
      created_at: nowIso,
    },
    {
      id: 3,
      title: 'Fiber Internet Bill',
      amount: 65.0,
      date: formatDateOffset(0),
      note: 'Monthly home broadband plan',
      category_id: 1,
      category: 'Bills',
      created_at: nowIso,
    },
  ];
}

function readExpenses(): Expense[] {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      const seeded = buildSeedExpenses();
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(seeded));
      return seeded;
    }
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as Expense[]) : buildSeedExpenses();
  } catch {
    return buildSeedExpenses();
  }
}

function writeExpenses(expenses: Expense[]): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(expenses));
  } catch {
    // Ignore storage quota errors in preview
  }
}

export const previewExpenseClient: ExpenseClient = {
  async getCategories(): Promise<Category[]> {
    return [...DEFAULT_CATEGORIES].sort((a, b) => a.name.localeCompare(b.name));
  },

  async getExpenses(filters?: ExpenseFilters): Promise<Expense[]> {
    const items = readExpenses();
    const filtered = items.filter((item) => {
      if (filters?.categoryId && String(item.category_id) !== filters.categoryId) {
        return false;
      }
      if (filters?.month && !item.date.startsWith(`${filters.month}-`)) {
        return false;
      }
      return true;
    });

    return filtered.sort((a, b) => {
      if (a.date !== b.date) {
        return b.date.localeCompare(a.date);
      }
      return b.id - a.id;
    });
  },

  async getSummary(month?: string): Promise<ExpenseSummary> {
    const items = readExpenses().filter((item) =>
      month ? item.date.startsWith(`${month}-`) : true
    );

    const totals = new Map<string, number>();
    for (const cat of DEFAULT_CATEGORIES) {
      totals.set(cat.name, 0);
    }
    for (const item of items) {
      const catName =
        DEFAULT_CATEGORIES.find((c) => c.id === item.category_id)?.name ??
        item.category ??
        'Other';
      totals.set(catName, Math.round(((totals.get(catName) ?? 0) + item.amount) * 100) / 100);
    }

    const by_category = Array.from(totals.entries())
      .map(([category, total]) => ({ category, total }))
      .sort((a, b) => (b.total !== a.total ? b.total - a.total : a.category.localeCompare(b.category)));

    const overall_total =
      Math.round(by_category.reduce((sum, entry) => sum + entry.total, 0) * 100) / 100;

    return { overall_total, by_category };
  },

  async createExpense(payload: ExpensePayload): Promise<Expense> {
    const category = DEFAULT_CATEGORIES.find((c) => c.id === payload.category_id);
    if (!category) {
      throw new Error(`Category with id ${payload.category_id} not found.`);
    }
    const items = readExpenses();
    const nextId = items.reduce((maxId, item) => Math.max(maxId, item.id), 0) + 1;
    const created: Expense = {
      id: nextId,
      title: payload.title.trim(),
      amount: Math.round(payload.amount * 100) / 100,
      date: payload.date,
      note: payload.note?.trim() || null,
      category_id: category.id,
      category: category.name,
      created_at: new Date().toISOString(),
    };
    writeExpenses([created, ...items]);
    return created;
  },

  async updateExpense(id: number, payload: Partial<ExpensePayload>): Promise<Expense> {
    const items = readExpenses();
    const index = items.findIndex((item) => item.id === id);
    if (index === -1) {
      throw new Error(`Expense with id ${id} not found.`);
    }
    const current = items[index];
    const nextCategoryId = payload.category_id ?? current.category_id;
    const category = DEFAULT_CATEGORIES.find((c) => c.id === nextCategoryId);
    if (!category) {
      throw new Error(`Category with id ${nextCategoryId} not found.`);
    }

    const updated: Expense = {
      ...current,
      title: payload.title !== undefined ? payload.title.trim() : current.title,
      amount:
        payload.amount !== undefined
          ? Math.round(payload.amount * 100) / 100
          : current.amount,
      date: payload.date ?? current.date,
      note: payload.note !== undefined ? payload.note?.trim() || null : current.note,
      category_id: category.id,
      category: category.name,
    };

    const nextItems = [...items];
    nextItems[index] = updated;
    writeExpenses(nextItems);
    return updated;
  },

  async deleteExpense(id: number): Promise<{ message: string; id: number }> {
    const items = readExpenses();
    const filtered = items.filter((item) => item.id !== id);
    if (filtered.length === items.length) {
      throw new Error(`Expense with id ${id} not found.`);
    }
    writeExpenses(filtered);
    return { message: 'Expense deleted.', id };
  },
};
