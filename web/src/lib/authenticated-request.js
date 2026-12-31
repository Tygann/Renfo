async function parseJsonResponse(response, { strict = false, allowEmpty = false } = {}) {
  const responseText = await response.text();
  if (strict && !responseText.trim()) {
    if (allowEmpty || response.status === 204 || response.status === 205)
      return { parsed: null, responseText };
    throw new Error("The server returned an empty response. Please try again.");
  }
  let parsed = null;
  try {
    parsed = responseText ? JSON.parse(responseText) : null;
  } catch (cause) {
    if (strict)
      throw new Error("The server returned an invalid response. Please try again.", {
        cause,
      });
  }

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
    allowEmpty = false,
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
    error.code = typeof parsed?.error === "string" ? parsed.error : undefined;
    throw error;
  }

  if (responseType === "blob") {
    return response.blob();
  }

  const { parsed } = await parseJsonResponse(response, { strict: true, allowEmpty });
  return parsed;
}

async function requestAuthenticatedJson(options) {
  return requestAuthenticated({
    ...options,
    responseType: "json",
  });
}

export { requestAuthenticated, requestAuthenticatedJson };
