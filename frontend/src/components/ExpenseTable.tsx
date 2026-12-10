import { useState } from 'react';
import { Pencil, Plus, RotateCcw, Trash2 } from 'lucide-react';
import type { Category, Expense, ExpenseScope } from '../types';

interface ExpenseTableProps {
  expenses: Expense[];
  categories: Category[];
  selectedMonth: string;
  selectedCategoryId: string;
  isAdmin: boolean;
  scope: ExpenseScope;
  editingExpenseId: number | null;
  deletingId: number | null;
  loading: boolean;
  error: string | null;
  onMonthChange: (month: string) => void;
  onCategoryChange: (categoryId: string) => void;
  onScopeChange: (scope: ExpenseScope) => void;
  onResetFilters: () => void;
  onEdit: (expense: Expense) => void;
  onDelete: (id: number) => Promise<void>;
  onRetry: () => void;
  onFocusAddForm: () => void;
}

const currencyFormatter = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

function getCurrentMonthString(): string {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  return `${year}-${month}`;
}

export function ExpenseTable({
  expenses,
  categories,
  selectedMonth,
  selectedCategoryId,
  isAdmin,
  scope,
  editingExpenseId,
  deletingId,
  loading,
  error,
  onMonthChange,
  onCategoryChange,
  onScopeChange,
  onResetFilters,
  onEdit,
  onDelete,
  onRetry,
  onFocusAddForm,
}: ExpenseTableProps) {
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null);
  const hasFilters = Boolean(selectedMonth || selectedCategoryId);
  const currentMonth = getCurrentMonthString();
  const showOwnerColumn = isAdmin && scope === 'all';

  return (
    <section
      aria-labelledby="expense-ledger-heading"
      className="bg-white border border-slate-200 rounded-xl overflow-hidden"
    >
      {/* Header & Filter Bar */}
      <div className="p-6 border-b border-slate-200 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 id="expense-ledger-heading" className="text-base font-semibold text-slate-900">
            Expense Ledger
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">
            Ordered newest first. Filter by month or category.
          </p>
        </div>

        <div className="flex flex-wrap items-end gap-3">
          {isAdmin && (
            <div>
              <span className="block text-xs font-medium text-slate-600 mb-1">
                Scope
              </span>
              <div className="inline-flex items-center gap-1 p-0.5 bg-slate-100 rounded-lg">
                <button
                  type="button"
                  onClick={() => onScopeChange('mine')}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    scope === 'mine'
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  My Expenses
                </button>
                <button
                  type="button"
                  onClick={() => onScopeChange('all')}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    scope === 'all'
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  All Users
                </button>
              </div>
            </div>
          )}

          <div>
            <label htmlFor="filter-month" className="block text-xs font-medium text-slate-600 mb-1">
              Month
            </label>
            <div className="flex items-center gap-1.5">
              <input
                id="filter-month"
                type="month"
                value={selectedMonth}
                onChange={(e) => onMonthChange(e.target.value)}
                className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-900 tabular-nums focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/20"
              />
              {selectedMonth !== currentMonth && (
                <button
                  type="button"
                  onClick={() => onMonthChange(currentMonth)}
                  className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 transition-colors whitespace-nowrap shrink-0"
                >
                  This month
                </button>
              )}
            </div>
          </div>

          <div>
            <label htmlFor="filter-category" className="block text-xs font-medium text-slate-600 mb-1">
              Category
            </label>
            <select
              id="filter-category"
              value={selectedCategoryId}
              onChange={(e) => onCategoryChange(e.target.value)}
              className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/20"
            >
              <option value="">All categories</option>
              {categories.map((cat) => (
                <option key={cat.id} value={String(cat.id)}>
                  {cat.name}
                </option>
              ))}
            </select>
          </div>

          {hasFilters && (
            <button
              type="button"
              onClick={onResetFilters}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              Reset
            </button>
          )}
        </div>
      </div>

      {/* Table / States */}
      {error ? (
        <div className="p-8 text-center">
          <p className="text-sm font-medium text-red-700">{error}</p>
          <button
            type="button"
            onClick={onRetry}
            className="mt-4 inline-flex items-center justify-center rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-800 hover:bg-slate-50 transition-colors"
          >
            Retry Connection
          </button>
        </div>
      ) : loading ? (
        <div className="divide-y divide-slate-100" aria-busy="true" aria-label="Loading expenses">
          {[0, 1, 2, 3].map((row) => (
            <div key={row} className="px-6 py-3.5 flex items-center justify-between gap-4">
              <div className="flex items-center gap-6 flex-1">
                <div className="h-4 w-20 rounded bg-slate-100 animate-pulse" />
                <div className="h-4 w-44 rounded bg-slate-100 animate-pulse" />
              </div>
              <div className="h-4 w-16 rounded bg-slate-100 animate-pulse" />
            </div>
          ))}
        </div>
      ) : expenses.length === 0 ? (
        <div className="px-6 py-12 text-center">
          <p className="text-sm font-medium text-slate-900">
            {hasFilters ? 'No expenses match your filters' : 'No expenses recorded yet'}
          </p>
          <p className="mt-1 text-xs text-slate-500 max-w-sm mx-auto">
            {hasFilters
              ? 'Try clearing the month or category filter to view all recorded expenses.'
              : 'Use the Log Expense form to add your first transaction and see totals update.'}
          </p>
          <div className="mt-5">
            {hasFilters ? (
              <button
                type="button"
                onClick={onResetFilters}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors"
              >
                Clear Filters
              </button>
            ) : (
              <button
                type="button"
                onClick={onFocusAddForm}
                className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-4 py-2 text-xs font-medium text-white hover:bg-teal-800 transition-colors"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                Log First Expense
              </button>
            )}
          </div>
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                <th scope="col" className="py-2.5 pl-6 pr-3 whitespace-nowrap">
                  Date
                </th>
                <th scope="col" className="py-2.5 px-3">
                  Expense
                </th>
                {showOwnerColumn && (
                  <th scope="col" className="py-2.5 px-3 whitespace-nowrap">
                    Owner
                  </th>
                )}
                <th scope="col" className="py-2.5 px-3 whitespace-nowrap">
                  Category
                </th>
                <th scope="col" className="py-2.5 px-3 text-right whitespace-nowrap">
                  Amount
                </th>
                <th scope="col" className="py-2.5 pl-3 pr-6 text-right whitespace-nowrap">
                  Actions
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 text-sm">
              {expenses.map((expense) => {
                const isEditing = editingExpenseId === expense.id;
                const isConfirmingDelete = confirmDeleteId === expense.id;
                const isDeleting = deletingId === expense.id;

                return (
                  <tr
                    key={expense.id}
                    className={`transition-colors ${
                      isEditing ? 'bg-teal-50/50' : 'hover:bg-slate-50/80'
                    }`}
                  >
                    <td className="py-3 pl-6 pr-3 align-top font-mono text-xs text-slate-600 tabular-nums whitespace-nowrap">
                      {expense.date}
                    </td>

                    <td className="py-3 px-3 align-top min-w-[180px]">
                      <div className="font-medium text-slate-900">{expense.title}</div>
                      {expense.note && (
                        <div className="mt-0.5 text-xs text-slate-500 leading-relaxed">
                          {expense.note}
                        </div>
                      )}
                    </td>

                    {showOwnerColumn && (
                      <td className="py-3 px-3 align-top text-xs text-slate-600 whitespace-nowrap">
                        <div>{expense.owner_name ?? 'Unknown'}</div>
                        {expense.owner_email && (
                          <div className="text-[11px] text-slate-400">{expense.owner_email}</div>
                        )}
                      </td>
                    )}

                    <td className="py-3 px-3 align-top text-xs text-slate-600 whitespace-nowrap">
                      {expense.category ?? 'Uncategorized'}
                    </td>

                    <td className="py-3 px-3 align-top text-right font-mono text-sm font-medium text-slate-900 tabular-nums whitespace-nowrap">
                      {currencyFormatter.format(expense.amount)}
                    </td>

                    <td className="py-3 pl-3 pr-6 align-top text-right whitespace-nowrap">
                      {isConfirmingDelete ? (
                        <div className="inline-flex items-center justify-end gap-2">
                          <button
                            type="button"
                            disabled={isDeleting}
                            onClick={async () => {
                              await onDelete(expense.id);
                              setConfirmDeleteId(null);
                            }}
                            className="rounded-md bg-red-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-red-700 disabled:opacity-50 transition-colors"
                          >
                            {isDeleting ? 'Deleting...' : 'Confirm'}
                          </button>
                          <button
                            type="button"
                            disabled={isDeleting}
                            onClick={() => setConfirmDeleteId(null)}
                            className="rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-600 hover:bg-slate-50 transition-colors"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <div className="inline-flex items-center justify-end gap-1">
                          <button
                            type="button"
                            onClick={() => {
                              setConfirmDeleteId(null);
                              onEdit(expense);
                            }}
                            aria-label={`Edit ${expense.title}`}
                            className="inline-flex items-center gap-1 rounded-md px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-700 transition-colors"
                          >
                            <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Edit</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(expense.id)}
                            aria-label={`Delete ${expense.title}`}
                            className="inline-flex items-center gap-1 rounded-md px-2.5 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-600 transition-colors"
                          >
                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Delete</span>
                          </button>
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
