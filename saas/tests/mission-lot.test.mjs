import assert from "node:assert/strict";
import { createHash, createHmac } from "node:crypto";
import test from "node:test";
import worker from "../worker/index.mjs";

test("adding a lot preserves existing document metadata and adds changed bytes separately", async () => {
  const tenant = "00000000-0000-4000-a000-000000000001";
  const mission = "00000000-0000-4000-a000-000000000002";
  const filename = "customer-evidence.md";
  const digest = text => createHash("sha256").update(text).digest("hex");
  const original = {
    id: "lot-1", tenant_id: tenant, mission_id: mission, document_scope: "MISSION",
    document_type: "SECURITY", original_name: filename, sha256: digest("Previously reviewed"),
    updated_at: "2026-12-09T12:00:00Z"
  };
  const rows = [{ ...original }];
  const writes = [];
  const blobs = new Map();
  const env = {
    DIAM_ADMIN_EMAIL: "owner@example.invalid", DIAM_ADMIN_PASSWORD: "fixture-password",
    DIAM_SESSION_SECRET: "fixture-secret", SUPABASE_URL: "https://db.invalid",
    SUPABASE_SERVICE_ROLE_KEY: "fixture-only", SAE_ENABLED: "false"
  };
  const payload = Buffer.from(JSON.stringify({
    email: env.DIAM_ADMIN_EMAIL, exp: Math.floor(Date.now() / 1000) + 300
  })).toString("base64url");
  const cookie = `diam_session=${payload}.${createHmac("sha256", env.DIAM_SESSION_SECRET).update(payload).digest("hex")}`;
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (input, options = {}) => {
    const url = new URL(input);
    const method = options.method || "GET";
    const table = url.pathname.split("/").at(-1);
    if (method !== "GET" && table !== "diam_tenants") writes.push([method, table]);
    if (url.pathname.includes("/storage/")) {
      if (method === "GET") return new Response(blobs.get(url.pathname));
      assert.equal(options.headers["x-upsert"], "false");
      if (blobs.has(url.pathname)) return new Response("already stored", { status: 409 });
      blobs.set(url.pathname, options.body);
      return Response.json({});
    }
    if (table === "diam_tenants") return Response.json([{ id: tenant }]);
    if (table === "diam_missions") return Response.json([{ id: mission }]);
    if (table === "diam_documents") {
      if (method === "GET") {
        assert.equal(url.searchParams.get("tenant_id"), `eq.${tenant}`);
        assert.equal(url.searchParams.get("mission_id"), `eq.${mission}`);
        return Response.json(rows.filter(row => `eq.${row.sha256}` === url.searchParams.get("sha256")));
      }
      if (method === "POST") {
        const record = { id: "lot-2", ...JSON.parse(options.body) };
        if (rows.some(row => row.sha256 === record.sha256)) return Response.json([]);
        rows.push(record);
        return Response.json([record]);
      }
      assert.equal(url.searchParams.get("id"), "eq.lot-2");
      return Response.json([rows[1]]);
    }
    return Response.json([]);
  };

  const upload = (text, includeCookie = true) => {
    const form = new FormData();
    form.set("mission_id", mission);
    form.set("document_type", "OTHER");
    form.set("preserve_existing", "true");
    form.set("file", new File([text], filename));
    return worker.fetch(new Request("https://diam.test/api/documents", {
      method: "POST", headers: includeCookie ? { cookie } : {}, body: form
    }), env);
  };

  try {
    assert.equal((await upload("Previously reviewed", false)).status, 401);
    const duplicate = await upload("Previously reviewed");
    assert.equal(duplicate.status, 200);
    assert.equal((await duplicate.json()).duplicate, true);
    assert.deepEqual(writes, []);
    assert.deepEqual(rows[0], original);

    const [first, second] = await Promise.all([upload("New trace"), upload("New trace")]);
    assert.deepEqual([first.status, second.status].sort(), [200, 201]);
    assert.equal(rows.length, 2);
    assert.equal(blobs.size, 1);
    assert.equal(rows[1].original_name, filename);
    assert.equal(rows[1].sha256, digest("New trace"));
    assert.deepEqual(rows[0], original);
    assert.ok(writes.every(([, table]) => table === "diam_documents" ||
      table === "diam_archive_events" || table === digest("New trace")));
  } finally {
    globalThis.fetch = originalFetch;
  }
});
