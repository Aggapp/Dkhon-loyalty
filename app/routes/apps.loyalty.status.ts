import type { LoaderFunctionArgs } from "react-router";

import { isLoggedInAppProxyCustomer } from "../services/app-proxy-customer-gate.server";

function corsHeaders(): HeadersInit {
  return {
    "Access-Control-Allow-Headers": "Content-Type, Accept",
    "Access-Control-Allow-Methods": "GET, OPTIONS",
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

  return Response.json(
    {
      success: true,
      loggedIn: isLoggedInAppProxyCustomer(request),
    },
    { headers: corsHeaders() },
  );
};
