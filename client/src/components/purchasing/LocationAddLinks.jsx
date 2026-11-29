import { Link } from 'react-router-dom';
import { useT } from '../../i18n/LanguageContext';

const LINKS = [
  { to: '/stores?new=1', icon: 'fa-store', label: 'Add a store' },
  { to: '/warehouses?new=1', icon: 'fa-warehouse', label: 'Add a warehouse' },
  { to: '/shipping?new=1', icon: 'fa-ship', label: 'Add a shipment' }
];

export default function LocationAddLinks() {
  const t = useT();
  return (
    <div className="pur-location-actions">
      {LINKS.map((link) => (
        <Link key={link.to} to={link.to} className="pur-location-action">
          <i className={`fas ${link.icon}`} />
          {t(link.label)}
        </Link>
      ))}
    </div>
  );
}
