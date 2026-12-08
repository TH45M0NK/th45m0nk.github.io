// portal.js
// only for the local portal (http://127.0.0.1:9981) on the exhibition computer. the website never uses it.
// TouchDesigner serves the portal. when TouchDesigner is closed nobody answers there, so this service worker
// shows the same page from the website instead.
const SITE = "https://th45m0nk.github.io";
const PAGE = "/projects/iat-806/final-project-exhibition/index.html";

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));
self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== self.location.origin) return;
  e.respondWith(
    fetch(e.request).catch(async () => {
      if (url.pathname === "/") return Response.redirect(PAGE);
      const answer = await fetch(SITE + url.pathname + url.search, { cache: "no-cache" });
      return new Response(answer.body, { status: answer.status, headers: { "Content-Type": answer.headers.get("Content-Type") || "text/plain" } });
    })
  );
});
