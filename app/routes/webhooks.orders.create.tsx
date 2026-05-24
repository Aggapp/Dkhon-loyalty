import type { ActionFunctionArgs } from "react-router";

import {
  handleLoyaltyOrderWebhook,
  type ShopifyOrderPayload,
} from "../services/loyalty-order-webhook.server";
import { authenticate } from "../shopify.server";

export const action = async ({ request }: ActionFunctionArgs) => {
  const { payload, shop, topic } = await authenticate.webhook(request);

  await handleLoyaltyOrderWebhook({
    payload: payload as ShopifyOrderPayload,
    shop,
    topic,
    finalize: false,
  });

  return new Response();
};
