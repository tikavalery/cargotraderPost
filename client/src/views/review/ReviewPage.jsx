import { useEffect, useState } from 'react';
import AppShell from '../../layout/AppShell';
import { reviewsApi } from '../../api';
import { useToast } from '../../context/ToastContext';
import { useLanguage, useT } from '../../i18n/LanguageContext';

function formatWhen(value, lang) {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleString(lang === 'fr' ? 'fr-FR' : 'en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  });
}

export default function ReviewPage() {
  const t = useT();
  const { lang } = useLanguage();
  const { showToast } = useToast();
  const [rating, setRating] = useState(0);
  const [comment, setComment] = useState('');
  const [saved, setSaved] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [savedMessage, setSavedMessage] = useState('');

  useEffect(() => {
    let cancelled = false;
    reviewsApi
      .mine()
      .then((res) => {
        const review = res.data?.data;
        if (cancelled || !review) return;
        setRating(review.rating || 0);
        setComment(review.comment || '');
        setSaved(review);
      })
      .catch((err) => {
        if (!cancelled) showToast(err.response?.data?.message || t('Could not load your review.'), 'error');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [showToast, t]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (rating < 1 || rating > 5) {
      showToast(t('Choose a rating from 1 to 5 stars.'), 'error');
      return;
    }
    setSaving(true);
    try {
      const res = await reviewsApi.save({ rating, comment: comment.trim() });
      const review = res.data?.data;
      if (review) {
        setSaved(review);
        setComment(review.comment || '');
      }
      const message = t(res.data?.message || 'Thanks. Your review has been saved.');
      setSavedMessage(message);
      showToast(message, 'success');
    } catch (err) {
      showToast(err.response?.data?.message || t('Could not save your review.'), 'error');
    } finally {
      setSaving(false);
    }
  };

  const updatedLabel = formatWhen(saved?.updatedAt, lang);

  return (
    <AppShell
      hideSearch
      breadcrumbs={[
        { label: 'CargoTrader', to: '/dashboard' },
        { label: 'Review', current: true }
      ]}
    >
      <div className="content">
        <div className="settings-profile-page review-page">
          <header className="settings-panel-header page-chrome-dense">
            <h1 className="settings-panel-title">{t('Review')}</h1>
            <p className="settings-panel-desc page-chrome-dense-hide">
              {t('Your review is private. Tell us what is working and what we should improve.')}
            </p>
          </header>

          {loading ? (
            <p className="review-loading">
              <i className="fas fa-spinner fa-spin" /> {t('Loading…')}
            </p>
          ) : (
            <form className="settings-form settings-profile-form" onSubmit={handleSubmit}>
              {savedMessage && (
                <p className="review-success" role="status">
                  {savedMessage}
                </p>
              )}

              <div className="form-group">
                <span className="form-label" id="review-rating-label">{t('Your rating')}</span>
                <div className="review-stars" role="radiogroup" aria-labelledby="review-rating-label">
                  {[1, 2, 3, 4, 5].map((value) => (
                    <button
                      key={value}
                      type="button"
                      role="radio"
                      aria-checked={rating === value}
                      aria-label={t('{count} out of 5 stars', { count: value })}
                      className={`review-star${rating >= value ? ' is-on' : ''}`}
                      onClick={() => setRating(value)}
                    >
                      <i className="fas fa-star" />
                    </button>
                  ))}
                </div>
                <p className="review-rating-caption">
                  {rating
                    ? t('{count} out of 5 stars', { count: rating })
                    : t('Choose a rating from 1 to 5 stars.')}
                </p>
              </div>

              <div className="form-group">
                <label className="form-label" htmlFor="review-comment">{t('Comments and suggestions')}</label>
                <textarea
                  id="review-comment"
                  className="form-input review-comment"
                  value={comment}
                  maxLength={2000}
                  rows={6}
                  placeholder={t('What should we improve?')}
                  onChange={(e) => setComment(e.target.value)}
                />
              </div>

              {updatedLabel && (
                <p className="review-meta">{t('Last updated {date}', { date: updatedLabel })}</p>
              )}

              <div className="settings-form-actions">
                <button type="submit" className="btn-primary settings-profile-save" disabled={saving}>
                  {saving ? (
                    <><i className="fas fa-spinner fa-spin" /> {t('Saving…')}</>
                  ) : (
                    t(saved ? 'Update review' : 'Submit review')
                  )}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </AppShell>
  );
}
