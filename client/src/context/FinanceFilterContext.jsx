import { createContext, useCallback, useContext, useMemo, useState } from 'react';
import { useCurrency } from './CurrencyContext';
import { DEFAULT_FINANCE_FILTERS } from '../constants/financeFilters';

const FinanceFilterContext = createContext(null);

function periodForPreset(preset) {
  if (preset === 'quarter') return 'quarter';
  if (preset === 'ytd' || preset === 'all' || preset === 'year') return 'year';
  return 'month';
}

export function FinanceFilterProvider({ children }) {
  const { currency, setCurrency } = useCurrency();
  const [filters, setFilters] = useState(DEFAULT_FINANCE_FILTERS);

  const setFilter = useCallback((key, value) => {
    setFilters((current) => ({ ...current, [key]: value }));
  }, []);

  const clearFilters = useCallback(() => {
    setFilters(DEFAULT_FINANCE_FILTERS);
  }, []);

  const setPeriod = useCallback((period) => {
    setFilters((current) => ({
      ...current,
      datePreset: period === 'year' ? 'ytd' : period
    }));
  }, []);

  const setRange = useCallback((range) => {
    setFilters((current) => ({ ...current, datePreset: range || 'month' }));
  }, []);

  const range = filters.datePreset || 'month';
  const period = periodForPreset(range);

  const query = useMemo(() => {
    const params = {
      currency,
      range,
      period,
      sort: filters.sort || 'date-desc'
    };
    if (range === 'custom') {
      if (filters.customFrom) params.start = filters.customFrom;
      if (filters.customTo) params.end = filters.customTo;
    }
    if (filters.source) params.source = filters.source;
    if (filters.category) params.category = filters.category;
    if (filters.entryType) params.entryType = filters.entryType;
    if (filters.status) params.status = filters.status;
    return params;
  }, [currency, range, period, filters]);

  const filtersActive = range !== 'month'
    || Boolean(filters.source || filters.category || filters.entryType || filters.status)
    || filters.sort !== 'date-desc'
    || Boolean(filters.customFrom || filters.customTo);

  const refreshKey = useCallback(() => Date.now(), []);

  return (
    <FinanceFilterContext.Provider value={{
      currency,
      setCurrency,
      period,
      setPeriod,
      range,
      setRange,
      filters,
      setFilter,
      clearFilters,
      query,
      filtersActive,
      params: query,
      refreshKey
    }}>
      {children}
    </FinanceFilterContext.Provider>
  );
}

export const useFinanceFilters = () => {
  const ctx = useContext(FinanceFilterContext);
  if (!ctx) {
    throw new Error('useFinanceFilters must be used within FinanceFilterProvider');
  }
  return ctx;
};
