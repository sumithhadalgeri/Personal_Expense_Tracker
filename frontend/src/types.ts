export type UserRole = 'user' | 'admin';

export interface User {
  id: number;
  name: string;
  email: string;
  role: UserRole;
  created_at: string | null;
}

export interface AuthStatus {
  has_admin: boolean;
}

export interface AuthResponse {
  token: string;
  user: User;
}

export interface RegisterPayload {
  name: string;
  email: string;
  password: string;
}

export interface LoginPayload {
  email: string;
  password: string;
}

export interface AdminUserSummary extends User {
  expense_count: number;
  total_spend: number;
}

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
  user_id?: number;
  owner_name?: string;
  owner_email?: string;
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

export type ExpenseScope = 'mine' | 'all';

export interface ExpenseFilters {
  categoryId?: string;
  month?: string;
  scope?: ExpenseScope;
}

export interface ExpenseClient {
  setToken(token: string | null): void;
  getAuthStatus(): Promise<AuthStatus>;
  bootstrapAdmin(payload: RegisterPayload): Promise<AuthResponse>;
  register(payload: RegisterPayload): Promise<AuthResponse>;
  login(payload: LoginPayload): Promise<AuthResponse>;
  logout(): Promise<void>;
  getCategories(): Promise<Category[]>;
  createCategory(name: string): Promise<Category>;
  deleteCategory(id: number): Promise<{ message: string; id: number }>;
  getExpenses(filters?: ExpenseFilters): Promise<Expense[]>;
  getSummary(month?: string, scope?: ExpenseScope): Promise<ExpenseSummary>;
  createExpense(payload: ExpensePayload): Promise<Expense>;
  updateExpense(id: number, payload: Partial<ExpensePayload>): Promise<Expense>;
  deleteExpense(id: number): Promise<{ message: string; id: number }>;
  getAdminUsers(): Promise<AdminUserSummary[]>;
  updateUserRole(userId: number, role: UserRole): Promise<User>;
}
