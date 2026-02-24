import { env } from "../../../../infra/env.js";
import { TIMEOUTS_MS } from "../../../../config/reliability.js";

export type GelatoRecipient = {
  firstName: string;
  lastName: string;
  email: string;
  phone?: string | null;
  address1: string;
  address2?: string | null;
  city: string;
  postalCode: string;
  region?: string | null;
  countryCode: string;
};

export type GelatoItem = {
  itemReferenceId: string;
  productUid: string;
  quantity: number;
  files: Array<{ type: "print"; url: string }>;
  pageCount?: number;
};

export type GelatoOrderPayload = {
  orderReferenceId: string;
  customerReferenceId: string;
  items: GelatoItem[];
  shippingAddress: GelatoRecipient;
  currency?: string;
  locale?: string;
};

export type GelatoOrderResponse = {
  id: string;
  status?: string;
};

export class GelatoClientError extends Error {
  code: string;
  status?: number;
  constructor(code: string, message: string, status?: number) {
    super(message);
    this.code = code;
    this.status = status;
  }
}

type GelatoRequestOptions = {
  idempotencyKey?: string;
};

function isRetryable(err: unknown): boolean {
  if (err instanceof GelatoClientError) {
    return Boolean(err.status && err.status >= 500);
  }
  const message = String((err as any)?.message ?? "");
  return /timeout|timed out|network|fetch failed|aborted/i.test(message);
}

async function gelatoRequest<T>(
  method: string,
  path: string,
  body?: unknown,
  options?: GelatoRequestOptions
): Promise<T> {
  if (!env.GELATO_API_KEY) {
    throw new GelatoClientError("NO_API_KEY", "GELATO_API_KEY is not configured");
  }
  const base = env.GELATO_API_BASE_URL.replace(/\/$/, "");
  const requestTimeoutMs = Math.max(30000, Math.min(60000, TIMEOUTS_MS.print));
  const attempt = async () => {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), requestTimeoutMs);
    let res: Response;
    try {
      res = await fetch(`${base}${path}`, {
        method,
        headers: {
          Authorization: `Bearer ${env.GELATO_API_KEY}`,
          "Content-Type": "application/json",
          ...(options?.idempotencyKey
            ? {
                "X-Idempotency-Key": options.idempotencyKey,
                "Idempotency-Key": options.idempotencyKey
              }
            : {})
        },
        body: body ? JSON.stringify(body) : undefined,
        signal: controller.signal
      });
    } finally {
      clearTimeout(timeout);
    }
    if (!res.ok) {
      const text = await res.text();
      throw new GelatoClientError("HTTP_ERROR", text || res.statusText, res.status);
    }
    return (await res.json()) as T;
  };
  try {
    return await attempt();
  } catch (err) {
    if (isRetryable(err)) {
      return await attempt();
    }
    throw err;
  }
}

export async function quoteOrder(payload: GelatoOrderPayload) {
  return gelatoRequest<any>("POST", "/orders/v4/quote", payload);
}

export async function createOrder(
  payload: GelatoOrderPayload,
  options?: { idempotencyKey?: string }
): Promise<GelatoOrderResponse> {
  const idempotencyKey = options?.idempotencyKey ?? `odyssey:${payload.orderReferenceId}`;
  const res = await gelatoRequest<any>("POST", "/orders/v4/create", payload, { idempotencyKey });
  return { id: res?.id ?? res?.orderId ?? res?.order?.id ?? "unknown", status: res?.status };
}

export async function getOrder(orderId: string) {
  return gelatoRequest<any>("GET", `/orders/v4/${orderId}`);
}
