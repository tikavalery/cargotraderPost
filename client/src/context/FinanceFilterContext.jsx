import { createContext, useCallback, useContext, useMemo, useState } from 'react';
import { useCurrency } from './CurrencyContext';
import { periodFromRange } from '../constants/financeFilters';

const FinanceFilterContext = createContext(null);

export function FinanceFilterProvider({ children }) {
  const { currency, setCurrency } = useCurrency();
  const [range, setRange] = useState('month');
  const [location, setLocation] = useState('');

  const period = periodFromRange(range);
  const setPeriod = useCallback((next) => {
    setRange(next === 'year' ? 'ytd' : next);
  }, []);

  const query = useMemo(() => ({
    currency,
    range,
    period,
    ...(location ? { location } : {})
  }), [currency, range, period, location]);

  const refreshKey = useCallback(() => Date.now(), []);

  return (
    <FinanceFilterContext.Provider value={{
      currency,
      setCurrency,
      period,
      setPeriod,
      range,
      setRange,
      location,
      setLocation,
      query,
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
