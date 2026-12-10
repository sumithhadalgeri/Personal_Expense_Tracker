import { useCallback, useEffect, useRef, useState } from 'react';
import { LogOut, Plus } from 'lucide-react';
import { httpExpenseClient } from './api';
import { AdminPanel } from './components/AdminPanel';
import { AuthScreen } from './components/AuthScreen';
import { ExpenseForm } from './components/ExpenseForm';
import { ExpenseTable } from './components/ExpenseTable';
import { SummaryCards } from './components/SummaryCards';
import type {
  AdminUserSummary,
  AuthResponse,
  Category,
  Expense,
  ExpenseClient,
  ExpensePayload,
  ExpenseScope,
  ExpenseSummary,
  LoginPayload,
  RegisterPayload,
  User,
  UserRole,
} from './types';

interface ExpenseTrackerAppProps {
  client?: ExpenseClient;
}

type ActiveView = 'expenses' | 'admin';

export function ExpenseTrackerApp({ client = httpExpenseClient }: ExpenseTrackerAppProps) {
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [hasAdmin, setHasAdmin] = useState(true);
  const [statusLoading, setStatusLoading] = useState(true);
  const [statusError, setStatusError] = useState<string | null>(null);

  const [activeView, setActiveView] = useState<ActiveView>('expenses');
  const [scope, setScope] = useState<ExpenseScope>('mine');

  const [categories, setCategories] = useState<Category[]>([]);
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [summary, setSummary] = useState<ExpenseSummary | null>(null);

  const [selectedMonth, setSelectedMonth] = useState('');
  const [selectedCategoryId, setSelectedCategoryId] = useState('');

  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [editingExpense, setEditingExpense] = useState<Expense | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<number | null>(null);

  const [adminUsers, setAdminUsers] = useState<AdminUserSummary[]>([]);
  const [adminLoading, setAdminLoading] = useState(false);
  const [adminError, setAdminError] = useState<string | null>(null);

  const titleInputRef = useRef<HTMLInputElement | null>(null);

  const fetchAuthStatus = useCallback(async () => {
    setStatusLoading(true);
    setStatusError(null);
    try {
      const status = await client.getAuthStatus();
      setHasAdmin(status.has_admin);
    } catch (err) {
      setStatusError(
        err instanceof Error ? err.message : 'Unable to reach authentication server.'
      );
    } finally {
      setStatusLoading(false);
    }
  }, [client]);

  useEffect(() => {
    void fetchAuthStatus();
  }, [fetchAuthStatus]);

  const loadDashboardData = useCallback(
    async (monthFilter: string, categoryFilter: string, expenseScope: ExpenseScope) => {
      if (!currentUser) return;
      setLoading(true);
      setLoadError(null);
      try {
        const effectiveScope = currentUser.role === 'admin' ? expenseScope : 'mine';
        const [cats, list, sum] = await Promise.all([
          client.getCategories(),
          client.getExpenses({
            month: monthFilter || undefined,
            categoryId: categoryFilter || undefined,
            scope: effectiveScope,
          }),
          client.getSummary(monthFilter || undefined, effectiveScope),
        ]);
        setCategories(cats);
        setExpenses(list);
        setSummary(sum);
      } catch (err) {
        const message =
          err instanceof Error ? err.message : 'Unable to load expense data.';
        setLoadError(message);
      } finally {
        setLoading(false);
      }
    },
    [client, currentUser]
  );

  const loadAdminData = useCallback(async () => {
    if (!currentUser || currentUser.role !== 'admin') return;
    setAdminLoading(true);
    setAdminError(null);
    try {
      const [usersList, cats] = await Promise.all([
        client.getAdminUsers(),
        client.getCategories(),
      ]);
      setAdminUsers(usersList);
      setCategories(cats);
    } catch (err) {
      setAdminError(
        err instanceof Error ? err.message : 'Unable to load admin records.'
      );
    } finally {
      setAdminLoading(false);
    }
  }, [client, currentUser]);

  useEffect(() => {
    if (currentUser) {
      void loadDashboardData(selectedMonth, selectedCategoryId, scope);
    }
  }, [currentUser, loadDashboardData, selectedMonth, selectedCategoryId, scope]);

  useEffect(() => {
    if (currentUser?.role === 'admin' && activeView === 'admin') {
      void loadAdminData();
    }
  }, [activeView, currentUser, loadAdminData]);

  const completeAuth = (auth: AuthResponse) => {
    client.setToken(auth.token);
    setCurrentUser(auth.user);
    setActiveView('expenses');
    setScope('mine');
    setSelectedMonth('');
    setSelectedCategoryId('');
    setEditingExpense(null);
    setFormError(null);
    setLoadError(null);
    if (auth.user.role === 'admin') {
      setHasAdmin(true);
    }
  };

  const handleLogin = async (payload: LoginPayload): Promise<AuthResponse> => {
    const auth = await client.login(payload);
    completeAuth(auth);
    return auth;
  };

  const handleRegister = async (payload: RegisterPayload): Promise<AuthResponse> => {
    const auth = await client.register(payload);
    completeAuth(auth);
    return auth;
  };

  const handleBootstrapAdmin = async (
    payload: RegisterPayload
  ): Promise<AuthResponse> => {
    const auth = await client.bootstrapAdmin(payload);
    completeAuth(auth);
    return auth;
  };

  const handleLogout = async () => {
    await client.logout();
    client.setToken(null);
    setCurrentUser(null);
    setExpenses([]);
    setSummary(null);
    setCategories([]);
    setAdminUsers([]);
    setEditingExpense(null);
    setActiveView('expenses');
    void fetchAuthStatus();
  };

  const handleFocusAddForm = () => {
    setActiveView('expenses');
    setEditingExpense(null);
    setFormError(null);
    setTimeout(() => {
      titleInputRef.current?.focus();
      titleInputRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 0);
  };

  const handleSubmitExpense = async (
    payload: ExpensePayload,
    editingId: number | null
  ): Promise<boolean> => {
    setSubmitting(true);
    setFormError(null);
    try {
      if (editingId !== null) {
        await client.updateExpense(editingId, payload);
        setEditingExpense(null);
      } else {
        await client.createExpense(payload);
      }
      await loadDashboardData(selectedMonth, selectedCategoryId, scope);
      return true;
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Could not save expense.';
      setFormError(message);
      return false;
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteExpense = async (id: number) => {
    setDeletingId(id);
    setFormError(null);
    try {
      await client.deleteExpense(id);
      if (editingExpense?.id === id) {
        setEditingExpense(null);
      }
      await loadDashboardData(selectedMonth, selectedCategoryId, scope);
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Could not delete expense.';
      setLoadError(message);
    } finally {
      setDeletingId(null);
    }
  };

  const handleEditExpense = (expense: Expense) => {
    setEditingExpense(expense);
    setFormError(null);
    titleInputRef.current?.focus();
    titleInputRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  };

  const handleResetFilters = () => {
    setSelectedMonth('');
    setSelectedCategoryId('');
  };

  const handleUpdateUserRole = async (userId: number, role: UserRole) => {
    const updated = await client.updateUserRole(userId, role);
    if (currentUser && updated.id === currentUser.id) {
      setCurrentUser(updated);
      if (updated.role !== 'admin') {
        setActiveView('expenses');
        setScope('mine');
      }
    }
    await loadAdminData();
  };

  const handleCreateCategory = async (name: string) => {
    await client.createCategory(name);
    await Promise.all([
      loadAdminData(),
      loadDashboardData(selectedMonth, selectedCategoryId, scope),
    ]);
  };

  const handleDeleteCategory = async (categoryId: number) => {
    await client.deleteCategory(categoryId);
    if (selectedCategoryId === String(categoryId)) {
      setSelectedCategoryId('');
    }
    await Promise.all([
      loadAdminData(),
      loadDashboardData(selectedMonth, selectedCategoryId, scope),
    ]);
  };

  if (!currentUser) {
    return (
      <AuthScreen
        hasAdmin={hasAdmin}
        statusLoading={statusLoading}
        statusError={statusError}
        onRetryStatus={() => void fetchAuthStatus()}
        onLogin={handleLogin}
        onRegister={handleRegister}
        onBootstrapAdmin={handleBootstrapAdmin}
      />
    );
  }

  const isAdmin = currentUser.role === 'admin';

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col">
      {/* Top Bar */}
      <header className="bg-white border-b border-slate-200">
        <div className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-8">
          <span className="text-lg font-semibold tracking-tight text-slate-900 whitespace-nowrap shrink-0">
            Personal Expense Tracker
          </span>

          <nav aria-label="Primary navigation" className="hidden sm:flex items-center gap-6 text-sm font-medium">
            <button
              type="button"
              onClick={() => setActiveView('expenses')}
              className={`py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                activeView === 'expenses'
                  ? 'border-teal-700 text-slate-900'
                  : 'border-transparent text-slate-500 hover:text-slate-900'
              }`}
            >
              Expenses
            </button>
            {isAdmin && (
              <button
                type="button"
                onClick={() => setActiveView('admin')}
                className={`py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                  activeView === 'admin'
                    ? 'border-teal-700 text-slate-900'
                    : 'border-transparent text-slate-500 hover:text-slate-900'
                }`}
              >
                Admin Panel
              </button>
            )}
          </nav>

          <div className="flex items-center gap-4 shrink-0">
            <div className="hidden md:flex items-center gap-1.5 text-xs text-slate-500 whitespace-nowrap">
              <span className="font-medium text-slate-800">{currentUser.name}</span>
              <span aria-hidden="true">·</span>
              <span className="capitalize">{currentUser.role}</span>
            </div>

            {activeView === 'expenses' && (
              <button
                type="button"
                onClick={handleFocusAddForm}
                className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-3.5 py-2 text-xs font-medium text-white hover:bg-teal-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-700 focus-visible:ring-offset-2 transition-colors whitespace-nowrap shrink-0"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                Log Expense
              </button>
            )}

            <button
              type="button"
              onClick={() => void handleLogout()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400 transition-colors whitespace-nowrap shrink-0"
            >
              <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
              Sign Out
            </button>
          </div>
        </div>

        {/* Mobile navigation row for admin */}
        {isAdmin && (
          <div className="sm:hidden border-t border-slate-100 px-4 py-2 flex items-center gap-4 text-xs font-medium">
            <button
              type="button"
              onClick={() => setActiveView('expenses')}
              className={activeView === 'expenses' ? 'text-teal-700 font-semibold' : 'text-slate-600'}
            >
              Expenses
            </button>
            <button
              type="button"
              onClick={() => setActiveView('admin')}
              className={activeView === 'admin' ? 'text-teal-700 font-semibold' : 'text-slate-600'}
            >
              Admin Panel
            </button>
          </div>
        )}
      </header>

      {/* Main Content */}
      <main className="flex-1 w-full max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 space-y-6">
        {activeView === 'admin' && isAdmin ? (
          <AdminPanel
            currentUserId={currentUser.id}
            users={adminUsers}
            categories={categories}
            loading={adminLoading}
            error={adminError}
            onUpdateUserRole={handleUpdateUserRole}
            onCreateCategory={handleCreateCategory}
            onDeleteCategory={handleDeleteCategory}
            onRetry={() => void loadAdminData()}
          />
        ) : (
          <>
            <SummaryCards
              summary={summary}
              categories={categories}
              expenseCount={expenses.length}
              selectedMonth={selectedMonth}
              selectedCategoryId={selectedCategoryId}
              loading={loading}
              onSelectCategoryId={setSelectedCategoryId}
            />

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              <div className="lg:col-span-4">
                <ExpenseForm
                  categories={categories}
                  editingExpense={editingExpense}
                  submitting={submitting}
                  serverError={formError}
                  titleInputRef={titleInputRef}
                  onSubmit={handleSubmitExpense}
                  onCancelEdit={() => {
                    setEditingExpense(null);
                    setFormError(null);
                  }}
                />
              </div>

              <div className="lg:col-span-8">
                <ExpenseTable
                  expenses={expenses}
                  categories={categories}
                  selectedMonth={selectedMonth}
                  selectedCategoryId={selectedCategoryId}
                  isAdmin={isAdmin}
                  scope={scope}
                  editingExpenseId={editingExpense?.id ?? null}
                  deletingId={deletingId}
                  loading={loading}
                  error={loadError}
                  onMonthChange={setSelectedMonth}
                  onCategoryChange={setSelectedCategoryId}
                  onScopeChange={setScope}
                  onResetFilters={handleResetFilters}
                  onEdit={handleEditExpense}
                  onDelete={handleDeleteExpense}
                  onRetry={() =>
                    void loadDashboardData(selectedMonth, selectedCategoryId, scope)
                  }
                  onFocusAddForm={handleFocusAddForm}
                />
              </div>
            </div>
          </>
        )}
      </main>
    </div>
  );
}
