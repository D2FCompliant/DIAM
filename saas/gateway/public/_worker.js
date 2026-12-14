const PUBLIC_ORIGIN = "https://diam.d2fcompliant.org";
const PAGES_HOST = "d2f-diam-gateway.pages.dev";

export default {
  fetch(request, env) {
    const url = new URL(request.url);
    if (url.origin === PUBLIC_ORIGIN) return env.DIAM.fetch(request);

    if (url.hostname === PAGES_HOST && ["GET", "HEAD"].includes(request.method)) {
      url.protocol = "https:";
      url.host = new URL(PUBLIC_ORIGIN).host;
      return new Response(null, {
        status: 302,
        headers: { Location: url.href, "Cache-Control": "no-store" },
      });
    }

    return new Response("Misdirected request", { status: 421 });
  },
};
