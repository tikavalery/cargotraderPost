import { useCallback, useEffect, useState } from 'react';
import api from '../api';

/** Built-in transit labels are not selectable locations. */
export function isBuiltInTransitLocation(name) {
  const n = String(name || '').trim();
  return n === 'On Transit' || n === 'Douala Port' || /^on transit\b/i.test(n);
}

function visibleLocationGroups(groups = []) {
  return groups
    .map((group) => ({
      ...group,
      label: group.label === 'Other' ? '' : group.label,
      items: (group.items || []).filter((item) => !isBuiltInTransitLocation(item.name))
    }))
    .filter((group) => group.items.length);
}

export function useGroupedLocations(extraLocation = '') {
  const [groups, setGroups] = useState([]);
  const [defaultLocation, setDefaultLocation] = useState('');
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.get('/locations', { params: { grouped: 'true' } });
      const g = visibleLocationGroups(res.data.groups || []);
      setGroups(g);
      const firstWh = g.find((x) => x.label === 'Warehouses')?.items?.[0];
      const firstStore = g.find((x) => x.label === 'Stores')?.items?.[0];
      // Prefer a real warehouse, otherwise first store — never leave '' when options exist
      // (an empty controlled <select> visually shows the first option but saves blank).
      setDefaultLocation(firstWh?.name || firstStore?.name || '');
    } catch {
      setGroups([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const allNames = groups.flatMap((grp) => grp.items.map((i) => i.name));
  const locationExists = !extraLocation || allNames.includes(extraLocation);

  const displayGroups = groups.map((group) => ({ ...group, items: [...group.items] }));
  if (extraLocation && !isBuiltInTransitLocation(extraLocation) && !locationExists) {
    displayGroups.push({
      label: '',
      items: [{ name: extraLocation, type: 'custom' }]
    });
  }

  return { groups: displayGroups, defaultLocation, loading, refresh };
}
