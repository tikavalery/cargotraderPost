const SORTS = {
  'date-desc': { date: -1 },
  'date-asc': { date: 1 },
  'amount-desc': { amountXaf: -1 },
  'amount-asc': { amountXaf: 1 },
  'source-asc': { source: 1 },
  'source-desc': { source: -1 },
  'category-asc': { category: 1 },
  'category-desc': { category: -1 },
  'description-asc': { description: 1 },
  'description-desc': { description: -1 },
  'related-asc': { reference: 1 },
  'related-desc': { reference: -1 },
  'status-asc': { auto: 1 },
  'status-desc': { auto: -1 }
};

function escapeRegex(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function readFinanceQuery(query = {}) {
  const range = String(query.range || query.period || 'month');
  return {
    range,
    period: String(query.period || (range === 'ytd' || range === 'all' ? 'year' : range === 'quarter' ? 'quarter' : 'month')),
    currency: query.currency || 'USD',
    start: query.start || '',
    end: query.end || '',
    source: String(query.source || '').trim(),
    category: String(query.category || '').trim(),
    status: String(query.status || '').trim(),
    entryType: String(query.entryType || '').trim(),
    sort: String(query.sort || 'date-desc').trim()
  };
}

export function financeListSort(sort) {
  return SORTS[sort] || { date: -1 };
}

/** Extra FinanceEntry filters shared by the finance pages. */
export function financeEntryFilters({ source, category, status, entryType } = {}) {
  const filter = {};
  const and = [];
  if (source && source !== 'all') {
    filter.source = new RegExp(`^${escapeRegex(source)}$`, 'i');
  }
  if (category && category !== 'all') {
    filter.category = new RegExp(escapeRegex(category), 'i');
  }
  if (status === 'synced') filter.auto = true;
  if (status === 'recorded') filter.auto = { $ne: true };
  if (entryType === 'revenue' || entryType === 'income') filter.type = 'revenue';
  if (entryType === 'expense' || entryType === 'expenses') {
    and.push({
      type: 'expense',
      category: { $not: /refund/i },
      description: { $not: /return/i }
    });
  }
  if (entryType === 'refund' || entryType === 'refunds') {
    and.push({
      $or: [
        { category: /refund/i },
        { description: /return/i },
        { linkedId: /sales-return/i }
      ]
    });
  }
  if (and.length) filter.$and = and;
  return filter;
}

export function sortLabeledAmounts(rows, sort, labelKey) {
  const list = [...rows];
  if (sort === 'amount-asc') list.sort((a, b) => (a.amountXaf || 0) - (b.amountXaf || 0));
  else if (sort === 'source-asc' || sort === 'category-asc' || sort === 'description-asc') {
    list.sort((a, b) => String(a[labelKey] || '').localeCompare(String(b[labelKey] || '')));
  } else if (sort === 'source-desc' || sort === 'category-desc' || sort === 'description-desc') {
    list.sort((a, b) => String(b[labelKey] || '').localeCompare(String(a[labelKey] || '')));
  } else list.sort((a, b) => (b.amountXaf || 0) - (a.amountXaf || 0));
  return list;
}
