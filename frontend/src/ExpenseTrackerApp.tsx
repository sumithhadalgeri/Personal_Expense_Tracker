import { useCallback, useEffect, useRef, useState } from 'react';
import { Plus } from 'lucide-react';
import { httpExpenseClient } from './api';
import { ExpenseForm } from './components/ExpenseForm';
import { ExpenseTable } from './components/ExpenseTable';
import { SummaryCards } from './components/SummaryCards';
import type {
  Category,
  Expense,
  ExpenseClient,
  ExpensePayload,
  ExpenseSummary,
} from './types';

interface ExpenseTrackerAppProps {
  client?: ExpenseClient;
}

export function ExpenseTrackerApp({ client = httpExpenseClient }: ExpenseTrackerAppProps) {
  const [categories, setCategories] = useState<Category[]>([]);
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [summary, setSummary] = useState<ExpenseSummary | null>(null);

  const [selectedMonth, setSelectedMonth] = useState('');
  const [selectedCategoryId, setSelectedCategoryId] = useState('');

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [editingExpense, setEditingExpense] = useState<Expense | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<number | null>(null);

  const titleInputRef = useRef<HTMLInputElement | null>(null);

  const loadDashboardData = useCallback(
    async (monthFilter: string, categoryFilter: string) => {
      setLoading(true);
      setLoadError(null);
      try {
        const [cats, list, sum] = await Promise.all([
          client.getCategories(),
          client.getExpenses({
            month: monthFilter || undefined,
            categoryId: categoryFilter || undefined,
          }),
          client.getSummary(monthFilter || undefined),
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
    [client]
  );

  useEffect(() => {
    void loadDashboardData(selectedMonth, selectedCategoryId);
  }, [loadDashboardData, selectedMonth, selectedCategoryId]);

  const handleFocusAddForm = () => {
    setEditingExpense(null);
    setFormError(null);
    titleInputRef.current?.focus();
    titleInputRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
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
      await loadDashboardData(selectedMonth, selectedCategoryId);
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
      await loadDashboardData(selectedMonth, selectedCategoryId);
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

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col">
      {/* Top Bar */}
      <header className="bg-white border-b border-slate-200">
        <div className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-8">
          <span className="text-lg font-semibold tracking-tight text-slate-900 whitespace-nowrap shrink-0">
            Personal Expense Tracker
          </span>

          <button
            type="button"
            onClick={handleFocusAddForm}
            className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-3.5 py-2 text-xs font-medium text-white hover:bg-teal-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-700 focus-visible:ring-offset-2 transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            Log Expense
          </button>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 w-full max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 space-y-6">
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
              editingExpenseId={editingExpense?.id ?? null}
              deletingId={deletingId}
              loading={loading}
              error={loadError}
              onMonthChange={setSelectedMonth}
              onCategoryChange={setSelectedCategoryId}
              onResetFilters={handleResetFilters}
              onEdit={handleEditExpense}
              onDelete={handleDeleteExpense}
              onRetry={() => void loadDashboardData(selectedMonth, selectedCategoryId)}
              onFocusAddForm={handleFocusAddForm}
            />
          </div>
        </div>
      </main>
    </div>
  );
}
