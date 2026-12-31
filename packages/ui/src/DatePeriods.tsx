import { ChevronsLeft, ChevronsRight } from 'lucide-react';
import { useFasrunLocale } from './locale.js';
export type Period = 'month' | 'year' | 'decade';
export function DatePeriods({
  view,
  day,
  setDay,
  setView,
  select,
}: {
  view: Period;
  day: string;
  setDay: (v: string) => void;
  setView: (v: Period) => void;
  select: (v: string) => void;
}) {
  const en = useFasrunLocale() === 'en';
  const year = Number(day.slice(0, 4)),
    span = { month: 1, year: 10, decade: 100 }[view];
  const first = Math.floor(year / span) * span;
  const title = span === 1 ? String(year) : first + '–' + (first + span - 1);
  function move(delta: number) {
    setDay(String(year + delta).padStart(4, '0') + day.slice(4));
  }
  return (
    <section className="fr-date-month">
      <div className="fr-date-heading">
        <button
          type="button"
          disabled={year <= span}
          aria-label={en ? 'Previous' : '上一页'}
          onClick={() => move(-span)}
        >
          <ChevronsLeft size={16} />
        </button>
        <button
          type="button"
          disabled={view === 'decade'}
          style={{ flex: 1 }}
          onClick={() => setView(view === 'month' ? 'year' : 'decade')}
        >
          {title}
        </button>
        <button
          type="button"
          disabled={year + span > 9999}
          aria-label={en ? 'Next' : '下一页'}
          onClick={() => move(span)}
        >
          <ChevronsRight size={16} />
        </button>
      </div>
      <div className="fr-date-period">
        {Array.from({ length: 12 }, (_, i) => {
          const n = view === 'month' ? year : first + (i - 1) * (span / 10);
          const month = view === 'month' ? i + 1 : 1;
          const key = String(n).padStart(4, '0') + '-' + String(month).padStart(2, '0') + '-01';
          const label =
            view === 'month'
              ? en
                ? new Date(2023, i, 1).toLocaleString('en', { month: 'short' })
                : month + '月'
              : view === 'year'
                ? n
                : n + '–' + (n + 9);
          const selected = view === 'month' ? key.slice(0, 7) === day.slice(0, 7) : year >= n && year < n + span / 10;
          return (
            <button
              type="button"
              key={key}
              data-outside={view !== 'month' && (i === 0 || i === 11)}
              disabled={n < 1 || n > 9999}
              aria-pressed={selected}
              onClick={() => select(key)}
            >
              {label}
            </button>
          );
        })}
      </div>
    </section>
  );
}
