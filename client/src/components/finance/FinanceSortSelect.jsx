import { useT } from '../../i18n/LanguageContext';

const DESC_FIRST = new Set(['date', 'amount', 'status', 'signed']);

export default function FinanceSortSelect({ value, onChange, options, label = 'Sort by' }) {
  const t = useT();
  return (
    <label className="fin-sort-control">
      <span className="fin-sort-label">{t(label)}</span>
      <select
        className="fin-filter-select fin-sort-select"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        aria-label={t(label)}
      >
        {options.map((option) => (
          <option key={option.value} value={option.value}>{t(option.label)}</option>
        ))}
      </select>
    </label>
  );
}

export function SortableTh({ label, field, sortValue, onSort }) {
  const t = useT();
  const active = sortValue.startsWith(`${field}-`);
  const dir = sortValue.endsWith('-asc') ? 'asc' : 'desc';
  const preferDesc = DESC_FIRST.has(field);
  const next = preferDesc
    ? active && dir === 'desc'
      ? `${field}-asc`
      : `${field}-desc`
    : active && dir === 'asc'
      ? `${field}-desc`
      : `${field}-asc`;

  return (
    <th className={`fin-sortable-th${active ? ' is-active' : ''}`}>
      <button
        type="button"
        className="fin-sortable-btn"
        onClick={() => onSort(next)}
        aria-label={t('Sort by {field}', { field: label })}
      >
        <span>{label}</span>
        <i
          className={`fas ${
            active
              ? dir === 'asc'
                ? 'fa-sort-up'
                : 'fa-sort-down'
              : 'fa-sort'
          }`}
          aria-hidden
        />
      </button>
    </th>
  );
}
