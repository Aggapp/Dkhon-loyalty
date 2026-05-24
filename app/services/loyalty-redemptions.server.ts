import db from "../db.server";

export type LoyaltyRedemptionReservation = {
  customerId: string;
  shopifyCustomerId?: string;
  customerEmail?: string;
  points: number;
  currencyAmount: number;
  discountCode: string;
  discountExpiresAt?: Date;
  prismDocumentSid: string;
  prismRowVersion?: number;
  emailStatus?: string;
};

export async function saveLoyaltyRedemptionReservation(
  reservation: LoyaltyRedemptionReservation,
) {
  return db.pendingLoyaltyRedemption.upsert({
    where: {
      discountCode: reservation.discountCode,
    },
    create: {
      ...reservation,
      status: "redeemed",
      prismFinalizedAt: new Date(),
    },
    update: {
      customerId: reservation.customerId,
      shopifyCustomerId: reservation.shopifyCustomerId,
      customerEmail: reservation.customerEmail,
      points: reservation.points,
      currencyAmount: reservation.currencyAmount,
      discountExpiresAt: reservation.discountExpiresAt,
      prismDocumentSid: reservation.prismDocumentSid,
      prismRowVersion: reservation.prismRowVersion,
      emailStatus: reservation.emailStatus,
      status: "redeemed",
      shopifyOrderId: null,
      prismFinalizedAt: new Date(),
    },
  });
}

export async function markLoyaltyRedemptionRedeemed({
  discountCode,
  prismRowVersion,
}: {
  discountCode: string;
  prismRowVersion?: number;
}) {
  return db.pendingLoyaltyRedemption.update({
    where: {
      discountCode,
    },
    data: {
      status: "redeemed",
      prismRowVersion,
      prismFinalizedAt: new Date(),
    },
  });
}

export async function markLoyaltyRedemptionEmailStatus({
  discountCode,
  emailStatus,
}: {
  discountCode: string;
  emailStatus: string;
}) {
  return db.pendingLoyaltyRedemption.update({
    where: {
      discountCode,
    },
    data: {
      emailStatus,
      emailSentAt: emailStatus === "sent" || emailStatus === "dry_run"
        ? new Date()
        : undefined,
    },
  });
}

export async function markLoyaltyRedemptionFailed({
  discountCode,
}: {
  discountCode: string;
}) {
  return db.pendingLoyaltyRedemption.update({
    where: {
      discountCode,
    },
    data: {
      status: "finalization_failed",
    },
  });
}

export async function findPendingLoyaltyRedemption(discountCode: string) {
  return db.pendingLoyaltyRedemption.findUnique({
    where: {
      discountCode,
    },
  });
}

export async function markLoyaltyRedemptionOrderReceived({
  discountCode,
  shopifyOrderId,
  status = "order_received",
}: {
  discountCode: string;
  shopifyOrderId: string;
  status?: string;
}) {
  return db.pendingLoyaltyRedemption.update({
    where: {
      discountCode,
    },
    data: {
      status,
      shopifyOrderId,
    },
  });
}
