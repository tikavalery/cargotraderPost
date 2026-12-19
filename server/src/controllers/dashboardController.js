import { asyncHandler } from '../utils/ApiError.js';
import { getDashboardSummary, refreshDashboardSummary } from '../services/dashboardAggregation.service.js';

export const summary = asyncHandler(async (req, res) => {
  const financePeriod = req.query.financePeriod || req.query.period || 'ytd';
  const currency =
    req.query.currency ||
    req.userDoc?.preferredCurrency ||
    req.userDoc?.currency ||
    'USD';
  const data = await getDashboardSummary(req.businessId, {
    financePeriod,
    currency,
    start: req.query.start || '',
    end: req.query.end || ''
  });
  res.json({ ok: true, data });
});

export const refresh = asyncHandler(async (req, res) => {
  const financePeriod = req.body?.financePeriod || req.query.financePeriod || 'ytd';
  const currency =
    req.body?.currency ||
    req.query.currency ||
    req.userDoc?.preferredCurrency ||
    req.userDoc?.currency ||
    'USD';
  const data = await refreshDashboardSummary(req.businessId, {
    financePeriod,
    currency,
    start: req.body?.start || req.query.start || '',
    end: req.body?.end || req.query.end || ''
  });
  res.json({ ok: true, data, message: 'Dashboard refreshed' });
});
