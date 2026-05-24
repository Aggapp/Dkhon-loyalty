export function isLoggedInAppProxyCustomer(request: Request): boolean {
  return Boolean(getLoggedInAppProxyCustomerId(request));
}

export function getLoggedInAppProxyCustomerId(
  request: Request,
): string | undefined {
  const url = new URL(request.url);
  const loggedInCustomerId = url.searchParams.get("logged_in_customer_id")?.trim();

  return loggedInCustomerId || undefined;
}

export function getLoggedInAppProxyCustomerGid(
  request: Request,
): string | undefined {
  const customerId = getLoggedInAppProxyCustomerId(request);

  if (!customerId) {
    return undefined;
  }

  return customerId.startsWith("gid://shopify/Customer/")
    ? customerId
    : `gid://shopify/Customer/${customerId}`;
}

export function loggedInCustomerRequiredResponse(): Response {
  return Response.json(
    {
      success: false,
      error: "Customer login is required to use loyalty.",
    },
    {
      status: 401,
      headers: {
        "Access-Control-Allow-Origin": "*",
        "Cache-Control": "no-store",
      },
    },
  );
}
