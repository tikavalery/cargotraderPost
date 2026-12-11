/** Mirrors server PERMISSIONS in server/src/constants/roles.js */
export const PERMISSIONS = {
  manageBusiness: ['Business Owner', 'Manager', 'Admin'],
  viewInventory: [
    'Business Owner',
    'Manager',
    'Accountant',
    'Warehouse Worker',
    'Receiving Clerk',
    'Picker',
    'Warehouse Supervisor',
    'Warehouse Manager',
    'Inventory Controller',
    'Shipping Clerk',
    'Shipping Coordinator',
    'Store Clerk',
    'Cashier',
    'Stock Clerk',
    'Store Supervisor',
    'Store Manager',
    'Individual Seller',
    'Admin',
    'Viewer'
  ],
  manageInventory: ['Business Owner', 'Manager', 'Warehouse Worker', 'Warehouse Manager', 'Admin'],
  adjustInventory: [
    'Business Owner',
    'Manager',
    'Warehouse Worker',
    'Warehouse Manager',
    'Inventory Controller',
    'Admin'
  ],
  receiveWarehouse: ['Business Owner', 'Manager', 'Receiving Clerk', 'Warehouse Manager', 'Admin'],
  pickWarehouse: ['Business Owner', 'Manager', 'Picker', 'Warehouse Manager', 'Admin'],
  manageStoreStock: ['Business Owner', 'Manager', 'Stock Clerk', 'Store Manager', 'Admin'],
  viewCost: [
    'Business Owner',
    'Manager',
    'Warehouse Worker',
    'Warehouse Supervisor',
    'Warehouse Manager',
    'Inventory Controller',
    'Shipping Clerk',
    'Shipping Coordinator',
    'Accountant',
    'Admin',
    'Viewer'
  ],
  viewPurchases: ['Business Owner', 'Manager', 'Accountant', 'Warehouse Supervisor', 'Inventory Controller', 'Admin', 'Viewer'],
  viewPurchasingStats: ['Business Owner', 'Manager', 'Accountant', 'Inventory Controller', 'Admin', 'Viewer'],
  managePurchases: ['Business Owner', 'Manager', 'Admin'],
  viewWarehouses: [
    'Business Owner',
    'Manager',
    'Accountant',
    'Warehouse Worker',
    'Receiving Clerk',
    'Picker',
    'Warehouse Supervisor',
    'Warehouse Manager',
    'Inventory Controller',
    'Shipping Clerk',
    'Shipping Coordinator',
    'Admin',
    'Viewer'
  ],
  manageWarehouses: ['Business Owner', 'Manager', 'Admin'],
  viewWarehouseReports: ['Warehouse Supervisor', 'Warehouse Manager', 'Inventory Controller'],
  viewShipments: [
    'Business Owner',
    'Manager',
    'Accountant',
    'Picker',
    'Warehouse Supervisor',
    'Warehouse Manager',
    'Inventory Controller',
    'Shipping Clerk',
    'Shipping Coordinator',
    'Admin',
    'Viewer'
  ],
  viewShipmentOffice: [
    'Business Owner',
    'Manager',
    'Accountant',
    'Warehouse Supervisor',
    'Warehouse Manager',
    'Shipping Clerk',
    'Shipping Coordinator',
    'Admin',
    'Viewer'
  ],
  viewShippingActivity: [
    'Business Owner',
    'Manager',
    'Accountant',
    'Warehouse Supervisor',
    'Warehouse Manager',
    'Inventory Controller',
    'Shipping Clerk',
    'Shipping Coordinator',
    'Admin',
    'Viewer'
  ],
  prepareShipments: ['Business Owner', 'Manager', 'Shipping Clerk', 'Admin'],
  operateShipments: ['Business Owner', 'Manager', 'Shipping Clerk', 'Shipping Coordinator', 'Admin'],
  manageShipments: ['Business Owner', 'Manager', 'Admin'],
  manageShipmentDocuments: [
    'Business Owner',
    'Manager',
    'Shipping Clerk',
    'Warehouse Manager',
    'Admin'
  ],
  uploadShipmentDocuments: [
    'Business Owner',
    'Manager',
    'Shipping Clerk',
    'Shipping Coordinator',
    'Warehouse Manager',
    'Admin'
  ],
  viewStores: [
    'Business Owner',
    'Manager',
    'Accountant',
    'Inventory Controller',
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
  manageUsers: ['Business Owner', 'Manager', 'Store Manager', 'Store Supervisor', 'Warehouse Supervisor', 'Admin'],
  viewSettings: ['Business Owner', 'Manager', 'Accountant', 'Store Manager', 'Store Supervisor', 'Warehouse Supervisor', 'Admin']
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
  return storeRoleHome(role) || warehouseRoleHome(role) || shippingRoleHome(role) || '/dashboard';
}
export const STORE_MANAGER_ROLE = 'Store Manager';
export const STORE_SCOPED_ROLES = [
  STORE_CLERK_ROLE,
  CASHIER_ROLE,
  STOCK_CLERK_ROLE,
  STORE_SUPERVISOR_ROLE,
  STORE_MANAGER_ROLE
];
export const WAREHOUSE_WORKER_ROLE = 'Warehouse Worker';
export const RECEIVING_CLERK_ROLE = 'Receiving Clerk';
export const PICKER_ROLE = 'Picker';
export const WAREHOUSE_SUPERVISOR_ROLE = 'Warehouse Supervisor';
export const WAREHOUSE_MANAGER_ROLE = 'Warehouse Manager';
export const INVENTORY_CONTROLLER_ROLE = 'Inventory Controller';
export const SHIPPING_CLERK_ROLE = 'Shipping Clerk';
export const SHIPPING_COORDINATOR_ROLE = 'Shipping Coordinator';
export const WAREHOUSE_SCOPED_ROLES = [
  WAREHOUSE_WORKER_ROLE,
  RECEIVING_CLERK_ROLE,
  PICKER_ROLE,
  WAREHOUSE_SUPERVISOR_ROLE,
  WAREHOUSE_MANAGER_ROLE,
  INVENTORY_CONTROLLER_ROLE
];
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
  'warehouse supervisor',
  'admin'
]);

const STAFF_ADMIN_ROLES = new Set([
  'business owner',
  'manager',
  'store manager',
  'store supervisor',
  'warehouse supervisor',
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
  if (actorRole === WAREHOUSE_SUPERVISOR_ROLE) {
    return [RECEIVING_CLERK_ROLE, PICKER_ROLE, INVENTORY_CONTROLLER_ROLE, WAREHOUSE_WORKER_ROLE];
  }
  return null;
}

export function isWarehouseScopedRole(role) {
  return WAREHOUSE_SCOPED_ROLES.includes(role);
}

export function isWarehouseWorker(role) {
  return isWarehouseScopedRole(role);
}

export function shippingRoleHome(role) {
  if (role === SHIPPING_CLERK_ROLE || role === SHIPPING_COORDINATOR_ROLE) return '/shipping';
  return '';
}

export function shippingRoleHint(role) {
  if (role === SHIPPING_CLERK_ROLE) {
    return 'Shipping clerks create and edit shipments, add and remove items, manage documents and landed costs, and cancel shipments. They cannot delete a shipment.';
  }
  if (role === SHIPPING_COORDINATOR_ROLE) {
    return 'Shipping coordinators update status, location, ETA, and carrier notes, upload documents, and cancel shipments. They cannot create, delete, or change items and costs.';
  }
  return '';
}

export function warehouseRoleHome(role) {
  if (role === WAREHOUSE_SUPERVISOR_ROLE) return '/warehouses/quick-stats';
  if (role === INVENTORY_CONTROLLER_ROLE || role === WAREHOUSE_WORKER_ROLE) return '/inventory/items';
  if (role === RECEIVING_CLERK_ROLE || role === PICKER_ROLE || role === WAREHOUSE_MANAGER_ROLE) return '/warehouses';
  return '';
}

export function warehouseTransferDestinations(role) {
  if (role === PICKER_ROLE) return ['store', 'shipment'];
  if (role === INVENTORY_CONTROLLER_ROLE) return ['warehouse'];
  if (role === SHIPPING_CLERK_ROLE) return ['shipment'];
  if (role === RECEIVING_CLERK_ROLE) return ['warehouse'];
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

export function warehouseRoleHint(role) {
  if (role === RECEIVING_CLERK_ROLE) return 'Receiving clerks take in goods from purchases and shipments at these warehouses.';
  if (role === PICKER_ROLE) return 'Pickers select items in these warehouses for store transfers and shipments.';
  if (role === WAREHOUSE_SUPERVISOR_ROLE) {
    return 'Supervisors oversee daily work and can manage receivers, pickers, inventory controllers, and warehouse workers here.';
  }
  if (role === WAREHOUSE_MANAGER_ROLE) return 'Warehouse managers have full inventory, transfers, and reports for these warehouses.';
  if (role === INVENTORY_CONTROLLER_ROLE) return 'Inventory controllers check stock accuracy and record adjustments in these warehouses.';
  if (role === WAREHOUSE_WORKER_ROLE) return 'Workers only see inventory and stock for the selected warehouses.';
  return '';
}

export function canModifyStaff(row, currentUser) {
  if (row?.role === 'Business Owner') return false;
  const actorRole = effectiveRole(currentUser);
  const selfLocked =
    actorRole === MANAGER_ROLE ||
    isStoreStaffLead(actorRole) ||
    actorRole === WAREHOUSE_SUPERVISOR_ROLE;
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
