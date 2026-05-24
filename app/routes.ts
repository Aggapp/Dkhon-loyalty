import { flatRoutes } from "@react-router/fs-routes";
import { route, type RouteConfig } from "@react-router/dev/routes";

const routes = [
  route("api/prism-test", "routes/api.prism-test.ts"),
  route("api/customer", "routes/api.customer.ts"),
  route("api/loyalty", "routes/api.loyalty.ts"),
  route("webhooks/orders/create", "routes/webhooks.orders.create.tsx"),
  route("webhooks/orders/paid", "routes/webhooks.orders.paid.tsx"),
  route("apps/loyalty", "routes/apps.loyalty.ts"),
  route("apps/loyalty/customer", "routes/apps.loyalty.customer.ts"),
  route("apps/loyalty/redeem", "routes/apps.loyalty.redeem.ts"),
  route("apps/loyalty/widget.js", "routes/apps.loyalty.widget[.]js.ts"),
  ...(await flatRoutes({
    ignoredRouteFiles: [
      "routes/api.prism-test.ts",
      "routes/api.customer.ts",
      "routes/api.loyalty.ts",
      "routes/webhooks.orders.create.tsx",
      "routes/webhooks.orders.paid.tsx",
      "routes/apps.loyalty.ts",
      "routes/apps.loyalty.customer.ts",
      "routes/apps.loyalty.redeem.ts",
      "**/apps.loyalty.widget\\[.\\]js.ts",
    ],
  })),
] satisfies RouteConfig;

export default routes;
