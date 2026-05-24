import type { LoaderFunctionArgs } from "react-router";

import { prismLogin } from "../services/prism.server";

function getSafeError(error: unknown): string {
  if (error instanceof Error) {
    return error.message;
  }

  return "Unable to log in to Prism.";
}

export const loader = async ({ request }: LoaderFunctionArgs) => {
  if (request.method !== "GET") {
    throw new Response("Method Not Allowed", { status: 405 });
  }

  try {
    const data = await prismLogin();

    return Response.json({
      success: true,
      data,
    });
  } catch (error) {
    return Response.json({
      success: false,
      error: getSafeError(error),
    });
  }
};
