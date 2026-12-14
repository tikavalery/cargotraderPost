import Item from '../models/Item.js';
import { logItemActivity } from './inventoryActivityLog.js';
import { normalizeWriteOffNote, normalizeWriteOffReason } from '../constants/storeWriteOff.js';

function lineId(raw) {
  return String(raw?.itemId || raw?.id || raw?._id || '').trim();
}

/**
 * Remove units from company inventory. The purchase record stays.
 * Removing every unit on hand deletes the item row.
 */
export async function deleteInventoryStock(businessId, lines, { reason, note, userName, assertAccess } = {}) {
  const cleanReason = normalizeWriteOffReason(reason);
  if (!cleanReason) {
    const err = new Error('Choose why these items are leaving inventory.');
    err.statusCode = 400;
    throw err;
  }
  const cleanNote = normalizeWriteOffNote(note);
  if (!cleanNote) {
    const err = new Error('A note is required so the deletion can be reviewed later.');
    err.statusCode = 400;
    throw err;
  }
  const requested = Array.isArray(lines) ? lines : [];
  if (!requested.length) {
    const err = new Error('Select at least one item to delete.');
    err.statusCode = 400;
    throw err;
  }
  if (requested.length > 100) {
    const err = new Error('Delete up to 100 items at a time.');
    err.statusCode = 400;
    throw err;
  }

  const seen = new Set();
  const prepared = [];

  for (const raw of requested) {
    const id = lineId(raw);
    if (!id || seen.has(id)) continue;
    seen.add(id);
    const item = await Item.findOne({ business: businessId, _id: id });
    if (!item) {
      const err = new Error('One or more items are no longer in inventory.');
      err.statusCode = 400;
      throw err;
    }
    if (assertAccess) await assertAccess(item);
    const onHand = Math.max(0, Math.floor(Number(item.qty) || 0));
    const qty = Math.floor(Number(raw.qty));
    if (!onHand || !Number.isFinite(qty) || qty < 1 || qty > onHand) {
      const err = new Error(
        `Enter a quantity from 1 to ${onHand || 0} for ${item.name || 'this item'}.`
      );
      err.statusCode = 400;
      throw err;
    }
    prepared.push({ item, qty, onHand });
  }

  if (!prepared.length) {
    const err = new Error('Select at least one item to delete.');
    err.statusCode = 400;
    throw err;
  }

  const actor = String(userName || '').trim() || 'Staff';
  let units = 0;

  for (const { item, qty, onHand } of prepared) {
    const unitCost = Math.max(0, Number(item.purchasePrice) || 0);
    const unitTarget = Number(item.targetPrice) || Number(item.priceXaf) || 0;
    const name = item.name || 'Item';
    const sku = item.sku || '';
    const remaining = onHand - qty;
    const skuBit = sku ? ` (${sku})` : '';
    units += qty;

    await logItemActivity(item, {
      type: 'outbound',
      qty,
      desc: `Deleted ${qty}× ${name}${skuBit} from inventory — ${cleanReason}. ${cleanNote}`,
      source: 'Inventory',
      userName: actor
    });

    if (remaining <= 0) {
      await Item.deleteOne({ _id: item._id });
    } else {
      item.qty = remaining;
      item.purchaseValue = unitCost * remaining;
      if (unitTarget) {
        item.value = unitTarget * remaining;
        item.priceXaf = unitTarget;
      }
      await item.save();
    }
  }

  return { removed: prepared.length, units };
}
