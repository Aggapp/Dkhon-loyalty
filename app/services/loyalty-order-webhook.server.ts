import {
  findPendingLoyaltyRedemption,
  markLoyaltyRedemptionFailed,
  markLoyaltyRedemptionOrderReceived,
  markLoyaltyRedemptionRedeemed,
} from "./loyalty-redemptions.server";
import {
  applyLoyaltyPointsToDocument,
  finalizeLoyaltyDocument,
} from "./prism.server";

type ShopifyDiscountCode = {
  code?: unknown;
  amount?: unknown;
};

type ShopifyCustomer = {
  id?: unknown;
  email?: unknown;
};

export type ShopifyOrderPayload = {
  id?: unknown;
  admin_graphql_api_id?: unknown;
  customer?: ShopifyCustomer | null;
  discount_codes?: ShopifyDiscountCode[];
  total_price?: unknown;
  current_total_price?: unknown;
  financial_status?: unknown;
};

type LoyaltyDiscountPayload = {
  discountCode: string;
  orderId: string;
};

function readString(value: unknown): string | undefined {
  return typeof value === "string" && value.length > 0 ? value : undefined;
}

function readNumber(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) {
    return value;
  }

  if (typeof value === "string") {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  }

  return null;
}

function getOrderId(payload: ShopifyOrderPayload): string {
  return (
    readString(payload.admin_graphql_api_id) ??
    readString(payload.id) ??
    String(payload.id ?? "unknown")
  );
}

function findLoyaltyDiscount(
  payload: ShopifyOrderPayload,
): LoyaltyDiscountPayload | undefined {
  const orderId = getOrderId(payload);

  for (const discount of payload.discount_codes ?? []) {
    const discountCode = readString(discount.code);

    if (!discountCode?.startsWith("LOYALTY-")) {
      continue;
    }

    return {
      discountCode,
      orderId,
    };
  }

  return undefined;
}

function isOrderPaid(payload: ShopifyOrderPayload): boolean {
  return readString(payload.financial_status)?.toLowerCase() === "paid";
}

export async function handleLoyaltyOrderWebhook({
  payload,
  shop,
  topic,
  finalize,
}: {
  payload: ShopifyOrderPayload;
  shop: string;
  topic: string;
  finalize: boolean;
}) {
  const loyaltyDiscount = findLoyaltyDiscount(payload);
  const shouldFinalize = finalize || isOrderPaid(payload);

  console.info("Received Shopify order webhook", {
    shop,
    topic,
    orderId: getOrderId(payload),
    hasLoyaltyDiscount: Boolean(loyaltyDiscount),
    shopifyCustomerId: payload.customer?.id ?? null,
    totalAmount: readNumber(payload.current_total_price ?? payload.total_price),
    financialStatus: readString(payload.financial_status),
    shouldFinalize,
  });

  if (!loyaltyDiscount) {
    return;
  }

  const pendingRedemption = await findPendingLoyaltyRedemption(
    loyaltyDiscount.discountCode,
  );

  if (!pendingRedemption) {
    console.warn("Loyalty discount used without pending redemption record", {
      discountCode: loyaltyDiscount.discountCode,
      orderId: loyaltyDiscount.orderId,
    });
    return;
  }

  const alreadyFinalizedInPrism = Boolean(pendingRedemption.prismFinalizedAt);
  const updatedRedemption = await markLoyaltyRedemptionOrderReceived({
    discountCode: loyaltyDiscount.discountCode,
    shopifyOrderId: loyaltyDiscount.orderId,
    status: alreadyFinalizedInPrism ? "order_received_redeemed" : "order_received",
  });

  console.info("Prepared loyalty redemption finalization payload", {
    customerId: updatedRedemption.customerId,
    points: updatedRedemption.points,
    currencyAmount: updatedRedemption.currencyAmount,
    discountCode: updatedRedemption.discountCode,
    orderId: updatedRedemption.shopifyOrderId,
    status: updatedRedemption.status,
    alreadyFinalizedInPrism,
  });

  if (alreadyFinalizedInPrism) {
    console.info("Loyalty redemption was already finalized when coupon was issued", {
      discountCode: loyaltyDiscount.discountCode,
      orderId: loyaltyDiscount.orderId,
      status: updatedRedemption.status,
    });
    return;
  }

  if (!shouldFinalize) {
    return;
  }

  try {
    if (!updatedRedemption.prismDocumentSid) {
      throw new Error("Missing Prism document SID for loyalty redemption.");
    }

    const appliedDocument = await applyLoyaltyPointsToDocument({
      documentSid: updatedRedemption.prismDocumentSid,
      points: updatedRedemption.points,
    });
    const rowVersion =
      appliedDocument.rowVersion ?? updatedRedemption.prismRowVersion;

    if (typeof rowVersion !== "number") {
      throw new Error("Missing Prism row version after applying points.");
    }

    await finalizeLoyaltyDocument({
      documentSid: updatedRedemption.prismDocumentSid,
      rowVersion,
    });

    const redeemed = await markLoyaltyRedemptionRedeemed({
      discountCode: loyaltyDiscount.discountCode,
      prismRowVersion: rowVersion,
    });

    console.info("Loyalty redemption finalized in Prism", {
      customerId: redeemed.customerId,
      points: redeemed.points,
      currencyAmount: redeemed.currencyAmount,
      discountCode: redeemed.discountCode,
      orderId: redeemed.shopifyOrderId,
      status: redeemed.status,
    });
  } catch (error) {
    await markLoyaltyRedemptionFailed({
      discountCode: loyaltyDiscount.discountCode,
    });

    console.error("Loyalty redemption finalization failed", {
      discountCode: loyaltyDiscount.discountCode,
      orderId: loyaltyDiscount.orderId,
      message: error instanceof Error ? error.message : "Unknown error",
    });
  }
}
