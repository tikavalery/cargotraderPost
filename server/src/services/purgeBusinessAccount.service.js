import prisma from '../db/prisma.js';
import { cancelSubscriptionImmediately } from './stripeService.js';
import { cloudinary, isCloudinaryConfigured } from '../config/cloudinary.js';

/**
 * Child tables, dependents first. Business.ownerId references users with no
 * ON DELETE CASCADE, so the business row must be gone before any user row.
 */
const SCOPED_MODELS = [
  'stockMovement',
  'warehouseStaff',
  'warehouseLog',
  'warehouseDamage',
  'warehouseWriteOff',
  'storeLog',
  'storeWriteOff',
  'salesReturn',
  'item',
  'bale',
  'trackingEvent',
  'shipmentDocument',
  'shippingActivity',
  'shipment',
  'purchase',
  'warehouse',
  'store',
  'supplier',
  'posTransaction',
  'heldSale',
  'registerSession',
  'posCustomer',
  'promoCode',
  'sale',
  'financeEntry',
  'staffInvitation',
  'notification',
  'subscription'
];

async function deleteScoped(tx, model, businessId) {
  try {
    await tx[model].deleteMany({ where: { businessId } });
  } catch (err) {
    if (err?.code === 'P2021') return;
    throw err;
  }
}

/**
 * Permanently delete a business, every record that belongs to it, and any
 * user who has no business left. Caller must already have verified the
 * requester is the business owner.
 */
export async function purgeBusinessAccount(businessId) {
  const id = String(businessId);

  const subscription = await prisma.subscription.findUnique({
    where: { businessId: id },
    select: { stripeSubscriptionId: true }
  });
  if (subscription?.stripeSubscriptionId) {
    try {
      await cancelSubscriptionImmediately(subscription.stripeSubscriptionId);
    } catch (err) {
      console.warn(
        `[purgeBusiness] Stripe cancel failed for ${subscription.stripeSubscriptionId}:`,
        err.message
      );
    }
  }

  if (isCloudinaryConfigured()) {
    try {
      await cloudinary.api.delete_resources_by_prefix(`afritrade/${id}`);
      try {
        await cloudinary.api.delete_folder(`afritrade/${id}`);
      } catch {
        /* folder may already be empty / missing */
      }
    } catch (err) {
      console.warn(`[purgeBusiness] Cloudinary cleanup failed for ${id}:`, err.message);
    }
  }

  const { findUsersByBusinessMembership } = await import('../utils/userBusinessQuery.js');
  const business = await prisma.business.findUnique({
    where: { id },
    select: { ownerId: true }
  });
  const members = await findUsersByBusinessMembership(id, { lean: true });
  const memberIds = [
    ...new Set(
      [
        ...members.map((member) => String(member._id || member.id || '')),
        business?.ownerId ? String(business.ownerId) : ''
      ].filter(Boolean)
    )
  ];

  let usersRemoved = 0;
  await prisma.$transaction(
    async (tx) => {
      usersRemoved = 0;
      for (const model of SCOPED_MODELS) {
        await deleteScoped(tx, model, id);
      }
      await tx.business.delete({ where: { id } }).catch((err) => {
        if (err?.code === 'P2025') return;
        throw err;
      });

      for (const memberId of memberIds) {
        const user = await tx.user.findUnique({ where: { id: memberId } });
        if (!user) continue;
        const businesses = (Array.isArray(user.businesses) ? user.businesses : []).filter(
          (membership) => String(membership?.business) !== id
        );
        const stillOwns = await tx.business.count({ where: { ownerId: memberId } });
        if (!businesses.length && stillOwns === 0) {
          await tx.notification.deleteMany({ where: { userId: memberId } });
          await tx.user.delete({ where: { id: memberId } });
          usersRemoved += 1;
          continue;
        }
        const defaultBusinessId =
          user.defaultBusinessId && String(user.defaultBusinessId) === id
            ? businesses[0]?.business || null
            : user.defaultBusinessId;
        await tx.user.update({
          where: { id: memberId },
          data: {
            businesses,
            defaultBusinessId,
            refreshTokenHash: null
          }
        });
      }
    },
    { maxWait: 15000, timeout: 120000 }
  );

  return { businessId: id, membersAffected: memberIds.length, usersRemoved };
}
