const SCOT_PARL_PAGES = [
  {
    url: "https://www.parliament.scot/chamber-and-committees/whats-on-and-watch-live/whats-on",
    label: "Scottish Parliament What's On",
    defaultCategory: "Parliamentary Business",
  },
  {
    url: "https://www.parliament.scot/chamber-and-committees/committees/current-and-previous-committees/session-7/economy-tourism-and-energy-committee/meetings",
    label: "ScotParl Economy, Tourism and Energy Committee",
    defaultCategory: "Economy & Energy",
  },
];

function decodeHtmlText(raw) {
  return (raw || "")
    .replace(/<!\[CDATA\[|\]\]>/g, "")
    .replace(/&#8217;|&#8216;|&#x2019;|&#x2018;/g, "'")
    .replace(/&#8220;|&#8221;|&#x201c;|&#x201d;|&#x201C;|&#x201D;/g, '"')
    .replace(/&#8211;|&#x2013;|&#x2014;|&ndash;|&mdash;/g, "—")
    .replace(/&#038;|&amp;/g, "&")
    .replace(/&nbsp;/g, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function getCommitteeNames(item) {
  if (Array.isArray(item?.committees) && item.committees.length > 0) {
    return item.committees
      .map((c) => c?.name)
      .filter(Boolean)
      .join(", ");
  }
  if (item?.committee?.name) return item.committee.name;
  return "";
}

function inferBroadUkCategory(text) {
  const hay = (text || "").toLowerCase();
  if (hay.includes("nuclear") || hay.includes("smr") || hay.includes("sizewell")) {
    return "Nuclear";
  }
  if (
    hay.includes("wind") ||
    hay.includes("offshore") ||
    hay.includes("scotwind") ||
    hay.includes("celtic sea") ||
    hay.includes("renewable") ||
    hay.includes("solar")
  ) {
    return "Offshore Wind & Renewables";
  }
  if (
    hay.includes("hydrogen") ||
    hay.includes("ccs") ||
    hay.includes("ccus") ||
    hay.includes("carbon") ||
    hay.includes("acorn") ||
    hay.includes("grangemouth") ||
    hay.includes("willow") ||
    hay.includes("heat")
  ) {
    return "Hydrogen & CCUS";
  }
  if (
    hay.includes("north sea") ||
    hay.includes("oil") ||
    hay.includes("gas") ||
    hay.includes("decommissioning") ||
    hay.includes("nsta") ||
    hay.includes("epl") ||
    hay.includes("levy")
  ) {
    return "Oil & Gas";
  }
  if (
    hay.includes("grid") ||
    hay.includes("neso") ||
    hay.includes("ofgem") ||
    hay.includes("transmission") ||
    hay.includes("interconnector") ||
    hay.includes("electricity") ||
    hay.includes("power")
  ) {
    return "Grid & Power";
  }
  return "UK Parliament (All)";
}

function extractScotParlItemsFromHtml(html, pageCfg, fallbackDateIso) {
  const items = [];
  const seenTitles = new Set();

  // Extract meeting headings and list items around dates/agenda topics
  const headingMatches = Array.from(
    html.matchAll(/<h[234][^>]*>([\s\S]*?)<\/h[234]>/gi)
  );
  const liMatches = Array.from(html.matchAll(/<li[^>]*>([\s\S]*?)<\/li>/gi));

  for (const m of headingMatches) {
    const clean = decodeHtmlText(m[1] || "");
    if (!clean || clean.length < 4 || clean.length > 220) continue;
    if (/cookie|privacy|javascript|menu|search|skip to/i.test(clean)) continue;

    // Look for a date like "15 December 2026" or "01 December"
    const dateMatch = clean.match(
      /(\b\d{1,2}\s+(?:January|February|March|April|May|June|July|August|September|October|November|December)(?:\s+\d{4})?\b)/i
    );
    let dateIso = fallbackDateIso;
    if (dateMatch) {
      const candidateStr = /\d{4}/.test(dateMatch[1])
        ? dateMatch[1]
        : `${dateMatch[1]} ${fallbackDateIso.slice(0, 4)}`;
      const parsed = new Date(candidateStr);
      if (!Number.isNaN(parsed.getTime())) {
        dateIso = parsed.toISOString().slice(0, 10);
      }
    }

    const key = `${dateIso}::${clean.toLowerCase()}`;
    if (seenTitles.has(key)) continue;
    seenTitles.add(key);

    items.push({
      id: `scot-scrape-${dateIso}-${items.length}`,
      title: `${pageCfg.label} — ${clean}`,
      source: "Scottish Parliament",
      region: "Scotland",
      parliament: "SCOT_PARL",
      category: pageCfg.defaultCategory,
      dateIso,
      timeLabel: "09:30 GMT",
      summary: `Scraped from ${pageCfg.url}`,
      url: pageCfg.url,
      liveStreamUrl: "https://www.scottishparliament.tv/",
      committeeOrBody: pageCfg.label,
      location: "Edinburgh, Scottish Parliament",
    });
  }

  for (const m of liMatches) {
    if (items.length >= 40) break;
    const clean = decodeHtmlText(m[1] || "");
    if (!clean || clean.length < 12 || clean.length > 240) continue;
    if (
      !/evidence|committee|session|debate|question|grangemouth|willow|energy|heat|renewables|rates|budget|bill|minister/i.test(
        clean
      )
    ) {
      continue;
    }

    const key = `${fallbackDateIso}::${clean.toLowerCase()}`;
    if (seenTitles.has(key)) continue;
    seenTitles.add(key);

    items.push({
      id: `scot-scrape-item-${fallbackDateIso}-${items.length}`,
      title: `${pageCfg.label}: ${clean}`,
      source: "Scottish Parliament",
      region: "Scotland",
      parliament: "SCOT_PARL",
      category: pageCfg.defaultCategory,
      dateIso: fallbackDateIso,
      timeLabel: "09:30 GMT",
      summary: `${clean} (Scraped from ${pageCfg.label})`,
      url: pageCfg.url,
      liveStreamUrl: "https://www.scottishparliament.tv/",
      committeeOrBody: pageCfg.label,
      location: "Edinburgh, Scottish Parliament",
    });
  }

  return items;
}

async function fetchAllBroadFeeds() {
  const radarItems = [];
  const reportItems = [];
  const todayIso = new Date().toISOString().slice(0, 10);

  // 1. ALL UK Parliament Events (broad intake: past 14 days through upcoming, take=100)
  const fromDate = new Date(Date.now() - 14 * 24 * 60 * 60 * 1000)
    .toISOString()
    .slice(0, 10);
  const eventsUrl = `https://committees-api.parliament.uk/api/Events?FromDate=${fromDate}&take=100`;

  try {
    const res = await fetch(eventsUrl, {
      headers: {
        Accept: "application/json",
        "User-Agent": "Mozilla/5.0 (compatible; EnergyEditorialHub/1.0)",
      },
    });
    console.log(`[syncer-v5] uk events status=${res.status} ok=${res.ok}`);

    if (res.ok) {
      const data = await res.json();
      const list = Array.isArray(data?.items) ? data.items : [];
      console.log(
        `[syncer-v5] uk events rawCount=${list.length} totalResults=${data?.totalResults ?? "?"}`
      );

      for (const ev of list) {
        if (!ev?.startDate) continue;
        const commName = getCommitteeNames(ev) || "UK Parliament Committee";
        const eventTitle = ev?.title || ev?.name || "Committee Session";
        const fullTitle = `${commName} — ${eventTitle}`;
        const locationText =
          typeof ev?.location === "string"
            ? ev.location
            : ev?.location?.name || "";
        const activityText = Array.isArray(ev?.activities)
          ? ev.activities.map((a) => a?.title || a?.description || "").join(" ")
          : "";
        const combined = `${fullTitle} ${locationText} ${activityText}`;

        const dateIso = String(ev.startDate).slice(0, 10);
        const timeLabel = String(ev.startDate).includes("T")
          ? `${String(ev.startDate).slice(11, 16)} GMT`
          : "00:00 GMT";

        radarItems.push({
          id: `uk-ev-${ev.id ?? `${dateIso}-${radarItems.length}`}`,
          title: fullTitle,
          source: "UK Parliament",
          region: "UK",
          parliament: "UK_PARL",
          category: inferBroadUkCategory(combined),
          dateIso,
          timeLabel,
          summary: [
            locationText ? `Location: ${locationText}` : null,
            activityText ? `Activities: ${activityText}` : null,
          ]
            .filter(Boolean)
            .join(" · ") || "UK Parliament committee event (broad intake).",
          url: ev?.id
            ? `https://committees.parliament.uk/event/${ev.id}/formal-meeting/`
            : "https://committees.parliament.uk",
          liveStreamUrl: "https://www.parliamentlive.tv/Commons",
          committeeOrBody: commName,
          location: locationText || "Westminster, London",
        });
      }
    }
  } catch (err) {
    console.error(
      `[syncer-v5] uk events error=${err instanceof Error ? err.message : String(err)}`
    );
  }

  // 2. ALL UK Parliament Publications (broad intake: take=100, unfiltered for review)
  const pubsUrl = "https://committees-api.parliament.uk/api/Publications?take=100";
  try {
    const pubRes = await fetch(pubsUrl, {
      headers: {
        Accept: "application/json",
        "User-Agent": "Mozilla/5.0 (compatible; EnergyEditorialHub/1.0)",
      },
    });
    console.log(`[syncer-v5] uk pubs status=${pubRes.status} ok=${pubRes.ok}`);

    if (pubRes.ok) {
      const pubData = await pubRes.json();
      const pubs = Array.isArray(pubData?.items) ? pubData.items : [];
      console.log(`[syncer-v5] uk pubs rawCount=${pubs.length}`);

      for (const pub of pubs) {
        const commName = getCommitteeNames(pub) || "UK Parliament Committee";
        const pubTitle = pub?.description || pub?.title || "Committee Publication";
        const pubType =
          pub?.publicationType?.name ||
          pub?.type?.name ||
          "Committee Publication";
        const businessTitle = Array.isArray(pub?.businesses)
          ? pub.businesses.map((b) => b?.title || "").join(" ")
          : "";
        const rawDate =
          pub?.publicationStartDate ||
          pub?.publishedDate ||
          pub?.createdDate ||
          todayIso;
        const publishedIso = String(rawDate).slice(0, 10);
        const pubUrl = pub?.id
          ? `https://committees.parliament.uk/publications/${pub.id}/documents/`
          : `https://committees.parliament.uk/publications/?SearchTerm=${encodeURIComponent(
              pubTitle.slice(0, 60)
            )}`;

        reportItems.push({
          id: `uk-pub-${pub.id ?? `${publishedIso}-${reportItems.length}`}`,
          title: `${commName}: ${pubTitle}`,
          source: "UK Parliament Committee",
          region: "UK",
          parliament: "UK_PARL",
          category: pubType,
          publishedIso,
          summary: `${pubType}${businessTitle ? ` — ${businessTitle}` : ""}.`,
          url: pubUrl,
          docType: pubType,
        });
      }
    }
  } catch (err) {
    console.error(
      `[syncer-v5] uk pubs error=${err instanceof Error ? err.message : String(err)}`
    );
  }

  // 3. Scottish Parliament scrape (runs every 24h around 02:00 UTC or when forced via /sync?forceScotScrape=1)
  for (const pageCfg of SCOT_PARL_PAGES) {
    try {
      const r = await fetch(pageCfg.url, {
        headers: {
          Accept: "text/html,application/xhtml+xml,*/*",
          "User-Agent": "Mozilla/5.0 (compatible; EnergyEditorialHub/1.0)",
        },
      });
      console.log(
        `[syncer-v5] scotparl scrape url=${pageCfg.url} status=${r.status} ok=${r.ok}`
      );
      if (r.ok) {
        const html = await r.text();
        const scraped = extractScotParlItemsFromHtml(html, pageCfg, todayIso);
        console.log(
          `[syncer-v5] scotparl extracted count=${scraped.length} from=${pageCfg.label}`
        );
        radarItems.push(...scraped);
      }
    } catch (err) {
      console.error(
        `[syncer-v5] scotparl scrape error=${err instanceof Error ? err.message : String(err)}`
      );
    }
  }

  console.log(
    `[syncer-v5] totals before dedup radar=${radarItems.length} reports=${reportItems.length}`
  );

  return { radarItems, reportItems };
}

async function shouldRunScotParlScrape(env, forceScrape) {
  if (forceScrape || !env?.DB) return true;
  try {
    const row = await env.DB.prepare(
      `SELECT last_synced_at FROM feed_sync_state WHERE feed_key = 'scot_parl_daily_scrape'`
    ).first();
    if (!row?.last_synced_at) return true;
    const lastMs = Date.parse(String(row.last_synced_at).replace(" ", "T") + "Z");
    if (Number.isNaN(lastMs)) return true;
    // Run at most once every 23 hours unless forced
    return Date.now() - lastMs >= 23 * 60 * 60 * 1000;
  } catch {
    return true;
  }
}

async function insertNewOnlyRadarEvents(db, events) {
  let insertedCount = 0;
  for (const ev of events.slice(0, 120)) {
    const res = await db
      .prepare(
        `INSERT INTO radar_events (
          id, title, source, region, parliament, category,
          date_iso, time_label, summary, url, live_stream_url,
          committee_or_body, location, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
        ON CONFLICT(id) DO NOTHING`
      )
      .bind(
        ev.id,
        ev.title,
        ev.source,
        ev.region || "UK",
        ev.parliament || "UK_PARL",
        ev.category || "UK Parliament (All)",
        ev.dateIso,
        ev.timeLabel,
        ev.summary,
        ev.url,
        ev.liveStreamUrl || null,
        ev.committeeOrBody || null,
        ev.location || null
      )
      .run();

    if (res?.meta?.changes && res.meta.changes > 0) {
      insertedCount += 1;
    }
  }
  return insertedCount;
}

async function insertNewOnlyPolicyReports(db, reports) {
  let insertedCount = 0;
  for (const rep of reports.slice(0, 120)) {
    const res = await db
      .prepare(
        `INSERT INTO policy_reports (
          id, title, source, region, parliament, category,
          published_iso, summary, url, doc_type, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
        ON CONFLICT(url) DO NOTHING`
      )
      .bind(
        rep.id,
        rep.title,
        rep.source,
        rep.region || "UK",
        rep.parliament || "UK_PARL",
        rep.category || "Committee Publication",
        rep.publishedIso,
        rep.summary,
        rep.url,
        rep.docType || "Committee Publication"
      )
      .run();

    if (res?.meta?.changes && res.meta.changes > 0) {
      insertedCount += 1;
    }
  }
  return insertedCount;
}

async function syncFeedsToD1(env, options = {}) {
  const runScotScrape = await shouldRunScotParlScrape(
    env,
    Boolean(options.forceScotScrape)
  );
  const { radarItems, reportItems } = await fetchAllBroadFeeds({
    includeScotParl: runScotScrape,
  });

  if (!env?.DB) {
    return {
      d1Connected: false,
      mode: "all-in-broad-review",
      scotParlScrapeRan: runScotScrape,
      radarFetched: radarItems.length,
      radarInsertedNew: 0,
      reportsFetched: reportItems.length,
      reportsInsertedNew: 0,
    };
  }

  const radarInsertedNew = await insertNewOnlyRadarEvents(env.DB, radarItems);
  const reportsInsertedNew = await insertNewOnlyPolicyReports(env.DB, reportItems);

  const syncSql = `
    INSERT INTO feed_sync_state (feed_key, last_synced_at, item_count, status)
    VALUES (?, datetime('now'), ?, ?)
    ON CONFLICT(feed_key) DO UPDATE SET
      last_synced_at = datetime('now'),
      item_count = excluded.item_count,
      status = excluded.status
  `;

  const stmts = [
    env.DB.prepare(syncSql).bind(
      "radar_events",
      radarInsertedNew,
      radarInsertedNew > 0 ? "ok" : "no-new-items"
    ),
    env.DB.prepare(syncSql).bind(
      "policy_reports",
      reportsInsertedNew,
      reportsInsertedNew > 0 ? "ok" : "no-new-items"
    ),
  ];

  if (runScotScrape) {
    stmts.push(
      env.DB.prepare(syncSql).bind(
        "scot_parl_daily_scrape",
        radarItems.filter((i) => i.parliament === "SCOT_PARL").length,
        "ok"
      )
    );
  }

  await env.DB.batch(stmts);

  console.log(
    `[syncer-v5] finished radarFetched=${radarItems.length} radarInsertedNew=${radarInsertedNew} reportsFetched=${reportItems.length} reportsInsertedNew=${reportsInsertedNew} scotScrape=${runScotScrape}`
  );

  return {
    d1Connected: true,
    mode: "all-in-broad-review",
    scotParlScrapeRan: runScotScrape,
    radarFetched: radarItems.length,
    radarInsertedNew,
    reportsFetched: reportItems.length,
    reportsInsertedNew,
  };
}

export default {
  async scheduled(controller, env, ctx) {
    const utcHour = new Date(controller.scheduledTime).getUTCHours();
    const isTwoAmScrapeWindow = utcHour === 2;
    console.log(
      `[syncer-v5] cron triggered cron=${controller.cron} utcHour=${utcHour} twoAmScrape=${isTwoAmScrapeWindow}`
    );
    ctx.waitUntil(syncFeedsToD1(env, { forceScotScrape: isTwoAmScrapeWindow }));
  },

  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === "/sync") {
      const forceScotScrape = url.searchParams.get("forceScotScrape") === "1";
      const result = await syncFeedsToD1(env, { forceScotScrape });
      return new Response(JSON.stringify(result, null, 2), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }
    return env.ASSETS ? env.ASSETS.fetch(request) : new Response("OK");
  },
};
