import { CATEGORY_GROUPS, INVENTORY_CATEGORIES } from '../../constants/categories';
import { useT } from '../../i18n/LanguageContext';

/** Grouped options for form category fields */
export function CategorySelectOptions({ includeEmpty = false, emptyLabel = 'Select category…' }) {
  const t = useT();
  return (
    <>
      {includeEmpty && <option value="">{t(emptyLabel)}</option>}
      {CATEGORY_GROUPS.map((group) => (
        <optgroup key={group.label} label={t(group.label)}>
          {group.categories.map((c) => (
            <option key={c} value={c}>
              {t(c)}
            </option>
          ))}
        </optgroup>
      ))}
    </>
  );
}

/** Grouped options for filter bars (All + optgroups) */
export function CategoryFilterOptions({
  allLabel = 'All Categories',
  allValue = '',
  includeAll = true
}) {
  const t = useT();
  return (
    <>
      {includeAll && <option value={allValue}>{t(allLabel)}</option>}
      {CATEGORY_GROUPS.map((group) => (
        <optgroup key={group.label} label={t(group.label)}>
          {group.categories.map((c) => (
            <option key={c} value={c}>
              {t(c)}
            </option>
          ))}
        </optgroup>
      ))}
    </>
  );
}

/** Flat list for POS and compact filters */
export function CategoryFilterOptionsFlat({
  allLabel = 'All',
  allValue = 'All',
  includeAll = true,
  labelFn
}) {
  const label = typeof labelFn === 'function' ? labelFn : (value) => value;
  return (
    <>
      {includeAll && <option value={allValue}>{allLabel}</option>}
      {INVENTORY_CATEGORIES.map((c) => (
        <option key={c} value={c}>
          {label(c)}
        </option>
      ))}
    </>
  );
}
