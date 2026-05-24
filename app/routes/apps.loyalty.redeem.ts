import type { ActionFunctionArgs, LoaderFunctionArgs } from "react-router";

import {
  handleRedeemRequest,
  normalizeCartItems,
  parseItemsParam,
  parsePoints,
  parsePositiveAmount,
  parsePositiveNumber,
  readString,
} from "../services/loyalty-redeem.server";
import {
  getLoggedInAppProxyCustomerGid,
  isLoggedInAppProxyCustomer,
  loggedInCustomerRequiredResponse,
} from "../services/app-proxy-customer-gate.server";

type RedeemRequestBody = {
  customerId?: unknown;
  points?: unknown;
  cartSubtotal?: unknown;
  currency?: unknown;
  items?: unknown;
};

function corsHeaders(): HeadersInit {
  return {
    "Access-Control-Allow-Headers": "Content-Type, Accept",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Origin": "*",
    "Cache-Control": "no-store",
  };
}

export const loader = async ({ request }: LoaderFunctionArgs) => {
  if (request.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders() });
  }

  if (request.method !== "GET") {
    throw new Response("Method Not Allowed", { status: 405 });
  }

  if (!isLoggedInAppProxyCustomer(request)) {
    return loggedInCustomerRequiredResponse();
  }

  const url = new URL(request.url);

  return handleRedeemRequest(request, {
    customerId: url.searchParams.get("customerId")?.trim(),
    shopifyCustomerId: getLoggedInAppProxyCustomerGid(request),
    points: parsePoints(url.searchParams.get("points")),
    cartSubtotal: parsePositiveAmount(url.searchParams.get("cartSubtotal")),
    currencyCode: url.searchParams.get("currency")?.trim() || "SAR",
    items: normalizeCartItems(parseItemsParam(url.searchParams.get("items"))),
  });
};

export const action = async ({ request }: ActionFunctionArgs) => {
  if (request.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders() });
  }

  if (request.method !== "POST") {
    throw new Response("Method Not Allowed", { status: 405 });
  }

  if (!isLoggedInAppProxyCustomer(request)) {
    return loggedInCustomerRequiredResponse();
  }

  const body = (await request.json()) as RedeemRequestBody;

  return handleRedeemRequest(request, {
    customerId: readString(body.customerId)?.trim(),
    shopifyCustomerId: getLoggedInAppProxyCustomerGid(request),
    points: parsePositiveNumber(body.points),
    cartSubtotal: parsePositiveNumber(body.cartSubtotal),
    currencyCode: readString(body.currency)?.trim() || "SAR",
    items: normalizeCartItems(body.items),
  });
};
