import ApiError from './ApiError.js';
import { ROLES, isStoreStaffLead, rolesAssignableBy } from '../constants/roles.js';
import { getAssignedStoreId } from './clerkScope.js';

/** Managers may manage other staff but not their own user record. */
export function assertCanModifyStaffTarget(req, targetUserId) {
  if (req.businessRole !== ROLES.MANAGER && !isStoreStaffLead(req.businessRole)) {
    return;
  }
  if (String(targetUserId) === String(req.userDoc._id)) {
    throw new ApiError(403, 'You cannot modify your own staff record');
  }
}

/** Store Supervisors can only assign floor roles, and only at their own store. */
export function assertCanAssignStaffRole(
  actorRole,
  targetRole,
  { actorStoreId, targetStoreId } = {}
) {
  const allowed = rolesAssignableBy(actorRole);
  if (!allowed.includes(targetRole)) {
    throw new ApiError(403, 'You cannot assign that role');
  }
  if (isStoreStaffLead(actorRole)) {
    if (!actorStoreId) {
      throw new ApiError(403, 'No store assigned — ask your business owner to assign a store');
    }
    if (targetStoreId && String(targetStoreId) !== String(actorStoreId)) {
      throw new ApiError(403, 'You can only manage staff at your store');
    }
  }
}

export function actorStoreId(req) {
  return getAssignedStoreId(req.userDoc, req.businessId, req.businessRole);
}
