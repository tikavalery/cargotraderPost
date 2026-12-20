import AppReview from '../models/AppReview.js';
import User from '../models/User.js';
import ApiError, { asyncHandler } from '../utils/ApiError.js';
import { anonymizeReviewerName } from '../utils/reviewName.js';

function present(doc, mine) {
  if (!doc) return null;
  const row = doc.toObject ? doc.toObject() : doc;
  return {
    id: row._id || row.id,
    rating: row.rating,
    comment: row.comment || '',
    displayName: String(row.displayName || '').trim() || 'U***',
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    mine: Boolean(mine)
  };
}

function ownerId(row) {
  const raw = row?.user || row?.userId || '';
  return String(raw?._id || raw?.id || raw || '');
}

async function reviewerNames(rows) {
  const ids = [...new Set(rows.map(ownerId).filter(Boolean))];
  if (!ids.length) return new Map();
  const users = await User.find({ _id: { $in: ids } }).select('name').lean();
  return new Map((users || []).map((user) => [String(user._id || user.id), user.name]));
}

export const list = asyncHandler(async (req, res) => {
  const rows = await AppReview.find({}).sort({ updatedAt: -1 }).limit(300);
  const names = await reviewerNames(rows);
  const me = String(req.userDoc._id);
  let mine = null;
  const data = rows.map((row) => {
    const owner = ownerId(row);
    if (!String(row.displayName || '').trim()) {
      row.displayName = anonymizeReviewerName(names.get(owner));
    }
    const item = present(row, owner === me);
    if (item.mine) mine = item;
    return item;
  });
  res.json({ ok: true, data, mine });
});

export const save = asyncHandler(async (req, res) => {
  const rating = Math.round(Number(req.body?.rating));
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
    throw new ApiError(400, 'Choose a rating from 1 to 5 stars.');
  }
  const comment = String(req.body?.comment ?? '').trim().slice(0, 2000);
  if (!comment) throw new ApiError(400, 'Write a short review.');
  const userId = req.userDoc._id;
  const displayName = anonymizeReviewerName(req.userDoc.name);
  let doc = await AppReview.findOne({ user: userId });
  if (doc) {
    doc.rating = rating;
    doc.comment = comment;
    doc.displayName = displayName;
    if (req.businessId) doc.business = req.businessId;
    await doc.save();
  } else {
    doc = await AppReview.create({
      user: userId,
      business: req.businessId || '',
      rating,
      comment,
      displayName
    });
  }
  res.json({
    ok: true,
    data: present(doc, true),
    message: 'Thanks. Your review has been saved.'
  });
});

export const remove = asyncHandler(async (req, res) => {
  const result = await AppReview.deleteOne({ user: req.userDoc._id });
  if (!result?.deletedCount) throw new ApiError(404, 'You do not have a review to delete.');
  res.json({ ok: true, message: 'Your review has been deleted.' });
});
