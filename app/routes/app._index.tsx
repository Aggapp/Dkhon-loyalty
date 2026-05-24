import type { HeadersFunction, LoaderFunctionArgs } from "react-router";
import { boundary } from "@shopify/shopify-app-react-router/server";

import { authenticate } from "../shopify.server";

export const loader = async ({ request }: LoaderFunctionArgs) => {
  const { session } = await authenticate.admin(request);

  return {
    shop: session.shop,
  };
};

export default function Index() {
  return (
    <div style={{ padding: "24px", maxWidth: "880px" }}>
      <h1 style={{ margin: "0 0 12px", fontSize: "24px" }}>
        Dkhoun Loyalty
      </h1>
      <p style={{ margin: "0 0 20px", color: "#555", lineHeight: 1.5 }}>
        The loyalty app is installed and connected. Use the theme app block for
        cart testing, and the checkout app block for checkout testing.
      </p>

      <section
        style={{
          border: "1px solid #ddd",
          borderRadius: "8px",
          padding: "16px",
          background: "#fff",
        }}
      >
        <h2 style={{ margin: "0 0 12px", fontSize: "18px" }}>
          Production test checklist
        </h2>
        <ul style={{ margin: 0, paddingInlineStart: "20px", lineHeight: 1.8 }}>
          <li>Add `prism-loyalty-cart-widget` to an unpublished theme copy.</li>
          <li>Preview cart page and cart drawer behavior.</li>
          <li>Add `prism-loyalty-checkout` only when ready to test checkout.</li>
          <li>Use a low-value order before enabling broadly.</li>
        </ul>
      </section>
    </div>
  );
}

export const headers: HeadersFunction = (headersArgs) => {
  return boundary.headers(headersArgs);
};
