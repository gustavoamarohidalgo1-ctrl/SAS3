export const SHELL_PATHS = ["/", "/manifest.webmanifest", "/icon.svg"];

export function cacheNameForRelease(releaseId) {
  const normalized =
    typeof releaseId === "string" &&
      /^[a-z0-9][a-z0-9._-]{2,79}$/iu.test(releaseId)
      ? releaseId.toLowerCase()
      : "unversioned";
  return `cobraclaro-shell-${normalized}`;
}

export function cacheStrategyFor(
  { method, mode, url },
  applicationOrigin,
) {
  if (method !== "GET") return "bypass";
  const requestUrl = new URL(url);
  if (requestUrl.origin !== applicationOrigin) return "bypass";
  if (mode === "navigate") return "navigation";
  if (requestUrl.pathname.startsWith("/assets/")) return "immutable";
  if (SHELL_PATHS.includes(requestUrl.pathname)) return "revalidate";
  return "bypass";
}
