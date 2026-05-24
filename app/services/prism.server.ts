import {
  create,
  isAxiosError,
  type AxiosError,
  type AxiosInstance,
  type AxiosResponse,
} from "axios";

type PrismEnvKey =
  | "PRISM_BASE_URL"
  | "PRISM_USERNAME"
  | "PRISM_PASSWORD"
  | "PRISM_WS";

type PrismRecord = Record<string, unknown>;

export type PrismLoginResult = {
  authSession?: string;
  data: unknown;
};

export type PrismDocumentPayload = PrismRecord | PrismRecord[];

export type PrismCartItemInput = {
  prismItemSid?: string;
  fulfillStoreSid?: string;
  quantity: number;
  manualDiscValue?: number;
  manualDiscType?: number;
  sku?: string;
  title?: string;
};

export type PrismDocumentReference = {
  sid: string;
  rowVersion?: number;
};

export type PrismRedeemPointsResult = {
  raw: unknown;
  value: number;
  roundedPoints?: number;
  expectedRemainingBalance?: number;
};

export type PrismCentralCreditBalanceInput = {
  customerSid: string;
  paymentId?: string | null;
};

class PrismApiError extends Error {
  status?: number;

  constructor(message: string, status?: number) {
    super(message);
    this.name = "PrismApiError";
    this.status = status;
  }
}

function getEnv(name: PrismEnvKey): string {
  const value = process.env[name];

  if (!value) {
    throw new PrismApiError(`Missing required Prism environment variable: ${name}`);
  }

  return value;
}

function getOptionalEnv(name: string): string | undefined {
  const value = process.env[name];

  return value && value.length > 0 ? value : undefined;
}

function getPrismOrigin(): string {
  return new URL(getEnv("PRISM_BASE_URL")).origin;
}

function createPrismClient(): AxiosInstance {
  return create({
    baseURL: getEnv("PRISM_BASE_URL"),
    headers: {
      Accept: "application/json, text/plain, version=2",
      "Accept-Language": "en-US,en;q=0.9,ar;q=0.8",
      "Content-Type": "application/json; charset=UTF-8",
      Origin: getPrismOrigin(),
      Referer: `${getPrismOrigin()}/prism.shtml`,
      "User-Agent":
        "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome Safari/537.36",
    },
    timeout: 30_000,
  });
}

function toStringValue(value: unknown): string | undefined {
  return typeof value === "string" && value.length > 0 ? value : undefined;
}

function readRecord(value: unknown): PrismRecord | undefined {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as PrismRecord)
    : undefined;
}

function extractAuthSession(response: AxiosResponse<unknown>): string | undefined {
  const headerSession =
    toStringValue(response.headers["auth-session"]) ??
    toStringValue(response.headers["Auth-Session"]);

  if (headerSession) {
    return headerSession;
  }

  const data = Array.isArray(response.data) ? response.data[0] : response.data;

  if (typeof data === "string") {
    return data;
  }

  const record = readRecord(data);

  return (
    toStringValue(record?.["auth-session"]) ??
    toStringValue(record?.["Auth-Session"]) ??
    toStringValue(record?.authSession) ??
    toStringValue(record?.session) ??
    toStringValue(record?.sessionId) ??
    toStringValue(record?.sid)
  );
}

function getSafeErrorMessage(error: unknown, fallback: string): PrismApiError {
  if (!isAxiosError(error)) {
    return new PrismApiError(fallback);
  }

  const axiosError = error as AxiosError;
  const status = axiosError.response?.status;
  const statusText = axiosError.response?.statusText;
  const prismMessage = getPrismErrorMessage(axiosError.response?.data);
  const message = status
    ? `${fallback}. Prism responded with ${status}${statusText ? ` ${statusText}` : ""}${prismMessage ? `: ${prismMessage}` : ""}.`
    : `${fallback}. ${axiosError.code ?? "Request failed"}.`;

  return new PrismApiError(message, status);
}

function getPrismErrorMessage(value: unknown): string | undefined {
  if (Array.isArray(value)) {
    for (const item of value) {
      const message = getPrismErrorMessage(item);

      if (message) {
        return message;
      }
    }
  }

  const record = readRecord(value);
  const message = record?.errormsg ?? record?.message ?? record?.error;

  return typeof message === "string" && message.length > 0
    ? message.slice(0, 300)
    : undefined;
}

function getSafePrismResponseData(error: unknown): unknown {
  if (!isAxiosError(error)) {
    return undefined;
  }

  const data = error.response?.data;

  if (typeof data === "string") {
    return data.slice(0, 500);
  }

  return data;
}

function summarizePrismPayload(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.slice(0, 3).map((item) => summarizePrismPayload(item));
  }

  const record = readRecord(value);

  if (!record) {
    return value;
  }

  const summary: PrismRecord = {};
  const keys = [
    "sid",
    "SID",
    "row_version",
    "rowVersion",
    "balance",
    "amount",
    "paymentID",
    "paymentId",
    "customerSID",
    "cust_sid",
    "bt_cuid",
    "status",
    "errormsg",
    "message",
  ];

  for (const key of keys) {
    if (record[key] !== undefined) {
      summary[key] = record[key];
    }
  }

  const nestedData = record.data;

  if (Array.isArray(nestedData)) {
    summary.data = nestedData.slice(0, 3).map((item) => summarizePrismPayload(item));
  }

  return Object.keys(summary).length > 0 ? summary : record;
}

function logPrismError(context: string, error: PrismApiError): void {
  console.error(context, {
    message: error.message,
    status: error.status,
  });
}

function isPrismStatus(error: unknown, status: number): boolean {
  return isAxiosError(error) && error.response?.status === status;
}

let cachedAuthSession: string | undefined;

export async function prismLogin(): Promise<PrismLoginResult> {
  try {
    const response = await createPrismClient().get("/api/security/login", {
      params: {
        usr: getEnv("PRISM_USERNAME"),
        pwd: getEnv("PRISM_PASSWORD"),
        ws: getEnv("PRISM_WS"),
      },
    });

    const authSession = extractAuthSession(response);
    cachedAuthSession = authSession;

    return {
      authSession,
      data: response.data,
    };
  } catch (error) {
    if (error instanceof PrismApiError) {
      logPrismError("Prism login error", error);
      throw error;
    }

    const prismError = getSafeErrorMessage(error, "Unable to log in to Prism");
    logPrismError("Prism login error", prismError);
    throw prismError;
  }
}

async function getAuthSession(): Promise<string> {
  if (cachedAuthSession) {
    return cachedAuthSession;
  }

  const login = await prismLogin();

  if (!login.authSession) {
    throw new PrismApiError("Prism login did not return an auth session.");
  }

  return login.authSession;
}

async function getAuthHeaders(): Promise<Record<string, string>> {
  return {
    "Auth-Session": await getAuthSession(),
  };
}

async function postBackofficeAction(
  action: string,
  payload: PrismRecord,
  retryOnForbidden = true,
): Promise<unknown> {
  try {
    const response = await createPrismClient().post(
      "/api/backoffice",
      {
        data: [payload],
      },
      {
        headers: await getAuthHeaders(),
        params: {
          action,
        },
      },
    );

    return response.data;
  } catch (error) {
    if (retryOnForbidden && isPrismStatus(error, 403)) {
      cachedAuthSession = undefined;
      return postBackofficeAction(action, payload, false);
    }

    throw error;
  }
}

async function postCommonAction(
  action: string,
  payload: PrismRecord,
  retryOnForbidden = true,
): Promise<unknown> {
  try {
    const response = await createPrismClient().post(
      "/api/common",
      {
        data: [payload],
      },
      {
        headers: await getAuthHeaders(),
        params: {
          action,
        },
      },
    );

    return response.data;
  } catch (error) {
    if (retryOnForbidden && isPrismStatus(error, 403)) {
      cachedAuthSession = undefined;
      return postCommonAction(action, payload, false);
    }

    throw error;
  }
}

async function postRpcMethod(
  methodName: string,
  params: PrismRecord,
  retryOnForbidden = true,
): Promise<unknown> {
  try {
    const response = await createPrismClient().post(
      "/v1/rpc",
      [
        {
          Params: params,
          MethodName: methodName,
        },
      ],
      {
        headers: await getAuthHeaders(),
      },
    );

    return response.data;
  } catch (error) {
    if (retryOnForbidden && isPrismStatus(error, 403)) {
      cachedAuthSession = undefined;
      return postRpcMethod(methodName, params, false);
    }

    throw error;
  }
}

function extractSid(value: unknown): string | undefined {
  if (Array.isArray(value)) {
    for (const item of value) {
      const sid = extractSid(item);

      if (sid) {
        return sid;
      }
    }
  }

  const record = readRecord(value);

  if (!record) {
    return undefined;
  }

  const sid = record.sid ?? record.Sid ?? record.SID;

  if (typeof sid === "string" && sid.length > 0) {
    return sid;
  }

  for (const item of Object.values(record)) {
    const nestedSid = extractSid(item);

    if (nestedSid) {
      return nestedSid;
    }
  }

  return undefined;
}

function extractRowVersion(value: unknown): number | undefined {
  if (Array.isArray(value)) {
    for (const item of value) {
      const rowVersion = extractRowVersion(item);

      if (typeof rowVersion === "number") {
        return rowVersion;
      }
    }
  }

  const record = readRecord(value);

  if (!record) {
    return undefined;
  }

  const rowVersion =
    record.row_version ?? record.rowversion ?? record.RowVersion;

  if (typeof rowVersion === "number" && Number.isFinite(rowVersion)) {
    return rowVersion;
  }

  if (typeof rowVersion === "string") {
    const parsed = Number(rowVersion);

    return Number.isFinite(parsed) ? parsed : undefined;
  }

  for (const item of Object.values(record)) {
    const nestedRowVersion = extractRowVersion(item);

    if (typeof nestedRowVersion === "number") {
      return nestedRowVersion;
    }
  }

  return undefined;
}

function findFirstNumber(value: unknown): number | undefined {
  if (typeof value === "number" && Number.isFinite(value)) {
    return value;
  }

  if (typeof value === "string") {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : undefined;
  }

  if (Array.isArray(value)) {
    for (const item of value) {
      const found = findFirstNumber(item);

      if (typeof found === "number") {
        return found;
      }
    }
  }

  const record = readRecord(value);

  if (!record) {
    return undefined;
  }

  for (const key of [
    "points",
    "redeemablepoints",
    "maxredeemablepoints",
    "maxpoints",
    "currencyamount",
    "amount",
    "value",
  ]) {
    const found = findFirstNumber(record[key]);

    if (typeof found === "number") {
      return found;
    }
  }

  for (const [key, item] of Object.entries(record)) {
    if (["status", "customerrowversion"].includes(key.toLowerCase())) {
      continue;
    }

    const found = findFirstNumber(item);

    if (typeof found === "number") {
      return found;
    }
  }

  return undefined;
}

function findRpcParamsNumber(
  value: unknown,
  methodName: string,
  key: string,
): number | undefined {
  if (Array.isArray(value)) {
    for (const item of value) {
      const found = findRpcParamsNumber(item, methodName, key);

      if (typeof found === "number") {
        return found;
      }
    }
  }

  const record = readRecord(value);

  if (!record) {
    return undefined;
  }

  const responseMethodName = record.methodname ?? record.MethodName;

  if (
    typeof responseMethodName === "string" &&
    responseMethodName.toLowerCase() === methodName.toLowerCase()
  ) {
    const params = readRecord(record.params ?? record.Params);
    const found = findFirstNumber(params?.[key]);

    if (typeof found === "number") {
      return found;
    }
  }

  return undefined;
}

function getRpcResponseSummary(value: unknown): unknown {
  if (!Array.isArray(value)) {
    return value;
  }

  return value.map((item) => {
    const record = readRecord(item);

    if (!record) {
      return item;
    }

    return {
      methodname: record.methodname ?? record.MethodName,
      params: record.params ?? record.Params,
    };
  });
}

function toPrismRedeemPointsResult(
  raw: unknown,
  fallback: string,
  value?: number,
  options: {
    roundedPoints?: number;
    expectedRemainingBalance?: number;
  } = {},
): PrismRedeemPointsResult {
  const resultValue = value ?? findFirstNumber(raw);

  if (typeof resultValue !== "number") {
    throw new PrismApiError(fallback);
  }

  return {
    raw,
    value: resultValue,
    roundedPoints: options.roundedPoints,
    expectedRemainingBalance: options.expectedRemainingBalance,
  };
}

function normalizeMobile(mobile: string): string {
  return mobile.replace(/\D/g, "");
}

export async function findCustomerByMobile(
  mobile: string,
  retryOnForbidden = true,
): Promise<unknown> {
  try {
    const normalizedMobile = normalizeMobile(mobile);

    if (!normalizedMobile) {
      throw new PrismApiError("Mobile number is required.");
    }

    const response = await createPrismClient().get("/api/common/customer", {
      headers: {
        ...(await getAuthHeaders()),
        "Centrals-Mode": "Only",
      },
      params: {
        filter: `((custphone.phoneno,lk,${normalizedMobile})OR(custid,eq,${normalizedMobile}))AND(active,eq,true)`,
        count: true,
        page_no: 1,
        page_size: 30,
        cols: "firstname,lastname,custphone.phoneno,custid",
        sort: "lastname,asc;sid,asc",
      },
    });

    return response.data;
  } catch (error) {
    if (retryOnForbidden && isPrismStatus(error, 403)) {
      cachedAuthSession = undefined;
      return findCustomerByMobile(mobile, false);
    }

    if (error instanceof PrismApiError) {
      logPrismError("Prism customer lookup error", error);
      throw error;
    }

    const prismError = getSafeErrorMessage(error, "Unable to find Prism customer");
    logPrismError("Prism customer lookup error", prismError);
    throw prismError;
  }
}

export async function getCustomerLoyaltyInfo(
  customerId: string,
): Promise<unknown> {
  try {
    if (!customerId) {
      throw new PrismApiError("Customer ID is required.");
    }

    return await postBackofficeAction("LoyaltyCustomerGetInfo", {
      customersid: customerId,
    });
  } catch (error) {
    if (error instanceof PrismApiError) {
      logPrismError("Prism loyalty lookup error", error);
      throw error;
    }

    const prismError = getSafeErrorMessage(
      error,
      "Unable to get Prism customer loyalty info",
    );
    logPrismError("Prism loyalty lookup error", prismError);
    throw prismError;
  }
}

export async function getCentralCreditBalance({
  customerSid,
  paymentId = null,
}: PrismCentralCreditBalanceInput): Promise<unknown> {
  try {
    if (!customerSid) {
      throw new PrismApiError("Customer SID is required.");
    }

    console.info("Prism central credit balance request", {
      customerSID: customerSid,
      paymentID: paymentId,
    });

    const data = await postCommonAction("CentralCreditGetBalance", {
      customerSID: customerSid,
      paymentID: paymentId,
    });

    console.info("Prism central credit balance response", {
      response: summarizePrismPayload(data),
    });

    return data;
  } catch (error) {
    if (error instanceof PrismApiError) {
      logPrismError("Prism central credit balance error", error);
      throw error;
    }

    const prismError = getSafeErrorMessage(
      error,
      "Unable to get Prism central credit balance",
    );
    logPrismError("Prism central credit balance error", prismError);
    throw prismError;
  }
}

export async function getMaxRedeemablePoints(
  documentSid: string,
): Promise<PrismRedeemPointsResult> {
  try {
    if (!documentSid) {
      throw new PrismApiError("Prism document SID is required.");
    }

    const data = await postRpcMethod("LtyGetMaxTotalBaseRedeemablePoints", {
      DocumentSid: documentSid,
    });
    const maxPoints = findRpcParamsNumber(
      data,
      "LtyGetMaxTotalBaseRedeemablePoints",
      "points",
    );

    console.info("Prism max redeemable points response", {
      documentSid,
      maxPoints,
      response: getRpcResponseSummary(data),
    });

    return toPrismRedeemPointsResult(
      data,
      "Prism did not return max redeemable points.",
      maxPoints,
    );
  } catch (error) {
    if (error instanceof PrismApiError) {
      logPrismError("Prism max redeemable points error", error);
      throw error;
    }

    const prismError = getSafeErrorMessage(
      error,
      "Unable to get Prism max redeemable points",
    );
    logPrismError("Prism max redeemable points error", prismError);
    throw prismError;
  }
}

export async function convertPointsToCurrency(
  documentSid: string,
  points: number,
): Promise<PrismRedeemPointsResult> {
  try {
    if (!documentSid) {
      throw new PrismApiError("Prism document SID is required.");
    }

    if (!Number.isFinite(points) || points <= 0) {
      throw new PrismApiError("Redeem points must be greater than zero.");
    }

    const data = await postRpcMethod("LtyTBRConvertPointsToCurrency", {
      DocumentSid: documentSid,
      points,
    });

    return toPrismRedeemPointsResult(
      data,
      "Prism did not return converted currency amount.",
      findRpcParamsNumber(data, "LtyTBRConvertPointsToCurrency", "discountamt") ??
        findRpcParamsNumber(data, "LtyTBRConvertPointsToCurrency", "amount") ??
        findRpcParamsNumber(data, "LtyTBRConvertPointsToCurrency", "value") ??
        findRpcParamsNumber(
          data,
          "LtyTBRConvertPointsToCurrency",
          "currencyamount",
        ),
      {
        roundedPoints: findRpcParamsNumber(
          data,
          "LtyTBRConvertPointsToCurrency",
          "roundedpoints",
        ),
        expectedRemainingBalance: findRpcParamsNumber(
          data,
          "LtyTBRConvertPointsToCurrency",
          "expectedremainingbalance",
        ),
      },
    );
  } catch (error) {
    if (error instanceof PrismApiError) {
      logPrismError("Prism points conversion error", error);
      throw error;
    }

    const prismError = getSafeErrorMessage(
      error,
      "Unable to convert Prism points to currency",
    );
    logPrismError("Prism points conversion error", prismError);
    throw prismError;
  }
}

function toPrismDocumentItem(item: PrismCartItemInput): PrismRecord {
  const fulfillStoreSid =
    item.fulfillStoreSid ?? getOptionalEnv("PRISM_FULFILL_STORE_SID");

  if (!item.prismItemSid) {
    throw new PrismApiError(
      `Missing Prism item SID for cart item${item.sku ? ` SKU ${item.sku}` : ""}.`,
    );
  }

  if (!fulfillStoreSid) {
    throw new PrismApiError(
      "Missing Prism fulfill store SID. Add line item property _prism_store_sid or set PRISM_FULFILL_STORE_SID.",
    );
  }

  return {
    origin_application: "RProPrismWeb",
    invn_sbs_item_sid: item.prismItemSid,
    fulfill_store_sid: fulfillStoreSid,
    kit_type: 0,
    non_committed: false,
    item_type: 1,
    quantity: item.quantity,
    manual_disc_value: item.manualDiscValue ?? 10,
    manual_disc_type: item.manualDiscType ?? 0,
  };
}

export async function createLoyaltyRedeemDocument({
  customerId,
  items,
}: {
  customerId: string;
  items: PrismCartItemInput[];
}): Promise<PrismDocumentReference> {
  try {
    if (!customerId) {
      throw new PrismApiError("Customer ID is required.");
    }

    if (items.length === 0) {
      throw new PrismApiError("At least one cart item is required.");
    }

    const data = await createDocument([
      {
        origin_application: "RProPrismWeb",
        bt_cuid: customerId,
        item: items.map(toPrismDocumentItem),
      },
    ]);
    const documentSid = extractSid(data);
    const rowVersion = extractRowVersion(data);

    if (!documentSid) {
      throw new PrismApiError("Prism document creation did not return a SID.");
    }

    return {
      sid: documentSid,
      rowVersion,
    };
  } catch (error) {
    if (error instanceof PrismApiError) {
      logPrismError("Prism redeem document creation error", error);
      throw error;
    }

    const prismError = getSafeErrorMessage(
      error,
      "Unable to create Prism redeem document",
    );
    logPrismError("Prism redeem document creation error", prismError);
    throw prismError;
  }
}

export async function createLoyaltyDocumentShell(
  customerId?: string,
): Promise<PrismDocumentReference> {
  try {
    const data = await createDocument([
      {
        origin_application: "RProPrismWeb",
        notes_general: "test note",
        ...(customerId ? { bt_cuid: customerId } : {}),
      },
    ]);
    const documentSid = extractSid(data);
    const rowVersion = extractRowVersion(data);

    if (!documentSid) {
      throw new PrismApiError("Prism document shell creation did not return a SID.");
    }

    return {
      sid: documentSid,
      rowVersion,
    };
  } catch (error) {
    if (error instanceof PrismApiError) {
      logPrismError("Prism document shell creation error", error);
      throw error;
    }

    const prismError = getSafeErrorMessage(
      error,
      "Unable to create Prism document shell",
    );
    logPrismError("Prism document shell creation error", prismError);
    throw prismError;
  }
}

export async function applyLoyaltyPointsToDocument({
  documentSid,
  points,
}: {
  documentSid: string;
  points: number;
}): Promise<PrismDocumentReference> {
  try {
    if (!documentSid) {
      throw new PrismApiError("Prism document SID is required.");
    }

    if (!Number.isFinite(points) || points <= 0) {
      throw new PrismApiError("Redeem points must be greater than zero.");
    }

    const data = await postRpcMethod("LtyApplyTotalBaseRedeemProgram", {
      DocumentSid: documentSid,
      points,
    });

    return {
      sid: documentSid,
      rowVersion: extractRowVersion(data),
    };
  } catch (error) {
    if (error instanceof PrismApiError) {
      logPrismError("Prism apply loyalty points error", error);
      throw error;
    }

    const prismError = getSafeErrorMessage(
      error,
      "Unable to apply Prism loyalty points",
    );
    logPrismError("Prism apply loyalty points error", prismError);
    throw prismError;
  }
}

export async function finalizeLoyaltyDocument({
  documentSid,
  rowVersion,
}: {
  documentSid: string;
  rowVersion: number;
}): Promise<unknown> {
  try {
    if (!documentSid) {
      throw new PrismApiError("Prism document SID is required.");
    }

    if (!Number.isFinite(rowVersion)) {
      throw new PrismApiError("Prism document row version is required.");
    }

    console.info("Prism finalize loyalty document request", {
      documentSid,
      rowVersion,
      filter: `row_version,eq,${rowVersion}`,
    });

    const response = await createPrismClient().put(
      `/v1/rest/document/${documentSid}`,
      [
        {
          status: 4,
          local_date: new Date().toISOString().slice(0, 19),
        },
      ],
      {
        headers: await getAuthHeaders(),
        params: {
          filter: `row_version,eq,${rowVersion}`,
        },
      },
    );

    return response.data;
  } catch (error) {
    if (error instanceof PrismApiError) {
      logPrismError("Prism finalize loyalty document error", error);
      throw error;
    }

    const prismError = getSafeErrorMessage(
      error,
      "Unable to finalize Prism loyalty document",
    );
    logPrismError("Prism finalize loyalty document error", prismError);
    throw prismError;
  }
}

export async function createDocument(
  payload: PrismDocumentPayload,
  retryOnPrecondition = true,
): Promise<unknown> {
  try {
    const response = await createPrismClient().post("/v1/rest/document", payload, {
      headers: await getAuthHeaders(),
    });

    return response.data;
  } catch (error) {
    if (retryOnPrecondition && isPrismStatus(error, 412)) {
      cachedAuthSession = undefined;
      return createDocument(payload, false);
    }

    if (error instanceof PrismApiError) {
      logPrismError("Prism document creation error", error);
      throw error;
    }

    const prismError = getSafeErrorMessage(error, "Unable to create Prism document");
    logPrismError("Prism document creation error", prismError);
    console.error("Prism document creation response", {
      status: prismError.status,
      data: getSafePrismResponseData(error),
    });
    throw prismError;
  }
}
