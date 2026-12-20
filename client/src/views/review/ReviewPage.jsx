import { useCallback, useEffect, useMemo, useState } from 'react';
import AppShell from '../../layout/AppShell';
import { reviewsApi } from '../../api';
import { useToast } from '../../context/ToastContext';
import { useLanguage, useT } from '../../i18n/LanguageContext';
import { useBackdropDismiss } from '../../components/common/useBackdropDismiss';

function formatWhen(value, lang) {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString(lang === 'fr' ? 'fr-FR' : 'en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric'
  });
}

function Stars({ value, onChange, labelId }) {
  const t = useT();
  return (
    <div className="review-stars" role="radiogroup" aria-labelledby={labelId}>
      {[1, 2, 3, 4, 5].map((star) => {
        const on = star <= value;
        if (!onChange) {
          return (
            <span key={star} className={`review-star is-static${on ? ' is-on' : ''}`} aria-hidden="true">
              <i className="fas fa-star" />
            </span>
          );
        }
        return (
          <button
            key={star}
            type="button"
            role="radio"
            aria-checked={value === star}
            aria-label={t('{count} out of 5 stars', { count: star })}
            className={`review-star${on ? ' is-on' : ''}`}
            onClick={() => onChange(star)}
          >
            <i className="fas fa-star" />
          </button>
        );
      })}
    </div>
  );
}

function ReviewFormModal({ open, review, saving, onClose, onSubmit }) {
  const t = useT();
  const backdrop = useBackdropDismiss(onClose, { disabled: saving });
  const [rating, setRating] = useState(0);
  const [comment, setComment] = useState('');

  useEffect(() => {
    if (!open) return;
    setRating(review?.rating || 0);
    setComment(review?.comment || '');
  }, [open, review]);

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (event) => {
      if (event.key === 'Escape' && !saving) onClose?.();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, saving, onClose]);

  if (!open) return null;

  const editing = Boolean(review?.id);
  const submit = (event) => {
    event.preventDefault();
    onSubmit({ rating, comment: comment.trim() });
  };

  return (
    <div className="inv-modal-overlay open elevated" role="presentation" {...backdrop}>
      <div
        className="inv-modal review-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="review-form-title"
        onMouseDown={(event) => event.stopPropagation()}
        onClick={(event) => event.stopPropagation()}
      >
        <form onSubmit={submit}>
          <div className="inv-modal-header">
            <div>
              <div className="inv-modal-title" id="review-form-title">
                {t(editing ? 'Edit your review' : 'Write a Review')}
              </div>
              <div className="inv-modal-sub">
                {t('Your name is shown as a short mask, such as Va***.')}
              </div>
            </div>
            <button type="button" className="inv-modal-close" onClick={onClose} disabled={saving} aria-label={t('Close')}>
              <i className="fas fa-times" />
            </button>
          </div>
          <div className="inv-modal-body">
            <div className="form-group">
              <span className="form-label" id="review-rating-label">{t('Your rating')}</span>
              <Stars value={rating} onChange={setRating} labelId="review-rating-label" />
              <p className="review-rating-caption">
                {rating
                  ? t('{count} out of 5 stars', { count: rating })
                  : t('Choose a rating from 1 to 5 stars.')}
              </p>
            </div>
            <div className="form-group">
              <label className="form-label" htmlFor="review-comment">{t('Review')}</label>
              <textarea
                id="review-comment"
                className="form-input review-comment"
                value={comment}
                maxLength={2000}
                rows={5}
                placeholder={t('What should we improve?')}
                onChange={(event) => setComment(event.target.value)}
              />
            </div>
          </div>
          <div className="inv-modal-footer">
            <button type="button" className="btn-ghost" onClick={onClose} disabled={saving}>
              {t('Cancel')}
            </button>
            <button type="submit" className="btn-primary" disabled={saving}>
              {saving ? <><i className="fas fa-spinner fa-spin" /> {t('Saving…')}</> : t(editing ? 'Update review' : 'Submit review')}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

function ReviewDeleteModal({ open, saving, onClose, onConfirm }) {
  const t = useT();
  const backdrop = useBackdropDismiss(onClose, { disabled: saving });

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (event) => {
      if (event.key === 'Escape' && !saving) onClose?.();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, saving, onClose]);

  if (!open) return null;

  return (
    <div className="inv-modal-overlay open elevated" role="presentation" {...backdrop}>
      <div
        className="inv-modal review-dialog"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="review-delete-title"
        onMouseDown={(event) => event.stopPropagation()}
        onClick={(event) => event.stopPropagation()}
      >
        <div className="inv-modal-header">
          <div>
            <div className="inv-modal-title" id="review-delete-title">{t('Delete your review?')}</div>
            <div className="inv-modal-sub">{t('Are you sure you want to delete your review?')}</div>
          </div>
          <button type="button" className="inv-modal-close" onClick={onClose} disabled={saving} aria-label={t('Close')}>
            <i className="fas fa-times" />
          </button>
        </div>
        <div className="inv-modal-footer">
          <button type="button" className="btn-ghost" onClick={onClose} disabled={saving}>
            {t('Cancel')}
          </button>
          <button type="button" className="btn-primary" style={{ background: 'var(--danger)' }} onClick={onConfirm} disabled={saving}>
            {saving ? <><i className="fas fa-spinner fa-spin" /> {t('Deleting…')}</> : t('Delete')}
          </button>
        </div>
      </div>
    </div>
  );
}

export default function ReviewPage() {
  const t = useT();
  const { lang } = useLanguage();
  const { showToast } = useToast();
  const [reviews, setReviews] = useState([]);
  const [mine, setMine] = useState(null);
  const [loading, setLoading] = useState(true);
  const [formOpen, setFormOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const load = useCallback(() => {
    return reviewsApi.list().then((res) => {
      setReviews(res.data?.data || []);
      setMine(res.data?.mine || null);
    });
  }, []);

  useEffect(() => {
    let cancelled = false;
    load()
      .catch((err) => {
        if (!cancelled) showToast(err.response?.data?.message || t('Could not load reviews.'), 'error');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [load, showToast, t]);

  const average = useMemo(() => {
    if (!reviews.length) return 0;
    const total = reviews.reduce((sum, review) => sum + (Number(review.rating) || 0), 0);
    return Math.round((total / reviews.length) * 10) / 10;
  }, [reviews]);

  const submitReview = async ({ rating, comment }) => {
    if (rating < 1 || rating > 5) {
      showToast(t('Choose a rating from 1 to 5 stars.'), 'error');
      return;
    }
    if (!comment) {
      showToast(t('Write a short review.'), 'error');
      return;
    }
    setSaving(true);
    try {
      const res = await reviewsApi.save({ rating, comment });
      await load();
      setFormOpen(false);
      showToast(t(res.data?.message || 'Thanks. Your review has been saved.'), 'success');
    } catch (err) {
      showToast(err.response?.data?.message || t('Could not save your review.'), 'error');
    } finally {
      setSaving(false);
    }
  };

  const deleteReview = async () => {
    setDeleting(true);
    try {
      const res = await reviewsApi.remove();
      await load();
      setDeleteOpen(false);
      showToast(t(res.data?.message || 'Your review has been deleted.'), 'success');
    } catch (err) {
      showToast(err.response?.data?.message || t('Could not delete your review.'), 'error');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <AppShell
      hideSearch
      breadcrumbs={[
        { label: 'CargoTrader', to: '/dashboard' },
        { label: 'Review', current: true }
      ]}
    >
      <div className="content">
        <div className="review-page">
          <header className="review-head">
            <div className="review-head-copy">
              <h1 className="review-title">{t('Reviews')}</h1>
              <p className="review-lead">
                {t('See what other users think, and leave one review of your own.')}
              </p>
            </div>
            <button type="button" className="btn-primary review-write" onClick={() => setFormOpen(true)}>
              <i className="fas fa-pen" /> {t('Write a Review')}
            </button>
          </header>

          {!loading && reviews.length > 0 && (
            <div className="review-summary">
              <Stars value={Math.round(average)} />
              <div>
                <strong>{average.toFixed(1)}</strong>
                <span>{t('{count} reviews', { count: reviews.length })}</span>
              </div>
            </div>
          )}

          {loading ? (
            <p className="review-loading"><i className="fas fa-spinner fa-spin" /> {t('Loading…')}</p>
          ) : reviews.length === 0 ? (
            <div className="review-empty">
              <i className="fas fa-star" aria-hidden="true" />
              <p>{t('No reviews yet. Be the first to write one.')}</p>
            </div>
          ) : (
            <ul className="review-list">
              {reviews.map((review) => (
                <li key={review.id} className={`review-card${review.mine ? ' is-mine' : ''}`}>
                  <div className="review-card-top">
                    <div>
                      <Stars value={review.rating} />
                      <div className="review-card-meta">
                        <span className="review-author">{review.displayName}</span>
                        {review.mine && <span className="review-own">{t('Your review')}</span>}
                        <span>{formatWhen(review.updatedAt || review.createdAt, lang)}</span>
                      </div>
                    </div>
                    {review.mine && (
                      <div className="review-card-actions">
                        <button type="button" className="btn-ghost" onClick={() => setFormOpen(true)}>{t('Edit')}</button>
                        <button type="button" className="btn-ghost review-delete" onClick={() => setDeleteOpen(true)}>{t('Delete')}</button>
                      </div>
                    )}
                  </div>
                  <p className="review-text">{review.comment}</p>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      <ReviewFormModal
        open={formOpen}
        review={mine}
        saving={saving}
        onClose={() => { if (!saving) setFormOpen(false); }}
        onSubmit={submitReview}
      />
      <ReviewDeleteModal
        open={deleteOpen}
        saving={deleting}
        onClose={() => { if (!deleting) setDeleteOpen(false); }}
        onConfirm={deleteReview}
      />
    </AppShell>
  );
}
