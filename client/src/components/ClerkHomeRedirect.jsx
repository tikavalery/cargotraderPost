import { Navigate } from 'react-router-dom';
import { usePermissions } from '../hooks/usePermissions';

/** Role-specific landing: clerks → POS, warehouse workers → inventory. */
export default function ClerkHomeRedirect({ children }) {
  const { storeHome, warehouseHome } = usePermissions();
  if (storeHome) return <Navigate to={storeHome} replace />;
  if (warehouseHome) return <Navigate to={warehouseHome} replace />;
  return children;
}
