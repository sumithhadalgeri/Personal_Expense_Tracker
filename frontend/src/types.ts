export interface Category {
  id: number;
  name: string;
}

export interface Expense {
  id: number;
  title: string;
  amount: number;
  date: string;
  note: string | null;
  category_id: number;
  category: string | null;
  created_at: string | null;
}

export interface CategorySummaryItem {
  category: string;
  total: number;
}

export interface ExpenseSummary {
  overall_total: number;
  by_category: CategorySummaryItem[];
}

export interface ExpensePayload {
  title: string;
  amount: number;
  date: string;
  category_id: number;
  note?: string | null;
}

export interface ExpenseFilters {
  categoryId?: string;
  month?: string;
}

export interface ExpenseClient {
  getCategories(): Promise<Category[]>;
  getExpenses(filters?: ExpenseFilters): Promise<Expense[]>;
  getSummary(month?: string): Promise<ExpenseSummary>;
  createExpense(payload: ExpensePayload): Promise<Expense>;
  updateExpense(id: number, payload: Partial<ExpensePayload>): Promise<Expense>;
  deleteExpense(id: number): Promise<{ message: string; id: number }>;
}
