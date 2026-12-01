import StoreCard from './StoreCard';
import { useT } from '../../i18n/LanguageContext';

export default function StoreGrid({
  stores,
  totalCount,
  searchActive,
  searchQuery = '',
  onClearSearch,
  onEdit,
  onDelete
}) {
  const t = useT();
  if (!stores.length) {
    const query = searchQuery.trim();
    return (
      <div className="empty-grid">
        {searchActive && totalCount > 0 ? (
          <>
            <p className="empty-grid-title">
              {query
                ? t('No stores match “{query}”', { query })
                : t('No stores match your search')}
            </p>
            <p className="empty-grid-sub">
              {t('Your stores are still saved. Clear the search in the top bar to see them.')}
            </p>
            {onClearSearch ? (
              <button type="button" className="empty-grid-clear" onClick={onClearSearch}>
                {t('Clear search')}
              </button>
            ) : null}
          </>
        ) : (
          t('No stores yet — add your first retail location')
        )}
      </div>
    );
  }

  return (
    <div className="store-grid">
      {stores.map((store) => (
        <StoreCard key={store.storeId} store={store} onEdit={onEdit} onDelete={onDelete} />
      ))}
    </div>
  );
}
