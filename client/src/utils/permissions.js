/** Mirrors server PERMISSIONS in server/src/constants/roles.js */
export const PERMISSIONS = {
  manageBusiness: ['Business Owner', 'Manager', 'Admin'],
  viewInventory: [
    'Business Owner',
    'Manager',
    'Accountant',
    'Store Clerk',
    'Cashier',
    'Stock Clerk',
    'Store Supervisor',
    'Store Manager',
    'Individual Seller',
    'Admin',
    'Viewer'
  ],
  manageInventory: ['Business Owner', 'Manager', 'Admin'],
  adjustInventory: ['Business Owner', 'Manager', 'Admin'],
  receiveWarehouse: ['Business Owner', 'Manager', 'Admin'],
  pickWarehouse: ['Business Owner', 'Manager', 'Admin'],
  manageStoreStock: ['Business Owner', 'Manager', 'Stock Clerk', 'Store Manager', 'Admin'],
  writeOffInventory: ['Business Owner', 'Manager', 'Store Manager', 'Admin'],
  viewCost: ['Business Owner', 'Manager', 'Accountant', 'Admin', 'Viewer'],
  viewPriceRange: [
    'Business Owner',
    'Manager',
    'Accountant',
    'Store Clerk',
    'Cashier',
    'Stock Clerk',
    'Store Supervisor',
    'Store Manager',
    'Admin'
  ],
  editMinimumPrice: ['Business Owner', 'Manager', 'Store Supervisor', 'Store Manager', 'Admin'],
  viewPurchases: ['Business Owner', 'Manager', 'Accountant', 'Admin', 'Viewer'],
  viewPurchasingStats: ['Business Owner', 'Manager', 'Accountant', 'Admin', 'Viewer'],
  managePurchases: ['Business Owner', 'Manager', 'Admin'],
  viewWarehouses: ['Business Owner', 'Manager', 'Accountant', 'Admin', 'Viewer'],
  manageWarehouses: ['Business Owner', 'Manager', 'Admin'],
  viewWarehouseReports: ['Business Owner', 'Manager', 'Admin'],
  viewShipments: ['Business Owner', 'Manager', 'Accountant', 'Admin', 'Viewer'],
  viewShipmentOffice: ['Business Owner', 'Manager', 'Accountant', 'Admin', 'Viewer'],
  viewShippingActivity: ['Business Owner', 'Manager', 'Accountant', 'Admin', 'Viewer'],
  prepareShipments: ['Business Owner', 'Manager', 'Admin'],
  operateShipments: ['Business Owner', 'Manager', 'Admin'],
  manageShipments: ['Business Owner', 'Manager', 'Admin'],
  manageShipmentDocuments: ['Business Owner', 'Manager', 'Admin'],
  uploadShipmentDocuments: ['Business Owner', 'Manager', 'Admin'],
  viewStores: [
    'Business Owner',
    'Manager',
    'Accountant',
    'Store Clerk',
    'Cashier',
    'Stock Clerk',
    'Store Supervisor',
    'Store Manager',
    'Individual Seller',
    'Admin'
  ],
  viewStoreTransactions: [
    'Business Owner',
    'Manager',
    'Accountant',
    'Store Clerk',
    'Cashier',
    'Stock Clerk',
    'Store Supervisor',
    'Store Manager',
    'Individual Seller',
    'Admin'
  ],
  manageSales: ['Business Owner', 'Manager', 'Store Clerk', 'Cashier', 'Store Manager', 'Individual Seller', 'Admin'],
  viewFinance: ['Business Owner', 'Manager', 'Accountant', 'Admin'],
  manageFinance: ['Business Owner', 'Manager', 'Accountant', 'Admin'],
  manageUsers: ['Business Owner', 'Manager', 'Store Manager', 'Store Supervisor', 'Admin'],
  viewSettings: ['Business Owner', 'Manager', 'Accountant', 'Store Manager', 'Store Supervisor', 'Admin']
};

export const STORE_CLERK_ROLE = 'Store Clerk';
export const CASHIER_ROLE = 'Cashier';
export const STOCK_CLERK_ROLE = 'Stock Clerk';
export const STORE_SUPERVISOR_ROLE = 'Store Supervisor';

/** Role for the signed-in business. Membership wins over the account-wide role. */
export function effectiveRole(userOrRole) {
  if (!userOrRole) return '';
  if (typeof userOrRole === 'string') return userOrRole.trim();
  const businessId = userOrRole.defaultBusinessId;
  const memberships = Array.isArray(userOrRole.businesses) ? userOrRole.businesses : [];
  const membership = memberships.find(
    (entry) => businessId && String(entry?.business) === String(businessId) && entry?.role
  );
  return String(membership?.role || userOrRole.role || '').trim();
}

const PRICING_PLAN_ROLES = new Set(['business owner', 'manager']);

function isPricingRole(role) {
  return PRICING_PLAN_ROLES.has(String(role || '').trim().toLowerCase());
}

/**
 * Pricing & Plans is only for the business owner and the manager.
 * The signed-in role and the role on this business must both qualify,
 * so a staff membership cannot inherit access from the other field.
 */
export function canViewPricingPlans(userOrRole) {
  if (!userOrRole) return false;
  if (typeof userOrRole === 'string') return isPricingRole(userOrRole);
  return isPricingRole(userOrRole.role) && isPricingRole(effectiveRole(userOrRole));
}

/** Where to send someone who opened Pricing & Plans without access. */
export function roleHome(userOrRole) {
  const role = effectiveRole(userOrRole);
  return storeRoleHome(role) || '/dashboard';
}
export const STORE_MANAGER_ROLE = 'Store Manager';
export const STORE_SCOPED_ROLES = [
  STORE_CLERK_ROLE,
  CASHIER_ROLE,
  STOCK_CLERK_ROLE,
  STORE_SUPERVISOR_ROLE,
  STORE_MANAGER_ROLE
];
export const WAREHOUSE_SCOPED_ROLES = [];
export const MANAGER_ROLE = 'Manager';
export const ACCOUNTANT_ROLE = 'Accountant';

function normalizeRole(role) {
  return String(role || '').trim().toLowerCase().replace(/\s+/g, ' ');
}

/** Every role attached to this sign-in: account role and this business membership. */
export function sessionRoles(userOrRole) {
  if (!userOrRole) return [];
  if (typeof userOrRole === 'string') {
    const role = normalizeRole(userOrRole);
    return role ? [role] : [];
  }
  const roles = [userOrRole.role, effectiveRole(userOrRole)];
  const businessId = userOrRole.defaultBusinessId;
  const memberships = Array.isArray(userOrRole.businesses) ? userOrRole.businesses : [];
  memberships.forEach((entry) => {
    if (!businessId || String(entry?.business) === String(businessId)) roles.push(entry?.role);
  });
  return [...new Set(roles.map(normalizeRole).filter(Boolean))];
}

export function can(role, permission) {
  const allowed = (PERMISSIONS[permission] || []).map(normalizeRole);
  return allowed.includes(normalizeRole(role));
}

const SETTINGS_ROLES = new Set([
  'business owner',
  'manager',
  'accountant',
  'store manager',
  'store supervisor',
  'admin'
]);

const STAFF_ADMIN_ROLES = new Set([
  'business owner',
  'manager',
  'store manager',
  'store supervisor',
  'admin'
]);

export function canViewSettingsPage(userOrRole) {
  return sessionRoles(userOrRole).some((role) => SETTINGS_ROLES.has(role));
}

export function canManageStaffPage(userOrRole) {
  return sessionRoles(userOrRole).some((role) => STAFF_ADMIN_ROLES.has(role));
}

export function canAny(role, permissions) {
  return permissions.some((p) => can(role, p));
}

export function isStoreClerk(role) {
  return role === STORE_CLERK_ROLE;
}

export function isStoreScopedRole(role) {
  return STORE_SCOPED_ROLES.includes(role);
}

/** Where a store role should land after sign-in. */
export function storeRoleHome(role) {
  if (role === STORE_CLERK_ROLE || role === CASHIER_ROLE) return '/stores/pos';
  if (role === STOCK_CLERK_ROLE || role === STORE_MANAGER_ROLE) return '/stores/inventory';
  if (role === STORE_SUPERVISOR_ROLE) return '/stores/quick-stats';
  return '';
}

export function isStoreStaffLead(role) {
  return role === STORE_SUPERVISOR_ROLE || role === STORE_MANAGER_ROLE;
}

export function rolesAssignableBy(actorRole) {
  if (actorRole === STORE_SUPERVISOR_ROLE) {
    return [CASHIER_ROLE, STOCK_CLERK_ROLE, STORE_CLERK_ROLE];
  }
  if (actorRole === STORE_MANAGER_ROLE) {
    return [STORE_SUPERVISOR_ROLE, CASHIER_ROLE, STOCK_CLERK_ROLE, STORE_CLERK_ROLE];
  }
  return null;
}

export function isWarehouseScopedRole(role) {
  return WAREHOUSE_SCOPED_ROLES.includes(role);
}

export function isWarehouseWorker() {
  return false;
}

export function shippingRoleHint() {
  return '';
}

export function warehouseTransferDestinations() {
  return ['warehouse', 'store', 'shipment'];
}

export function isManager(role) {
  return role === MANAGER_ROLE;
}

export function isAccountant(role) {
  return role === ACCOUNTANT_ROLE;
}

export function canViewCost(role) {
  return can(role, 'viewCost');
}

export function canManageInventory(role) {
  return can(role, 'manageInventory');
}

export function canViewStores(role) {
  return can(role, 'viewStores');
}

/** Read-only access to ops modules (inventory, purchases, warehouses, shipping, stores). */
export function isOperationsReadOnly(role) {
  return isAccountant(role);
}

export function storeRoleHint(role) {
  if (role === CASHIER_ROLE) return 'Cashiers use the POS and take payments for this store only.';
  if (role === STOCK_CLERK_ROLE) return 'Stock clerks receive, stock, and adjust inventory for this store only.';
  if (role === STORE_SUPERVISOR_ROLE) {
    return 'Supervisors manage cashiers, stock clerks, and store clerks, and can view this store’s reports.';
  }
  if (role === STORE_MANAGER_ROLE) {
    return 'Store managers run this store’s sales, inventory, and reports, and can invite the supervisor and floor staff for this store.';
  }
  if (role === STORE_CLERK_ROLE) return 'Clerks only see inventory and POS for this store.';
  return '';
}

export function warehouseRoleHint() {
  return '';
}

export function canModifyStaff(row, currentUser) {
  if (row?.role === 'Business Owner') return false;
  const actorRole = effectiveRole(currentUser);
  const selfLocked = actorRole === MANAGER_ROLE || isStoreStaffLead(actorRole);
  if (selfLocked && row?.id && currentUser?.id && String(row.id) === String(currentUser.id)) {
    return false;
  }
  return true;
}

export function warehouseScopeMessage(names) {
  if (!names?.length) return '';
  if (names.length === 1) return `You only have access to ${names[0]} items`;
  return `You only have access to items in: ${names.join(', ')}`;
}
