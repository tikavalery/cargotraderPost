const HIDE_MS = 5000;

const listeners = new Set();
const visible = new Map();
const timers = new Map();
const owners = new Map();

function emit() {
  listeners.forEach((fn) => fn());
}

export function subscribePlanLimit(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function isPlanLimitShowing(feature) {
  return visible.has(feature);
}

/** Show the limit notice for a few seconds. Repeating the call restarts the timer. */
/** Only the first mounted notice for a feature paints, so one page does not stack copies. */
export function claimPlanLimitNotice(feature, id) {
  if (!feature || !id) return false;
  if (!owners.has(feature)) owners.set(feature, id);
  return owners.get(feature) === id;
}

export function releasePlanLimitNotice(feature, id) {
  if (owners.get(feature) === id) owners.delete(feature);
}

export function showPlanLimit(feature) {
  if (!feature) return;
  visible.set(feature, true);
  clearTimeout(timers.get(feature));
  timers.set(
    feature,
    setTimeout(() => {
      visible.delete(feature);
      timers.delete(feature);
      emit();
    }, HIDE_MS)
  );
  emit();
}

function storageKey(feature, limit) {
  let businessId = 'default';
  try {
    businessId = localStorage.getItem('afritrade_business_id') || 'default';
  } catch {
    businessId = 'default';
  }
  return `ct:limit-announced:${businessId}:${feature}:${limit}`;
}

export function hasAnnouncedPlanLimit(feature, limit) {
  try {
    return localStorage.getItem(storageKey(feature, limit)) === '1';
  } catch {
    return false;
  }
}

export function markPlanLimitAnnounced(feature, limit) {
  try {
    localStorage.setItem(storageKey(feature, limit), '1');
  } catch {
    /* private mode */
  }
}

export function clearPlanLimitAnnounced(feature, limit) {
  try {
    localStorage.removeItem(storageKey(feature, limit));
  } catch {
    /* private mode */
  }
}
