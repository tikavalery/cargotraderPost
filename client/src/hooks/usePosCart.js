import { useCallback, useMemo, useState } from 'react';
import { calcCartTotals } from '../utils/calcCartTotals';
import { toXaf } from '../constants/financeConstants';
import { useCurrency } from '../context/CurrencyContext';

export function cartLineKey(line) {
  return String(line?.productId || line?.sku || '');
}

export function usePosCart(initial = {}) {
  const [lines, setLines] = useState(initial.lines || []);
  const [customer, setCustomer] = useState(initial.customer || { name: 'Walk-in Customer' });
  const [discType, setDiscType] = useState(initial.discType || 'pct');
  const [discVal, setDiscVal] = useState(initial.discVal ?? 0);
  const [promoCode, setPromoCode] = useState(initial.promoCode || '');
  const [promoPct, setPromoPct] = useState(initial.promoPct || 0);
  const [payment, setPaymentState] = useState('Cash');
  const [tendered, setTendered] = useState(initial.tendered ?? 0);
  const [momoNumber, setMomoNumber] = useState('');
  const [momoNetwork, setMomoNetwork] = useState('MTN MoMo');
  const { currency } = useCurrency();

  /** Only cash is accepted until Mobile Money / Card are launched. */
  const setPayment = useCallback(() => {
    setPaymentState('Cash');
  }, []);

  const totals = useMemo(() => {
    const amount = discType === 'pct' ? discVal : toXaf(discVal, currency);
    return calcCartTotals(lines, discType, amount, promoPct);
  }, [lines, discType, discVal, promoPct, currency]);

  const isMobileMoney = false;

  const addProduct = useCallback((product, qty = 1) => {
    if (product.outOfStock || product.qty <= 0) return false;
    setLines((prev) => {
      const key = cartLineKey(product);
      const idx = prev.findIndex((l) => cartLineKey(l) === key);
      if (idx >= 0) {
        const next = [...prev];
        const newQty = Math.min(next[idx].qty + qty, product.qty);
        next[idx] = { ...next[idx], qty: newQty };
        return next;
      }
      return [...prev, {
        productId: product.productId,
        sku: product.sku,
        name: product.name,
        price: product.price,
        targetPrice: product.targetPrice || product.price,
        minimumPrice: Number(product.minimumPrice) || 0,
        qty: Math.min(qty, product.qty),
        image: product.image,
        category: product.category,
        catLabel: product.catLabel,
        maxQty: product.qty,
        icon: product.icon,
        color: product.color
      }];
    });
    return true;
  }, []);

  const updatePrice = useCallback((key, priceXaf) => {
    const price = Math.round(Number(priceXaf) || 0);
    if (!price) return;
    setLines((prev) => prev.map((l) => (
      cartLineKey(l) === String(key) ? { ...l, price } : l
    )));
  }, []);

  const updateQty = useCallback((key, delta) => {
    setLines((prev) =>
      prev
        .map((l) => {
          if (cartLineKey(l) !== String(key)) return l;
          const max = l.maxQty || 999;
          return { ...l, qty: Math.max(1, Math.min(max, l.qty + delta)) };
        })
        .filter((l) => l.qty > 0)
    );
  }, []);

  const removeLine = useCallback((key) => {
    setLines((prev) => prev.filter((l) => cartLineKey(l) !== String(key)));
  }, []);

  const clearCart = useCallback(() => {
    setLines([]);
    setDiscType('pct');
    setDiscVal(0);
    setPromoCode('');
    setPromoPct(0);
    setMomoNumber('');
    setTendered(0);
    setCustomer({ name: 'Walk-in Customer' });
  }, []);

  const restore = useCallback((payload) => {
    setLines(payload.cart || payload.lines || []);
    setCustomer({ name: payload.customerName || 'Walk-in Customer' });
    if (payload.discType) setDiscType(payload.discType);
    if (payload.discVal != null) setDiscVal(payload.discVal);
    if (payload.promoCode) setPromoCode(payload.promoCode);
    if (payload.promoPct) setPromoPct(payload.promoPct);
    setPaymentState('Cash');
    setTendered(Number(payload.tendered) || 0);
    if (payload.momoNumber) setMomoNumber(payload.momoNumber);
  }, []);

  const payload = useMemo(
    () => ({
      lines,
      cart: lines,
      customerName: customer.name,
      customerId: customer._id,
      discType,
      discVal: discType === 'pct' ? Number(discVal) || 0 : toXaf(discVal, currency),
      promoCode,
      promoPct,
      payment: 'Cash',
      tendered,
      ...totals
    }),
    [lines, customer, discType, discVal, promoCode, promoPct, tendered, totals, currency]
  );

  return {
    lines,
    customer,
    setCustomer,
    discType,
    setDiscType,
    discVal,
    setDiscVal,
    promoCode,
    setPromoCode,
    promoPct,
    setPromoPct,
    payment,
    setPayment,
    tendered,
    setTendered,
    momoNumber,
    setMomoNumber,
    momoNetwork,
    setMomoNetwork,
    isMobileMoney,
    totals,
    addProduct,
    updatePrice,
    updateQty,
    removeLine,
    clearCart,
    restore,
    payload
  };
}
