import { useState, type FormEvent } from 'react';
import { AlertCircle, Plus, Trash2 } from 'lucide-react';
import type { AdminUserSummary, Category, UserRole } from '../types';

interface AdminPanelProps {
  currentUserId: number;
  users: AdminUserSummary[];
  categories: Category[];
  loading: boolean;
  error: string | null;
  onUpdateUserRole: (userId: number, role: UserRole) => Promise<void>;
  onCreateCategory: (name: string) => Promise<void>;
  onDeleteCategory: (categoryId: number) => Promise<void>;
  onRetry: () => void;
}

const currencyFormatter = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

export function AdminPanel({
  currentUserId,
  users,
  categories,
  loading,
  error,
  onUpdateUserRole,
  onCreateCategory,
  onDeleteCategory,
  onRetry,
}: AdminPanelProps) {
  const [newCategoryName, setNewCategoryName] = useState('');
  const [actionError, setActionError] = useState<string | null>(null);
  const [savingCategory, setSavingCategory] = useState(false);
  const [updatingUserId, setUpdatingUserId] = useState<number | null>(null);
  const [deletingCategoryId, setDeletingCategoryId] = useState<number | null>(null);

  async function handleAddCategory(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = newCategoryName.trim();
    if (!trimmed) {
      setActionError('Enter a category name.');
      return;
    }
    setSavingCategory(true);
    setActionError(null);
    try {
      await onCreateCategory(trimmed);
      setNewCategoryName('');
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to create category.');
    } finally {
      setSavingCategory(false);
    }
  }

  async function handleRoleChange(userId: number, nextRole: UserRole) {
    setUpdatingUserId(userId);
    setActionError(null);
    try {
      await onUpdateUserRole(userId, nextRole);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to update user role.');
    } finally {
      setUpdatingUserId(null);
    }
  }

  async function handleRemoveCategory(categoryId: number) {
    setDeletingCategoryId(categoryId);
    setActionError(null);
    try {
      await onDeleteCategory(categoryId);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to delete category.');
    } finally {
      setDeletingCategoryId(null);
    }
  }

  return (
    <div className="space-y-6">
      {(error || actionError) && (
        <div
          role="alert"
          className="flex items-center justify-between gap-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-800"
        >
          <div className="flex items-center gap-2.5">
            <AlertCircle className="h-4 w-4 shrink-0 text-red-600" aria-hidden="true" />
            <span>{actionError ?? error}</span>
          </div>
          {error && (
            <button
              type="button"
              onClick={onRetry}
              className="rounded-md border border-red-300 bg-white px-2.5 py-1 font-medium text-red-800 hover:bg-red-50 transition-colors whitespace-nowrap shrink-0"
            >
              Retry
            </button>
          )}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Category Management */}
        <section
          aria-labelledby="admin-categories-heading"
          className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-6"
        >
          <div className="pb-4 border-b border-slate-200">
            <h2 id="admin-categories-heading" className="text-base font-semibold text-slate-900">
              Expense Categories
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Only administrators can add or remove global categories.
            </p>
          </div>

          <form onSubmit={handleAddCategory} className="mt-4 flex items-center gap-2">
            <input
              type="text"
              value={newCategoryName}
              maxLength={80}
              onChange={(e) => setNewCategoryName(e.target.value)}
              placeholder="New category name"
              aria-label="New category name"
              className="flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/20"
            />
            <button
              type="submit"
              disabled={savingCategory}
              className="inline-flex items-center gap-1 rounded-lg bg-teal-700 px-3.5 py-2 text-xs font-medium text-white hover:bg-teal-800 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              Add
            </button>
          </form>

          <ul className="mt-5 divide-y divide-slate-200 border-t border-slate-200">
            {categories.map((cat) => (
              <li
                key={cat.id}
                className="py-2.5 flex items-center justify-between gap-3 text-sm"
              >
                <span className="font-medium text-slate-800">{cat.name}</span>
                <button
                  type="button"
                  disabled={deletingCategoryId === cat.id}
                  onClick={() => void handleRemoveCategory(cat.id)}
                  aria-label={`Delete category ${cat.name}`}
                  className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-red-700 hover:bg-red-50 disabled:opacity-50 transition-colors"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{deletingCategoryId === cat.id ? 'Removing...' : 'Delete'}</span>
                </button>
              </li>
            ))}
          </ul>
        </section>

        {/* User Accounts & Role Management */}
        <section
          aria-labelledby="admin-users-heading"
          className="lg:col-span-8 bg-white border border-slate-200 rounded-xl overflow-hidden"
        >
          <div className="p-6 border-b border-slate-200">
            <h2 id="admin-users-heading" className="text-base font-semibold text-slate-900">
              User Accounts &amp; Roles
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Manage role permissions across registered accounts.
            </p>
          </div>

          {loading ? (
            <div className="p-6 space-y-3" aria-busy="true">
              {[0, 1, 2].map((idx) => (
                <div key={idx} className="h-8 w-full rounded bg-slate-100 animate-pulse" />
              ))}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                    <th scope="col" className="py-2.5 pl-6 pr-3">
                      User
                    </th>
                    <th scope="col" className="py-2.5 px-3 text-right whitespace-nowrap">
                      Expenses
                    </th>
                    <th scope="col" className="py-2.5 px-3 text-right whitespace-nowrap">
                      Total Spend
                    </th>
                    <th scope="col" className="py-2.5 pl-3 pr-6 text-right whitespace-nowrap">
                      Role
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 text-sm">
                  {users.map((account) => {
                    const isSelf = account.id === currentUserId;
                    return (
                      <tr key={account.id} className="hover:bg-slate-50/80 transition-colors">
                        <td className="py-3 pl-6 pr-3">
                          <div className="font-medium text-slate-900">
                            {account.name}
                            {isSelf && (
                              <span className="ml-2 text-xs font-normal text-slate-500">
                                (You)
                              </span>
                            )}
                          </div>
                          <div className="text-xs text-slate-500">{account.email}</div>
                        </td>
                        <td className="py-3 px-3 text-right font-mono text-xs text-slate-700 tabular-nums whitespace-nowrap">
                          {account.expense_count}
                        </td>
                        <td className="py-3 px-3 text-right font-mono text-sm font-medium text-slate-900 tabular-nums whitespace-nowrap">
                          {currencyFormatter.format(account.total_spend)}
                        </td>
                        <td className="py-3 pl-3 pr-6 text-right whitespace-nowrap">
                          <select
                            aria-label={`Role for ${account.email}`}
                            value={account.role}
                            disabled={updatingUserId === account.id}
                            onChange={(e) =>
                              void handleRoleChange(account.id, e.target.value as UserRole)
                            }
                            className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-900 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/20 disabled:opacity-50"
                          >
                            <option value="user">user</option>
                            <option value="admin">admin</option>
                          </select>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
