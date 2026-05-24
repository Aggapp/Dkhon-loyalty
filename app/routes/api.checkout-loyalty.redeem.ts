import type { ActionFunctionArgs, LoaderFunctionArgs } from "react-router";

import {
  handleRedeemRequest,
  normalizeCartItems,
  parsePositiveNumber,
  readString,
  type AdminGraphqlClient,
} from "../services/loyalty-redeem.server";
import { authenticate, unauthenticated } from "../shopify.server";

function optionsResponse(): Response {
  return new Response(null, {
    headers: {
      "Access-Control-Allow-Headers": "Authorization, Content-Type, Accept",
      "Access-Control-Allow-Methods": "POST, OPTIONS",
      "Access-Control-Allow-Origin": "*",
    },
  });
}

function getShopFromSessionDest(dest: unknown): string {
  if (typeof dest !== "string") {
    throw new Error("Checkout session token is missing shop destination.");
  }

  return dest.replace(/^https?:\/\//, "").replace(/\/$/, "");
}

export const loader = async ({ request }: LoaderFunctionArgs) => {
  if (request.method === "OPTIONS") {
    return optionsResponse();
  }

  throw new Response("Method Not Allowed", { status: 405 });
};

export const action = async ({ request }: ActionFunctionArgs) => {
  if (request.method === "OPTIONS") {
    return optionsResponse();
  }

  if (request.method !== "POST") {
    throw new Response("Method Not Allowed", { status: 405 });
  }

  const { sessionToken, cors } = await authenticate.public.checkout(request);
  const { admin } = await unauthenticated.admin(
    getShopFromSessionDest(sessionToken.dest),
  );
  const body = (await request.json()) as Record<string, unknown>;
  const response = await handleRedeemRequest(request, {
    adminClient: admin as AdminGraphqlClient,
    customerId: readString(body.customerId)?.trim(),
    shopifyCustomerId: readString(body.shopifyCustomerId)?.trim(),
    points: parsePositiveNumber(body.points),
    cartSubtotal: parsePositiveNumber(body.cartSubtotal),
    currencyCode: readString(body.currency)?.trim() || "SAR",
    items: normalizeCartItems(body.items),
  });

  return cors(response);
};
