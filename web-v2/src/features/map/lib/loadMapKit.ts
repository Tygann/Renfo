const MAPKIT_SCRIPT_SELECTOR = "script[data-renfo-mapkit-script='true']";
const MAPKIT_SCRIPT_SRC = "https://cdn.apple-mapkit.com/mk/5.x.x/mapkit.js";

let initializedToken: string | null = null;
let mapkitScriptPromise: Promise<void> | null = null;

function initializeMapKit(token: string): typeof mapkit {
  if (!window.mapkit) {
    throw new Error("Apple MapKit JS is not available on window.");
  }

  if (initializedToken === token) {
    return window.mapkit;
  }

  if (initializedToken && initializedToken !== token) {
    throw new Error(
      "Apple MapKit JS was already initialized with a different token. Reload the page after changing VITE_APPLE_MAPKIT_TOKEN.",
    );
  }

  window.mapkit.init({
    authorizationCallback(done) {
      done(token);
    },
  });

  initializedToken = token;

  return window.mapkit;
}

function waitForScript(script: HTMLScriptElement) {
  if (script.dataset.renfoMapkitLoaded === "true") {
    return Promise.resolve();
  }

  return new Promise<void>((resolve, reject) => {
    function handleLoad() {
      script.dataset.renfoMapkitLoaded = "true";
      cleanup();
      resolve();
    }

    function handleError() {
      cleanup();
      reject(new Error("Apple MapKit JS failed to load from the Apple CDN."));
    }

    function cleanup() {
      script.removeEventListener("load", handleLoad);
      script.removeEventListener("error", handleError);
    }

    script.addEventListener("load", handleLoad);
    script.addEventListener("error", handleError);
  });
}

function ensureMapKitScript(): Promise<void> {
  if (window.mapkit) {
    return Promise.resolve();
  }

  if (!mapkitScriptPromise) {
    const existingScript = document.querySelector<HTMLScriptElement>(
      MAPKIT_SCRIPT_SELECTOR,
    );

    if (existingScript) {
      mapkitScriptPromise = waitForScript(existingScript);
    } else {
      const script = document.createElement("script");
      script.async = true;
      script.crossOrigin = "anonymous";
      script.dataset.renfoMapkitScript = "true";
      script.src = MAPKIT_SCRIPT_SRC;

      mapkitScriptPromise = waitForScript(script);
      document.head.appendChild(script);
    }

    mapkitScriptPromise = mapkitScriptPromise.catch((error) => {
      mapkitScriptPromise = null;
      throw error;
    });
  }

  return mapkitScriptPromise;
}

export async function loadMapKit(token: string): Promise<typeof mapkit> {
  const normalizedToken = token.trim();

  if (!normalizedToken) {
    throw new Error(
      "Missing VITE_APPLE_MAPKIT_TOKEN. Add an Apple MapKit JS token to the web-v2 environment.",
    );
  }

  if (typeof window === "undefined") {
    throw new Error("Apple MapKit JS requires a browser environment.");
  }

  await ensureMapKitScript();

  return initializeMapKit(normalizedToken);
}
