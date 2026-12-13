import { formatXaf } from '../../../utils/format';
import { itemPurchasePrice, itemTargetPrice, itemMinimumPrice } from '../../../theme/inventoryConstants';
import { usePermissions } from '../../../hooks/usePermissions';
import { useT } from '../../../i18n/LanguageContext';
import { priceRangeLabel } from '../../../utils/priceRange';

export default function ItemDetailStats({ item }) {
  const t = useT();
  const { canViewCost, canViewPriceRange } = usePermissions();
  const range = canViewPriceRange ? priceRangeLabel(itemMinimumPrice(item), itemTargetPrice(item), t) : '';
  const stats = [
    ...(canViewPriceRange
      ? [{
          icon: 'fa-tags',
          tone: 'orange',
          label: t('Minimum Price'),
          value: itemMinimumPrice(item) > 0 ? formatXaf(itemMinimumPrice(item)) : '—',
          sub: t('per unit')
        }]
      : []),
    {
      icon: 'fa-tag',
      tone: 'green',
      label: t('Target Price'),
      value: formatXaf(itemTargetPrice(item)),
      sub: range || t('per unit')
    },
    ...(canViewCost
      ? [{
          icon: 'fa-receipt',
          tone: 'orange',
          label: 'Purchase Price',
          value: formatXaf(itemPurchasePrice(item)),
          sub: 'per unit'
        }]
      : []),
    {
      icon: 'fa-map-marker-alt',
      tone: 'teal',
      label: 'Location',
      value: item.location || '—',
      sub: '—'
    }
  ];

  return (
    <div className="at-detail-stats">
      {stats.map((s) => (
        <div key={s.label} className="at-detail-stat">
          <div className={`at-detail-stat-icon ${s.tone}`}>
            <i className={`fas ${s.icon}`} />
          </div>
          <div>
            <div className="at-detail-stat-label">{s.label}</div>
            <div className="at-detail-stat-value">{s.value}</div>
            {s.sub !== '—' && <div className="at-detail-stat-sub">{s.sub}</div>}
          </div>
        </div>
      ))}
    </div>
  );
}
