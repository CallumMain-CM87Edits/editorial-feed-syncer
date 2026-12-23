# Editorial Feed Syncer (v1)

Standalone Cloudflare Worker (`editorial-feed-syncer`) syncing UK Parliament, DESNZ, OPRED, Scottish Parliament, and Energy Voice (`ev_articles`) into shared D1 (`DB`).

## What Changed in v1
- **Real Energy Voice categories:** Maps `yoast_head_json.articleSection` (skipping generic `All News`) and detects `Podcast` episodes instead of collapsing them into `Policy & Regulation`.
- **Author storage:** Persists `author_name` on `ev_articles` and refreshes `category`, `thumbnail_url`, and `author_name` on `ON CONFLICT(url)`.
- **URL hardening:** Validates external article and thumbnail URLs before binding to D1.

## D1 Schema Note
If `ev_articles` does not yet have `author_name`, run once in D1 Console:

```sql
ALTER TABLE ev_articles ADD COLUMN author_name TEXT;
```

## Security Reminder
Protect `/sync`, `/backfill-dec1`, and `/backfill-ev` with Cloudflare Access or a shared header check before exposing them broadly.

## 2026-12-23 — Scheduled 403 diagnostic (V1, not V2)

**Evidence:** Native Cloudflare scheduled /30-minute invocation reached Energy Voice
and got HTTP 403; the same trace contained a separate ESNZ publications
"operation was aborted" message. The ESNZ adapter uses a six-second abort timer
and catches its error, returning an empty array. The EV request did not get
as far as article upserts. The successful manual probe requested three records;
the normal scheduled job requests 30 without a date filter. Same request
implementation and headers, different workload and execution context. A 403
alone cannot distinguish origin permissions, WAF, or bot protection.

### Safe comparison on your existing Worker

This ZIP preserves the original wrangler configuration, D1 binding, static assets
and GitHub workflow. It is a **diagnostic package, not a production security or
scheduling migration**. Do not deploy a duplicate Worker using those settings.
Retain your existing Access controls, use the diagnostic branch, and manually
import the full ZIP or replace only src/index.js if testing in place.

1. Deploy the updated code. Under Worker Settings > Variables and Secrets, set
   the ordinary text variable `EV_AUTOMATED_SYNC_PAUSED` to `1`. This stops EV
   requests by the full automated sync path (including the GitHub /sync call),
   but does not stop other feeds or remove archived EV rows. Manual protected
   /backfill-ev remains available; do not use it to bypass denial.
   Pause the optional GitHub scheduled workflow/HEAD checks for the comparison
   so they do not make additional upstream requests. Do not add a Cron trigger.
2. If the publisher's policy permits a controlled diagnostic request, select
   ONE upcoming regular half-hour slot using the ordinary text variable
   `EV_CRON_PROBE_AT` (UTC, exactly YYYY-MM-DDTHH:00:00Z or
   YYYY-MM-DDTHH:30:00Z). Choose a future slot with sufficient time for deployment;
   avoid the separate 02:00 UTC Scotland trigger. Update the Worker variables
   and deploy before the selected slot. Only the existing */30 trigger whose
   scheduledTime falls within this half-hour is selected; the independent
   Scotland trigger is not changed. The selected regular slot skips other
   ingestion for that invocation, then the next normal slot resumes other
   feeds. The window expires automatically; repeated delivery of the same
   scheduled event is not prevented by a durable lock.
3. If authorised, compare with one protected manual GET:
   `/backfill-ev/probe?profile=sync` (no date filter).
   Verify `probeVersion: ev-rest-cron-probe-2026-12-23`. Both request the exact
   same URL, headers, three records and eight-second timeout, without D1 or
   other feeds. Do not keep repeating a denied test.
4. In Worker Observability > Logs, find "[syncer-v1] EV scheduled read-only probe".
   Share only the diagnostic object: HTTP status, cfMitigated, cfRay,
   cfCacheStatus, server, content type/length, upstream URL, duration and counts.
   The code does not log article samples, response bodies or credentials.
   Remove the probe-slot variable afterward. Keep the automated EV pause until
   access is authorised and scheduled incremental operation is verified.
5. A scheduled 403 with cfMitigated challenge identifies a Cloudflare challenge.
   Other 403s remain source/access-denial evidence; CF-Ray alone does not prove
   WAF. Stop and raise with the publisher, supplying Ray ID/timestamp.
   If 200, it establishes that small scheduled requests can work; only with
   permission, move to a staged bounded incremental sync and measure quotas.
   Do not suddenly increase page size or resume bulk requests.

No additional service, paid plan, secret, DB migration or new Cron trigger.
Improved normal failure logging includes the same safe response diagnostics.
The pause does not overwrite the last published archive or last good sync state;
Hub freshness UI must still be checked (V2 requirement). No fix to existing
per-row writes, ESNZ timeout or other adapters in this diagnostic.

Offline verification: node --check src/index.js; node --test tests/ev-api.test.mjs
(23 passing synthetic/mocked tests, including exact manual/Cron request match,
scheduled 403 with no fallback/D1, expiry and pause, normal 30-post request).
No live deployment, source requests or D1 writes were made by this test suite.
Rollback: restore yesterday's index.js and remove the diagnostic variables;
keep EV automation paused by an agreed safe method if access still denied.

## 2026-12-22 — V1 diagnostic patch (not the V2 rebuild)

This patch is based on the supplied `editorial-feed-syncer-main (1).zip`. The original
syncer **already** retrieves `https://www.energyvoice.com/wp-json/wp/v2/posts` and
stores article metadata in `ev_articles`. The existing normal run requests the
latest 30 records, uses publication-date filtering for manual backfills, and
writes by URL. Previously a WordPress 403/429 triggered Atom then RSS and could
obscure the original failure. The existing GitHub Actions workflow also sends
separate header checks to Energy Voice and invokes `/sync`.

### Manual deployment / safety

1. Preserve the original file and create a V1 diagnostic branch; do not merge to main
   until the test is complete. Replace only `src/index.js` for the minimal update.
   The full ZIP includes the same source, documentation and offline tests.
2. Verify the Cloudflare Access policy covers `/backfill-ev/probe` and the existing
   `/backfill-ev` and sync routes. Do not expose these Worker endpoints publicly.
   No new service or subscription, npm dependency, database or schema migration is
   needed for this patch. The existing `author_name` prerequisite still applies
   for actual writes, not for the probe.
3. If possible deploy a preview Worker with no scheduled triggers and a disposable
   D1 binding. **The provided wrangler.jsonc still points at your existing D1 and
   retains its schedules.** Deploying it unchanged is not an isolated preview.
   If using your existing Worker, its existing scheduled jobs still write to D1.
   Avoid extra automated HEAD probes / duplicate cron runs while investigating.
4. Confirm the updated code was deployed, then visit the following URL while
   authenticated (substitute your preview hostname if applicable):

   ```text
   https://editorial-feed-syncer.callun-main.workers.dev/backfill-ev/probe
   ```

   The response should contain the current build marker `probeVersion: "ev-rest-cron-probe-2026-12-23"`,
   `dryRun: true`, `d1Writes: 0`, `fallbackAttempted: false`, and either
   `ok: true` with `upstreamStatus: 200` and accepted article count, or an explicit
   upstream status/error. The test runs one GET, max three requested posts;
   neither it nor its failure path reads/writes D1 or accesses other feeds.
   A 2xx/empty response proves reachability, not article availability.
   If the version marker is missing, stop: do not run a writing endpoint.
5. If the light probe passes, test the richer payload that the normal import uses:

   ```text
   /backfill-ev/probe?profile=sync
   ```

   To check whether modification filtering works:

   ```text
   /backfill-ev/probe?profile=sync&modifiedAfter=2026-12-22T14%3A00%3A00Z
   ```

   Set `modifiedAfter` to a relevant UTC ISO timestamp for future tests.
   The probe always requests three posts. It returns only safe published
   article metadata (IDs, headlines, links, publication and modification dates).
   It does not include complete articles or raw error HTML.

   An alias, `/backfill-ev?dryRun=1`, is available **only on this updated build**.
   Do not use that alias until you have confirmed the version; the old V1
   did not recognise `dryRun` and would attempt a real backfill.

6. Only after both probes pass, if approved to write to the target D1, try one
   deliberately small import (the following **writes** article metadata and
   sync state, using the existing schema):

   ```text
   /backfill-ev?page=1&perPage=3&after=2026-12-22
   ```

   Alternatively use `modifiedAfter=2026-12-22T14%3A00%3A00Z` instead of
   `after` for a one-page modification query. Paginate manually only if needed
   and permitted. This does not automatically drain all pages or advance a
   persistent modification cursor. Dates are UTC. Verify existing author,
   category and thumbnail metadata and inspect the D1 rows after the write.
   Avoid full-archive backfills on production.

### What changed in index.js

- Added one-request read-only REST probe (light vs sync profile) with build marker.
- The same bounded WP request implementation is used by normal imports: 8-second
  timeout, 2 MiB response cap, JSON validation, no redirects, no cached
  credentials, honest identifying User-Agent (no browser impersonation).
- Response diagnostics expose the upstream HTTP status, content type, challenge
  indicator if supplied, Retry-After, page count, elapsed time and returned count.
- Stop on 401/403/429 or challenge; never switch to another endpoint to work
  around these controls. Existing Atom/RSS fallback remains only for a genuinely
  missing normal REST endpoint (404/410; no historical/modified backfills).
  RSS is tried only if the Atom endpoint is missing. A malformed response is not
  treated as successful.
- Explicitly require published records, valid WordPress ID, official HTTPS
  article URL and a valid UTC publication date; no made-up publication date.
- Add optional manual modification filter and page-count reporting. Update
  existing headline, publication date and nonempty excerpt on URL conflict;
  preserve existing richer metadata when new values are absent. Keep the
  legacy `published_at` fallback only for a missing column error.
- No full article text, WXR exports, drafts/scheduled posts, credentials, external
  search provider, persistent WP ID or new database column in this diagnostic.
  V2 still needs durable modification watermarks, bounded pagination, URL/ID
  reconciliation, removals/unpublishing handling, secure sanitised XML import
  and a shared schema migration. Existing scheduled sync remains latest-page
  based. Do not claim the archive is complete or current from just this test.

### Interpret results

| Probe outcome | Meaning / action |
| --- | --- |
| HTTP 200, ok true, accepted > 0 | This Worker could retrieve published posts in this profile at the time of the test. |
| Light works; sync profile fails | Investigate the richer response/fields and upstream status; report to site owner. Do not evade a denial. |
| upstreamStatus 401/403 or cfMitigated challenge | Worker access not authorised or blocked; stop EV automated retrieval and contact the site owner. |
| upstreamStatus 429 | Rate limited; stop repeated tests, respect Retry-After and review schedule with owner. |
| HTML/non-JSON/redirect/invalid payload | No valid article JSON; investigate legitimate endpoint configuration with owner. |
| Access sign-in page or missing probeVersion | Verify Worker Access policy and deployment first. |
| Network/timeout | Record the result; no assumption that the WAF is responsible. |

The existing GitHub workflow and Wrangler settings are unchanged because
this is a manually deployed index.js diagnostic, not a scheduling/configuration
migration. The old GitHub head checks use a browser-style user agent and
duplicate checks on a half-hour schedule; pause them for the test if feasible,
and retire them under the V2 engineering brief. Keep other feed sources intact.

### Local verification

```sh
node --check src/index.js
node --test tests/ev-api.test.mjs
```

19 tests passed with Node.js 24. They use synthetic metadata, mocked fetch and
mock D1; no live Worker deployment or real D1 write was performed. The actual
Cloudflare outbound test remains the acceptance gate. Roll back by restoring
the original `src/index.js`. A rollback does not undo a previously authorised
real data import; the read-only probe requires no data rollback.
