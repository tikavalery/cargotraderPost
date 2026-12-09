import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { STATIC_PLANS } from '../../constants/plans';
import { usePermissions } from '../../hooks/usePermissions';
import { canViewPricingPlans } from '../../utils/permissions';
import { useT } from '../../i18n/LanguageContext';
import {
  claimPlanLimitNotice,
  clearPlanLimitAnnounced,
  hasAnnouncedPlanLimit,
  isPlanLimitShowing,
  markPlanLimitAnnounced,
  releasePlanLimitNotice,
  showPlanLimit,
  subscribePlanLimit
} from '../../utils/planLimitNotice';

/**
 * Limit notice. It is hidden while the account is under the limit.
 * The first time usage reaches the limit it appears for a few seconds.
 * Later it appears only when showPlanLimit(feature) runs (a blocked attempt).
 */
export default function PlanLimitBanner({ feature, label, limit, used, planId, unit = '' }) {
  const t = useT();
  const { role } = usePermissions();
  const noticeId = useRef(Symbol('plan-limit'));
  const [isOwner, setIsOwner] = useState(false);
  const [, setTick] = useState(0);

  const overLimit = limit != null && used > limit;
  const atLimit = limit != null && used >= limit;

  useEffect(() => subscribePlanLimit(() => setTick((n) => n + 1)), []);

  useEffect(() => {
    if (!feature) return undefined;
    const id = noticeId.current;
    setIsOwner(claimPlanLimitNotice(feature, id));
    return () => releasePlanLimitNotice(feature, id);
  }, [feature]);

  useEffect(() => {
    if (!feature || limit == null) return;
    if (!atLimit) {
      clearPlanLimitAnnounced(feature, limit);
      return;
    }
    if (hasAnnouncedPlanLimit(feature, limit)) return;
    markPlanLimitAnnounced(feature, limit);
    showPlanLimit(feature);
  }, [feature, limit, atLimit]);

  if (!feature || !isOwner || !atLimit || !isPlanLimitShowing(feature)) return null;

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
        ) : (
          <p className="plan-usage-policy">
            {t('Limit reached. Existing records are kept; upgrade or free up space to add more.')}
          </p>
        )}
      </div>
      {canViewPricingPlans(role) && (
        <Link to="/pricing" className="btn btn-primary btn-sm">
          {t('Upgrade plan')}
        </Link>
      )}
    </div>
  );
}
