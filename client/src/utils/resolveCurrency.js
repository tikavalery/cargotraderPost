import { DEFAULT_USER_CURRENCY, VALID_CURRENCIES } from '../theme/authConstants';

export function resolveUserCurrency(user) {
  if (!user) return null;
  const code =
    user.preferredCurrency ||
    user.currency ||
    user.preferredCurrencies?.[0] ||
    user.currencies?.[0];
  return VALID_CURRENCIES.includes(code) ? code : DEFAULT_USER_CURRENCY;
}

export function readStoredCurrency() {
  try {
    const code = localStorage.getItem('afritrade_currency');
    return VALID_CURRENCIES.includes(code) ? code : null;
  } catch {
    return null;
  }
}
