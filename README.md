# Editorial Feed Syncer (v24)

Standalone Cloudflare Worker (`editorial-feed-syncer`) syncing UK Parliament, DESNZ, OPRED, Scottish Parliament, and Energy Voice (`ev_articles`) into shared D1 (`DB`).

## What Changed in v24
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
