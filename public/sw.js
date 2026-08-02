import {
  cacheNameForRelease,
  cacheStrategyFor,
  SHELL_PATHS,
} from "./sw-cache-policy.js";

const CACHE_PREFIX = "cobraclaro-shell-";
const releaseId =
  new URL(self.location.href).searchParams.get("release") ?? "unversioned";
const CACHE = cacheNameForRelease(releaseId);

async function cacheValidResponse(request, response) {
  if (response.ok && response.type === "basic") {
    const cache = await caches.open(CACHE);
    await cache.put(request, response.clone());
  }
  return response;
}

async function immutableAsset(request) {
  const cached = await caches.match(request);
  if (cached) return cached;
  return cacheValidResponse(request, await fetch(request));
}

async function revalidate(request) {
  try {
    return await cacheValidResponse(request, await fetch(request));
  } catch {
    return (await caches.match(request)) ?? Response.error();
  }
}

async function navigate(request) {
  try {
    return await fetch(request);
  } catch {
    return (await caches.match("/")) ?? Response.error();
  }
}

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(SHELL_PATHS)));
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key.startsWith(CACHE_PREFIX) && key !== CACHE)
            .map((key) => caches.delete(key)),
        ),
      ),
  );
  self.clients.claim();
});

self.addEventListener("fetch", (event) => {
  const strategy = cacheStrategyFor(event.request, self.location.origin);
  if (strategy === "immutable") {
    event.respondWith(immutableAsset(event.request));
  } else if (strategy === "revalidate") {
    event.respondWith(revalidate(event.request));
  } else if (strategy === "navigation") {
    event.respondWith(navigate(event.request));
  }
});
