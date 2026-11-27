import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import PlanStatusCard from './PlanStatusCard';
import { LanguageProvider } from '../../i18n/LanguageContext';

const subscription = {
  plan: {
    name: 'Professional',
    status: 'active',
    currentPeriodEnd: '2026-12-04T00:00:00.000Z',
    cancelAtPeriodEnd: false
  },
  planId: 'professional',
  isPastDue: false,
  loading: false
};

const usage = {
  aiLimit: 6000,
  aiUsed: 1,
  aiRemaining: 5999,
  atAiLimit: false
};

vi.mock('../../context/SubscriptionContext', () => ({
  useSubscription: () => subscription
}));

vi.mock('../../hooks/usePlanUsage', () => ({
  usePlanUsage: () => usage
}));

function renderCard() {
  return render(
    <LanguageProvider>
      <div id="pricing-cards">Plan choices</div>
      <PlanStatusCard />
    </LanguageProvider>
  );
}

describe('PlanStatusCard', () => {
  beforeEach(() => {
    usage.aiLimit = 6000;
    usage.aiUsed = 1;
    usage.aiRemaining = 5999;
    usage.atAiLimit = false;
    subscription.planId = 'professional';
    subscription.isPastDue = false;
    subscription.loading = false;
  });

  it('shows the current plan, renewal, and remaining AI analyses', () => {
    renderCard();
    expect(screen.getByText('Your plan')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /Professional/i })).toBeInTheDocument();
    expect(screen.getByText(/Renews/i)).toBeInTheDocument();
    expect(screen.getByText('AI Purchase Assistant')).toBeInTheDocument();
    expect(screen.getByText(/1 \/ 6000/)).toBeInTheDocument();
    expect(screen.getByText(/5999 remaining this month/)).toBeInTheDocument();
  });

  it('scrolls to the plan choices when Upgrade / change plan is clicked', async () => {
    const user = userEvent.setup();
    renderCard();
    const target = document.getElementById('pricing-cards');
    target.scrollIntoView = vi.fn();

    await user.click(screen.getByRole('link', { name: 'Upgrade / change plan' }));

    expect(target.scrollIntoView).toHaveBeenCalled();
  });
});
