async function parseJsonResponse(response) {
  const responseText = await response.text();
  let parsed = null;
  try {
    parsed = responseText ? JSON.parse(responseText) : null;
  } catch (_) {}

  return { parsed, responseText };
}

async function requestAuthenticated(options) {
  const {
    getAccessToken,
    missingTokenMessage,
    url,
    method = "GET",
    body = undefined,
    errorMessage,
    responseType = "json",
    headers: extraHeaders = {},
    signal,
  } = options;

  const accessToken = await getAccessToken();
  if (!accessToken) {
    throw new Error(missingTokenMessage);
  }

  const headers = {
    ...extraHeaders,
    Authorization: `Bearer ${accessToken}`,
  };
  const isFormData = typeof FormData !== "undefined" && body instanceof FormData;
  if (body !== undefined && !isFormData) {
    headers["Content-Type"] = "application/json; charset=utf-8";
  }

  const response = await fetch(url, {
    method,
    headers,
    signal: signal ?? (method === "GET" ? AbortSignal.timeout(15000) : undefined),
    body: body === undefined ? undefined : isFormData ? body : JSON.stringify(body),
  });

  if (!response.ok) {
    const { parsed } = await parseJsonResponse(response);
    const error = new Error(
      String(parsed?.message ?? parsed?.error ?? `${errorMessage} ${response.status}.`),
    );
    error.status = response.status;
    throw error;
  }

  if (responseType === "blob") {
    return response.blob();
  }

  const { parsed } = await parseJsonResponse(response);
  return parsed;
}

async function requestAuthenticatedJson(options) {
  return requestAuthenticated({
    ...options,
    responseType: "json",
  });
}

export { requestAuthenticated, requestAuthenticatedJson };
