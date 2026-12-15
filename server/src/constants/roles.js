/** Application roles — RBAC */
export const ROLES = {
  BUSINESS_OWNER: 'Business Owner',
  STORE_CLERK: 'Store Clerk',
  CASHIER: 'Cashier',
  STOCK_CLERK: 'Stock Clerk',
  STORE_SUPERVISOR: 'Store Supervisor',
  STORE_MANAGER: 'Store Manager',
  ACCOUNTANT: 'Accountant',
  INDIVIDUAL_SELLER: 'Individual Seller',
  ADMIN: 'Admin',
  MANAGER: 'Manager',
  VIEWER: 'Viewer'
};

export const ALL_ROLES = Object.values(ROLES);

/** Staff roles inviteable by a business. Platform Admin is never inviteable. */
export const INVITABLE_ROLES = [
  ROLES.STORE_CLERK,
  ROLES.CASHIER,
  ROLES.STOCK_CLERK,
  ROLES.STORE_SUPERVISOR,
  ROLES.STORE_MANAGER,
  ROLES.ACCOUNTANT,
  ROLES.MANAGER
];

/** No remaining role is limited to assigned warehouses. */
export const WAREHOUSE_SCOPED_ROLES = [];

export function isWarehouseScopedRole(role) {
  return WAREHOUSE_SCOPED_ROLES.includes(role);
}

/** These roles work in one store. The store is required when they are invited. */
export const STORE_SCOPED_ROLES = [
  ROLES.STORE_CLERK,
  ROLES.CASHIER,
  ROLES.STOCK_CLERK,
  ROLES.STORE_SUPERVISOR,
  ROLES.STORE_MANAGER
];

export function isStoreScopedRole(role) {
  return STORE_SCOPED_ROLES.includes(role);
}

/** Store leads invite staff only at their own store. */
export function isStoreStaffLead(role) {
  return role === ROLES.STORE_SUPERVISOR || role === ROLES.STORE_MANAGER;
}

/**
 * Store Supervisor invites floor staff. Store Manager also invites the supervisor.
 * Both stay on their assigned store.
 */
export function rolesAssignableBy(actorRole) {
  if (actorRole === ROLES.STORE_SUPERVISOR) {
    return [ROLES.CASHIER, ROLES.STOCK_CLERK, ROLES.STORE_CLERK];
  }
  if (actorRole === ROLES.STORE_MANAGER) {
    return [ROLES.STORE_SUPERVISOR, ROLES.CASHIER, ROLES.STOCK_CLERK, ROLES.STORE_CLERK];
  }
  if ((PERMISSIONS.manageUsers || []).includes(actorRole)) return INVITABLE_ROLES;
  return [];
}

/** Roles no longer offered or listed in Users & Staff. */
export const HIDDEN_STAFF_ROLES = [ROLES.INDIVIDUAL_SELLER, ROLES.VIEWER, ROLES.ADMIN];

/** Route permission groups */
export const PERMISSIONS = {
  manageBusiness: [ROLES.BUSINESS_OWNER, ROLES.MANAGER, ROLES.ADMIN],

  viewInventory: [
    ROLES.BUSINESS_OWNER,
    ROLES.MANAGER,
    ROLES.ACCOUNTANT,
    ROLES.STORE_CLERK,
    ROLES.CASHIER,
    ROLES.STOCK_CLERK,
    ROLES.STORE_SUPERVISOR,
    ROLES.STORE_MANAGER,
    ROLES.INDIVIDUAL_SELLER,
    ROLES.ADMIN,
    ROLES.VIEWER
  ],
  manageInventory: [ROLES.BUSINESS_OWNER, ROLES.MANAGER, ROLES.ADMIN],
  adjustInventory: [ROLES.BUSINESS_OWNER, ROLES.MANAGER, ROLES.ADMIN],
  receiveWarehouse: [ROLES.BUSINESS_OWNER, ROLES.MANAGER, ROLES.ADMIN],
  pickWarehouse: [ROLES.BUSINESS_OWNER, ROLES.MANAGER, ROLES.ADMIN],
  manageStoreStock: [ROLES.BUSINESS_OWNER, ROLES.MANAGER, ROLES.STOCK_CLERK, ROLES.STORE_MANAGER, ROLES.ADMIN],
  /** Store shelf write-off. Warehouse write-off stays with manageInventory / adjustInventory. */
  writeOffInventory: [ROLES.BUSINESS_OWNER, ROLES.MANAGER, ROLES.STORE_MANAGER, ROLES.ADMIN],

  viewCost: [
    ROLES.BUSINESS_OWNER,
    ROLES.MANAGER,
    ROLES.ACCOUNTANT,
    ROLES.ADMIN,
    ROLES.VIEWER
  ],
  viewPriceRange: [
    ROLES.BUSINESS_OWNER,
    ROLES.MANAGER,
    ROLES.ACCOUNTANT,
    ROLES.STORE_CLERK,
    ROLES.CASHIER,
    ROLES.STOCK_CLERK,
    ROLES.STORE_SUPERVISOR,
    ROLES.STORE_MANAGER,
    ROLES.ADMIN
  ],
  editMinimumPrice: [
    ROLES.BUSINESS_OWNER,
    ROLES.MANAGER,
    ROLES.STORE_SUPERVISOR,
    ROLES.STORE_MANAGER,
    ROLES.ADMIN
  ],

  viewPurchases: [
    ROLES.BUSINESS_OWNER,
    ROLES.MANAGER,
    ROLES.ACCOUNTANT,
    ROLES.ADMIN,
    ROLES.VIEWER
  ],
  managePurchases: [ROLES.BUSINESS_OWNER, ROLES.MANAGER, ROLES.ADMIN],

  viewWarehouses: [
    ROLES.BUSINESS_OWNER,
    ROLES.MANAGER,
    ROLES.ACCOUNTANT,
    ROLES.ADMIN,
    ROLES.VIEWER
  ],
  manageWarehouses: [ROLES.BUSINESS_OWNER, ROLES.MANAGER, ROLES.ADMIN],
  viewWarehouseReports: [ROLES.BUSINESS_OWNER, ROLES.MANAGER, ROLES.ADMIN],

  viewShipments: [
    ROLES.BUSINESS_OWNER,
    ROLES.MANAGER,
    ROLES.ACCOUNTANT,
    ROLES.ADMIN,
    ROLES.VIEWER
  ],
  viewShipmentOffice: [
    ROLES.BUSINESS_OWNER,
    ROLES.MANAGER,
    ROLES.ACCOUNTANT,
    ROLES.ADMIN,
    ROLES.VIEWER
  ],
  viewShippingActivity: [
    ROLES.BUSINESS_OWNER,
    ROLES.MANAGER,
    ROLES.ACCOUNTANT,
    ROLES.ADMIN,
    ROLES.VIEWER
  ],
  prepareShipments: [ROLES.BUSINESS_OWNER, ROLES.MANAGER, ROLES.ADMIN],
  operateShipments: [ROLES.BUSINESS_OWNER, ROLES.MANAGER, ROLES.ADMIN],
  manageShipments: [ROLES.BUSINESS_OWNER, ROLES.MANAGER, ROLES.ADMIN],
  manageShipmentDocuments: [ROLES.BUSINESS_OWNER, ROLES.MANAGER, ROLES.ADMIN],
  uploadShipmentDocuments: [ROLES.BUSINESS_OWNER, ROLES.MANAGER, ROLES.ADMIN],

  viewStores: [
    ROLES.BUSINESS_OWNER,
    ROLES.MANAGER,
    ROLES.ACCOUNTANT,
    ROLES.STORE_CLERK,
    ROLES.CASHIER,
    ROLES.STOCK_CLERK,
    ROLES.STORE_SUPERVISOR,
    ROLES.STORE_MANAGER,
    ROLES.INDIVIDUAL_SELLER,
    ROLES.ADMIN
  ],
  viewStoreTransactions: [
    ROLES.BUSINESS_OWNER,
    ROLES.MANAGER,
    ROLES.ACCOUNTANT,
    ROLES.STORE_CLERK,
    ROLES.CASHIER,
    ROLES.STOCK_CLERK,
    ROLES.STORE_SUPERVISOR,
    ROLES.STORE_MANAGER,
    ROLES.INDIVIDUAL_SELLER,
    ROLES.ADMIN
  ],
  manageSales: [
    ROLES.BUSINESS_OWNER,
    ROLES.MANAGER,
    ROLES.STORE_CLERK,
    ROLES.CASHIER,
    ROLES.STORE_MANAGER,
    ROLES.INDIVIDUAL_SELLER,
    ROLES.ADMIN
  ],

  viewFinance: [ROLES.BUSINESS_OWNER, ROLES.MANAGER, ROLES.ACCOUNTANT, ROLES.ADMIN],
  manageFinance: [ROLES.BUSINESS_OWNER, ROLES.MANAGER, ROLES.ACCOUNTANT, ROLES.ADMIN],

  manageUsers: [ROLES.BUSINESS_OWNER, ROLES.MANAGER, ROLES.STORE_MANAGER, ROLES.STORE_SUPERVISOR, ROLES.ADMIN],
  viewSettings: [
    ROLES.BUSINESS_OWNER,
    ROLES.MANAGER,
    ROLES.ACCOUNTANT,
    ROLES.STORE_MANAGER,
    ROLES.STORE_SUPERVISOR,
    ROLES.ADMIN
  ]
};
