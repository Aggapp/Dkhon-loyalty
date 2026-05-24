import type { LoaderFunctionArgs } from "react-router";

import {
  findCustomerByMobile,
  getCustomerLoyaltyInfo,
} from "../services/prism.server";
import {
  isLoggedInAppProxyCustomer,
  loggedInCustomerRequiredResponse,
} from "../services/app-proxy-customer-gate.server";

type PrismRecord = Record<string, unknown>;

function corsHeaders(): HeadersInit {
  return {
    "Access-Control-Allow-Headers": "Content-Type, Accept",
    "Access-Control-Allow-Methods": "GET, OPTIONS",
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

function getSafeError(error: unknown): string {
  if (error instanceof Error) {
    return error.message;
  }

  return "Unable to load loyalty points.";
}

function readRecord(value: unknown): PrismRecord | undefined {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as PrismRecord)
    : undefined;
}

function getFirstCustomerSid(value: unknown): string | undefined {
  const record = readRecord(value);
  const data = record?.data;

  if (!Array.isArray(data)) {
    return undefined;
  }

  const firstCustomer = readRecord(data[0]);
  const sid = firstCustomer?.sid;

  return typeof sid === "string" && sid.length > 0 ? sid : undefined;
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
  const customerId = url.searchParams.get("customerId")?.trim();
  const mobile = url.searchParams.get("mobile")?.trim();

  try {
    const resolvedCustomerId =
      customerId ||
      (mobile ? getFirstCustomerSid(await findCustomerByMobile(mobile)) : undefined);

    if (!resolvedCustomerId) {
      return jsonResponse(
        {
          success: false,
          error: "Customer ID or mobile query parameter is required.",
        },
        { status: 400 },
      );
    }

    const loyalty = await getCustomerLoyaltyInfo(resolvedCustomerId);

    return jsonResponse({
      success: true,
      customerId: resolvedCustomerId,
      loyalty,
    });
  } catch (error) {
    return jsonResponse(
      {
        success: false,
        error: getSafeError(error),
      },
      { status: 502 },
    );
  }
};
