const ENERGY_KEYWORDS = [
  "energy",
  "grid",
  "wind",
  "offshore",
  "hydrogen",
  "carbon",
  "ccs",
  "ccus",
  "net zero",
  "decarbonisation",
  "decarbonization",
  "north sea",
  "ukcs",
  "oil",
  "gas",
  "nuclear",
  "interconnector",
  "heat network",
  "ofgem",
  "neso",
  "nsta",
  "desnz",
  "gb energy",
  "grangemouth",
  "celtic sea",
  "scotwind",
  "cfd",
  "floating wind",
  "decommissioning",
  "licensing",
  "transmission",
  "acorn",
];

function matchesEnergy(text) {
  const hay = (text || "").toLowerCase();
  return ENERGY_KEYWORDS.some((kw) => hay.includes(kw));
}

function decodeXml(raw) {
  return (raw || "")
    .replace(/<!\[CDATA\[|\]\]>/g, "")
    .replace(/&#8217;|&#8216;/g, "'")
    .replace(/&#8220;|&#8221;/g, '"')
    .replace(/&#038;|&amp;/g, "&")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function isPolicyPaper(title, summary, link) {
  const hay = `${title} ${summary} ${link}`.toLowerCase();
  const excluded =
    hay.includes("press release") ||
    hay.includes("news story") ||
    hay.includes("open consultation") ||
    hay.includes("closed consultation") ||
    hay.includes("transparency") ||
    hay.includes("freedom of information") ||
    hay.includes("official statistics") ||
    hay.includes("national statistics");

  if (excluded && !hay.includes("policy paper")) return false;
  return (
    hay.includes("policy paper") ||
    hay.includes("policy-paper") ||
    hay.includes("policy update") ||
    hay.includes("strategy") ||
    hay.includes("framework") ||
    hay.includes("action plan") ||
    hay.includes("roadmap") ||
    hay.includes("/government/publications/") ||
    hay.includes("policy")
  );
}

async function fetchLiveFeeds() {
  const radarItems = [];
  const reportItems = [];

  for (const apiUrl of [
    "https://committees-api.parliament.uk/api/Events?take=30",
    "https://committees-api.parliament.uk/api/CommitteeEvents?take=30",
  ]) {
    try {
      const res = await fetch(apiUrl, {
        headers: {
          Accept: "application/json",
          "User-Agent": "Mozilla/5.0 (compatible; EnergyEditorialHub/1.0)",
        },
      });
      if (!res.ok) continue;
      const data = await res.json();
      const list = Array.isArray(data?.items) ? data.items : [];
      for (const ev of list) {
        const commName = ev?.committee?.name || "UK Parliament Committee";
        const title = ev?.title
          ? `${commName} — ${ev.title}`
          : `${commName} — Committee Session`;
        if (!matchesEnergy(`${title} ${ev?.location || ""}`) || !ev?.startDate) {
          continue;
        }
        const dateIso = String(ev.startDate).slice(0, 10);
        const timeLabel = String(ev.startDate).includes("T")
          ? `${String(ev.startDate).slice(11, 16)} GMT`
          : "00:00 GMT";

        radarItems.push({
          id: `uk-ev-${ev.id ?? dateIso}-${radarItems.length}`,
          title,
          source: "UK Parliament",
          region: "UK",
          parliament: "UK_PARL",
          category: "Policy & Regulation",
          dateIso,
          timeLabel,
          summary: ev.location
            ? `Scheduled at ${ev.location}.`
            : "UK Parliament committee event.",
          url: "https://committees.parliament.uk",
          liveStreamUrl: "https://www.parliamentlive.tv/Commons",
          committeeOrBody: commName,
          location: ev.location || "Westminster, London",
        });
      }
    } catch {
      // Continue
    }
  }

  try {
    const desnzRes = await fetch(
      "https://www.gov.uk/government/organisations/department-for-energy-security-and-net-zero.atom",
      {
        headers: {
          Accept: "application/atom+xml, application/xml, text/xml, */*",
          "User-Agent": "Mozilla/5.0 (compatible; EnergyEditorialHub/1.0)",
        },
      }
    );
    if (desnzRes.ok) {
      const xml = await desnzRes.text();
      const entries = Array.from(xml.matchAll(/<entry>([\s\S]*?)<\/entry>/g)).slice(
        0,
        35
      );
      for (let i = 0; i < entries.length; i++) {
        const block = entries[i][1] || "";
        const title = decodeXml(block.match(/<title>([\s\S]*?)<\/title>/)?.[1]);
        const summary = decodeXml(
          block.match(/<summary>([\s\S]*?)<\/summary>/)?.[1] ||
            block.match(/<content>([\s\S]*?)<\/content>/)?.[1]
        );
        const link = decodeXml(
          block.match(/<link[^>]*href=["']([^"']+)["']/)?.[1]
        );
        const updatedRaw = decodeXml(
          block.match(/<updated>([\s\S]*?)<\/updated>/)?.[1]
        );

        if (!title || !matchesEnergy(`${title} ${summary}`)) continue;
        if (!isPolicyPaper(title, summary, link)) continue;

        const dt = updatedRaw ? new Date(updatedRaw) : new Date();
        const publishedIso = (Number.isNaN(dt.getTime()) ? new Date() : dt)
          .toISOString()
          .slice(0, 10);

        reportItems.push({
          id: `desnz-${i}-${publishedIso}`,
          title,
          source: "DESNZ (Policy Paper)",
          region: "UK",
          parliament: "UK_PARL",
          category: "Policy & Regulation",
          publishedIso,
          summary: summary || "DESNZ policy paper.",
          url:
            link ||
            "https://www.gov.uk/government/organisations/department-for-energy-security-and-net-zero",
          docType: "Policy paper",
        });
      }
    }
  } catch {
    // Continue
  }

  return { radarItems, reportItems };
}

async function syncFeedsToD1(env) {
  const { radarItems, reportItems } = await fetchLiveFeeds();
  if (!env?.DB) {
    return {
      d1Connected: false,
      radarFetched: radarItems.length,
      radarSaved: 0,
      reportsFetched: reportItems.length,
      reportsSaved: 0,
    };
  }

  const radarSql = `
    INSERT INTO radar_events (
      id, title, source, region, parliament, category,
      date_iso, time_label, summary, url, live_stream_url,
      committee_or_body, location, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
    ON CONFLICT(id) DO UPDATE SET
      title = excluded.title,
      source = excluded.source,
      region = excluded.region,
      parliament = excluded.parliament,
      category = excluded.category,
      date_iso = excluded.date_iso,
      time_label = excluded.time_label,
      summary = excluded.summary,
      url = excluded.url,
      live_stream_url = excluded.live_stream_url,
      committee_or_body = excluded.committee_or_body,
      location = excluded.location,
      updated_at = datetime('now')
  `;

  const radarStmts = radarItems.slice(0, 60).map((ev) =>
    env.DB.prepare(radarSql).bind(
      ev.id,
      ev.title,
      ev.source,
      ev.region,
      ev.parliament,
      ev.category,
      ev.dateIso,
      ev.timeLabel,
      ev.summary,
      ev.url,
      ev.liveStreamUrl || null,
      ev.committeeOrBody || null,
      ev.location || null
    )
  );

  const reportSql = `
    INSERT INTO policy_reports (
      id, title, source, region, parliament, category,
      published_iso, summary, url, doc_type, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
    ON CONFLICT(url) DO UPDATE SET
      title = excluded.title,
      source = excluded.source,
      region = excluded.region,
      parliament = excluded.parliament,
      category = excluded.category,
      published_iso = excluded.published_iso,
      summary = excluded.summary,
      doc_type = excluded.doc_type,
      updated_at = datetime('now')
  `;

  const reportStmts = reportItems.slice(0, 60).map((rep) =>
    env.DB.prepare(reportSql).bind(
      rep.id,
      rep.title,
      rep.source,
      rep.region,
      rep.parliament,
      rep.category,
      rep.publishedIso,
      rep.summary,
      rep.url,
      rep.docType || "Policy paper"
    )
  );

  if (radarStmts.length > 0) {
    await env.DB.batch(radarStmts);
  }
  if (reportStmts.length > 0) {
    await env.DB.batch(reportStmts);
  }

  const syncSql = `
    INSERT INTO feed_sync_state (feed_key, last_synced_at, item_count, status)
    VALUES (?, datetime('now'), ?, ?)
    ON CONFLICT(feed_key) DO UPDATE SET
      last_synced_at = datetime('now'),
      item_count = excluded.item_count,
      status = excluded.status
  `;

  await env.DB.batch([
    env.DB.prepare(syncSql).bind(
      "radar_events",
      radarStmts.length,
      radarStmts.length > 0 ? "ok" : "empty"
    ),
    env.DB.prepare(syncSql).bind(
      "policy_reports",
      reportStmts.length,
      reportStmts.length > 0 ? "ok" : "empty"
    ),
  ]);

  return {
    d1Connected: true,
    radarFetched: radarItems.length,
    radarSaved: radarStmts.length,
    reportsFetched: reportItems.length,
    reportsSaved: reportStmts.length,
  };
}

export default {
  async scheduled(controller, env, ctx) {
    ctx.waitUntil(syncFeedsToD1(env));
  },

  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === "/sync") {
      const result = await syncFeedsToD1(env);
      return new Response(JSON.stringify(result, null, 2), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }
    return env.ASSETS ? env.ASSETS.fetch(request) : new Response("OK");
  },
};
