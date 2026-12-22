import Item from '../models/Item.js';
import { StoreLog, StoreWriteOff } from '../models/Store.js';
import { itemBelongsToStore } from './posHelpers.js';
import { normalizeWriteOffNote, normalizeWriteOffReason } from '../constants/storeWriteOff.js';
import { bookWriteOffExpenses } from '../services/financeSync.service.js';
import { itemIsOnShipment } from './inventoryLocationHelpers.js';
import { todayCalendarDay } from './calendarDay.js';

function lineId(raw) {
  return String(raw?.itemId || raw?.id || raw?._id || '').trim();
}

/**
 * Remove unsold store stock and keep a write-off record plus a store log line.
 * The purchase document is left unchanged.
 */
export async function writeOffStoreStock(businessId, store, lines, { reason, note, userName } = {}) {
  const cleanReason = normalizeWriteOffReason(reason);
  if (!cleanReason) {
    const err = new Error('Choose why these goods are leaving the shelf.');
    err.statusCode = 400;
    throw err;
  }
  const cleanNote = normalizeWriteOffNote(note);
  if (!cleanNote) {
    const err = new Error('A note is required so the write-off can be reviewed later.');
    err.statusCode = 400;
    throw err;
  }
  const requested = Array.isArray(lines) ? lines : [];
  if (!requested.length) {
    const err = new Error('Select at least one item to write off.');
    err.statusCode = 400;
    throw err;
  }
  if (requested.length > 100) {
    const err = new Error('Write off up to 100 items at a time.');
    err.statusCode = 400;
    throw err;
  }

  const storeId = String(store.storeId);
  const storeRef = store._id || store.id;
  const seen = new Set();
  const prepared = [];

  for (const raw of requested) {
    const id = lineId(raw);
    if (!id || seen.has(id)) continue;
    seen.add(id);
    const item = await Item.findOne({ business: businessId, _id: id });
    if (item && itemIsOnShipment(item)) {
      const err = new Error('This item is currently on a shipment. Move it to a warehouse or store before deleting it.');
      err.statusCode = 400;
      throw err;
    }
    const onThisStore = item && String(item.storeId || '') === storeId;
    if (!item || (!itemBelongsToStore(item, storeId, store) && !onThisStore)) {
      const err = new Error('One or more items are no longer on this store shelf.');
      err.statusCode = 400;
      throw err;
    }
    const onHand = Math.max(0, Math.floor(Number(item.qty) || 0));
    const qty = Math.floor(Number(raw.qty));
    if (!Number.isFinite(qty) || qty < 1 || qty > onHand) {
      const err = new Error(
        `Enter a quantity from 1 to ${onHand} for ${item.name || 'this item'}.`
      );
      err.statusCode = 400;
      throw err;
    }
    prepared.push({ item, qty, onHand });
  }

  if (!prepared.length) {
    const err = new Error('Select at least one item to write off.');
    err.statusCode = 400;
    throw err;
  }

  const today = todayCalendarDay();
  const actor = String(userName || '').trim() || 'Staff';
  const records = [];

  for (const { item, qty, onHand } of prepared) {
    const unitCost = Math.max(0, Number(item.purchasePrice) || 0);
    const totalCost = Math.round(unitCost * qty);
    const name = item.name || 'Item';
    const sku = item.sku || '';
    const remaining = onHand - qty;

    const record = await StoreWriteOff.create({
      business: businessId,
      store: storeRef,
      storeId,
      storeName: store.name || '',
      itemName: name,
      sku,
      itemId: item.itemId || '',
      quantity: qty,
      unitCost,
      totalCost,
      reason: cleanReason,
      note: cleanNote,
      userName: actor
    });

    if (remaining <= 0) {
      await Item.deleteOne({ _id: item._id });
    } else {
      const unitTarget = Number(item.targetPrice) || Number(item.priceXaf) || 0;
      item.qty = remaining;
      item.purchaseValue = unitCost * remaining;
      if (unitTarget) {
        item.value = unitTarget * remaining;
        item.priceXaf = unitTarget;
      }
      await item.save();
    }

    const skuBit = sku ? ` (${sku})` : '';
    const place = store.name || storeId;
    await StoreLog.create({
      business: businessId,
      store: storeRef,
      storeId,
      type: 'outbound',
      qty,
      date: today,
      user: actor,
      source: 'Write-off',
      ago: 'just now',
      desc: `Wrote off ${qty}× ${name}${skuBit} at ${place} — ${cleanReason}. ${cleanNote}`
    });

    records.push(record);
  }

  try {
    await bookWriteOffExpenses(businessId, records, 'store');
  } catch (err) {
    console.warn('[finance] store write-off expense failed:', err?.message || err);
  }

  return records;
}
