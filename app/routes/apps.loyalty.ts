import type { LoaderFunctionArgs } from "react-router";

export const loader = async ({ request }: LoaderFunctionArgs) => {
  if (request.method !== "GET") {
    throw new Response("Method Not Allowed", { status: 405 });
  }

  return Response.json({
    success: true,
    message: "Loyalty app proxy working",
  });
};
