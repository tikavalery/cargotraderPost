import { Navigate } from 'react-router-dom';
import { usePermissions } from '../hooks/usePermissions';

/** Role-specific landing: clerks → POS, warehouse workers → inventory. */
export default function ClerkHomeRedirect({ children }) {
  const { storeHome, isWarehouseWorker } = usePermissions();
  if (storeHome) return <Navigate to={storeHome} replace />;
  if (isWarehouseWorker) return <Navigate to="/inventory/items" replace />;
  return children;
}
