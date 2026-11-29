import Item from '../models/Item.js';
import { Purchase } from '../models/Purchase.js';
import Bale from '../models/Bale.js';
import { normalizeCategory } from '../constants/categories.js';

const repairs = new Map();

/** Rewrite stored categories onto the shared list. Runs once per business per process. */
export function repairCanonicalCategories(businessId) {
  const key = String(businessId || '');
  if (!key) return Promise.resolve(0);
  if (!repairs.has(key)) {
    const job = runRepair(key).catch((err) => {
      repairs.delete(key);
      throw err;
    });
    repairs.set(key, job);
  }
  return repairs.get(key);
}

async function runRepair(businessId) {
  let changed = 0;
  const items = await Item.find({ business: businessId }).select('_id category').lean();
  for (const item of items) {
    const next = normalizeCategory(item.category, 'Clothes');
    if (next && next !== item.category) {
      await Item.updateOne({ _id: item._id, business: businessId }, { $set: { category: next } });
      changed += 1;
    }
  }

  const purchases = await Purchase.find({ business: businessId }).select('_id category').lean();
  for (const purchase of purchases) {
    const next = normalizeCategory(purchase.category, 'Clothes');
    if (next && next !== purchase.category) {
      await Purchase.updateOne({ _id: purchase._id, business: businessId }, { $set: { category: next } });
      changed += 1;
    }
  }

  const bales = await Bale.find({ business: businessId }).select('_id category items').lean();
  for (const bale of bales) {
    const next = normalizeCategory(bale.category, 'Clothes');
    let itemsChanged = false;
    const items = Array.isArray(bale.items)
      ? bale.items.map((line) => {
          if (!line || typeof line !== 'object') return line;
          const lineNext = normalizeCategory(line.category, next);
          if (lineNext && lineNext !== line.category) {
            itemsChanged = true;
            return { ...line, category: lineNext };
          }
          return line;
        })
      : bale.items;
    if ((next && next !== bale.category) || itemsChanged) {
      const patch = {};
      if (next && next !== bale.category) patch.category = next;
      if (itemsChanged) patch.items = items;
      await Bale.updateOne({ _id: bale._id, business: businessId }, { $set: patch });
      changed += 1;
    }
  }

  return changed;
}
