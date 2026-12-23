import test from "node:test";
import assert from "node:assert/strict";
import worker from "../src/index.js";

// Synthetic, non-production metadata only. All outbound requests and D1 are mocked.
const base = "https://syncer.example.test/backfill-ev";
const wp = {
  id: 1234, status: "publish", date_gmt: "2026-12-07T07:00:18",
  modified_gmt: "2026-12-22T14:29:56",
  link: "https://www.energyvoice.com/oilandgas/1234/synthetic-test/",
  title: { rendered: "Updated test title &amp; context" },
  excerpt: { rendered: "<p>Updated test excerpt</p>" },
  author_name: "Synthetic author",
  featured_image_url: "https://www.energyvoice.com/synthetic.jpg",
  yoast_head_json: { articleSection: ["All News", "North Sea"] },
};
const neverDb = Object.defineProperty({}, "DB", {
  get() { throw new Error("A dry run must never touch D1"); },
});
function stub(t, responder) {
  const calls = [];
  t.mock.method(globalThis, "fetch", async (url, options) => {
    calls.push({ url: String(url), options });
    return typeof responder === "function" ? responder(url, options) : responder;
  });
  return calls;
}
function json(body, status = 200, headers = {}) {
  return new Response(JSON.stringify(body), { status, headers: {
    "Content-Type": "application/json; charset=UTF-8", ...headers,
  } });
}
async function route(query, env = neverDb) {
  const response = await worker.fetch(new Request(base + query), env);
  return { status: response.status, body: await response.json() };
}
function fakeDb({ fail } = {}) {
  const statements = [];
  return {
    statements,
    env: { DB: { prepare(sql) {
      return { bind(...values) {
        return { async run() {
          statements.push({ sql, values });
          if (fail) fail(sql);
          return { meta: { changes: 1 } };
        } };
      } };
    } } },
  };
}

test("light probe: one exact lightweight GET; no D1 access; UTC dates", async t => {
  const calls = stub(t, json([wp], 200, { "X-WP-TotalPages": "54" }));
  const { status, body } = await route("?dryRun=1");
  assert.equal(status, 200);
  assert.equal(body.ok, true);
  assert.equal(body.dryRun, true);
  assert.equal(body.d1Writes, 0);
  assert.equal(body.fallbackAttempted, false);
  assert.equal(body.upstreamStatus, 200);
  assert.equal(body.totalPages, 54);
  assert.equal(body.sample[0].id, 1234);
  assert.equal(body.sample[0].publishedAt, "2026-12-07T07:00:18.000Z");
  assert.equal(body.sample[0].modifiedAt, "2026-12-22T14:29:56.000Z");
  assert.equal(body.sample[0].title, "Updated test title & context");
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, "https://www.energyvoice.com/wp-json/wp/v2/posts?per_page=3&_fields=id,date_gmt,modified_gmt,link,title,status");
  assert.equal(calls[0].options.redirect, "manual");
  assert.equal(calls[0].options.headers.Accept, "application/json");
  assert.doesNotMatch(calls[0].options.headers["User-Agent"], /Mozilla|Chrome/);
  assert.equal(calls[0].options.headers["Cache-Control"], undefined);
  assert.equal(body.sample[0].excerpt, undefined);
});

test("sync-profile probe uses production metadata fields and modified_after, not article body", async t => {
  const calls = stub(t, json([wp]));
  const { body } = await route("?dryRun=1&profile=sync&modifiedAfter=2026-12-22T14%3A00%3A00Z");
  assert.equal(body.ok, true);
  const params = new URL(calls[0].url).searchParams;
  assert.equal(params.get("per_page"), "3");
  assert.equal(params.get("status"), "publish");
  assert.equal(params.get("modified_after"), "2026-12-22T14:00:00Z");
  assert.equal(params.get("orderby"), "modified");
  assert.equal(params.get("after"), null);
  assert.ok(params.get("_fields").split(",").includes("excerpt"));
  assert.ok(!params.get("_fields").split(",").includes("content"));
  assert.equal(calls.length, 1);
});

for (const [label, response, expected] of [
  ["403", () => new Response("private error page", { status: 403, headers: { "Content-Type": "text/html" } }), "access_denied"],
  ["200 challenge", () => new Response("challenge", { status: 200, headers: { "Content-Type": "text/html", "cf-mitigated": "challenge" } }), "access_denied"],
  ["429", () => new Response("", { status: 429, headers: { "Retry-After": "120" } }), "rate_limited"],
  ["404", () => new Response("", { status: 404 }), "http_error"],
  ["redirect", () => new Response(null, { status: 302, headers: { Location: "https://example.test" } }), "http_error"],
  ["HTML", () => new Response("<html>Page not found</html>", { status: 200, headers: { "Content-Type": "text/html" } }), "unexpected_content_type"],
  ["malformed JSON", () => new Response("[", { headers: { "Content-Type": "application/json" } }), "invalid_json"],
  ["object, not array", () => json({ code: "error" }), "unexpected_response"],
  ["large", () => json([wp], 200, { "Content-Length": "2097153" }), "response_too_large"],
]) {
  test(`dry run rejects ${label}; does not retry, fallback or return raw body`, async t => {
    const calls = stub(t, response());
    const { status, body } = await route("?dryRun=1");
    assert.equal(status, 502);
    assert.equal(body.ok, false);
    assert.equal(body.errorCode, expected);
    assert.equal(body.d1Writes, 0);
    assert.equal(body.fallbackAttempted, false);
    assert.equal(calls.length, 1);
    assert.doesNotMatch(JSON.stringify(body), /private error page|<html>/);
    if (label === "429") assert.equal(body.retryAfter, "120");
  });
}
test("empty JSON list is a successful request, not a claim that articles were retrieved", async t => {
  stub(t, json([]));
  const { status, body } = await route("?dryRun=1");
  assert.equal(status, 200);
  assert.equal(body.returned, 0);
  assert.equal(body.accepted, 0);
  assert.deepEqual(body.sample, []);
});
test("non-published and foreign-host records are rejected and not described", async t => {
  const calls = stub(t, json([{ ...wp, status: "draft", title: { rendered: "DO NOT EXPOSE" } },
    { ...wp, link: "https://example.test/article" }]));
  const { status, body } = await route("?dryRun=1");
  assert.equal(status, 502);
  assert.equal(body.rejected, 2);
  assert.deepEqual(body.sample, []);
  assert.doesNotMatch(JSON.stringify(body), /DO NOT EXPOSE/);
  assert.equal(calls.length, 1);
});
test("invalid dryRun/profile/date values cannot accidentally write or fetch", async t => {
  const calls = stub(t, () => { throw Error("Unexpected request"); });
  for (const query of [
    "?dryRun=true", "?profile=sync", "?dryRun=1&profile=no",
    "?dryRun=1&modifiedAfter=not-a-date", "?dryRun=1&modifiedAfter=2026-02-31",
  ]) {
    const { status } = await route(query);
    assert.equal(status, 400);
  }
  assert.equal(calls.length, 0);
});
test("normal one-page import updates title/excerpt and preserves metadata/schema", async t => {
  const calls = stub(t, json([wp], 200, { "X-WP-TotalPages": "5" }));
  const { env, statements } = fakeDb();
  const { status, body } = await route("?perPage=3&modifiedAfter=2026-12-22", env);
  assert.equal(status, 200);
  assert.equal(body.sourceMode, "wp-rest");
  assert.equal(body.insertedOrUpdated, 1);
  assert.equal(body.totalPages, 5);
  assert.equal(calls.length, 1);
  const params = new URL(calls[0].url).searchParams;
  assert.equal(params.get("modified_after"), "2026-12-22T00:00:00Z");
  assert.equal(params.get("after"), null);
  assert.equal(statements.length, 2);
  assert.match(statements[0].sql, /title = excluded.title/);
  assert.match(statements[0].sql, /excerpt = COALESCE/);
  assert.equal(statements[0].values[1], "Updated test title & context");
  assert.equal(statements[0].values[3], "2026-12-07T07:00:18.000Z");
  assert.equal(statements[0].values[4], "Updated test excerpt");
  assert.equal(statements[0].values[5], "North Sea");
  assert.equal(statements[0].values[8], "Synthetic author");
});
test("normal import fails before any write if one post is invalid/unpublished", async t => {
  stub(t, json([wp, { ...wp, status: "future" }]));
  const { env, statements } = fakeDb();
  const { status, body } = await route("?perPage=3", env);
  assert.equal(status, 502);
  assert.equal(body.errorCode, "invalid_post");
  assert.equal(statements.length, 0);
});
test("normal import stops on 403 with diagnostic and no fallback or D1 write", async t => {
  const calls = stub(t, new Response("", { status: 403 }));
  const { env, statements } = fakeDb();
  const { status, body } = await route("?perPage=3", env);
  assert.equal(status, 502);
  assert.equal(body.errorCode, "access_denied");
  assert.equal(body.diagnostic.upstreamStatus, 403);
  assert.equal(calls.length, 1);
  assert.equal(statements.length, 0);
});
test("legacy D1 schema only retries missing published_at; unrelated failures do not retry", async t => {
  stub(t, () => json([wp]));
  const legacy = fakeDb({ fail(sql) {
    if (sql.includes("published_at")) throw new Error("D1_ERROR: table ev_articles has no column named published_at");
  } });
  const ok = await route("?perPage=3", legacy.env);
  assert.equal(ok.status, 200);
  assert.equal(legacy.statements.length, 3);
  const other = fakeDb({ fail() { throw new Error("D1 write quota exceeded"); } });
  const bad = await route("?perPage=3", other.env);
  assert.equal(bad.status, 502);
  assert.equal(other.statements.length, 1);
});

test("new dedicated probe path is read-only even without dryRun; reports build marker", async t => {
  const calls = stub(t, json([wp]));
  const result = await worker.fetch(new Request(base + "/probe"), neverDb);
  const body = await result.json();
  assert.equal(result.status, 200);
  assert.equal(body.probeVersion, "ev-rest-cron-probe-2026-12-23");
  assert.equal(body.d1Writes, 0);
  assert.equal(calls.length, 1);
  const invalid = await worker.fetch(new Request(base + "/probe", { method: "POST" }), neverDb);
  assert.equal(invalid.status, 405);
  assert.equal(calls.length, 1);
});

const testSlot = "2026-12-23T10:00:00Z";
async function scheduledRoute(t, response, { offsetMs = 0 } = {}) {
  const calls = stub(t, response);
  const logs = [];
  t.mock.method(console, "log", (...args) => logs.push(args));
  t.mock.method(console, "error", (...args) => logs.push(args));
  const env = Object.defineProperty({ EV_CRON_PROBE_AT: testSlot,
    EV_AUTOMATED_SYNC_PAUSED: "1" }, "DB", {
      get() { throw new Error("A scheduled dry run must not touch D1"); },
  });
  const pending = [];
  await worker.scheduled({ cron: "*/30 * * * *",
    scheduledTime: Date.parse(testSlot) + offsetMs }, env,
    { waitUntil(promise) { pending.push(promise); } });
  assert.equal(pending.length, 1);
  await Promise.all(pending);
  assert.equal(calls.length, 1);
  const params = new URL(calls[0].url).searchParams;
  assert.equal(params.get("per_page"), "3");
  assert.equal(params.get("status"), "publish");
  assert.equal(params.get("after"), null);
  assert.equal(params.get("modified_after"), null);
  assert.equal(logs.length, 1);
  const result = logs[0][1];
  assert.equal(result.otherFeedsSkipped, true);
  assert.equal(result.d1Writes, 0);
  assert.equal(result.fallbackAttempted, false);
  assert.equal(result.sample, undefined);
  assert.doesNotMatch(JSON.stringify(result), /Updated test title|private error page/);
  return { result, calls };
}

test("scheduled probe matches the HTTP sync profile exactly, even with delayed invocation", async t => {
  const result = await scheduledRoute(t, json([wp], 200, { "CF-Ray": "synthetic-ray",
    "CF-Cache-Status": "MISS" }), { offsetMs: 34_000 });
  assert.equal(result.result.ok, true);
  assert.equal(result.result.cfRay, "synthetic-ray");
  assert.equal(result.result.cfCacheStatus, "MISS");
  // Compare URL and actual request headers from the live manual route implementation.
  const scheduledCall = result.calls[0];
  const manualCalls = stub(t, json([wp]));
  await route("?dryRun=1&profile=sync");
  assert.equal(manualCalls.length, 1);
  assert.equal(scheduledCall.url, manualCalls[0].url);
  assert.deepEqual(scheduledCall.options.headers, manualCalls[0].options.headers);
  assert.equal(scheduledCall.options.redirect, manualCalls[0].options.redirect);
});

test("scheduled 403 logs upstream metadata, no D1, no fallback, no response body", async t => {
  const { result } = await scheduledRoute(t, new Response("private error page", {
    status: 403, headers: { "Content-Type": "text/html",
      "CF-Ray": "test-ray", "cf-mitigated": "challenge" },
  }));
  assert.equal(result.ok, false);
  assert.equal(result.errorCode, "access_denied");
  assert.equal(result.upstreamStatus, 403);
  assert.equal(result.cfRay, "test-ray");
  assert.equal(result.cfMitigated, "challenge");
});

function fullSyncDb() {
  const writes = [];
  return { writes, DB: {
    prepare(sql) {
      return {
        async first() { return { last_synced_at: new Date().toISOString().slice(0, 19).replace("T", " ") }; },
        bind(...values) {
          return { async run() { writes.push({ sql, values }); return { meta: { changes: 1 } }; } };
        },
      };
    },
    async batch() { return []; },
  } };
}
async function runScheduledEvent(worker, event, env) {
  const pending = [];
  await worker.scheduled(event, env, { waitUntil(promise) { pending.push(promise); } });
  await Promise.all(pending);
}

test("expired slot and automatic pause do not block other feeds or query EV", async t => {
  const calls = stub(t, () => new Response("", { status: 503 }));
  const { DB, writes } = fullSyncDb();
  await runScheduledEvent(worker, { cron: "*/30 * * * *",
    scheduledTime: Date.parse(testSlot) + 30 * 60 * 1000 },
    { DB, EV_CRON_PROBE_AT: testSlot, EV_AUTOMATED_SYNC_PAUSED: "1" });
  assert.ok(calls.some(call => call.url.includes("committees-api.parliament.uk")));
  assert.ok(!calls.some(call => call.url.includes("energyvoice.com")));
  assert.ok(!writes.some(row => row.sql.includes("ev_articles") || row.values.includes("ev_articles")));
});

test("normal cron still uses 30 posts and logs 403 diagnostics without fallback", async t => {
  const calls = stub(t, url => String(url).includes("energyvoice.com")
    ? new Response("private error page", { status: 403,
        headers: { "CF-Ray": "cron-ray", "Content-Type": "text/html" } })
    : new Response("", { status: 503 }));
  const logs = [];
  t.mock.method(console, "error", (...args) => logs.push(args));
  const { DB, writes } = fullSyncDb();
  await runScheduledEvent(worker, { cron: "*/30 * * * *",
    scheduledTime: Date.parse(testSlot) }, { DB });
  const evCalls = calls.filter(call => call.url.includes("energyvoice.com"));
  assert.equal(evCalls.length, 1);
  assert.equal(new URL(evCalls[0].url).searchParams.get("per_page"), "30");
  const log = logs.find(row => row[0].includes("ev_articles sync failed"));
  assert.equal(log[1].diagnostic.cfRay, "cron-ray");
  assert.equal(log[1].diagnostic.upstreamStatus, 403);
  assert.doesNotMatch(JSON.stringify(log), /private error page/);
  assert.ok(!writes.some(row => row.sql.includes("INSERT INTO ev_articles")));
});
