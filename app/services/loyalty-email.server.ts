type LoyaltyCouponEmailInput = {
  to: string;
  discountCode: string;
  points: number;
  currencyAmount: number;
  currencyCode: string;
  expiresAt: Date;
};

function getOptionalEnv(name: string): string | undefined {
  const value = process.env[name]?.trim();

  return value || undefined;
}

function formatMoney(amount: number, currencyCode: string): string {
  return `${amount.toFixed(2)} ${currencyCode}`;
}

function formatExpiry(expiresAt: Date): string {
  return expiresAt.toISOString().slice(0, 10);
}

export function assertLoyaltyEmailConfigured(): void {
  if (
    getOptionalEnv("LOYALTY_EMAIL_DRY_RUN") === "true" ||
    getOptionalEnv("LOYALTY_EMAIL_WEBHOOK_URL") ||
    (getOptionalEnv("RESEND_API_KEY") && getOptionalEnv("LOYALTY_EMAIL_FROM"))
  ) {
    return;
  }

  throw new Error(
    "Loyalty coupon email provider is not configured. Set LOYALTY_EMAIL_WEBHOOK_URL or RESEND_API_KEY before enabling ERP point deduction.",
  );
}

export async function sendLoyaltyCouponEmail(
  input: LoyaltyCouponEmailInput,
): Promise<"sent" | "dry_run"> {
  const dryRun = getOptionalEnv("LOYALTY_EMAIL_DRY_RUN") === "true";

  if (dryRun) {
    console.info("Loyalty coupon email dry run", {
      to: input.to,
      discountCode: input.discountCode,
      points: input.points,
      currencyAmount: input.currencyAmount,
      currencyCode: input.currencyCode,
      expiresAt: input.expiresAt.toISOString(),
    });
    return "dry_run";
  }

  const webhookUrl = getOptionalEnv("LOYALTY_EMAIL_WEBHOOK_URL");

  if (webhookUrl) {
    await sendWebhookEmail(webhookUrl, input);
    return "sent";
  }

  const resendApiKey = getOptionalEnv("RESEND_API_KEY");
  const from = getOptionalEnv("LOYALTY_EMAIL_FROM");

  if (resendApiKey && from) {
    await sendResendEmail(resendApiKey, from, input);
    return "sent";
  }

  throw new Error(
    "Loyalty coupon email provider is incomplete. RESEND_API_KEY requires LOYALTY_EMAIL_FROM.",
  );
}

async function sendWebhookEmail(
  webhookUrl: string,
  input: LoyaltyCouponEmailInput,
): Promise<void> {
  const response = await fetch(webhookUrl, {
    method: "POST",
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      type: "loyalty_coupon",
      to: input.to,
      subject: "Your Dkhoun loyalty coupon",
      discountCode: input.discountCode,
      points: input.points,
      currencyAmount: input.currencyAmount,
      currencyCode: input.currencyCode,
      expiresAt: input.expiresAt.toISOString(),
      text: createPlainTextEmail(input),
      html: createHtmlEmail(input),
    }),
  });

  if (!response.ok) {
    throw new Error(`Loyalty email webhook failed with status ${response.status}.`);
  }
}

async function sendResendEmail(
  apiKey: string,
  from: string,
  input: LoyaltyCouponEmailInput,
): Promise<void> {
  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from,
      to: [input.to],
      subject: "Your Dkhoun loyalty coupon",
      text: createPlainTextEmail(input),
      html: createHtmlEmail(input),
    }),
  });

  if (!response.ok) {
    throw new Error(`Resend loyalty email failed with status ${response.status}.`);
  }
}

function createPlainTextEmail(input: LoyaltyCouponEmailInput): string {
  return [
    "Dkhoun Loyalty",
    "",
    `Your loyalty coupon code is: ${input.discountCode}`,
    `Redeemed points: ${input.points}`,
    `Coupon value: ${formatMoney(input.currencyAmount, input.currencyCode)}`,
    `Valid until: ${formatExpiry(input.expiresAt)}`,
    "",
    "This coupon is linked to your Shopify customer account and can be used once before it expires.",
  ].join("\n");
}

function createHtmlEmail(input: LoyaltyCouponEmailInput): string {
  return [
    "<h1>Dkhoun Loyalty</h1>",
    "<p>Your loyalty coupon code is:</p>",
    `<p><strong>${input.discountCode}</strong></p>`,
    `<p>Redeemed points: ${input.points}</p>`,
    `<p>Coupon value: ${formatMoney(input.currencyAmount, input.currencyCode)}</p>`,
    `<p>Valid until: ${formatExpiry(input.expiresAt)}</p>`,
    "<p>This coupon is linked to your Shopify customer account and can be used once before it expires.</p>",
  ].join("");
}
