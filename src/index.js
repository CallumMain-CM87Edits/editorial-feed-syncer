const ALLOWED_REPORT_DOC_TYPES = new Set([
  "policy paper",
  "report",
  "special report",
  "government response",
]);

const BLOCKED_REPORT_DOC_TYPES = new Set([
  "correspondence",
  "formal minutes",
  "minutes and decisions",
  "scrutiny evidence",
  "agendas and papers",
  "oral evidence",
  "written evidence",
  "transcript",
]);

// Core energy, North Sea, grid, wind, hydrogen/CCUS, nuclear, and GB Energy terms
const CORE_ENERGY_KEYWORDS = [
  "energy",
  "gb energy",
  "great british energy",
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
  "grangemouth",
  "project willow",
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
  "electricity",
  "renewable",
  "renewables",
  "oral evidence",
  "evidence session",
  "clean power",
  "energy independence",
];

// Primary UK Parliament committees whose work is core to Energy Voice
const PRIMARY_ENERGY_COMMITTEES = [
  "energy security and net zero",
  "environmental audit",
  "industry and regulators",
  "environment and climate change",
];

// Secondary committees where items are only kept if they explicitly match energy terms
const SECONDARY_ENERGY_COMMITTEES = [
  "scottish affairs",
  "welsh affairs",
  "science, innovation and technology",
  "transport",
  "treasury",
  "business and trade",
];

// Noise / non-energy items that should be excluded unless energy-specific
const EXCLUDED_NOISE_PATTERNS = [
  "correspondence",
  "letter from",
  "letter to",
  "formal minutes",
  "minutes and decisions",
  "scrutiny evidence",
  "agendas and papers",
  "oral evidence transcript",
  "written evidence",
  "press release",
  "news story",
  "open consultation",
  "closed consultation",
  "freedom of information",
  "official statistics",
  "national statistics",
  "guidance:",
  "notice:",
];

const SCOT_PARL_PAGES = [
  {
    url: "https://www.parliament.scot/chamber-and-committees/whats-on-and-watch-live/whats-on",
    label: "Scottish Parliament What's On",
    defaultCategory: "Policy & Regulation",
  },
  {
    url: "https://www.parliament.scot/chamber-and-committees/committees/current-and-previous-committees/session-7/economy-tourism-and-energy-committee/meetings",
    label: "ScotParl Economy, Tourism and Energy Committee",
    defaultCategory: "Policy & Regulation",
  },
];

function decodeHtmlText(raw) {
  return (raw || "")
    .replace(/<!\[CDATA\[|\]\]>/g, "")
    .replace(/&#8217;|&#8216;|&#x2019;|&#x2018;/g, "'")
    .replace(/&#8220;|&#8221;|&#x201c;|&#x201d;|&#x201C;|&#x201D;/g, '"')
    .replace(/&#8211;|&#8213;|&#x2014;|&ndash;|&mdash;/g, "—")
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

function collectEventRichText(ev, commName) {
  const parts = [commName || ""];
  if (ev?.title) parts.push(String(ev.title));
  if (ev?.name) parts.push(String(ev.name));
  if (ev?.description) parts.push(String(ev.description));
  if (ev?.summary) parts.push(String(ev.summary));

  if (typeof ev?.location === "string") {
    parts.push(ev.location);
  } else if (ev?.location?.name) {
    parts.push(String(ev.location.name));
  }

  if (Array.isArray(ev?.activities)) {
    for (const a of ev.activities) {
      if (a?.title) parts.push(String(a.title));
      if (a?.name) parts.push(String(a.name));
      if (a?.description) parts.push(String(a.description));
      if (Array.isArray(a?.committeeBusinesses)) {
        for (const b of a.committeeBusinesses) {
          if (b?.title) parts.push(String(b.title));
          if (b?.name) parts.push(String(b.name));
        }
      }
    }
  }

  if (Array.isArray(ev?.committeeBusinesses)) {
    for (const b of ev.committeeBusinesses) {
      if (b?.title) parts.push(String(b.title));
      if (b?.name) parts.push(String(b.name));
    }
  }

  if (Array.isArray(ev?.witnesses)) {
    for (const w of ev.witnesses) {
      if (w?.name) parts.push(String(w.name));
      if (w?.organisation) parts.push(String(w.organisation));
    }
  }

  return decodeHtmlText(parts.join(" "));
}

function getMatchedKeywords(text) {
  const hay = (text || "").toLowerCase();
  const matched = [];
  for (const kw of CORE_ENERGY_KEYWORDS) {
    if (hay.includes(kw)) {
      matched.push(kw);
    }
  }
  return matched;
}

function hasPrimaryCommittee(committeeName) {
  const c = (committeeName || "").toLowerCase();
  return PRIMARY_ENERGY_COMMITTEES.some((pc) => c.includes(pc));
}

function hasSecondaryCommittee(committeeName) {
  const c = (committeeName || "").toLowerCase();
  return SECONDARY_ENERGY_COMMITTEES.some((sc) => c.includes(sc));
}

function detectCorrespondenceFlag(title, summary, docType, link) {
  const t = (title || "").toLowerCase().trim();
  const s = (summary || "").toLowerCase().trim();
  const dt = (docType || "").toLowerCase().trim();
  const l = (link || "").toLowerCase().trim();
  const combined = `${t} ${s} ${dt} ${l}`;

  return (
    dt.includes("correspondence") ||
    dt.includes("letter") ||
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
  );
}

function detectExcludedNoiseFlag(title, summary, docType, link) {
  if (detectCorrespondenceFlag(title, summary, docType, link)) {
    return true;
  }
  const t = (title || "").toLowerCase().trim();
  const s = (summary || "").toLowerCase().trim();
  const dt = (docType || "").toLowerCase().trim();
  const l = (link || "").toLowerCase().trim();
  const combined = `${t} ${s} ${dt} ${l}`;

  if (BLOCKED_REPORT_DOC_TYPES.has(dt)) return true;
  if (
    dt.includes("minutes") ||
    dt.includes("evidence") ||
    dt.includes("agenda") ||
    dt.includes("transcript")
  ) {
    return true;
  }

  return EXCLUDED_NOISE_PATTERNS.some((p) => combined.includes(p));
}

function evaluateRelevance(committeeName, combinedText, matchedKeywords) {
  const primary = hasPrimaryCommittee(committeeName);
  const secondary = hasSecondaryCommittee(committeeName);
  const hasKw = matchedKeywords.length > 0;

  if (primary) {
    return {
      isRelevant: true,
      reason: hasKw ? "primary-committee+keywords" : "primary-committee",
    };
  }
  if (secondary) {
    return {
      isRelevant: hasKw,
      reason: hasKw ? "secondary-committee+keywords" : "secondary-no-energy-kw",
    };
  }
  return {
    isRelevant: hasKw,
    reason: hasKw ? "other-committee+keywords" : "no-energy-match",
  };
}

function classifyCategory(text) {
  const hay = (text || "").toLowerCase();
  if (hay.includes("nuclear") || hay.includes("smr") || hay.includes("sizewell")) {
    return "Nuclear";
  }
  if (
    hay.includes("wind") ||
    hay.includes("offshore") ||
    hay.includes("scotwind") ||
    hay.includes("celtic sea") ||
    hay.includes("cfd") ||
    hay.includes("floating wind") ||
    hay.includes("renewable") ||
    hay.includes("renewables")
  ) {
    return "Offshore Wind & Renewables";
  }
  if (
    hay.includes("hydrogen") ||
    hay.includes("ccs") ||
    hay.includes("ccus") ||
    hay.includes("acorn") ||
    hay.includes("grangemouth") ||
    hay.includes("project willow") ||
    hay.includes("heat network") ||
    hay.includes("heat networks")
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
    hay.includes("interconnectors") ||
    hay.includes("battery") ||
    hay.includes("storage") ||
    hay.includes("electricity")
  ) {
    return "Grid & Power";
  }
  return "Policy & Regulation";
}

function inferEventType(ev, activitySummary, businessSummary) {
  const hay = `${ev?.title || ""} ${activitySummary || ""} ${businessSummary || ""}`.toLowerCase();
  if (hay.includes("oral evidence")) return "Oral evidence";
  if (hay.includes("formal meeting")) return "Formal meeting";
  if (hay.includes("inquiry") || businessSummary) return "Committee inquiry";
  if (activitySummary) return activitySummary.slice(0, 80);
  return "Committee session";
}

function isAllowedReportDocType(docType, title, summary, link) {
  if (detectExcludedNoiseFlag(title, summary, docType, link)) {
    return false;
  }

  const dt = (docType || "").toLowerCase().trim();
  const hay = `${title || ""} ${summary || ""} ${dt}`.toLowerCase();

  if (ALLOWED_REPORT_DOC_TYPES.has(dt)) return true;

  return (
    dt.includes("report") ||
    dt.includes("response") ||
    dt.includes("policy paper") ||
    hay.includes("policy paper") ||
    hay.includes("white paper") ||
    hay.includes("strategy") ||
    hay.includes("action plan") ||
    hay.includes("roadmap")
  );
}

function extractScotParlEnergyItems(html, pageCfg, fallbackDateIso) {
  const items = [];
  const seen = new Set();

  const candidates = [
    ...Array.from(html.matchAll(/<h[234][^>]*>([\s\S]*?)<\/h[234]>/gi)),
    ...Array.from(html.matchAll(/<li[^>]*>([\s\S]*?)<\/li>/gi)),
  ];

  for (const m of candidates) {
    if (items.length >= 25) break;
    const clean = decodeHtmlText(m[1] || "");
    if (!clean || clean.length < 8 || clean.length > 220) continue;
    if (/cookie|privacy|javascript|skip to|menu|search/i.test(clean)) continue;

    const matchedKeywords = getMatchedKeywords(clean);
    if (matchedKeywords.length === 0) continue;

    const key = `${fallbackDateIso}::${clean.toLowerCase()}`;
    if (seen.has(key)) continue;
    seen.add(key);

    items.push({
      id: `scot-scrape-${fallbackDateIso}-${items.length}`,
      title: `${pageCfg.label}: ${clean}`,
      source: "Scottish Parliament",
      region: "Scotland",
      parliament: "SCOT_PARL",
      category: classifyCategory(clean),
      dateIso: fallbackDateIso,
      timeLabel: "09:30 GMT",
      summary: `${clean} (${pageCfg.label})`,
      url: pageCfg.url,
      liveStreamUrl: "https://www.scottishparliament.tv/",
      committeeOrBody: pageCfg.label,
      location: "Edinburgh, Scottish Parliament",
      eventType: "ScotParl schedule item",
      isRelevant: 1,
      matchedKeywords: matchedKeywords.join(", "),
    });
  }

  return items;
}

async function fetchRefinedFeeds({ includeScotParl = false } = {}) {
  const radarItems = [];
  const reportItems = [];
  const todayIso = new Date().toISOString().slice(0, 10);

  // 1. UK Parliament Committee Events (past 14 days through upcoming)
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
    console.log(`[syncer-v8] uk events status=${res.status} ok=${res.ok}`);

    if (res.ok) {
      const data = await res.json();
      const list = Array.isArray(data?.items) ? data.items : [];
      console.log(`[syncer-v8] uk events rawCount=${list.length}`);

      for (const ev of list) {
        if (!ev?.startDate) continue;
        const commName = getCommitteeNames(ev) || "UK Parliament Committee";
        const richText = collectEventRichText(ev, commName);
        const matchedKeywords = getMatchedKeywords(richText);
        const rel = evaluateRelevance(commName, richText, matchedKeywords);

        if (!rel.isRelevant) continue;

        const activitySummary = Array.isArray(ev?.activities)
          ? ev.activities
              .map((a) => a?.title || a?.name || a?.description || "")
              .filter(Boolean)
              .join("; ")
          : "";
        const businessSummary = Array.isArray(ev?.committeeBusinesses)
          ? ev.committeeBusinesses
              .map((b) => b?.title || b?.name || "")
              .filter(Boolean)
              .join("; ")
          : "";
        const eventTitle =
          ev?.title ||
          ev?.name ||
          activitySummary ||
          businessSummary ||
          "Committee Session";
        const fullTitle = `${commName} — ${eventTitle}`;
        const locationText =
          typeof ev?.location === "string"
            ? ev.location
            : ev?.location?.name || "";

        const dateIso = String(ev.startDate).slice(0, 10);
        const timeLabel = String(ev.startDate).includes("T")
          ? `${String(ev.startDate).slice(11, 16)} GMT`
          : "00:00 GMT";

        const kwLabel =
          matchedKeywords.length > 0 ? matchedKeywords.join(", ") : rel.reason;

        radarItems.push({
          id: `uk-ev-${ev.id ?? `${dateIso}-${radarItems.length}`}`,
          title: fullTitle,
          source: "UK Parliament",
          region: "UK",
          parliament: "UK_PARL",
          category: classifyCategory(richText),
          dateIso,
          timeLabel,
          summary:
            [
              locationText ? `Location: ${locationText}` : null,
              activitySummary ? `Session: ${activitySummary}` : null,
              businessSummary ? `Inquiry: ${businessSummary}` : null,
            ]
              .filter(Boolean)
              .join(" · ") || "UK Parliament committee event.",
          url: ev?.id
            ? `https://committees.parliament.uk/event/${ev.id}/formal-meeting/`
            : "https://committees.parliament.uk",
          liveStreamUrl: "https://www.parliamentlive.tv/Commons",
          committeeOrBody: commName,
          location: locationText || "Westminster, London",
          eventType: inferEventType(ev, activitySummary, businessSummary),
          isRelevant: 1,
          matchedKeywords: kwLabel,
        });
      }
    }
  } catch (err) {
    console.error(
      `[syncer-v8] uk events error=${err instanceof Error ? err.message : String(err)}`
    );
  }

  // 2. UK Parliament Committee Business / Inquiries (/api/CommitteeBusiness)
  const businessUrl =
    "https://committees-api.parliament.uk/api/CommitteeBusiness?take=60";
  try {
    const bizRes = await fetch(businessUrl, {
      headers: {
        Accept: "application/json",
        "User-Agent": "Mozilla/5.0 (compatible; EnergyEditorialHub/1.0)",
      },
    });
    console.log(`[syncer-v8] uk business status=${bizRes.status} ok=${bizRes.ok}`);

    if (bizRes.ok) {
      const bizData = await bizRes.json();
      const bizList = Array.isArray(bizData?.items) ? bizData.items : [];
      for (const biz of bizList) {
        const commName = getCommitteeNames(biz) || "UK Parliament Committee";
        const bizTitle = biz?.title || biz?.name || "";
        const combined = `${commName} ${bizTitle}`;
        if (!bizTitle) continue;

        const matchedKeywords = getMatchedKeywords(combined);
        const rel = evaluateRelevance(commName, combined, matchedKeywords);
        if (!rel.isRelevant) continue;

        const rawDate = biz?.startDate || biz?.openSubmissionDate || todayIso;
        const dateIso = String(rawDate).slice(0, 10);
        const kwLabel =
          matchedKeywords.length > 0 ? matchedKeywords.join(", ") : rel.reason;

        radarItems.push({
          id: `uk-biz-${biz.id ?? `${dateIso}-${radarItems.length}`}`,
          title: `${commName} — ${bizTitle}`,
          source: "UK Parliament",
          region: "UK",
          parliament: "UK_PARL",
          category: classifyCategory(combined),
          dateIso,
          timeLabel: "Committee Inquiry",
          summary: `Active committee business/inquiry: ${bizTitle}.`,
          url: biz?.id
            ? `https://committees.parliament.uk/work/${biz.id}/`
            : "https://committees.parliament.uk",
          liveStreamUrl: "https://www.parliamentlive.tv/Commons",
          committeeOrBody: commName,
          location: "Westminster, London",
          eventType: "Committee inquiry",
          isRelevant: 1,
          matchedKeywords: kwLabel,
        });
      }
    }
  } catch (err) {
    console.error(
      `[syncer-v8] uk business error=${err instanceof Error ? err.message : String(err)}`
    );
  }

  // 3. UK Parliament Committee Publications (filtered + populated new columns)
  const pubsUrl = "https://committees-api.parliament.uk/api/Publications?take=100";
  try {
    const pubRes = await fetch(pubsUrl, {
      headers: {
        Accept: "application/json",
        "User-Agent": "Mozilla/5.0 (compatible; EnergyEditorialHub/1.0)",
      },
    });
    console.log(`[syncer-v8] uk pubs status=${pubRes.status} ok=${pubRes.ok}`);

    if (pubRes.ok) {
      const pubData = await pubRes.json();
      const pubs = Array.isArray(pubData?.items) ? pubData.items : [];
      console.log(`[syncer-v8] uk pubs rawCount=${pubs.length}`);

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
        const combined = `${commName} ${pubTitle} ${businessTitle} ${pubType}`;
        const summaryText = `${pubType}${businessTitle ? ` — ${businessTitle}` : ""}.`;
        const pubUrl = pub?.id
          ? `https://committees.parliament.uk/publications/${pub.id}/documents/`
          : `https://committees.parliament.uk/publications/?SearchTerm=${encodeURIComponent(
              pubTitle.slice(0, 60)
            )}`;

        if (!pubTitle) continue;

        const isCorr = detectCorrespondenceFlag(
          pubTitle,
          summaryText,
          pubType,
          pubUrl
        );
        const isNoise = detectExcludedNoiseFlag(
          pubTitle,
          summaryText,
          pubType,
          pubUrl
        );
        const matchedKeywords = getMatchedKeywords(combined);
        const rel = evaluateRelevance(commName, combined, matchedKeywords);

        if (
          !isAllowedReportDocType(pubType, pubTitle, summaryText, pubUrl) ||
          !rel.isRelevant
        ) {
          continue;
        }

        const rawDate =
          pub?.publicationStartDate ||
          pub?.publishedDate ||
          pub?.createdDate ||
          todayIso;
        const publishedIso = String(rawDate).slice(0, 10);
        const kwLabel =
          matchedKeywords.length > 0 ? matchedKeywords.join(", ") : rel.reason;

        reportItems.push({
          id: `uk-pub-${pub.id ?? `${publishedIso}-${reportItems.length}`}`,
          title: `${commName}: ${pubTitle}`,
          source: "UK Parliament Committee",
          region: "UK",
          parliament: "UK_PARL",
          category: classifyCategory(combined),
          publishedIso,
          summary: summaryText,
          url: pubUrl,
          docType: pubType,
          committeeOrBody: commName,
          isCorrespondence: isCorr ? 1 : 0,
          isExcludedNoise: isNoise ? 1 : 0,
          matchedKeywords: kwLabel,
        });
      }
    }
  } catch (err) {
    console.error(
      `[syncer-v8] uk pubs error=${err instanceof Error ? err.message : String(err)}`
    );
  }

  // 4. DESNZ GOV.UK Atom Feed (policy papers only)
  try {
    const desnzUrl =
      "https://www.gov.uk/government/organisations/department-for-energy-security-and-net-zero.atom";
    const desnzRes = await fetch(desnzUrl, {
      headers: {
        Accept: "application/atom+xml, application/xml, text/xml, */*",
        "User-Agent": "Mozilla/5.0 (compatible; EnergyEditorialHub/1.0)",
      },
    });
    console.log(`[syncer-v8] desnz atom status=${desnzRes.status} ok=${desnzRes.ok}`);

    if (desnzRes.ok) {
      const xml = await desnzRes.text();
      const entries = Array.from(
        xml.matchAll(/<entry>([\s\S]*?)<\/entry>/g)
      ).slice(0, 50);

      for (let i = 0; i < entries.length; i++) {
        const block = entries[i][1] || "";
        const title = decodeHtmlText(
          block.match(/<title>([\s\S]*?)<\/title>/)?.[1]
        );
        const summary = decodeHtmlText(
          block.match(/<summary>([\s\S]*?)<\/summary>/)?.[1] ||
            block.match(/<content>([\s\S]*?)<\/content>/)?.[1]
        );
        const link = decodeHtmlText(
          block.match(/<link[^>]*href=["']([^"']+)["']/)?.[1]
        );
        const updatedRaw = decodeHtmlText(
          block.match(/<updated>([\s\S]*?)<\/updated>/)?.[1]
        );

        if (!title) continue;
        const combined = `${title} ${summary}`;
        const matchedKeywords = getMatchedKeywords(combined);
        const isCorr = detectCorrespondenceFlag(
          title,
          summary,
          "Policy paper",
          link
        );
        const isNoise = detectExcludedNoiseFlag(
          title,
          summary,
          "Policy paper",
          link
        );

        if (matchedKeywords.length === 0) continue;
        if (
          !isAllowedReportDocType("Policy paper", title, summary, link)
        ) {
          continue;
        }

        const dt = updatedRaw ? new Date(updatedRaw) : new Date();
        const publishedIso = (Number.isNaN(dt.getTime()) ? new Date() : dt)
          .toISOString()
          .slice(0, 10);
        const finalUrl =
          link ||
          "https://www.gov.uk/government/organisations/department-for-energy-security-and-net-zero";

        reportItems.push({
          id: `desnz-${i}-${publishedIso}`,
          title,
          source: "DESNZ (Policy Paper)",
          region: "UK",
          parliament: "UK_PARL",
          category: classifyCategory(combined),
          publishedIso,
          summary: summary || "DESNZ policy paper.",
          url: finalUrl,
          docType: "Policy paper",
          committeeOrBody: "DESNZ",
          isCorrespondence: isCorr ? 1 : 0,
          isExcludedNoise: isNoise ? 1 : 0,
          matchedKeywords: matchedKeywords.join(", "),
        });
      }
    }
  } catch (err) {
    console.error(
      `[syncer-v8] desnz error=${err instanceof Error ? err.message : String(err)}`
    );
  }

  // 5. Scottish Parliament daily scrape (when scheduled at 02:00 UTC or forced via ?forceScotScrape=1)
  if (includeScotParl) {
    for (const pageCfg of SCOT_PARL_PAGES) {
      try {
        const r = await fetch(pageCfg.url, {
          headers: {
            Accept: "text/html,application/xhtml+xml,*/*",
            "User-Agent": "Mozilla/5.0 (compatible; EnergyEditorialHub/1.0)",
          },
        });
        console.log(
          `[syncer-v8] scotparl scrape url=${pageCfg.url} status=${r.status} ok=${r.ok}`
        );
        if (r.ok) {
          const html = await r.text();
          const scraped = extractScotParlEnergyItems(html, pageCfg, todayIso);
          radarItems.push(...scraped);
        }
      } catch (err) {
        console.error(
          `[syncer-v8] scotparl error=${err instanceof Error ? err.message : String(err)}`
        );
      }
    }
  }

  // Deduplicate radar items by normalized URL + title
  const seenRadar = new Set();
  const dedupedRadar = radarItems.filter((item) => {
    const k = `${String(item.url || "").toLowerCase().replace(/\/+$/, "")}::${String(item.title || "").toLowerCase()}`;
    if (seenRadar.has(k)) return false;
    seenRadar.add(k);
    return true;
  });

  return { radarItems: dedupedRadar, reportItems };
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
          committee_or_body, location, event_type, is_relevant,
          matched_keywords, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
        ON CONFLICT(id) DO NOTHING`
      )
      .bind(
        ev.id,
        ev.title,
        ev.source,
        ev.region || "UK",
        ev.parliament || "UK_PARL",
        ev.category || "Policy & Regulation",
        ev.dateIso,
        ev.timeLabel,
        ev.summary,
        ev.url,
        ev.liveStreamUrl || null,
        ev.committeeOrBody || null,
        ev.location || null,
        ev.eventType || "Committee session",
        ev.isRelevant ?? 1,
        ev.matchedKeywords || null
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
          published_iso, summary, url, doc_type,
          committee_or_body, is_correspondence, is_excluded_noise,
          matched_keywords, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
        ON CONFLICT(url) DO NOTHING`
      )
      .bind(
        rep.id,
        rep.title,
        rep.source,
        rep.region || "UK",
        rep.parliament || "UK_PARL",
        rep.category || "Policy & Regulation",
        rep.publishedIso,
        rep.summary,
        rep.url,
        rep.docType || "Policy paper",
        rep.committeeOrBody || null,
        rep.isCorrespondence ?? 0,
        rep.isExcludedNoise ?? 0,
        rep.matchedKeywords || null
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
  const { radarItems, reportItems } = await fetchRefinedFeeds({
    includeScotParl: runScotScrape,
  });

  if (!env?.DB) {
    return {
      d1Connected: false,
      mode: "columns-populated-refined",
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
    `[syncer-v8] finished radarFetched=${radarItems.length} radarInsertedNew=${radarInsertedNew} reportsFetched=${reportItems.length} reportsInsertedNew=${reportsInsertedNew} scotScrape=${runScotScrape}`
  );

  return {
    d1Connected: true,
    mode: "columns-populated-refined",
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
      `[syncer-v8] cron triggered cron=${controller.cron} utcHour=${utcHour} twoAmScrape=${isTwoAmScrapeWindow}`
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
