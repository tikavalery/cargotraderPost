import { Navigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { can, effectiveRole } from '../../utils/permissions';

export default function SettingsIndexRedirect() {
  const { user } = useAuth();
  if (can(effectiveRole(user), 'manageUsers')) return <Navigate to="/settings/users" replace />;
  return <Navigate to="/settings/profile" replace />;
}
