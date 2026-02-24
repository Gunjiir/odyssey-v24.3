const rawBaseUrl =
  process.env.NEXT_PUBLIC_API_BASE_URL ??
  process.env.NEXT_PUBLIC_ODYSSEY_BACKEND_URL ??
  "";
const apiBaseUrl = rawBaseUrl.endsWith("/") ? rawBaseUrl.slice(0, -1) : rawBaseUrl;

const withBaseUrl = (input: RequestInfo | URL) => {
  const isBrowser = typeof window !== "undefined";
  if (!isBrowser && typeof input === "string" && input.startsWith("/") && apiBaseUrl) {
    return `${apiBaseUrl}${input}`;
  }
  return input;
};

export const fetchJson = async <T>(input: RequestInfo | URL, init?: RequestInit): Promise<T> => {
  const res = await fetch(withBaseUrl(input), init);
  if (!res.ok) {
    const text = await res.text();
    throw new Error(text || `Request failed: ${res.status}`);
  }
  return (await res.json()) as T;
};

const apiFetch = fetchJson;

const ORDER_CREATE_DEDUPE_TTL_MS = 15000;
const START_SESSION_DEDUPE_TTL_MS = 3000;
const orderCreateInFlight = new Map<string, Promise<OrderResponse>>();
const recentOrderCreateResults = new Map<
  string,
  { value: OrderResponse; expiresAt: number }
>();
let startSessionInFlight: Promise<StartSessionResponse> | null = null;
let recentStartSessionResult:
  | { value: StartSessionResponse; expiresAt: number }
  | null = null;

export type StartSessionResponse = { sessionId: string; uploadToken?: string };
export type SummaryResponse = Record<string, unknown>;
export type OrderResponse = { orderNumber: string; status: string };
export type CheckoutResponse = { checkoutUrl: string };
export type ShippingAddress = {
  firstName: string;
  lastName: string;
  email: string;
  phone?: string;
  address1: string;
  address2?: string;
  city: string;
  postalCode: string;
  region?: string;
  countryCode: string;
};

export type CheckoutPayload = {
  productType: "EBOOK" | "WORKBOOK" | "PACK";
  print: { enabled: boolean; included: boolean };
  shippingAddress?: ShippingAddress;
  quantity?: number;
  locale?: string;
};
export type ConsentPayload = {
  termsAccepted: boolean;
  privacyAccepted: boolean;
  marketingOptIn: boolean;
  version?: string;
};
export type WorkbookPreviewResponse = {
  plan?: Record<string, unknown> | null;
  prompts?: unknown;
  images?: unknown;
};

export type UploadAssetResponse = { assetId: string; url?: string | null };

function buildOrderCreateDedupeKey(
  kind: "book" | "workbook",
  sessionId: string,
  parentOptions: Record<string, unknown>
): string {
  return `${kind}:${sessionId}:${JSON.stringify(parentOptions)}`;
}

function getRecentOrderCreateResult(key: string): OrderResponse | null {
  const hit = recentOrderCreateResults.get(key);
  if (!hit) return null;
  if (hit.expiresAt <= Date.now()) {
    recentOrderCreateResults.delete(key);
    return null;
  }
  return hit.value;
}

function setRecentOrderCreateResult(key: string, value: OrderResponse) {
  recentOrderCreateResults.set(key, {
    value,
    expiresAt: Date.now() + ORDER_CREATE_DEDUPE_TTL_MS
  });
}

function createOrderSingleFlight(
  key: string,
  requestFactory: () => Promise<OrderResponse>
): Promise<OrderResponse> {
  const recent = getRecentOrderCreateResult(key);
  if (recent) return Promise.resolve(recent);

  const inFlight = orderCreateInFlight.get(key);
  if (inFlight) return inFlight;

  const promise = (async () => {
    try {
      const result = await requestFactory();
      setRecentOrderCreateResult(key, result);
      return result;
    } finally {
      orderCreateInFlight.delete(key);
    }
  })();

  orderCreateInFlight.set(key, promise);
  return promise;
}

function startSessionSingleFlight(
  requestFactory: () => Promise<StartSessionResponse>
): Promise<StartSessionResponse> {
  if (recentStartSessionResult && recentStartSessionResult.expiresAt > Date.now()) {
    return Promise.resolve(recentStartSessionResult.value);
  }
  if (startSessionInFlight) return startSessionInFlight;

  const promise = (async () => {
    try {
      const result = await requestFactory();
      recentStartSessionResult = {
        value: result,
        expiresAt: Date.now() + START_SESSION_DEDUPE_TTL_MS
      };
      return result;
    } finally {
      startSessionInFlight = null;
    }
  })();

  startSessionInFlight = promise;
  return promise;
}

export const startSession = () =>
  startSessionSingleFlight(() =>
    apiFetch<StartSessionResponse>("/api/onboarding/start", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({})
    })
  );

export const sendConsent = (sessionId: string, consentVersion = "v1") =>
  apiFetch<{ ok: true; sessionId: string }>("/api/consent", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      schemaVersion: 1,
      sessionId,
      consented: true,
      consentVersion
    })
  });

export const sendOnboardingEvent = (
  sessionId: string,
  sceneId: string,
  eventType: string,
  payload: Record<string, unknown>
) =>
  apiFetch<{ ok: true }>(`/api/onboarding/${encodeURIComponent(sessionId)}/event`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      event_type: eventType,
      scene_id: sceneId,
      payload,
      schema_version: 1
    })
  });

export const getSessionSummary = (sessionId: string) =>
  apiFetch<SummaryResponse>(`/api/onboarding/${encodeURIComponent(sessionId)}/summary`);

export const createOrder = (sessionId: string, parentOptions: Record<string, unknown>) =>
  createOrderSingleFlight(buildOrderCreateDedupeKey("book", sessionId, parentOptions), () =>
    apiFetch<OrderResponse>("/api/orders", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        onboarding_session_id: sessionId,
        parent_options: parentOptions
      })
    })
  );

export const createWorkbookOrder = (sessionId: string, parentOptions: Record<string, unknown>) =>
  createOrderSingleFlight(buildOrderCreateDedupeKey("workbook", sessionId, parentOptions), () =>
    apiFetch<OrderResponse>("/api/workbook/create", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        sessionId,
        parent_options: parentOptions
      })
    })
  );

export const getOrder = (orderNumber: string) =>
  apiFetch<{
    status: string;
    links?: Record<string, unknown>;
    errorCode?: string | null;
    printStatus?: string;
    printSteps?: Array<{ key: string; label: string; status: string }>;
    printTrackingUrl?: string | null;
  }>(`/api/orders/${encodeURIComponent(orderNumber)}`);

export const getWorkbookPreview = (orderNumber: string) =>
  apiFetch<WorkbookPreviewResponse>(`/api/workbook/${encodeURIComponent(orderNumber)}/preview`);

export const createCheckout = (
  orderNumber: string,
  checkout?: CheckoutPayload,
  consent?: ConsentPayload
) =>
  apiFetch<CheckoutResponse>("/api/checkout", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(
      checkout ? { orderNumber, checkout, consent } : { orderNumber, consent }
    )
  });

export const markPaidDev = (orderNumber: string) =>
  apiFetch<{ ok: true }>("/api/dev/mark-paid", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ orderNumber })
  });

export const generateWorkbookImagesDev = (orderNumber: string) =>
  apiFetch<{ ok: true; status?: string }>(
    `/api/workbook/${encodeURIComponent(orderNumber)}/generate-images`,
    {
    method: "POST"
  }
  );

export const uploadAsset = async (
  sessionId: string,
  kind: "child_photo" | "parent_photo" | "comfort_object_photo" | "pet_photo",
  file: File,
  uploadToken?: string
) => {
  const formData = new FormData();
  formData.append("kind", kind);
  formData.append("sessionId", sessionId);
  if (uploadToken) formData.append("uploadToken", uploadToken);
  // Fastify multipart only exposes fields parsed before the file stream when using req.file().
  // Keep metadata first so backend validation can always read kind/sessionId/uploadToken.
  formData.append("file", file);
  const uploadPath = "/api/providers/storage/assets/upload";
  const uploadUrl =
    typeof uploadPath === "string" && uploadPath.startsWith("/") && apiBaseUrl
      ? `${apiBaseUrl}${uploadPath}`
      : uploadPath;
  const res = await fetch(uploadUrl, {
    method: "POST",
    body: formData
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(text || `Request failed: ${res.status}`);
  }
  return (await res.json()) as UploadAssetResponse;
};
