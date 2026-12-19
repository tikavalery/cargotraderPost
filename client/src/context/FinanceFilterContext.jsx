import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useCurrency } from './CurrencyContext';
import { isFinanceRange, periodFromRange } from '../constants/financeFilters';
import { DEFAULT_TIME_FILTER } from '../constants/timeFilters';

const FinanceFilterContext = createContext(null);
const STORAGE_KEY = 'afritrade.financeFilters';

function readStoredFilters() {
  if (typeof sessionStorage === 'undefined') return {};
  try {
    return JSON.parse(sessionStorage.getItem(STORAGE_KEY) || '{}') || {};
  } catch {
    return {};
  }
}

function readFinanceFilters() {
  const params = typeof window === 'undefined'
    ? new URLSearchParams()
    : new URLSearchParams(window.location.search);
  const stored = readStoredFilters();
  const urlRange = params.get('range');
  const range = isFinanceRange(urlRange) ? urlRange : DEFAULT_TIME_FILTER;
  const location = params.has('location')
    ? (params.get('location') || '')
    : (typeof stored.location === 'string' ? stored.location : '');
  return { range, location };
}

export function FinanceFilterProvider({ children }) {
  const { currency, setCurrency } = useCurrency();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const [range, setRange] = useState(() => readFinanceFilters().range);
  const [location, setLocation] = useState(() => readFinanceFilters().location);
  const [customFrom, setCustomFrom] = useState('');
  const [customTo, setCustomTo] = useState('');

  useEffect(() => {
    try {
      sessionStorage.setItem(STORAGE_KEY, JSON.stringify({ range, location }));
    } catch {
      /* ignore private-mode storage failures */
    }
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    if ((params.get('range') || '') === range && (params.get('location') || '') === (location || '')) return;
    params.set('range', range);
    params.set('location', location || '');
    navigate({ pathname, search: `?${params.toString()}` }, { replace: true });
  }, [range, location, pathname, navigate]);

  const period = periodFromRange(range);
  const setPeriod = useCallback((next) => {
    setRange(next);
  }, []);

  const query = useMemo(() => ({
    currency,
    range,
    period,
    ...(location ? { location } : {}),
    ...(range === 'custom' && customFrom ? { start: customFrom } : {}),
    ...(range === 'custom' && customTo ? { end: customTo } : {})
  }), [currency, range, period, location, customFrom, customTo]);

  const refreshKey = useCallback(() => Date.now(), []);

  return (
    <FinanceFilterContext.Provider value={{
      currency,
      setCurrency,
      period,
      setPeriod,
      range,
      setRange,
      customFrom,
      setCustomFrom,
      customTo,
      setCustomTo,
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

export function useOptionalFinanceFilters() {
  return useContext(FinanceFilterContext);
}
