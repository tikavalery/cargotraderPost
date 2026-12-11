import { useAuth } from '../context/AuthContext';
import {
  can,
  canAny,
  canViewPricingPlans,
  canViewSettingsPage,
  canManageStaffPage,
  effectiveRole,
  canManageInventory,
  canViewCost,
  canViewStores,
  isStoreClerk,
  isStoreScopedRole,
  storeRoleHome,
  warehouseRoleHome,
  shippingRoleHome,
  rolesAssignableBy,
  isWarehouseWorker,
  isManager,
  isAccountant,
  isOperationsReadOnly,
  warehouseScopeMessage
} from '../utils/permissions';

/** Role-based UI capabilities derived from the signed-in user. */
export function usePermissions() {
  const { user } = useAuth();
  const role = effectiveRole(user);
  const assignedWarehouseNames = user?.assignedWarehouseNames || [];
  const assignedWarehouseIds = user?.assignedWarehouseIds || [];

  return {
    role,
    isStoreClerk: isStoreClerk(role),
    isStoreScoped: isStoreScopedRole(role),
    storeHome: storeRoleHome(role),
    warehouseHome: warehouseRoleHome(role),
    shippingHome: shippingRoleHome(role),
    canViewInventory: can(role, 'viewInventory'),
    assignableRoles: rolesAssignableBy(role),
    isWarehouseWorker: isWarehouseWorker(role),
    isManager: isManager(role),
    isAccountant: isAccountant(role),
    isOperationsReadOnly: isOperationsReadOnly(role),
    assignedStoreId: user?.assignedStoreId || '',
    assignedStoreName: user?.assignedStoreName || '',
    assignedWarehouseIds,
    assignedWarehouseNames,
    assignedWarehousesLabel: user?.assignedWarehousesLabel || assignedWarehouseNames.join(', '),
    warehouseScopeMessage: warehouseScopeMessage(assignedWarehouseNames),
    canViewCost: canViewCost(role),
    canManageInventory: canManageInventory(role),
    canViewStores: canViewStores(role),
    canManageStores: can(role, 'manageBusiness'),
    canManageSales: can(role, 'manageSales'),
    canViewPurchases: can(role, 'viewPurchases'),
    canViewPurchasingStats: can(role, 'viewPurchasingStats'),
    canManagePurchases: can(role, 'managePurchases'),
    canViewWarehouses: can(role, 'viewWarehouses'),
    canViewShipments: can(role, 'viewShipments'),
    canViewShipmentOffice: can(role, 'viewShipmentOffice'),
    isPicker: role === 'Picker',
    isWarehouseSupervisor: role === 'Warehouse Supervisor',
    isWarehouseManager: role === 'Warehouse Manager',
    canManageShipments: can(role, 'manageShipments'),
    canPrepareShipments: can(role, 'prepareShipments'),
    canOperateShipments: can(role, 'operateShipments'),
    canManageShipmentDocuments: can(role, 'manageShipmentDocuments'),
    canViewFinance: can(role, 'viewFinance'),
    canManageFinance: can(role, 'manageFinance'),
    canManageUsers: canManageStaffPage(user) || can(role, 'manageUsers'),
    canViewSettings: canViewSettingsPage(user) || can(role, 'viewSettings'),
    canViewPricing: canViewPricingPlans(user),
    canManageWarehouses: can(role, 'manageWarehouses'),
    canViewWarehouseReports: can(role, 'viewWarehouseReports'),
    canReceiveWarehouse: can(role, 'receiveWarehouse'),
    canPickWarehouse: can(role, 'pickWarehouse'),
    canAccessPurchasing: canAny(role, ['viewPurchases', 'managePurchases']),
    canAccessWarehouses: canAny(role, ['viewWarehouses', 'manageInventory']),
    canAccessShipping: canAny(role, ['viewShipments', 'manageShipments']),
    canManageStoreStock: can(role, 'manageStoreStock'),
    inventoryReadOnly: isOperationsReadOnly(role) || !canManageInventory(role)
  };
}
