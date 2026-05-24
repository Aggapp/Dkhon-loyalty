import { readFile } from "node:fs/promises";
import { join } from "node:path";

import type { LoaderFunctionArgs } from "react-router";

export const loader = async ({ request }: LoaderFunctionArgs) => {
  if (request.method !== "GET") {
    throw new Response("Method Not Allowed", { status: 405 });
  }

  const widgetPath = join(process.cwd(), "public", "loyalty-widget.js");
  const script = await readFile(widgetPath, "utf8");

  return new Response(script, {
    headers: {
      "Cache-Control": "no-store",
      "Content-Type": "application/javascript; charset=utf-8",
    },
  });
};
