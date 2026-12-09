/** Mirrors server PERMISSIONS in server/src/constants/roles.js */
export const PERMISSIONS = {
  manageBusiness: ['Business Owner', 'Manager', 'Admin'],
  viewInventory: [
    'Business Owner',
    'Manager',
    'Accountant',
    'Warehouse Worker',
    'Store Clerk',
    'Cashier',
    'Stock Clerk',
    'Store Supervisor',
    'Store Manager',
    'Individual Seller',
    'Admin',
    'Viewer'
  ],
  manageInventory: ['Business Owner', 'Manager', 'Warehouse Worker', 'Admin'],
  manageStoreStock: ['Business Owner', 'Manager', 'Stock Clerk', 'Store Manager', 'Admin'],
  viewCost: ['Business Owner', 'Manager', 'Warehouse Worker', 'Accountant', 'Admin', 'Viewer'],
  viewPurchases: ['Business Owner', 'Manager', 'Accountant', 'Admin', 'Viewer'],
  managePurchases: ['Business Owner', 'Manager', 'Admin'],
  viewWarehouses: ['Business Owner', 'Manager', 'Accountant', 'Warehouse Worker', 'Admin', 'Viewer'],
  manageWarehouses: ['Business Owner', 'Manager', 'Admin'],
  viewShipments: ['Business Owner', 'Manager', 'Accountant', 'Admin', 'Viewer'],
  manageShipments: ['Business Owner', 'Manager', 'Admin'],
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
  manageSales: ['Business Owner', 'Manager', 'Store Clerk', 'Cashier', 'Store Manager', 'Individual Seller', 'Admin'],
  viewFinance: ['Business Owner', 'Manager', 'Accountant', 'Admin'],
  manageFinance: ['Business Owner', 'Manager', 'Accountant', 'Admin'],
  manageUsers: ['Business Owner', 'Manager', 'Store Supervisor', 'Admin'],
  viewSettings: ['Business Owner', 'Manager', 'Accountant', 'Store Supervisor', 'Admin']
};

export const STORE_CLERK_ROLE = 'Store Clerk';
export const CASHIER_ROLE = 'Cashier';
export const STOCK_CLERK_ROLE = 'Stock Clerk';
export const STORE_SUPERVISOR_ROLE = 'Store Supervisor';
export const STORE_MANAGER_ROLE = 'Store Manager';
export const STORE_SCOPED_ROLES = [
  STORE_CLERK_ROLE,
  CASHIER_ROLE,
  STOCK_CLERK_ROLE,
  STORE_SUPERVISOR_ROLE,
  STORE_MANAGER_ROLE
];
export const WAREHOUSE_WORKER_ROLE = 'Warehouse Worker';
export const MANAGER_ROLE = 'Manager';
export const ACCOUNTANT_ROLE = 'Accountant';

export function can(role, permission) {
  return (PERMISSIONS[permission] || []).includes(role);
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

export function rolesAssignableBy(actorRole) {
  if (actorRole === STORE_SUPERVISOR_ROLE) {
    return [CASHIER_ROLE, STOCK_CLERK_ROLE, STORE_CLERK_ROLE];
  }
  return null;
}

export function isWarehouseWorker(role) {
  return role === WAREHOUSE_WORKER_ROLE;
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
  if (role === STORE_MANAGER_ROLE) return 'Store managers run sales, inventory, and reports for this store only.';
  if (role === STORE_CLERK_ROLE) return 'Clerks only see inventory and POS for this store.';
  return '';
}

export function canModifyStaff(row, currentUser) {
  if (row?.role === 'Business Owner') return false;
  const selfLocked = currentUser?.role === MANAGER_ROLE || currentUser?.role === STORE_SUPERVISOR_ROLE;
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
