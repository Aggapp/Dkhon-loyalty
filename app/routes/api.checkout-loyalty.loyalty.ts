import type { LoaderFunctionArgs } from "react-router";

import {
  findCustomerByMobile,
  getCustomerLoyaltyInfo,
} from "../services/prism.server";
import { authenticate } from "../shopify.server";

type PrismRecord = Record<string, unknown>;

function optionsResponse(): Response {
  return new Response(null, {
    headers: {
      "Access-Control-Allow-Headers": "Authorization, Content-Type, Accept",
      "Access-Control-Allow-Methods": "GET, OPTIONS",
      "Access-Control-Allow-Origin": "*",
    },
  });
}

function jsonResponse(body: Record<string, unknown>, init?: ResponseInit): Response {
  return Response.json(body, {
    ...init,
    headers: {
      "Cache-Control": "no-store",
      ...init?.headers,
    },
  });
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

function getSafeError(error: unknown): string {
  return error instanceof Error ? error.message : "Unable to load loyalty points.";
}

export const loader = async ({ request }: LoaderFunctionArgs) => {
  if (request.method === "OPTIONS") {
    return optionsResponse();
  }

  if (request.method !== "GET") {
    throw new Response("Method Not Allowed", { status: 405 });
  }

  const { cors } = await authenticate.public.checkout(request);
  const url = new URL(request.url);
  const customerId = url.searchParams.get("customerId")?.trim();
  const mobile = url.searchParams.get("mobile")?.trim();

  try {
    const resolvedCustomerId =
      customerId ||
      (mobile ? getFirstCustomerSid(await findCustomerByMobile(mobile)) : undefined);

    if (!resolvedCustomerId) {
      return cors(
        jsonResponse(
          {
            success: false,
            error: "Customer ID or mobile query parameter is required.",
          },
          { status: 400 },
        ),
      );
    }

    return cors(
      jsonResponse({
        success: true,
        customerId: resolvedCustomerId,
        loyalty: await getCustomerLoyaltyInfo(resolvedCustomerId),
      }),
    );
  } catch (error) {
    return cors(
      jsonResponse(
        {
          success: false,
          error: getSafeError(error),
        },
        { status: 502 },
      ),
    );
  }
};
