import AppReview from '../models/AppReview.js';
import ApiError, { asyncHandler } from '../utils/ApiError.js';

function present(doc) {
  if (!doc) return null;
  const row = doc.toObject ? doc.toObject() : doc;
  return {
    id: row._id || row.id,
    rating: row.rating,
    comment: row.comment || '',
    createdAt: row.createdAt,
    updatedAt: row.updatedAt
  };
}

export const mine = asyncHandler(async (req, res) => {
  const doc = await AppReview.findOne({ user: req.userDoc._id });
  res.json({ ok: true, data: present(doc) });
});

export const save = asyncHandler(async (req, res) => {
  const rating = Math.round(Number(req.body?.rating));
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
    throw new ApiError(400, 'Choose a rating from 1 to 5 stars.');
  }
  const comment = String(req.body?.comment ?? '').trim().slice(0, 2000);
  const userId = req.userDoc._id;
  let doc = await AppReview.findOne({ user: userId });
  if (doc) {
    doc.rating = rating;
    doc.comment = comment;
    if (req.businessId) doc.business = req.businessId;
    await doc.save();
  } else {
    doc = await AppReview.create({
      user: userId,
      business: req.businessId || '',
      rating,
      comment
    });
  }
  res.json({
    ok: true,
    data: present(doc),
    message: 'Thanks. Your review has been saved.'
  });
});
