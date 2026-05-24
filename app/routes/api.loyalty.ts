import type { LoaderFunctionArgs } from "react-router";

import { getCustomerLoyaltyInfo } from "../services/prism.server";

function getSafeError(error: unknown): string {
  if (error instanceof Error) {
    return error.message;
  }

  return "Unable to get Prism customer loyalty info.";
}

export const loader = async ({ request }: LoaderFunctionArgs) => {
  if (request.method !== "GET") {
    throw new Response("Method Not Allowed", { status: 405 });
  }

  const url = new URL(request.url);
  const customerId = url.searchParams.get("customerId")?.trim();

  if (!customerId) {
    return Response.json(
      {
        success: false,
        error: "Customer ID query parameter is required.",
      },
      { status: 400 },
    );
  }

  try {
    const data = await getCustomerLoyaltyInfo(customerId);

    return Response.json({
      success: true,
      data,
    });
  } catch (error) {
    return Response.json(
      {
        success: false,
        error: getSafeError(error),
      },
      { status: 502 },
    );
  }
};
