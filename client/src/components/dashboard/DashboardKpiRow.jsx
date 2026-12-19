import { Link } from 'react-router-dom';
import { useT } from '../../i18n/LanguageContext';
import { usePermissions } from '../../hooks/usePermissions';
import { useCurrency } from '../../context/CurrencyContext';
import { formatMoney } from '../../utils/format';
import { toXaf } from '../../constants/financeConstants';
import { TIME_FILTERS } from '../../constants/timeFilters';

const LINKS = [
  { to: '/inventory/items', accent: 'orange', label: 'Total Inventory Value', key: 'inventory' },
  { to: '/shipping', accent: 'navy', label: 'Items in Transit', key: 'transit' },
  { to: '/stores/pos', accent: 'gold', label: "Today's Sales", key: 'sales' },
  { to: '/finance', accent: 'green', label: 'Net Profit', key: 'profit' },
  { to: '/shipping', accent: 'teal', label: 'Active Shipments', key: 'shipments' }
];

function resolveSalesDisplay(kpis, currency) {
  if (kpis?.todaySalesFmt) return kpis.todaySalesFmt;
  if (kpis?.todaySalesXaf != null) return formatMoney(kpis.todaySalesXaf, currency);
  if (kpis?.todaySales != null && currency) {
    // todaySales is already converted — format as a plain amount with currency code
    return formatMoney(toXaf(kpis.todaySales, currency), currency);
  }
  if (kpis?.todaySalesUsd != null) return formatMoney(toXaf(kpis.todaySalesUsd, 'USD'), currency);
  return formatMoney(0, currency);
}

export default function DashboardKpiRow({ kpis, loading, period = 'ytd' }) {
  const t = useT();
  const { currency } = useCurrency();
  const { canViewShipments } = usePermissions();

  if (loading || !kpis) {
    return (
      <div className="dash-kpi-row">
        {[1, 2, 3, 4, 5].map((i) => (
          <div key={i} className="dash-kpi-card skeleton" />
        ))}
      </div>
    );
  }

  const periodLabel = t(TIME_FILTERS.find((option) => option.value === period)?.label || 'Year to Date');
  const cards = [
    {
      label: t('Total Inventory Value'),
      value: kpis.inventoryValueFmt || formatMoney(0, currency),
      accent: 'orange'
    },
    {
      label: t('Items in Transit'),
      value: kpis.itemsInTransit ?? 0,
      sub: (kpis.shipmentsInTransit ?? 0) === 1
        ? t('1 shipment in transit')
        : t('{count} shipments in transit', { count: kpis.shipmentsInTransit ?? 0 }),
      accent: 'navy'
    },
    {
      label: period === 'today' ? t("Today's Sales") : periodLabel,
      value: resolveSalesDisplay(kpis, currency),
      sub: t('{count} transactions', { count: kpis.todayTxnCount ?? 0 }),
      accent: 'gold'
    },
    {
      label: t('Net Profit'),
      value: kpis.netProfitFmt || formatMoney(0, currency),
      accent: 'green'
    },
    {
      label: t('Active Shipments'),
      value: kpis.activeShipments ?? 0,
      accent: 'teal'
    }
  ];

  const visible = cards
    .map((card, i) => ({ card, link: LINKS[i] }))
    .filter(({ link }) => canViewShipments || (link.key !== 'transit' && link.key !== 'shipments'));

  return (
    <div className="dash-kpi-row">
      {visible.map(({ card, link }) => (
        <Link key={link.key} to={link.to} className={`dash-kpi-card accent-${card.accent}`}>
          <div className="dash-kpi-label">{card.label}</div>
          <div className="dash-kpi-value">{card.value}</div>
          {card.sub && <div className="dash-kpi-sub">{card.sub}</div>}
        </Link>
      ))}
    </div>
  );
}
