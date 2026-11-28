import { Link } from 'react-router-dom';
import { STATIC_PLANS } from '../../constants/plans';
import { useT } from '../../i18n/LanguageContext';

/**
 * Shows resource usage vs plan limit.
 * Grandfather policy: when over limit after downgrade, existing data is kept;
 * only new creates are blocked — copy makes that explicit.
 */
export default function PlanLimitBanner({ label, limit, used, planId, unit = '' }) {
  const t = useT();
  if (limit == null) return null;

  const overLimit = used > limit;
  const atLimit = used >= limit;
  const planName = t(STATIC_PLANS[planId]?.name || planId || 'Current');
  const unitSuffix = unit ? ` ${t(unit)}` : '';

  return (
    <div
      className={`plan-usage-banner${atLimit ? ' plan-usage-banner-warn' : ''}${
        overLimit ? ' plan-usage-banner-over' : ''
      }`}
      role="status"
    >
      <div>
        <strong>
          {t(label)}: {used} / {limit}
          {unitSuffix}
        </strong>
        <span> ({t('{plan} plan', { plan: planName })})</span>
        {overLimit ? (
          <p className="plan-usage-policy">
            {t(
              "You're over this plan's limit after a downgrade. Existing records stay available — remove some or upgrade to add new ones."
            )}
          </p>
        ) : atLimit ? (
          <p className="plan-usage-policy">
            {t('Limit reached. Existing records are kept; upgrade or free up space to add more.')}
          </p>
        ) : null}
      </div>
      {atLimit ? (
        <Link to="/pricing" className="btn btn-primary btn-sm">
          {t('Upgrade plan')}
        </Link>
      ) : (
        <span className="plan-usage-remaining">
          {t('{count} remaining', { count: limit - used })}
        </span>
      )}
    </div>
  );
}
