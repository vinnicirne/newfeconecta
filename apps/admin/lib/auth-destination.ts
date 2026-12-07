const publicPages = new Set(["/", "/login", "/register", "/terms", "/privacy", "/cookies", "/about", "/bible", "/bible/search", "/biblia", "/versiculo"]);

export function isPublicPage(path: string): boolean {
  return publicPages.has(path) || path.startsWith("/biblia/") || path.startsWith("/post/") || path.startsWith("/posts/") || path.startsWith("/guardian/");
}

export function safeAuthDestination(value: string | null): string {
  if (!value || !value.startsWith("/") || value.startsWith("//") || /[\\\u0000-\u001f]/.test(value)) return "/";
  const destination = new URL(value, "https://feconecta.invalid");
  if (destination.origin !== "https://feconecta.invalid" || destination.pathname.startsWith("//") || ["/login", "/register"].includes(destination.pathname)) return "/";
  return destination.pathname + destination.search + destination.hash;
}

export function authDestinationFromLocation(): string {
  return safeAuthDestination(new URLSearchParams(window.location.search).get("redirect"));
}

const oauthDestinationKey = "fc_google_return";

export function rememberGoogleDestination(destination = authDestinationFromLocation()): void {
  try {
    sessionStorage.setItem(oauthDestinationKey, safeAuthDestination(destination));
  } catch {
    // Auth can continue when the browser blocks storage.
  }
}

export function takeGoogleDestination(): string {
  try {
    const destination = sessionStorage.getItem(oauthDestinationKey);
    sessionStorage.removeItem(oauthDestinationKey);
    return safeAuthDestination(destination);
  } catch {
    return "/";
  }
}
