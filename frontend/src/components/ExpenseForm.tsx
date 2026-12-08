import { useEffect, useState, type FormEvent, type RefObject } from 'react';
import { AlertCircle } from 'lucide-react';
import type { Category, Expense, ExpensePayload } from '../types';

interface ExpenseFormProps {
  categories: Category[];
  editingExpense: Expense | null;
  submitting: boolean;
  serverError: string | null;
  titleInputRef: RefObject<HTMLInputElement | null>;
  onSubmit: (payload: ExpensePayload, editingId: number | null) => Promise<boolean>;
  onCancelEdit: () => void;
}

interface FormErrors {
  title?: string;
  amount?: string;
  category_id?: string;
  date?: string;
  note?: string;
}

function getTodayDateString(): string {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function ExpenseForm({
  categories,
  editingExpense,
  submitting,
  serverError,
  titleInputRef,
  onSubmit,
  onCancelEdit,
}: ExpenseFormProps) {
  const [title, setTitle] = useState('');
  const [amount, setAmount] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [date, setDate] = useState(getTodayDateString);
  const [note, setNote] = useState('');
  const [errors, setErrors] = useState<FormErrors>({});

  useEffect(() => {
    if (editingExpense) {
      setTitle(editingExpense.title);
      setAmount(editingExpense.amount.toFixed(2));
      setCategoryId(String(editingExpense.category_id));
      setDate(editingExpense.date);
      setNote(editingExpense.note ?? '');
      setErrors({});
    } else {
      setTitle('');
      setAmount('');
      setCategoryId(categories[0] ? String(categories[0].id) : '');
      setDate(getTodayDateString());
      setNote('');
      setErrors({});
    }
  }, [editingExpense]);

  useEffect(() => {
    if (!editingExpense && !categoryId && categories.length > 0) {
      setCategoryId(String(categories[0].id));
    }
  }, [categories, categoryId, editingExpense]);

  function validate(): ExpensePayload | null {
    const nextErrors: FormErrors = {};
    const trimmedTitle = title.trim();
    if (!trimmedTitle) {
      nextErrors.title = 'Enter a short description for this expense.';
    } else if (trimmedTitle.length > 160) {
      nextErrors.title = 'Title must be 160 characters or fewer.';
    }

    const parsedAmount = Number(amount);
    if (!amount.trim() || !Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      nextErrors.amount = 'Enter an amount greater than $0.00.';
    }

    const parsedCategoryId = Number(categoryId);
    if (!categoryId || !Number.isInteger(parsedCategoryId) || parsedCategoryId <= 0) {
      nextErrors.category_id = 'Select a category.';
    }

    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      nextErrors.date = 'Select a valid date (YYYY-MM-DD).';
    }

    const trimmedNote = note.trim();
    if (trimmedNote.length > 500) {
      nextErrors.note = 'Note must be 500 characters or fewer.';
    }

    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) {
      return null;
    }

    return {
      title: trimmedTitle,
      amount: Math.round(parsedAmount * 100) / 100,
      category_id: parsedCategoryId,
      date,
      note: trimmedNote || null,
    };
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const payload = validate();
    if (!payload) {
      return;
    }

    const ok = await onSubmit(payload, editingExpense ? editingExpense.id : null);
    if (ok && !editingExpense) {
      setTitle('');
      setAmount('');
      setDate(getTodayDateString());
      setNote('');
      setErrors({});
    }
  }

  return (
    <section
      aria-labelledby="expense-form-heading"
      className="bg-white border border-slate-200 rounded-xl p-6"
    >
      <div className="flex items-center justify-between gap-4 pb-4 border-b border-slate-200">
        <div>
          <h2 id="expense-form-heading" className="text-base font-semibold text-slate-900">
            {editingExpense ? 'Edit Expense' : 'Log Expense'}
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">
            {editingExpense
              ? 'Update details and save changes to SQLite.'
              : 'Record a transaction with category and date.'}
          </p>
        </div>
        {editingExpense && (
          <button
            type="button"
            onClick={onCancelEdit}
            className="text-xs font-medium text-slate-600 hover:text-slate-900 px-2.5 py-1.5 rounded-md hover:bg-slate-100 transition-colors whitespace-nowrap shrink-0"
          >
            Cancel
          </button>
        )}
      </div>

      {serverError && (
        <div
          role="alert"
          className="mt-4 flex items-start gap-2.5 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-800"
        >
          <AlertCircle className="h-4 w-4 shrink-0 text-red-600 mt-0.5" aria-hidden="true" />
          <span>{serverError}</span>
        </div>
      )}

      <form onSubmit={handleSubmit} noValidate className="mt-5 space-y-4">
        <div>
          <label htmlFor="expense-title" className="block text-xs font-medium text-slate-700 mb-1.5">
            Title
          </label>
          <input
            ref={titleInputRef}
            id="expense-title"
            type="text"
            value={title}
            maxLength={160}
            onChange={(e) => {
              setTitle(e.target.value);
              if (errors.title) setErrors((prev) => ({ ...prev, title: undefined }));
            }}
            placeholder="e.g. Neighborhood Groceries"
            aria-invalid={Boolean(errors.title)}
            className={`w-full rounded-lg border bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-700/20 ${
              errors.title
                ? 'border-red-500 focus:border-red-600'
                : 'border-slate-300 focus:border-teal-700'
            }`}
          />
          {errors.title && (
            <p className="mt-1 text-xs text-red-600" role="alert">
              {errors.title}
            </p>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="expense-amount" className="block text-xs font-medium text-slate-700 mb-1.5">
              Amount (USD)
            </label>
            <div className="relative">
              <span
                aria-hidden="true"
                className="pointer-events-none absolute inset-y-0 left-3 flex items-center font-mono text-sm text-slate-400"
              >
                $
              </span>
              <input
                id="expense-amount"
                type="number"
                inputMode="decimal"
                step="0.01"
                min="0.01"
                value={amount}
                onChange={(e) => {
                  setAmount(e.target.value);
                  if (errors.amount) setErrors((prev) => ({ ...prev, amount: undefined }));
                }}
                placeholder="0.00"
                aria-invalid={Boolean(errors.amount)}
                className={`w-full rounded-lg border bg-white pl-7 pr-3 py-2 font-mono text-sm text-slate-900 tabular-nums placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-700/20 ${
                  errors.amount
                    ? 'border-red-500 focus:border-red-600'
                    : 'border-slate-300 focus:border-teal-700'
                }`}
              />
            </div>
            {errors.amount && (
              <p className="mt-1 text-xs text-red-600" role="alert">
                {errors.amount}
              </p>
            )}
          </div>

          <div>
            <label htmlFor="expense-date" className="block text-xs font-medium text-slate-700 mb-1.5">
              Date
            </label>
            <input
              id="expense-date"
              type="date"
              value={date}
              onChange={(e) => {
                setDate(e.target.value);
                if (errors.date) setErrors((prev) => ({ ...prev, date: undefined }));
              }}
              aria-invalid={Boolean(errors.date)}
              className={`w-full rounded-lg border bg-white px-3 py-2 font-mono text-sm text-slate-900 tabular-nums focus:outline-none focus:ring-2 focus:ring-teal-700/20 ${
                errors.date
                  ? 'border-red-500 focus:border-red-600'
                  : 'border-slate-300 focus:border-teal-700'
              }`}
            />
            {errors.date && (
              <p className="mt-1 text-xs text-red-600" role="alert">
                {errors.date}
              </p>
            )}
          </div>
        </div>

        <div>
          <label htmlFor="expense-category" className="block text-xs font-medium text-slate-700 mb-1.5">
            Category
          </label>
          <select
            id="expense-category"
            value={categoryId}
            disabled={categories.length === 0}
            onChange={(e) => {
              setCategoryId(e.target.value);
              if (errors.category_id) setErrors((prev) => ({ ...prev, category_id: undefined }));
            }}
            aria-invalid={Boolean(errors.category_id)}
            className={`w-full rounded-lg border bg-white px-3 py-2 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-700/20 disabled:bg-slate-100 disabled:text-slate-400 ${
              errors.category_id
                ? 'border-red-500 focus:border-red-600'
                : 'border-slate-300 focus:border-teal-700'
            }`}
          >
            {categories.length === 0 ? (
              <option value="">No categories loaded</option>
            ) : (
              categories.map((category) => (
                <option key={category.id} value={String(category.id)}>
                  {category.name}
                </option>
              ))
            )}
          </select>
          {errors.category_id && (
            <p className="mt-1 text-xs text-red-600" role="alert">
              {errors.category_id}
            </p>
          )}
        </div>

        <div>
          <label htmlFor="expense-note" className="block text-xs font-medium text-slate-700 mb-1.5">
            Note <span className="font-normal text-slate-400">(optional)</span>
          </label>
          <textarea
            id="expense-note"
            rows={2}
            maxLength={500}
            value={note}
            onChange={(e) => {
              setNote(e.target.value);
              if (errors.note) setErrors((prev) => ({ ...prev, note: undefined }));
            }}
            placeholder="Merchant, receipt reference, or context"
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/20"
          />
          {errors.note && (
            <p className="mt-1 text-xs text-red-600" role="alert">
              {errors.note}
            </p>
          )}
        </div>

        <div className="pt-2 flex items-center gap-3">
          <button
            type="submit"
            disabled={submitting || categories.length === 0}
            className="flex-1 inline-flex items-center justify-center rounded-lg bg-teal-700 px-4 py-2.5 text-sm font-medium text-white hover:bg-teal-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-700 focus-visible:ring-offset-2 disabled:opacity-50 disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0"
          >
            {submitting
              ? editingExpense
                ? 'Saving...'
                : 'Adding...'
              : editingExpense
                ? 'Save Changes'
                : 'Add Expense'}
          </button>

          {editingExpense && (
            <button
              type="button"
              disabled={submitting}
              onClick={onCancelEdit}
              className="inline-flex items-center justify-center rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400 transition-colors whitespace-nowrap shrink-0"
            >
              Cancel
            </button>
          )}
        </div>
      </form>
    </section>
  );
}
