import {
  applyLoyaltyPointsToDocument,
  convertPointsToCurrency,
  createLoyaltyDocumentShell,
  createLoyaltyRedeemDocument,
  finalizeLoyaltyDocument,
  getCentralCreditBalance,
  getCustomerLoyaltyInfo,
  type PrismCartItemInput,
} from "./prism.server";
import {
  markLoyaltyRedemptionEmailStatus,
  saveLoyaltyRedemptionReservation,
} from "./loyalty-redemptions.server";
import {
  assertLoyaltyEmailConfigured,
  sendLoyaltyCouponEmail,
} from "./loyalty-email.server";
import { authenticate } from "../shopify.server";

type DiscountCodeBasicCreateResponse = {
  data?: {
    discountCodeBasicCreate?: {
      codeDiscountNode?: {
        id: string;
      };
      userErrors: Array<{
        field?: string[];
        message: string;
      }>;
    };
  };
  errors?: Array<{
    message: string;
  }>;
};

type CustomerQueryResponse = {
  data?: {
    customer?: {
      id: string;
      email?: string | null;
    } | null;
  };
  errors?: Array<{
    message: string;
  }>;
};

export type AdminGraphqlClient = {
  graphql: (query: string, options?: unknown) => Promise<Response>;
};

type ShopifyCartItemInput = {
  quantity?: unknown;
  sku?: unknown;
  title?: unknown;
  properties?: unknown;
};

const DEFAULT_PRISM_REDEEM_ITEM_SID = "779344907000193305";
const DEFAULT_PRISM_REDEEM_STORE_SID = "754845348000119600";

function getSafeError(error: unknown): string {
  if (error instanceof Error) {
    return error.message;
  }

  return "Unable to redeem loyalty points.";
}

function getStaticRedeemItemSid(): string {
  return process.env.PRISM_REDEEM_ITEM_SID?.trim() || DEFAULT_PRISM_REDEEM_ITEM_SID;
}

function getStaticRedeemStoreSid(): string {
  return (
    process.env.PRISM_REDEEM_STORE_SID?.trim() ||
    DEFAULT_PRISM_REDEEM_STORE_SID
  );
}

function getStaticRedeemItems(manualDiscValue?: number): PrismCartItemInput[] {
  return [
    {
      prismItemSid: getStaticRedeemItemSid(),
      fulfillStoreSid: getStaticRedeemStoreSid(),
      manualDiscValue: manualDiscValue ?? 10,
      manualDiscType: 0,
      quantity: 1,
    },
  ];
}

export function parsePoints(value: string | null): number | undefined {
  if (!value) {
    return undefined;
  }

  const points = Number(value);

  return Number.isFinite(points) && points > 0 ? points : undefined;
}

export function parsePositiveNumber(value: unknown): number | undefined {
  if (typeof value === "number" && Number.isFinite(value) && value > 0) {
    return value;
  }

  if (typeof value === "string") {
    const parsed = Number(value);

    return Number.isFinite(parsed) && parsed > 0 ? parsed : undefined;
  }

  return undefined;
}

function parseNonNegativeNumber(value: unknown): number | undefined {
  if (typeof value === "number" && Number.isFinite(value) && value >= 0) {
    return value;
  }

  if (typeof value === "string") {
    const parsed = Number(value);

    return Number.isFinite(parsed) && parsed >= 0 ? parsed : undefined;
  }

  return undefined;
}

export function parsePositiveAmount(value: string | null): number | undefined {
  return parsePositiveNumber(value);
}

function createDiscountCode(customerId: string): string {
  const safeCustomerId = customerId.replace(/[^a-zA-Z0-9]/g, "");

  return `LOYALTY-${safeCustomerId}-${Date.now()}`;
}

function corsHeaders(): HeadersInit {
  return {
    "Access-Control-Allow-Headers": "Content-Type, Accept",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Origin": "*",
    "Cache-Control": "no-store",
  };
}

function jsonResponse(body: Record<string, unknown>, init?: ResponseInit): Response {
  return Response.json(body, {
    ...init,
    headers: {
      ...corsHeaders(),
      ...init?.headers,
    },
  });
}

function formatAmount(amount: number): string {
  return amount.toFixed(2);
}

function readRecord(value: unknown): Record<string, unknown> | undefined {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;
}

function findLoyaltyBalance(value: unknown): number | undefined {
  if (Array.isArray(value)) {
    for (const item of value) {
      const found = findLoyaltyBalance(item);

      if (typeof found === "number") {
        return found;
      }
    }
  }

  const record = readRecord(value);

  if (!record) {
    return undefined;
  }

  for (const key of ["balance", "Balance", "available", "availablepoints"]) {
    const points = parseNonNegativeNumber(record[key]);

    if (typeof points === "number") {
      return points;
    }
  }

  for (const item of Object.values(record)) {
    const found = findLoyaltyBalance(item);

    if (typeof found === "number") {
      return found;
    }
  }

  return undefined;
}

export function readString(value: unknown): string | undefined {
  return typeof value === "string" && value.length > 0 ? value : undefined;
}

function getCartItemProperty(
  properties: unknown,
  keys: string[],
): string | undefined {
  const record = readRecord(properties);

  if (!record) {
    return undefined;
  }

  for (const key of keys) {
    const value = readString(record[key]);

    if (value) {
      return value;
    }
  }

  return undefined;
}

function getCartItemNumberProperty(
  properties: unknown,
  keys: string[],
  parser = parsePositiveNumber,
): number | undefined {
  const value = getCartItemProperty(properties, keys);

  return parser(value);
}

export function normalizeCartItems(items: unknown): PrismCartItemInput[] {
  if (!Array.isArray(items)) {
    return [];
  }

  return items.map((item) => {
    const cartItem = readRecord(item) as ShopifyCartItemInput | undefined;
    const quantity = parsePositiveNumber(cartItem?.quantity) ?? 1;
    const properties = cartItem?.properties;
    const sku = readString(cartItem?.sku);

    return {
      prismItemSid:
        getCartItemProperty(properties, [
          "_prism_item_sid",
          "prism_item_sid",
          "Prism Item SID",
        ]) ??
        (sku && /^\d{12,}$/.test(sku) ? sku : undefined),
      fulfillStoreSid: getCartItemProperty(properties, [
        "_prism_store_sid",
        "prism_store_sid",
        "Prism Store SID",
      ]),
      manualDiscValue: getCartItemNumberProperty(properties, [
        "_prism_manual_disc_value",
        "prism_manual_disc_value",
        "Prism Manual Discount Value",
      ]),
      manualDiscType: getCartItemNumberProperty(properties, [
        "_prism_manual_disc_type",
        "prism_manual_disc_type",
        "Prism Manual Discount Type",
      ], parseNonNegativeNumber),
      quantity,
      sku,
      title: readString(cartItem?.title),
    };
  });
}

export function parseItemsParam(value: string | null): unknown[] {
  if (!value) {
    return [];
  }

  try {
    const parsed = JSON.parse(value);

    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

async function createShopifyDiscountCode({
  request,
  adminClient,
  code,
  currencyAmount,
  currencyCode,
  minimumSubtotal,
  shopifyCustomerId,
  expiresAt,
}: {
  request: Request;
  adminClient?: AdminGraphqlClient;
  code: string;
  currencyAmount: number;
  currencyCode: string;
  minimumSubtotal?: number;
  shopifyCustomerId: string;
  expiresAt: Date;
}): Promise<void> {
  let admin = adminClient;

  if (!admin) {
    const appProxyContext = await authenticate.public.appProxy(request);
    admin = appProxyContext.admin as AdminGraphqlClient | undefined;
  }

  if (!admin) {
    throw new Error("Shopify Admin API client is unavailable for this loyalty request.");
  }

  const now = new Date();
  const minimumRequirement = minimumSubtotal
    ? {
        subtotal: {
          greaterThanOrEqualToSubtotal: formatAmount(minimumSubtotal),
        },
      }
    : undefined;

  const response = await admin.graphql(
    `#graphql
      mutation CreateLoyaltyDiscount($basicCodeDiscount: DiscountCodeBasicInput!) {
        discountCodeBasicCreate(basicCodeDiscount: $basicCodeDiscount) {
          codeDiscountNode {
            id
          }
          userErrors {
            field
            message
          }
        }
      }`,
    {
      variables: {
        basicCodeDiscount: {
          title: code,
          code,
          startsAt: now.toISOString(),
          endsAt: expiresAt.toISOString(),
          usageLimit: 1,
          appliesOncePerCustomer: true,
          context: {
            customers: {
              add: [shopifyCustomerId],
            },
          },
          customerGets: {
            value: {
              discountAmount: {
                amount: formatAmount(currencyAmount),
                appliesOnEachItem: false,
              },
            },
            items: {
              all: true,
            },
          },
          ...(minimumRequirement ? { minimumRequirement } : {}),
        },
      },
    },
  );
  const result = (await response.json()) as DiscountCodeBasicCreateResponse;
  const graphqlError = result.errors?.[0]?.message;
  const userError =
    result.data?.discountCodeBasicCreate?.userErrors?.[0]?.message;
  const discountId = result.data?.discountCodeBasicCreate?.codeDiscountNode?.id;

  if (graphqlError || userError || !discountId) {
    throw new Error(graphqlError ?? userError ?? "Shopify discount was not created.");
  }

  console.info("Loyalty Shopify discount created", {
    discountId,
    code,
    currencyAmount,
    currencyCode,
    minimumSubtotal,
    shopifyCustomerId,
    expiresAt: expiresAt.toISOString(),
  });
}

async function getShopifyCustomerEmail({
  request,
  adminClient,
  shopifyCustomerId,
}: {
  request: Request;
  adminClient?: AdminGraphqlClient;
  shopifyCustomerId: string;
}): Promise<string> {
  let admin = adminClient;

  if (!admin) {
    const appProxyContext = await authenticate.public.appProxy(request);
    admin = appProxyContext.admin as AdminGraphqlClient | undefined;
  }

  if (!admin) {
    throw new Error("Shopify Admin API client is unavailable for customer lookup.");
  }

  const response = await admin.graphql(
    `#graphql
      query LoyaltyCustomerEmail($id: ID!) {
        customer(id: $id) {
          id
          email
        }
      }`,
    {
      variables: {
        id: shopifyCustomerId,
      },
    },
  );
  const result = (await response.json()) as CustomerQueryResponse;
  const graphqlError = result.errors?.[0]?.message;
  const email = result.data?.customer?.email?.trim();

  if (graphqlError) {
    throw new Error(graphqlError);
  }

  if (!email) {
    throw new Error("Logged-in Shopify customer does not have an email address.");
  }

  return email;
}

export async function handleRedeemRequest(
  request: Request,
  input: {
    adminClient?: AdminGraphqlClient;
    customerId?: string;
    shopifyCustomerId?: string;
    points?: number;
    cartSubtotal?: number;
    currencyCode: string;
    items: PrismCartItemInput[];
  },
) {
  const {
    customerId,
    shopifyCustomerId,
    points,
    cartSubtotal,
    currencyCode,
    items,
  } = input;

  if (!customerId) {
    return jsonResponse({
      success: false,
      error: "Customer ID query parameter is required.",
    });
  }

  if (!points) {
    return jsonResponse({
      success: false,
      error: "Points query parameter must be greater than zero.",
    });
  }

  if (!shopifyCustomerId) {
    return jsonResponse({
      success: false,
      error: "Logged-in Shopify customer is required before redeeming points.",
    });
  }

  try {
    assertLoyaltyEmailConfigured();
    console.info("Loyalty redeem cart context received", {
      customerId,
      shopifyCustomerId,
      itemCount: items.length,
      cartSubtotal,
      currencyCode,
    });

    // Prism's reference flow creates a document shell before checking points.
    // LoyaltyCustomerGetInfo still uses the Prism customer SID; if Prism later
    // requires the shell SID in a different points endpoint, wire it here.
    const shellDocument = await createLoyaltyDocumentShell(customerId);
    const loyalty = await getCustomerLoyaltyInfo(customerId);
    const availablePoints = findLoyaltyBalance(loyalty);

    console.info("Prism loyalty balance used for max redeem", {
      customerId,
      shellDocumentSid: shellDocument.sid,
      availablePoints,
    });

    if (typeof availablePoints !== "number") {
      return jsonResponse({
        success: false,
        error: "Unable to read available loyalty points from Prism.",
      });
    }

    const shellCurrency = await convertPointsToCurrency(shellDocument.sid, points);
    const redeemPoints = shellCurrency.roundedPoints ?? points;

    console.info("Prism shell points conversion used for redeem", {
      shellDocumentSid: shellDocument.sid,
      requestedPoints: points,
      roundedPoints: shellCurrency.roundedPoints,
      discountAmount: shellCurrency.value,
      expectedRemainingBalance: shellCurrency.expectedRemainingBalance,
    });

    if (
      typeof shellCurrency.expectedRemainingBalance === "number" &&
      shellCurrency.expectedRemainingBalance < 0
    ) {
      return jsonResponse({
        success: false,
        error: "Redeem points exceed available loyalty balance.",
        maxRedeemablePoints: availablePoints,
      });
    }

    const cartDiscountCap = parsePositiveNumber(cartSubtotal);

    if (cartDiscountCap && shellCurrency.value > cartDiscountCap) {
      return jsonResponse({
        success: false,
        error: `Converted loyalty discount exceeds cart subtotal of ${formatAmount(cartDiscountCap)} ${currencyCode}.`,
      });
    }

    // Use the converted SAR discount amount on the item/customer document,
    // matching the Prism/Postman sequence before applying loyalty points.
    const document = await createLoyaltyRedeemDocument({
      customerId,
      items: getStaticRedeemItems(shellCurrency.value),
    });
    const documentSid = document.sid;

    const discountCode = createDiscountCode(customerId);
    const discountExpiresAt = new Date(Date.now() + 31 * 24 * 60 * 60 * 1000);
    const customerEmail = await getShopifyCustomerEmail({
      request,
      adminClient: input.adminClient,
      shopifyCustomerId,
    });

    const appliedDocument = await applyLoyaltyPointsToDocument({
      documentSid,
      points: redeemPoints,
    });
    const rowVersion = appliedDocument.rowVersion ?? document.rowVersion;

    await getCentralCreditBalance({
      customerSid: customerId,
      paymentId: null,
    });

    if (typeof rowVersion !== "number") {
      throw new Error("Missing Prism row version for tender transaction.");
    }

    await finalizeLoyaltyDocument({
      documentSid,
      rowVersion,
    });

    // Create the customer-specific Shopify coupon only after Prism accepts the
    // loyalty redemption document, so failed Prism attempts do not issue codes.
    await createShopifyDiscountCode({
      request,
      adminClient: input.adminClient,
      code: discountCode,
      currencyAmount: shellCurrency.value,
      currencyCode,
      minimumSubtotal: cartSubtotal,
      shopifyCustomerId,
      expiresAt: discountExpiresAt,
    });

    await saveLoyaltyRedemptionReservation({
      customerId,
      shopifyCustomerId,
      customerEmail,
      points: redeemPoints,
      currencyAmount: shellCurrency.value,
      discountCode,
      discountExpiresAt,
      prismDocumentSid: documentSid,
      prismRowVersion: rowVersion,
      emailStatus: "pending",
    });

    let emailStatus: "sent" | "dry_run" | "failed" = "failed";

    try {
      emailStatus = await sendLoyaltyCouponEmail({
        to: customerEmail,
        discountCode,
        points: redeemPoints,
        currencyAmount: shellCurrency.value,
        currencyCode,
        expiresAt: discountExpiresAt,
      });
      await markLoyaltyRedemptionEmailStatus({
        discountCode,
        emailStatus,
      });
    } catch (emailError) {
      await markLoyaltyRedemptionEmailStatus({
        discountCode,
        emailStatus: "failed",
      });
      console.error("Loyalty coupon email failed after Prism redemption", {
        discountCode,
        customerEmail,
        message: getSafeError(emailError),
      });
    }

    console.info("Loyalty redeem completed and coupon generated", {
      customerId,
      shopifyCustomerId,
      customerEmail,
      documentSid,
      rowVersion: rowVersion ?? null,
      requestedPoints: points,
      points: redeemPoints,
      currencyAmount: shellCurrency.value,
      discountCode,
      discountExpiresAt: discountExpiresAt.toISOString(),
      emailStatus,
    });

    return jsonResponse({
      success: true,
      points: redeemPoints,
      requestedPoints: points,
      currencyAmount: shellCurrency.value,
      currency: currencyCode,
      maxRedeemablePoints: availablePoints,
      discountCode,
      discountExpiresAt: discountExpiresAt.toISOString(),
      customerEmail,
      emailStatus,
    });
  } catch (error) {
    console.error("Loyalty redeem app proxy error", {
      message: getSafeError(error),
    });

    return jsonResponse({
      success: false,
      error: getSafeError(error),
    });
  }
}
