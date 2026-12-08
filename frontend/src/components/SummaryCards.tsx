import type { Category, ExpenseSummary } from '../types';

interface SummaryCardsProps {
  summary: ExpenseSummary | null;
  categories: Category[];
  expenseCount: number;
  selectedMonth: string;
  selectedCategoryId: string;
  loading: boolean;
  onSelectCategoryId: (categoryId: string) => void;
}

const currencyFormatter = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

function formatMonthLabel(month: string): string {
  if (!month) {
    return 'All months';
  }
  const [yearStr, monthStr] = month.split('-');
  const year = Number(yearStr);
  const monthIdx = Number(monthStr) - 1;
  if (!Number.isFinite(year) || !Number.isFinite(monthIdx) || monthIdx < 0 || monthIdx > 11) {
    return month;
  }
  return new Intl.DateTimeFormat('en-US', {
    month: 'long',
    year: 'numeric',
  }).format(new Date(year, monthIdx, 1));
}

export function SummaryCards({
  summary,
  categories,
  expenseCount,
  selectedMonth,
  selectedCategoryId,
  loading,
  onSelectCategoryId,
}: SummaryCardsProps) {
  const overallTotal = summary?.overall_total ?? 0;
  const breakdown = summary?.by_category ?? [];
  const monthLabel = formatMonthLabel(selectedMonth);

  const categoryIdByName = new Map<string, string>(
    categories.map((cat) => [cat.name, String(cat.id)])
  );

  const averageAmount =
    expenseCount > 0 && !selectedCategoryId ? overallTotal / expenseCount : null;

  return (
    <section aria-label="Spending summary" className="bg-white border border-slate-200 rounded-xl">
      <div className="grid grid-cols-1 lg:grid-cols-12 divide-y lg:divide-y-0 lg:divide-x divide-slate-200">
        {/* Overall total spend card */}
        <div className="lg:col-span-4 p-6 flex flex-col justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 text-xs font-medium text-slate-500">
              <span>Overall Spend</span>
              <span aria-hidden="true">·</span>
              <span>{monthLabel}</span>
            </div>

            {loading && !summary ? (
              <div className="mt-3 h-10 w-40 rounded-md bg-slate-100 animate-pulse" />
            ) : (
              <p className="mt-2 font-mono text-3xl sm:text-4xl font-semibold tracking-tight text-slate-900 tabular-nums">
                {currencyFormatter.format(overallTotal)}
              </p>
            )}
          </div>

          <div className="flex items-center gap-2 text-xs text-slate-500 tabular-nums">
            <span>
              {expenseCount} {expenseCount === 1 ? 'expense' : 'expenses'} in view
            </span>
            {averageAmount !== null && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-mono">
                  Avg {currencyFormatter.format(averageAmount)}
                </span>
              </>
            )}
          </div>
        </div>

        {/* Category breakdown card */}
        <div className="lg:col-span-8 p-6">
          <div className="flex flex-wrap items-baseline justify-between gap-2 mb-4">
            <h2 className="text-sm font-semibold text-slate-900">
              Category Breakdown
            </h2>
            <div className="flex items-center gap-2 text-xs text-slate-500">
              <span>{monthLabel}</span>
              <span aria-hidden="true">·</span>
              <span>Click a category to filter</span>
            </div>
          </div>

          {loading && !summary ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {[0, 1, 2, 3].map((item) => (
                <div key={item} className="space-y-2 py-1">
                  <div className="h-4 w-full rounded bg-slate-100 animate-pulse" />
                  <div className="h-1.5 w-full rounded-full bg-slate-100 animate-pulse" />
                </div>
              ))}
            </div>
          ) : breakdown.length === 0 ? (
            <p className="text-sm text-slate-500 py-2">
              No category totals available yet.
            </p>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-3.5">
              {breakdown.map((item) => {
                const matchedId = categoryIdByName.get(item.category) ?? '';
                const isSelected = Boolean(matchedId && selectedCategoryId === matchedId);
                const share =
                  overallTotal > 0 ? Math.round((item.total / overallTotal) * 100) : 0;

                return (
                  <button
                    key={item.category}
                    type="button"
                    disabled={!matchedId}
                    onClick={() => {
                      if (!matchedId) return;
                      onSelectCategoryId(isSelected ? '' : matchedId);
                    }}
                    className={`group text-left rounded-lg px-2.5 py-2 -mx-2.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-700 ${
                      isSelected
                        ? 'bg-teal-50/80'
                        : 'hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-baseline justify-between gap-3 text-sm">
                      <span
                        className={`font-medium truncate ${
                          isSelected ? 'text-teal-800' : 'text-slate-700 group-hover:text-slate-900'
                        }`}
                      >
                        {item.category}
                      </span>
                      <span className="font-mono text-xs sm:text-sm font-medium text-slate-900 tabular-nums shrink-0">
                        {currencyFormatter.format(item.total)}
                        <span className="ml-1.5 text-xs font-normal text-slate-400">
                          {share}%
                        </span>
                      </span>
                    </div>
                    <div className="mt-1.5 h-1.5 w-full rounded-full bg-slate-100 overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-[width] duration-200 ${
                          isSelected ? 'bg-teal-700' : 'bg-slate-700'
                        }`}
                        style={{ width: `${Math.min(100, Math.max(share, item.total > 0 ? 3 : 0))}%` }}
                      />
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
