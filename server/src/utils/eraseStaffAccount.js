import prisma from '../db/prisma.js';
import ApiError from './ApiError.js';

export function userIdOf(user) {
  return String(user?.id || user?._id || '');
}

export async function findUserByContact({ email, phone } = {}) {
  if (email) {
    return prisma.user.findFirst({
      where: { email: { equals: String(email).trim(), mode: 'insensitive' } }
    });
  }
  if (phone) {
    return prisma.user.findFirst({
      where: { phone: String(phone).trim() }
    });
  }
  return null;
}

export async function countOwnedBusinesses(userId) {
  return prisma.business.count({ where: { ownerId: String(userId) } });
}

/**
 * Delete a staff login that does not own a business, including invitations
 * and notifications, so the email or phone can be invited again.
 */
export async function eraseStaffAccount(user) {
  const uid = userIdOf(user);
  if (!uid) throw new ApiError(404, 'User not found');
  if ((await countOwnedBusinesses(uid)) > 0) {
    throw new ApiError(400, 'Cannot delete an account that owns a business');
  }

  const email = user.email ? String(user.email).trim() : '';
  const phone = user.phone ? String(user.phone).trim() : '';

  await prisma.$transaction(
    async (tx) => {
      const rows = await tx.$queryRaw`
        SELECT id, members
        FROM businesses
        WHERE members::text LIKE ${`%${uid}%`}
      `;
      for (const row of rows) {
        const members = Array.isArray(row.members) ? row.members : [];
        const next = members.filter((member) => String(member?.user) !== uid);
        if (next.length === members.length) continue;
        await tx.business.update({
          where: { id: row.id },
          data: { members: next }
        });
      }

      await tx.notification.deleteMany({ where: { userId: uid } });
      if (email) {
        await tx.staffInvitation.deleteMany({
          where: { email: { equals: email, mode: 'insensitive' } }
        });
      }
      if (phone) {
        await tx.staffInvitation.deleteMany({ where: { phone } });
      }
      await tx.staffInvitation.deleteMany({ where: { acceptedUserId: uid } });
      await tx.user.delete({ where: { id: uid } });
    },
    { maxWait: 10000, timeout: 30000 }
  );
}
