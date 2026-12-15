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
  "interconnectors",
  "heat network",
  "heat networks",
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
  "epl",
  "energy profits levy",
  "smr",
  "sizewell",
  "battery",
  "storage",
];

const CORE_ENERGY_COMMITTEES = [
  "energy security and net zero",
  "environmental audit",
  "industry and regulators",
  "environment and climate change",
  "scottish affairs",
];

function matchesEnergy(text) {
  const hay = (text || "").toLowerCase();
  return (
    ENERGY_KEYWORDS.some((kw) => hay.includes(kw)) ||
    CORE_ENERGY_COMMITTEES.some((c) => hay.includes(c))
  );
}

function classifyEventCategory(text) {
  const hay = (text || "").toLowerCase();
  if (
    hay.includes("nuclear") ||
    hay.includes("smr") ||
    hay.includes("sizewell")
  ) {
    return "Nuclear";
  }
  if (
    hay.includes("wind") ||
    hay.includes("offshore") ||
    hay.includes("scotwind") ||
    hay.includes("celtic sea") ||
    hay.includes("cfd") ||
    hay.includes("floating wind")
  ) {
    return "Offshore Wind & Renewables";
  }
  if (
    hay.includes("hydrogen") ||
    hay.includes("ccs") ||
    hay.includes("ccus") ||
    hay.includes("acorn") ||
    hay.includes("grangemouth") ||
    hay.includes("heat network")
  ) {
    return "Hydrogen & CCUS";
  }
  if (
    hay.includes("north sea") ||
    hay.includes("ukcs") ||
    hay.includes("oil") ||
    hay.includes("gas") ||
    hay.includes("decommissioning") ||
    hay.includes("licensing") ||
    hay.includes("nsta") ||
    hay.includes("epl") ||
    hay.includes("energy profits levy")
  ) {
    return "Oil & Gas";
  }
  if (
    hay.includes("grid") ||
    hay.includes("neso") ||
    hay.includes("ofgem") ||
    hay.includes("transmission") ||
    hay.includes("interconnector") ||
    hay.includes("battery") ||
    hay.includes("storage")
  ) {
    return "Grid & Power";
  }
  return "Policy & Regulation";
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

function isCorrespondenceOrNoise(title, summary, pubType, link) {
  const t = (title || "").toLowerCase().trim();
  const s = (summary || "").toLowerCase().trim();
  const pt = (pubType || "").toLowerCase().trim();
  const l = (link || "").toLowerCase().trim();
  const combined = `${t} ${s} ${pt} ${l}`;

  if (
    pt.includes("correspondence") ||
    pt.includes("letter") ||
    pt.includes("oral evidence") ||
    pt.includes("written evidence") ||
    pt.includes("transcript")
  ) {
    return true;
  }

  if (
    t.startsWith("correspondence") ||
    t.includes(": correspondence") ||
    t.includes(": letter from") ||
    t.includes(": letter to") ||
    t.startsWith("letter from") ||
    t.startsWith("letter to") ||
    s.startsWith("correspondence") ||
    s.startsWith("letter from") ||
    s.startsWith("letter to") ||
    combined.includes("correspondence from") ||
    combined.includes("correspondence to") ||
    combined.includes("correspondence with")
  ) {
    return true;
  }

  if (
    t.startsWith("guidance:") ||
    t.startsWith("notice:") ||
    t.startsWith("press release:") ||
    t.startsWith("news story:") ||
    t.startsWith("open consultation:") ||
    t.startsWith("closed consultation:") ||
    t.startsWith("decision:") ||
    t.startsWith("transparency data:") ||
    t.startsWith("official statistics:") ||
    t.startsWith("national statistics:") ||
    combined.includes("press release") ||
    combined.includes("news story") ||
    combined.includes("open consultation") ||
    combined.includes("closed consultation") ||
    combined.includes("freedom of information") ||
    combined.includes("official statistics") ||
    combined.includes("national statistics")
  ) {
    return true;
  }

  return false;
}

function isPolicyOrCommitteeReport(title, summary, pubType, link) {
  if (isCorrespondenceOrNoise(title, summary, pubType, link)) {
    return false;
  }

  const t = (title || "").toLowerCase().trim();
  const s = (summary || "").toLowerCase().trim();
  const pt = (pubType || "").toLowerCase().trim();
  const l = (link || "").toLowerCase().trim();
  const hay = `${t} ${s} ${pt} ${l}`;

  return (
    t.startsWith("policy paper:") ||
    pt.includes("report") ||
    pt.includes("government response") ||
    pt.includes("special report") ||
    hay.includes("policy paper") ||
    hay.includes("policy-paper") ||
    hay.includes("policy update") ||
    hay.includes("white paper") ||
    hay.includes("strategy") ||
    hay.includes("action plan") ||
    hay.includes("roadmap") ||
    hay.includes("committee report")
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

  // 1. UK Parliament Committee Events (past 14 days + upcoming, up to 60 items)
  const fromDate = new Date(Date.now() - 14 * 24 * 60 * 60 * 1000)
    .toISOString()
    .slice(0, 10);
  const eventsUrl = `https://committees-api.parliament.uk/api/Events?FromDate=${fromDate}&take=60`;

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
      console.log(
        `[syncer] parliament events rawCount=${list.length} totalResults=${data?.totalResults ?? "?"}`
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
        const combinedText = `${fullTitle} ${locationText} ${activityText}`;

        if (!matchesEnergy(combinedText)) continue;
        if (!ev?.startDate) continue;

        const dateIso = String(ev.startDate).slice(0, 10);
        const timeLabel = String(ev.startDate).includes("T")
          ? `${String(ev.startDate).slice(11, 16)} GMT`
          : "00:00 GMT";
        const category = classifyEventCategory(combinedText);

        radarItems.push({
          id: `uk-ev-${ev.id ?? dateIso}-${radarItems.length}`,
          title: fullTitle,
          source: "UK Parliament",
          region: "UK",
          parliament: "UK_PARL",
          category,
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

  // 2. UK Parliament Committee Reports & Policy Publications (/api/Publications)
  const pubsUrl = "https://committees-api.parliament.uk/api/Publications?take=60";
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
      console.log(`[syncer] parliament publications rawCount=${pubs.length}`);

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
        const combinedText = `${commName} ${pubTitle} ${businessTitle} ${pubType}`;

        if (!pubTitle) continue;
        if (!matchesEnergy(combinedText)) continue;
        if (!isPolicyOrCommitteeReport(pubTitle, businessTitle, pubType, "")) {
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
          category: classifyEventCategory(combinedText),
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

  // 3. DESNZ GOV.UK Atom Feed (policy papers/strategies/roadmaps only; no correspondence/noise)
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
      const entries = allEntries.slice(0, 45);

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
        if (!isPolicyOrCommitteeReport(title, summary, "Policy paper", link)) {
          continue;
        }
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
          category: classifyEventCategory(`${title} ${summary}`),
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
