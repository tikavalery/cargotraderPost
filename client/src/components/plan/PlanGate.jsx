import { Navigate, Outlet } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { useSubscription } from '../../context/SubscriptionContext';
import { canViewPricingPlans, roleHome } from '../../utils/permissions';

/**
 * Blocks routes when the current subscription plan does not include a feature.
 * Backend still enforces limits — this is UX-only gating.
 * Staff who cannot open Pricing & Plans are sent to their home page.
 */
export default function PlanGate({ feature, redirectTo = '/pricing' }) {
  const { user } = useAuth();
  const { hasFeature, loading } = useSubscription();
  const lockedTarget = canViewPricingPlans(user) ? redirectTo : roleHome(user);

  if (loading) {
    return (
      <div className="content" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: 200 }}>
        <i className="fas fa-spinner fa-spin" /> Loading plan…
      </div>
    );
  }

  if (!hasFeature(feature)) {
    return <Navigate to={lockedTarget} replace state={{ upgradeFeature: feature }} />;
  }

  return <Outlet />;
}
