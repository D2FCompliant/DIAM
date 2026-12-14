import assert from "node:assert/strict";
import test from "node:test";
import gateway from "../gateway/public/_worker.js";

test("the branded host passes the original request and response through the DIAM binding", async () => {
  const request = new Request("https://diam.d2fcompliant.org/api/client-portal/upload?file=123", {
    method: "POST",
    headers: {
      Origin: "https://diam.d2fcompliant.org",
      Cookie: "diam_client_session=fixture",
      "Content-Type": "application/octet-stream",
    },
    body: new Uint8Array([0, 255, 42]),
  });
  const response = new Response(null, { status: 201 });
  response.headers.append("Set-Cookie", "diam_session=fixture; Secure; HttpOnly; Path=/");
  response.headers.append("Set-Cookie", "diam_csrf=fixture; Secure; Path=/");

  const result = await gateway.fetch(request, {
    DIAM: {
      async fetch(forwarded) {
        assert.equal(forwarded, request);
        assert.deepEqual(new Uint8Array(await forwarded.arrayBuffer()), new Uint8Array([0, 255, 42]));
        return response;
      },
    },
  });
  assert.equal(result, response);
  assert.equal(result.headers.getSetCookie().length, 2);
});

test("Pages visitors reach the branded hostname with their path and query", () => {
  const request = new Request("https://d2f-diam-gateway.pages.dev//partner.example/a?ref=d2f");
  const result = gateway.fetch(request, {});
  assert.equal(result.status, 302);
  assert.equal(result.headers.get("location"), "https://diam.d2fcompliant.org//partner.example/a?ref=d2f");
  assert.equal(result.headers.get("cache-control"), "no-store");
});

test("provider-host submissions and request hosts outside the branded origin are rejected", () => {
  const requests = [
    new Request("https://d2f-diam-gateway.pages.dev/api/login", { method: "POST", body: "fixture" }),
    new Request("https://preview.d2f-diam-gateway.pages.dev/"),
    new Request("http://diam.d2fcompliant.org/"),
    new Request("https://diam.d2fcompliant.org:8443/"),
  ];
  for (const request of requests) assert.equal(gateway.fetch(request, {}).status, 421);
});
