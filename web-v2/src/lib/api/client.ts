import { appEnv } from "@/app/config/env";

interface ApiErrorPayload {
  error?: string;
  message?: string;
}

export class ApiRequestError extends Error {
  status: number;
  code: string;
  payload: ApiErrorPayload | null;

  constructor(
    status: number,
    code: string,
    message: string,
    payload: ApiErrorPayload | null,
  ) {
    super(message);
    this.name = "ApiRequestError";
    this.status = status;
    this.code = code;
    this.payload = payload;
  }
}

function buildApiUrl(pathname: string) {
  const normalizedPathname = pathname.startsWith("/") ? pathname : `/${pathname}`;
  return `${appEnv.apiBaseUrl}${normalizedPathname}`;
}

export async function apiFetch(pathname: string, init?: RequestInit) {
  const response = await fetch(buildApiUrl(pathname), {
    headers: {
      Accept: "application/json",
      ...init?.headers,
    },
    ...init,
  });

  if (response.ok) {
    return response;
  }

  let payload: ApiErrorPayload | null = null;
  try {
    payload = (await response.json()) as ApiErrorPayload;
  } catch {
    payload = null;
  }

  throw new ApiRequestError(
    response.status,
    String(payload?.error ?? "request_failed"),
    String(payload?.message ?? `Request failed with status ${response.status}.`),
    payload,
  );
}
