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

const ENERGY_COMMITTEES = [
  "energy security and net zero",
  "environmental audit",
  "industry and regulators",
  "environment and climate change",
  "science, innovation and technology",
  "scottish affairs",
];

function matchesEnergy(text) {
  const hay = (text || "").toLowerCase();
  return (
    ENERGY_KEYWORDS.some((kw) => hay.includes(kw)) ||
    ENERGY_COMMITTEES.some((c) => hay.includes(c))
  );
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

function isStrictPolicyPaper(title, summary, link) {
  const titleLower = (title || "").toLowerCase().trim();
  const hay = `${title} ${summary} ${link}`.toLowerCase();

  // Exclude non-policy GOV.UK prefixes and categories explicitly
  const excludedPrefix =
    titleLower.startsWith("guidance:") ||
    titleLower.startsWith("notice:") ||
    titleLower.startsWith("press release:") ||
    titleLower.startsWith("news story:") ||
    titleLower.startsWith("open consultation:") ||
    titleLower.startsWith("closed consultation:") ||
    titleLower.startsWith("decision:") ||
    titleLower.startsWith("correspondence:") ||
    titleLower.startsWith("transparency data:") ||
    titleLower.startsWith("research and analysis:") ||
    titleLower.startsWith("official statistics:") ||
    titleLower.startsWith("national statistics:");

  if (excludedPrefix) return false;

  const excludedHay =
    hay.includes("press release") ||
    hay.includes("news story") ||
    hay.includes("open consultation") ||
    hay.includes("closed consultation") ||
    hay.includes("freedom of information") ||
    hay.includes("official statistics") ||
    hay.includes("national statistics");

  if (excludedHay && !titleLower.startsWith("policy paper:")) return false;

  return (
    titleLower.startsWith("policy paper:") ||
    hay.includes("policy paper") ||
    hay.includes("policy-paper") ||
    hay.includes("policy update") ||
    hay.includes("white paper") ||
    hay.includes("strategy") ||
    hay.includes("action plan") ||
    hay.includes("roadmap")
  );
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

async function fetchLiveFeeds() {
  const radarItems = [];
  const reportItems = [];

  // 1. UK Parliament Committee Events (/api/Events is the valid Committees API v1 endpoint)
  const fromDate = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000)
    .toISOString()
    .slice(0, 10);
  const eventsUrl = `https://committees-api.parliament.uk/api/Events?FromDate=${fromDate}&take=50`;

  try {
    const res = await fetch(eventsUrl, {
      headers: {
        Accept: "application/json",
        "User-Agent": "Mozilla/5.0 (compatible; EnergyEditorialHub/1.0)",
      },
    });
    console.log(`[syncer] parliament events status=${res.status} ok=${res.ok}`);

    if (res.ok) {
      const data = await res.json();
      const list = Array.isArray(data?.items) ? data.items : [];
      const sample = list
        .slice(0, 5)
        .map((ev) => `${getCommitteeNames(ev)} :: ${ev?.title || ev?.name || ""}`)
        .join(" | ");
      console.log(
        `[syncer] parliament events rawCount=${list.length} totalResults=${data?.totalResults ?? "?"} sample=${sample}`
      );

      for (const ev of list) {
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

        if (!matchesEnergy(`${fullTitle} ${locationText} ${activityText}`)) {
          continue;
        }
        if (!ev?.startDate) continue;

        const dateIso = String(ev.startDate).slice(0, 10);
        const timeLabel = String(ev.startDate).includes("T")
          ? `${String(ev.startDate).slice(11, 16)} GMT`
          : "00:00 GMT";

        radarItems.push({
          id: `uk-ev-${ev.id ?? dateIso}-${radarItems.length}`,
          title: fullTitle,
          source: "UK Parliament",
          region: "UK",
          parliament: "UK_PARL",
          category: "Policy & Regulation",
          dateIso,
          timeLabel,
          summary: locationText
            ? `Scheduled at ${locationText}.`
            : "UK Parliament committee event.",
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
      `[syncer] parliament events error=${err instanceof Error ? err.message : String(err)}`
    );
  }

  // 2. UK Parliament Committee Publications / Reports (/api/Publications)
  const pubsUrl = "https://committees-api.parliament.uk/api/Publications?take=50";
  try {
    const pubRes = await fetch(pubsUrl, {
      headers: {
        Accept: "application/json",
        "User-Agent": "Mozilla/5.0 (compatible; EnergyEditorialHub/1.0)",
      },
    });
    console.log(
      `[syncer] parliament publications status=${pubRes.status} ok=${pubRes.ok}`
    );

    if (pubRes.ok) {
      const pubData = await pubRes.json();
      const pubs = Array.isArray(pubData?.items) ? pubData.items : [];
      const pubSample = pubs
        .slice(0, 5)
        .map((p) => `${getCommitteeNames(p)} :: ${p?.description || p?.title || ""}`)
        .join(" | ");
      console.log(
        `[syncer] parliament publications rawCount=${pubs.length} sample=${pubSample}`
      );

      for (const pub of pubs) {
        const commName = getCommitteeNames(pub) || "UK Parliament Committee";
        const pubTitle = pub?.description || pub?.title || "";
        const pubType =
          pub?.publicationType?.name ||
          pub?.type?.name ||
          "Committee Publication";
        const businessTitle = Array.isArray(pub?.businesses)
          ? pub.businesses.map((b) => b?.title || "").join(" ")
          : "";

        if (!pubTitle) continue;
        if (!matchesEnergy(`${commName} ${pubTitle} ${businessTitle}`)) {
          continue;
        }

        // Skip oral/written evidence transcripts if focusing on reports/papers
        const typeLower = pubType.toLowerCase();
        if (
          typeLower.includes("oral evidence") ||
          typeLower.includes("written evidence")
        ) {
          continue;
        }

        const rawDate =
          pub?.publicationStartDate ||
          pub?.publishedDate ||
          pub?.createdDate ||
          new Date().toISOString();
        const publishedIso = String(rawDate).slice(0, 10);
        const pubUrl = pub?.id
          ? `https://committees.parliament.uk/publications/${pub.id}/documents/`
          : `https://committees.parliament.uk/publications/?SearchTerm=${encodeURIComponent(pubTitle.slice(0, 60))}`;

        reportItems.push({
          id: `uk-pub-${pub.id ?? publishedIso}-${reportItems.length}`,
          title: `${commName}: ${pubTitle}`,
          source: "UK Parliament Committee",
          region: "UK",
          parliament: "UK_PARL",
          category: "Policy & Regulation",
          publishedIso,
          summary: `${pubType}${businessTitle ? ` — ${businessTitle}` : ""}.`,
          url: pubUrl,
          docType: pubType,
        });
      }
    }
  } catch (err) {
    console.error(
      `[syncer] parliament publications error=${err instanceof Error ? err.message : String(err)}`
    );
  }

  // 3. DESNZ GOV.UK Atom Feed (Tightened to strict policy papers)
  try {
    const desnzUrl =
      "https://www.gov.uk/government/organisations/department-for-energy-security-and-net-zero.atom";
    const desnzRes = await fetch(desnzUrl, {
      headers: {
        Accept: "application/atom+xml, application/xml, text/xml, */*",
        "User-Agent": "Mozilla/5.0 (compatible; EnergyEditorialHub/1.0)",
      },
    });
    console.log(
      `[syncer] desnz atom status=${desnzRes.status} ok=${desnzRes.ok}`
    );

    if (desnzRes.ok) {
      const xml = await desnzRes.text();
      const allEntries = Array.from(
        xml.matchAll(/<entry>([\s\S]*?)<\/entry>/g)
      );
      const entries = allEntries.slice(0, 40);

      let energyPassed = 0;
      let policyPaperPassed = 0;

      for (let i = 0; i < entries.length; i++) {
        const block = entries[i][1] || "";
        const title = decodeXml(
          block.match(/<title>([\s\S]*?)<\/title>/)?.[1]
        );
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

        if (!title) continue;
        if (!matchesEnergy(`${title} ${summary}`)) continue;
        energyPassed += 1;
        if (!isStrictPolicyPaper(title, summary, link)) continue;
        policyPaperPassed += 1;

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

      console.log(
        `[syncer] desnz total=${allEntries.length} energyPassed=${energyPassed} policyPaperPassed=${policyPaperPassed}`
      );
    }
  } catch (err) {
    console.error(
      `[syncer] desnz fetch error=${err instanceof Error ? err.message : String(err)}`
    );
  }

  console.log(
    `[syncer] totals radarFetched=${radarItems.length} reportsFetched=${reportItems.length}`
  );

  return { radarItems, reportItems };
}

async function syncFeedsToD1(env) {
  const { radarItems, reportItems } = await fetchLiveFeeds();
  if (!env?.DB) {
    console.log("[syncer] DB binding missing");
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

  console.log(
    `[syncer] sync finished radarSaved=${radarStmts.length} reportsSaved=${reportStmts.length}`
  );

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
    console.log(
      `[syncer] cron triggered cron=${controller.cron} scheduledTime=${new Date(controller.scheduledTime).toISOString()}`
    );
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
