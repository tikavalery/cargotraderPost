import { Navigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { canManageStaffPage } from '../../utils/permissions';

export default function SettingsIndexRedirect() {
  const { user } = useAuth();
  if (canManageStaffPage(user)) return <Navigate to="/settings/users" replace />;
  return <Navigate to="/settings/profile" replace />;
}
