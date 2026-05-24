import '@shopify/ui-extensions/preact';
import {h, render} from 'preact';
import {useEffect, useState} from 'preact/hooks';

// Checkout cannot call password-protected storefront app proxy URLs. Use the
// app backend URL for checkout-session-token authenticated API routes instead.
// For production, set this to the deployed app URL before deploying the extension.
const CHECKOUT_API_BASE_URL = 'https://loyalty.dkhoun.com';

export default async () => {
  render(h(Extension, null), document.body);
};

function Extension() {
  const loggedInCustomer = useLoggedInCheckoutCustomer();
  const appliedLoyalty = getAppliedLoyaltyDiscount();
  const [localAppliedDiscountCode, setLocalAppliedDiscountCode] = useState('');
  const discountAlreadyApplied = Boolean(appliedLoyalty.code || localAppliedDiscountCode);
  const [mobile, setMobile] = useState('');
  const [customerId, setCustomerId] = useState('');
  const [availablePoints, setAvailablePoints] = useState(0);
  const [redeemPoints, setRedeemPoints] = useState('');
  const [status, setStatus] = useState({
    type: discountAlreadyApplied ? 'success' : 'idle',
    message: discountAlreadyApplied
      ? getAppliedDiscountMessage(appliedLoyalty)
      : 'Enter your mobile number to check available loyalty points.',
  });
  const [checkingPoints, setCheckingPoints] = useState(false);
  const [redeemingPoints, setRedeemingPoints] = useState(false);
  const busy = checkingPoints || redeemingPoints;
  const canRedeem =
    !busy &&
    !discountAlreadyApplied &&
    customerId &&
    Number(redeemPoints) > 0 &&
    Number(redeemPoints) <= availablePoints;

  if (!loggedInCustomer) {
    return null;
  }

  async function checkPoints() {
    const normalizedMobile = mobile.trim();

    if (!normalizedMobile) {
      setStatus({type: 'error', message: 'Please enter your mobile number.'});
      return;
    }

    setCheckingPoints(true);
    setStatus({type: 'loading', message: 'Checking loyalty points...'});

    try {
      const customerPayload = await fetchJson(
        appUrl('/api/checkout-loyalty/customer', {mobile: normalizedMobile}),
      );
      const customer = getFirstCustomer(customerPayload);
      const resolvedCustomerId =
        customerPayload.customerId || (customer && customer.sid ? customer.sid : '');

      if (!resolvedCustomerId) {
        setCustomerId('');
        setAvailablePoints(0);
        setStatus({type: 'error', message: 'No customer found for this mobile number.'});
        return;
      }

      const loyaltyPayload = await fetchJson(
        appUrl('/api/checkout-loyalty/loyalty', {customerId: resolvedCustomerId}),
      );
      const points = getAvailablePoints(loyaltyPayload);

      setCustomerId(resolvedCustomerId);
      setAvailablePoints(points);
      setRedeemPoints('');
      setStatus({
        type: 'success',
        message: `Available points: ${points}`,
      });
    } catch (error) {
      setCustomerId('');
      setAvailablePoints(0);
      setStatus({
        type: 'error',
        message: getErrorMessage(error, 'Unable to check loyalty points.'),
      });
    } finally {
      setCheckingPoints(false);
    }
  }

  async function redeem() {
    const points = Number(redeemPoints);

    if (discountAlreadyApplied) {
      setStatus({
        type: 'success',
        message: getAppliedDiscountMessage(appliedLoyalty),
      });
      return;
    }

    if (!customerId) {
      setStatus({type: 'error', message: 'Please check your points first.'});
      return;
    }

    if (!Number.isFinite(points) || points <= 0) {
      setStatus({type: 'error', message: 'Enter points greater than zero.'});
      return;
    }

    if (points > availablePoints) {
      setStatus({
        type: 'error',
        message: 'You cannot redeem more than your available points.',
      });
      return;
    }

    setRedeemingPoints(true);
    setStatus({type: 'loading', message: 'Redeeming loyalty points...'});

    try {
      const cart = getCheckoutCartContext();
      const redeemPayload = await fetchJson(appUrl('/api/checkout-loyalty/redeem'), {
        method: 'POST',
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          customerId,
          shopifyCustomerId: loggedInCustomer.id,
          points,
          cartSubtotal: cart.subtotal,
          currency: cart.currency,
          items: cart.items,
        }),
      });

      if (!redeemPayload.discountCode) {
        throw new Error('Loyalty discount code was not created.');
      }

      setLocalAppliedDiscountCode(redeemPayload.discountCode);
      setStatus({
        type: 'success',
        message: `Redeemed ${redeemPayload.points || points} points. Coupon ${
          redeemPayload.discountCode
        } was emailed to ${redeemPayload.customerEmail || 'the customer'} and is valid for one month.`,
      });
    } catch (error) {
      setStatus({
        type: 'error',
        message: getErrorMessage(error, 'Unable to redeem loyalty points.'),
      });
    } finally {
      setRedeemingPoints(false);
    }
  }

  const children = [
    h('s-heading', null, 'Dkhoun Loyalty'),
    h(
      's-text',
      null,
      discountAlreadyApplied
        ? 'Your loyalty discount is already applied.'
        : 'Check points and receive a customer-specific loyalty coupon by email.',
    ),
  ];

  if (status.message) {
    children.push(
      h(
        's-banner',
        {tone: getBannerTone(status.type)},
        h('s-text', null, status.message),
      ),
    );
  }

  children.push(
    h('s-text-field', {
      autocomplete: 'tel',
      disabled: busy || discountAlreadyApplied,
      label: 'Mobile number',
      onInput: (event) => setMobile(getInputValue(event)),
      value: mobile,
    }),
    h(
      's-button',
      {
        disabled: busy || discountAlreadyApplied,
        loading: checkingPoints,
        onClick: checkPoints,
        type: 'button',
        variant: 'secondary',
      },
      'Check Points',
    ),
  );

  if (customerId && !discountAlreadyApplied) {
    children.push(
      h(
        's-text',
        null,
        `Available points: ${availablePoints}`,
      ),
      h('s-number-field', {
        disabled: busy,
        inputMode: 'numeric',
        label: 'Redeem points',
        max: String(availablePoints),
        min: '1',
        onInput: (event) => setRedeemPoints(getInputValue(event)),
        step: '1',
        value: redeemPoints,
      }),
      h(
        's-button',
        {
          disabled: !canRedeem,
          loading: redeemingPoints,
          onClick: redeem,
          type: 'button',
          variant: 'primary',
        },
        'Redeem Points',
      ),
    );
  }

  children.push(
    h(
      's-text',
      {type: 'small'},
      'Redeeming points immediately deducts them in Prism and emails a one-use customer coupon.',
    ),
  );

  return h('s-stack', {gap: 'base'}, children);
}

function appUrl(path, params) {
  const baseUrl = CHECKOUT_API_BASE_URL;
  const url = new URL(path, baseUrl);

  Object.keys(params || {}).forEach((key) => {
    if (typeof params[key] !== 'undefined' && params[key] !== '') {
      url.searchParams.set(key, params[key]);
    }
  });

  return url.toString();
}

function fetchJson(url, options) {
  return shopify.sessionToken.get().then((token) => {
    const requestOptions = options || {};
    const headers = {
      Accept: 'application/json',
      ...(requestOptions.headers || {}),
      Authorization: `Bearer ${token}`,
    };

    return fetch(url, {...requestOptions, headers});
  })
    .catch(() => {
      throw new Error(
        'Checkout cannot reach loyalty redeem service. Restart the app preview and make sure checkout network access is enabled.',
      );
    })
    .then((response) =>
      response.text().then((text) => {
        let payload = {};

        try {
          payload = text ? JSON.parse(text) : {};
        } catch {
          throw new Error('Loyalty service returned an invalid response.');
        }

        if (!response.ok || !payload.success) {
          throw new Error(payload.error || 'Loyalty request failed.');
        }

        return payload;
      }),
    );
}

function getFirstCustomer(payload) {
  if (!payload || !payload.data || !Array.isArray(payload.data.data)) {
    return null;
  }

  return payload.data.data[0] || null;
}

function getLoyaltyInfo(payload) {
  if (!payload || !payload.loyalty || !Array.isArray(payload.loyalty.data)) {
    return null;
  }

  return payload.loyalty.data[0] || null;
}

function getAvailablePoints(payload) {
  const loyalty = getLoyaltyInfo(payload);

  return loyalty && typeof loyalty.balance !== 'undefined'
    ? Number(loyalty.balance) || 0
    : 0;
}

function getCheckoutCartContext() {
  const subtotal = shopify.cost?.subtotalAmount?.value?.amount;
  const currency = shopify.cost?.subtotalAmount?.value?.currencyCode || 'SAR';
  const lines = shopify.lines?.value || [];

  return {
    subtotal: Number.isFinite(Number(subtotal)) ? Number(subtotal) : undefined,
    currency,
    items: lines.map((line) => {
      const merchandise = line.merchandise || {};

      return {
        quantity: line.quantity,
        sku: merchandise.sku,
        title: merchandise.title,
        properties: lineAttributesToProperties(line.attributes),
      };
    }),
  };
}

function lineAttributesToProperties(attributes) {
  const properties = {};

  (attributes || []).forEach((attribute) => {
    if (attribute && attribute.key) {
      properties[attribute.key] = attribute.value;
    }
  });

  return properties;
}

function getAppliedLoyaltyDiscount() {
  const discountCodes = shopify.discountCodes?.value || [];
  const allocations = shopify.discountAllocations?.value || [];
  const code = discountCodes.find((discount) =>
    discount.code?.startsWith('LOYALTY-'),
  )?.code;

  if (!code) {
    return {};
  }

  const matchingAllocations = allocations.filter(
    (allocation) => allocation.type === 'code' && allocation.code === code,
  );
  const amount = matchingAllocations.reduce(
    (total, allocation) => total + Number(allocation.discountedAmount?.amount || 0),
    0,
  );
  const currency =
    matchingAllocations[0]?.discountedAmount?.currencyCode ||
    shopify.cost?.subtotalAmount?.value?.currencyCode ||
    'SAR';

  return {amount, code, currency};
}

function getAppliedDiscountMessage(discount) {
  if (discount.amount > 0) {
    return `Applied loyalty discount: ${discount.amount.toFixed(2)} ${discount.currency}`;
  }

  return discount.code ? `Applied loyalty code: ${discount.code}` : '';
}

function getBannerTone(type) {
  if (type === 'error') {
    return 'critical';
  }

  if (type === 'success') {
    return 'success';
  }

  return 'info';
}

function getErrorMessage(error, fallback) {
  return error && error.message ? error.message : fallback;
}

function getInputValue(event) {
  return event?.target?.value ?? event?.currentTarget?.value ?? '';
}

function useLoggedInCheckoutCustomer() {
  const [customer, setCustomer] = useState(() => readCheckoutCustomer());

  useEffect(() => {
    const customerSignal = shopify.buyerIdentity?.customer;

    if (!customerSignal || typeof customerSignal.subscribe !== 'function') {
      setCustomer(readCheckoutCustomer());
      return undefined;
    }

    return customerSignal.subscribe((nextCustomer) => {
      setCustomer(nextCustomer || undefined);
    });
  }, []);

  return customer;
}

function readCheckoutCustomer() {
  return shopify.buyerIdentity?.customer?.value || undefined;
}

// Future: automatically map logged-in checkout customers to Prism customers
// using a server-validated session token rather than trusting buyer-entered IDs.
// Future: one-click redemption can reuse /apps/loyalty/redeem, but should still
// create discounts server-side and apply them through Shopify checkout APIs.
// Future: real-time points refresh can poll /apps/loyalty/loyalty after checkout
// line changes without ever calling Prism directly from checkout.
